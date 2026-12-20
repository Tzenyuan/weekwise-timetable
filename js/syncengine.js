// Connects the store's account copy to the cloud while signed in: uploads changed items a moment
// after each edit, merges live changes from other devices, and reports a status for the header.
// The cloud (js/cloud.js, or a fake in tests) and timers are passed in, so this has no Firebase or DOM.
import { mergeRemote, docFor } from "./sync.js";
import { changeTime, SYNC_TYPES } from "./store.js";

export function startSync({
  store,
  uid,
  cloud,
  onStatus = () => {},
  onAccountDeleted = () => {},
  now = () => new Date(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  debounceMs = 2000,
}) {
  let stopped = false;
  let timer = null;
  let inFlight = null; // the running upload's promise
  let offline = false;
  let listening = false;
  let lastSynced = null;
  let lastStatus = null;
  const unsubscribers = [];

  const pendingKeys = () => store.get().pendingSync;
  function report() {
    if (stopped) return;
    const status = offline ? "offline" : inFlight || pendingKeys().length > 0 ? "syncing" : "synced";
    if (status === "synced") lastSynced = now().getTime();
    if (status !== lastStatus) {
      lastStatus = status;
      onStatus(status);
    }
  }

  function schedule() {
    if (stopped) return;
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => { timer = null; upload(); }, debounceMs);
  }

  async function upload() {
    if (stopped) return;
    if (inFlight) { await inFlight; return upload(); }
    const data = store.get();
    if (data.pendingSync.length === 0) { report(); return; }
    const entries = data.pendingSync.map((key) => ({ key, updatedAt: changeTime(data, key) }));
    // Courses, then classes, then one-week changes: a large upload is split, and the other device
    // should never see a change before the class it belongs to.
    const order = (key) => SYNC_TYPES.indexOf(key.split("/")[0]);
    const docs = [...data.pendingSync].sort((a, b) => order(a) - order(b)).map((key) => docFor(data, key)).filter(Boolean);
    inFlight = (async () => {
      try {
        const result = docs.length > 0 ? await cloud.writeDocs(uid, docs) : null;
        if (stopped) return;
        offline = false;
        const superseded = result?.superseded ?? [];
        const lost = new Set(superseded.map(({ id }) => id));
        store.confirmSynced(entries.filter(({ key }) => !lost.has(key.replace("/", "_"))));
        // The cloud already had a newer copy of these (edited or deleted later elsewhere): take it.
        if (superseded.length > 0) receive(superseded);
      } catch (error) {
        offline = true;
        console.warn("WeekWise: upload failed; changes stay on this device and sync later.", error);
      }
    })();
    report();
    await inFlight;
    inFlight = null;
    if (stopped) return;
    if (!offline && pendingKeys().length > 0) schedule(); // edited again during the upload
    report();
  }

  function receive(docs, { fromCache } = {}) {
    if (stopped) return;
    if (docs.length > 0) {
      const before = store.get();
      const merged = mergeRemote(before, docs, { nowIso: now().toISOString() });
      if (JSON.stringify(merged) !== JSON.stringify(before)) store.applyRemote((draft) => { Object.assign(draft, merged); });
    }
    // Firestore holds writes while offline instead of failing them; the listener says when it lost the server.
    if (fromCache === true) offline = true;
    else if (fromCache === false) offline = false;
    report();
  }

  async function listen() {
    if (stopped || listening) return;
    listening = true;
    try {
      const offItems = await cloud.listenItems(uid, receive, (error) => {
        console.warn("WeekWise: live sync stopped; will retry.", error);
        listening = false;
        offline = true;
        report();
      });
      if (stopped) { offItems(); return; }
      unsubscribers.push(offItems);
      const offUser = await cloud.listenUser(uid, (user) => {
        if (stopped || !user?.deletedAt) return;
        stop();
        store.applyRemote((draft) => { draft.pendingSync = []; }); // nothing may go back up
        onAccountDeleted();
      });
      if (stopped) { offUser(); return; }
      unsubscribers.push(offUser);
    } catch (error) {
      listening = false;
      offline = true;
      console.warn("WeekWise: could not reach the cloud; working from this device.", error);
      report();
    }
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    if (timer !== null) clearTimer(timer);
    timer = null;
    for (const off of unsubscribers.splice(0)) {
      try { off(); } catch { /* already closed */ }
    }
  }

  unsubscribers.push(store.subscribe((data, meta) => {
    if (meta.source === "switch") return;
    if (meta.source === "local" || data.pendingSync.length > 0) schedule();
    report();
  }));
  listen();
  if (pendingKeys().length > 0) schedule();
  report();

  return {
    // Send anything waiting now and reconnect the live listener if it had stopped.
    async syncNow() {
      if (stopped) return;
      if (timer !== null) { clearTimer(timer); timer = null; }
      await listen();
      offline = false;
      await upload();
      report();
    },
    stop,
    lastSyncedAt: () => lastSynced,
  };
}
