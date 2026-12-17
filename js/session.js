// Signed-in session: which device copy the store uses, the first sign-in choice, the sync engine,
// and Delete account. Glue and dialogs only; the rules live in sync.js, syncengine.js and account.js.
import { DATA_KEY } from "./store.js";
import { newId } from "./ui.js";
import { GUEST_CLAIM_KEY, accountDataKey, hasAnyData, syncStatusLabel } from "./account.js";
import { firstSignInCase, firstSignIn } from "./sync.js";
import { startSync } from "./syncengine.js";
import { deleteCurrentUser, userStillExists } from "./auth.js";

let ctx = null;
let engine = null;
let activeUid = null;
let starting = null; // the first-sign-in in progress, so two callers don't run it twice
let onAccountGone = () => {};
const el = (id) => document.getElementById(id);
const cloudModule = () => import("./cloud.js");

export const isSyncing = () => engine !== null;
export const lastSyncedAt = () => engine?.lastSyncedAt() ?? null;
export async function syncNow() { if (engine) await engine.syncNow(); }

function showStatus(state) {
  ctx.setSaveStatus(state === "synced" ? "saved" : state, syncStatusLabel(state));
  document.dispatchEvent(new CustomEvent("weekwise-sync-status")); // the profile's "Last synced" line
}

async function startEngine(uid) {
  engine?.stop();
  activeUid = uid;
  showStatus("syncing");
  let cloud;
  try {
    cloud = await cloudModule();
  } catch {
    cloud = { // the adapter itself could not load (offline start): report offline, retry with Sync now
      listenItems: () => Promise.reject(new Error("load-failed")),
      listenUser: () => Promise.reject(new Error("load-failed")),
      writeDocs: () => Promise.reject(new Error("load-failed")),
    };
  }
  if (activeUid !== uid) return;
  engine = startSync({
    store: ctx.store,
    uid,
    cloud,
    onStatus: showStatus,
    onAccountDeleted: () => accountWasDeleted(uid),
  });
}

// The account is marked deleted. If its Google sign-in still exists, the delete stopped half-way
// (here or on another device): finish it now. Either way this device signs out.
async function accountWasDeleted(uid) {
  endAccount();
  if (await userStillExists()) {
    try {
      await (await cloudModule()).deleteAll(uid);
      await deleteCurrentUser();
      ctx.showToast("Your account deletion was finished.");
    } catch {
      ctx.showToast("Sign in again to finish deleting your account.");
    }
  } else {
    ctx.showToast("This account was deleted on another device.");
  }
  onAccountGone();
}

// Back to the guest copy (sign out, account deleted). The account's device copy stays saved.
export function endAccount() {
  engine?.stop();
  engine = null;
  activeUid = null;
  starting = null;
  if (ctx.store.currentKey() !== DATA_KEY) ctx.store.switchTo(DATA_KEY, { trackPending: false });
  ctx.setSaveStatus("saved", "Auto-saved");
}

// Use this account on this device: its saved copy if it has one, otherwise the first sign-in.
export function ensureAccount(uid) {
  if (!uid) return Promise.resolve();
  if (activeUid === uid) return syncNow(); // already this account: make sure the listener is connected
  const key = accountDataKey(uid);
  if (ctx.store.hasSaved(key)) {
    ctx.store.switchTo(key, { trackPending: true });
    return startEngine(uid);
  }
  if (!starting) {
    // One tab at a time: a second open tab waits, then finds the copy the first one made.
    const run = () => firstSignInFlow(uid);
    starting = (navigator.locks ? navigator.locks.request(`weekwise-first-sign-in-${uid}`, run) : run())
      .finally(() => { starting = null; });
  }
  return starting;
}

// Another tab finished the first sign-in meanwhile: open its copy instead.
function openExistingCopy(uid) {
  if (!ctx.store.hasSaved(accountDataKey(uid))) return false;
  ctx.store.switchTo(accountDataKey(uid), { trackPending: true });
  startEngine(uid);
  return true;
}

async function firstSignInFlow(uid) {
  engine?.stop(); // a previous account's sync must not write into the guest copy
  engine = null;
  activeUid = null;
  if (openExistingCopy(uid)) return;
  if (ctx.store.currentKey() !== DATA_KEY) ctx.store.switchTo(DATA_KEY, { trackPending: false });
  let docs;
  try {
    docs = await (await cloudModule()).readAll(uid);
  } catch (error) {
    if (error?.code === "account-deleted") { accountWasDeleted(uid); return; }
    console.warn("WeekWise: could not read the account for first sign-in.", error?.code, error);
    ctx.showToast(error?.code === "permission-denied"
      ? "Sync isn't set up correctly yet (database rules). Your data is safe on this device."
      : "Couldn't reach your account. Try again when you're online.");
    window.addEventListener("online", () => ensureAccount(uid), { once: true });
    return;
  }
  const guest = ctx.store.get();
  const guestHasData = hasAnyData(guest);
  const situation = firstSignInCase({
    guestHasData,
    cloudHasData: docs.some(({ doc }) => !doc.deletedAt),
    guestClaimed: ctx.readPreference(GUEST_CLAIM_KEY) !== null,
  });
  const choice = situation === "ask" ? await askChoice()
    : situation === "upload" ? "use-device"
    : "use-account"; // "download", or "empty" (an empty account and nothing to bring)
  if (!stillSignedIn(uid)) return; // signed out while the choice was open
  if (openExistingCopy(uid)) return;
  const result = firstSignIn(guest, docs, choice, { newId, nowIso: new Date().toISOString() });
  if (guestHasData && choice !== "use-account") ctx.savePreference(GUEST_CLAIM_KEY, uid);
  ctx.store.switchTo(accountDataKey(uid), { trackPending: true });
  ctx.store.applyRemote((draft) => { Object.assign(draft, result); });
  await startEngine(uid);
}

let isStillSignedIn = () => true;
const stillSignedIn = (uid) => isStillSignedIn(uid);

// Merge both / Use account data / Use this device's data. Replacing a side needs a second confirm.
function askChoice() {
  const dialog = el("sync-choice");
  return new Promise((resolve) => {
    const pick = (event) => {
      const choice = event.target.closest("[data-choice]")?.dataset.choice;
      if (!choice) return;
      const warning = {
        "use-account": "Your account's data will be used here, and this device's data won't be added to your account (it stays available in guest mode). This can't be undone.",
        "use-device": "This replaces all the WeekWise data in your account, on every device, with this device's data. This can't be undone.",
      }[choice];
      if (warning && !window.confirm(warning)) return;
      dialog.removeEventListener("click", pick);
      dialog.close();
      resolve(choice);
    };
    dialog.addEventListener("click", pick);
    dialog.showModal();
  });
}

// Profile -> Delete account. `confirmed` is the Google re-sign-in started from the click. Resolves
// "deleted", "cancelled" (nothing was deleted) or "partial" (stopped half-way; finished at next sign-in).
export async function deleteAccount({ removeFromDevice, confirmed, uid = activeUid }) {
  Promise.resolve(confirmed).catch(() => {}); // a cancelled popup is handled below, never unhandled
  if (!uid) {
    ctx.showToast("Sync hasn't started on this device yet. Try again when you're online.");
    return "cancelled";
  }
  try {
    await confirmed;
  } catch {
    ctx.showToast("Account not deleted: confirm with Google to delete it.");
    return "cancelled";
  }
  engine?.stop();
  engine = null;
  try {
    await (await cloudModule()).deleteAll(uid);
    await deleteCurrentUser();
  } catch (error) {
    console.warn("WeekWise: delete account stopped half-way.", error);
    endAccount();
    ctx.showToast("Couldn't finish deleting your account. Sign in again to finish.");
    return "partial";
  }
  endAccount();
  if (removeFromDevice) ctx.store.forget(accountDataKey(uid));
  return "deleted";
}

export function initSession(context, { stillSignedIn: check, onAccountDeleted }) {
  ctx = context;
  isStillSignedIn = check;
  onAccountGone = onAccountDeleted;
  el("sync-choice").addEventListener("cancel", (event) => event.preventDefault()); // a choice is needed
  window.addEventListener("online", () => { if (engine) engine.syncNow(); });
}
