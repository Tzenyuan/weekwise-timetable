// Profile page and the header account button. Rendering and input only; the numbers come from
// selectors.js and the account rules from account.js. All user text goes in through textContent.
import { profileStats } from "./selectors.js";
import { ACCOUNT_KEY, parseAccount, googleAccount, avatarFor, lastSyncedLabel } from "./account.js";
import { signInWithGoogle, signOutGoogle, preloadAuth, reauthenticate } from "./auth.js";
import { isSyncing, lastSyncedAt, syncNow, deleteAccount } from "./session.js";
import { signInErrorMessage } from "./autherrors.js";

let ctx = null;
let onSignedOut = () => {};
let onSignedIn = () => {};
const el = id => document.getElementById(id);

const currentAccount = () => parseAccount(ctx.readPreference(ACCOUNT_KEY));

function fillAvatar(node, account) {
  const { photo, initial } = avatarFor(account);
  node.replaceChildren();
  if (photo) {
    const img = document.createElement("img");
    img.src = photo;
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    // A photo that fails to load falls back to the initial.
    img.addEventListener("error", () => { node.replaceChildren(); node.textContent = initial; });
    node.append(img);
  } else {
    node.textContent = initial;
  }
}

function hoursAndMinutes(total) {
  const h = Math.floor(total / 60), m = total % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

function examLabel(next) {
  if (!next) return "No exams coming up";
  const when = next.daysAway === 0 ? "today" : next.daysAway === 1 ? "tomorrow" : `in ${next.daysAway} days`;
  return `${next.name || "Exam"} — ${when}`;
}

export function renderAccountButton() {
  const button = el("account-button");
  const account = currentAccount();
  if (account?.mode === "google") {
    button.classList.remove("is-guest");
    button.setAttribute("aria-label", "Your profile");
    fillAvatar(button, account);
  } else {
    button.classList.add("is-guest");
    button.setAttribute("aria-label", "Sign in or view your profile");
    // Text on wide screens; a person icon on phones, where the header has no room (aria-label carries the meaning).
    const label = document.createElement("span");
    label.className = "account-label";
    label.textContent = "Sign in";
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("class", "account-icon");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>';
    button.replaceChildren(label, icon);
  }
}

export function showProfile() {
  const account = currentAccount();
  const signedIn = account?.mode === "google";
  fillAvatar(el("profile-avatar"), signedIn ? account : { mode: "guest" });
  el("profile-name").textContent = signedIn ? (account.name || account.email || "Google account") : "Guest";
  el("profile-email").textContent = signedIn ? account.email : "";
  el("profile-email").hidden = !signedIn || !account.email;
  el("profile-mode").textContent = signedIn ? "Signed in with Google" : "Guest — your data stays on this device";
  el("profile-sign-in").hidden = signedIn;
  if (!signedIn) preloadAuth();
  el("profile-sign-out").hidden = !signedIn;
  el("profile-delete-account").hidden = !signedIn;
  showSyncLine();

  const s = profileStats(ctx.store.get(), new Date());
  const rows = [
    ["Courses", String(s.courses)],
    ["Classes per week", String(s.classesPerWeek)],
    ["To-dos done", String(s.todosDone)],
    ["To-dos open", String(s.todosOpen)],
    ["Notes", String(s.notes)],
    ["Focus this week", hoursAndMinutes(s.focusWeekMinutes)],
    ["Focus in total", hoursAndMinutes(s.focusTotalMinutes)],
    ["Next exam", examLabel(s.nextExam)]
  ];
  el("profile-stats").replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement("div");
    row.className = "profile-stat";
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    row.append(dt, dd);
    return row;
  }));
}

const profileVisible = () => !el("profile-page").hidden;

function showSyncLine() {
  const syncing = currentAccount()?.mode === "google" && isSyncing();
  el("profile-last-synced").hidden = !syncing;
  el("profile-sync-now").hidden = !syncing;
  if (syncing) el("profile-last-synced").textContent = lastSyncedLabel(lastSyncedAt(), Date.now());
}

export function init(context, { onSignedOut: signedOut, onSignedIn: signedIn } = {}) {
  ctx = context;
  if (signedOut) onSignedOut = signedOut;
  if (signedIn) onSignedIn = signedIn;
  el("account-button").addEventListener("click", () => ctx.navigate("#profile"));

  el("profile-sign-in").addEventListener("click", async () => {
    const button = el("profile-sign-in");
    button.disabled = true;
    try {
      const user = await signInWithGoogle();
      ctx.savePreference(ACCOUNT_KEY, googleAccount(user));
      renderAccountButton();
      showProfile();
      onSignedIn(); // starts sync (first sign-in choice if needed)
    } catch (error) {
      ctx.showToast(signInErrorMessage(error?.code));
    } finally {
      button.disabled = false;
    }
  });

  el("profile-sign-out").addEventListener("click", async () => {
    if (!window.confirm("Sign out of WeekWise? Your data stays on this device.")) return;
    await signOutGoogle();
    ctx.removePreference(ACCOUNT_KEY);
    renderAccountButton();
    onSignedOut();
  });

  el("profile-sync-now").addEventListener("click", async () => {
    const button = el("profile-sync-now");
    button.disabled = true;
    try { await syncNow(); } finally { button.disabled = false; showSyncLine(); }
  });

  const dialog = el("delete-account-dialog");
  el("profile-delete-account").addEventListener("click", () => {
    el("delete-account-local").checked = false;
    dialog.returnValue = "";
    dialog.showModal();
  });
  dialog.querySelector('button[value="delete"]').addEventListener("click", async event => {
    event.preventDefault();
    const removeFromDevice = el("delete-account-local").checked;
    dialog.close();
    // Confirm with Google first, right in the click, so the popup isn't blocked; nothing is deleted before.
    const confirmed = reauthenticate();
    const button = el("profile-delete-account");
    button.disabled = true;
    try {
      const outcome = await deleteAccount({ removeFromDevice, confirmed });
      if (outcome === "cancelled") return;
      await signOutGoogle();
      ctx.removePreference(ACCOUNT_KEY);
      renderAccountButton();
      if (outcome === "deleted") ctx.showToast("Your account was deleted.");
      onSignedOut();
    } finally {
      button.disabled = false;
    }
  });

  ctx.store.subscribe(() => { if (profileVisible()) showProfile(); });
  setInterval(() => { if (profileVisible()) showSyncLine(); }, 30000);
  document.addEventListener("weekwise-sync-status", () => { if (profileVisible()) showSyncLine(); });
  renderAccountButton();
}
