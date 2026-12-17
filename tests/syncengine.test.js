import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../js/store.js";
import { startSync } from "../js/syncengine.js";

const USER_KEY = "weekwise-data-v2-user-u1";
const flush = () => new Promise((resolve) => setImmediate(resolve));

function fakeStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}
function clock(iso) {
  let ms = Date.parse(iso);
  const now = () => new Date(ms);
  now.tick = (seconds) => { ms += seconds * 1000; };
  return now;
}
function manualTimers() {
  const pending = new Map();
  let n = 0;
  return {
    setTimer: (fn) => { pending.set(++n, fn); return n; },
    clearTimer: (id) => pending.delete(id),
    async fire() {
      const fns = [...pending.values()];
      pending.clear();
      for (const fn of fns) fn();
      await flush();
    },
    get count() { return pending.size; },
  };
}
// In-memory stand-in for js/cloud.js: writes echo back through the listener with a server time.
function fakeCloud(now) {
  const cloud = {
    docs: new Map(),
    writes: [],
    failWrites: false,
    failListen: false,
    itemListener: null,
    userListener: null,
    async listenItems(uid, onDocs) {
      if (cloud.failListen) throw Object.assign(new Error("load-failed"), { code: "load-failed" });
      cloud.itemListener = onDocs;
      onDocs([...cloud.docs].map(([id, doc]) => ({ id, doc })), { fromCache: false });
      return () => { cloud.itemListener = null; };
    },
    async listenUser(uid, onUser) {
      cloud.userListener = onUser;
      return () => { cloud.userListener = null; };
    },
    async writeDocs(uid, docs) {
      if (cloud.failWrites) throw Object.assign(new Error("unavailable"), { code: "unavailable" });
      cloud.writes.push(docs);
      const echoed = docs.map(({ id, doc }) => ({ id, doc: { ...doc, updatedAtMs: now().getTime() } }));
      for (const { id, doc } of echoed) cloud.docs.set(id, doc);
      cloud.itemListener?.(echoed, { fromCache: false });
    },
    push(id, doc) { // a change made on another device
      const full = { ...doc, updatedAtMs: now().getTime() };
      cloud.docs.set(id, full);
      cloud.itemListener?.([{ id, doc: full }], { fromCache: false });
    },
  };
  return cloud;
}
async function setup() {
  const now = clock("2026-12-17T10:00:00.000Z");
  const store = createStore({ storage: fakeStorage(), now, key: USER_KEY, trackPending: true });
  const cloud = fakeCloud(now);
  const timers = manualTimers();
  const statuses = [];
  let deleted = 0;
  const engine = startSync({
    store, uid: "u1", cloud, now,
    onStatus: (s) => statuses.push(s),
    onAccountDeleted: () => { deleted++; },
    setTimer: timers.setTimer, clearTimer: timers.clearTimer,
  });
  await flush();
  return { now, store, cloud, timers, statuses, engine, deleted: () => deleted };
}

test("local edit uploads after the debounce and clears pending", async () => {
  const { store, cloud, timers, statuses, engine } = await setup();
  store.update((d) => { d.todos.push({ id: "t1", title: "HW" }); });
  assert.equal(cloud.writes.length, 0);
  assert.equal(statuses.at(-1), "syncing");
  await timers.fire();
  assert.equal(cloud.writes.length, 1);
  assert.equal(cloud.writes[0][0].id, "todos_t1");
  assert.equal(cloud.writes[0][0].doc.title, "HW");
  assert.deepEqual(store.get().pendingSync, []);
  assert.equal(statuses.at(-1), "synced");
  assert.ok(engine.lastSyncedAt() !== null);
});

test("several quick edits go up as one batch", async () => {
  const { store, cloud, timers } = await setup();
  store.update((d) => { d.todos.push({ id: "t1", title: "A" }); });
  store.update((d) => { d.todos.push({ id: "t2", title: "B" }); });
  await timers.fire();
  assert.equal(cloud.writes.length, 1);
  assert.deepEqual(cloud.writes[0].map((w) => w.id).sort(), ["todos_t1", "todos_t2"]);
});

test("a delete uploads a tombstone", async () => {
  const { store, cloud, timers, now } = await setup();
  store.update((d) => { d.todos.push({ id: "t1", title: "A" }); });
  await timers.fire();
  now.tick(5);
  store.update((d) => { d.todos = []; });
  await timers.fire();
  assert.deepEqual(cloud.docs.get("todos_t1").deletedAt, "2026-12-17T10:00:05.000Z");
  assert.deepEqual(store.get().pendingSync, []);
});

test("failed upload reports offline and keeps the key pending; syncNow retries", async () => {
  const { store, cloud, timers, statuses, engine } = await setup();
  cloud.failWrites = true;
  store.update((d) => { d.todos.push({ id: "t1", title: "HW" }); });
  await timers.fire();
  assert.equal(statuses.at(-1), "offline");
  assert.deepEqual(store.get().pendingSync, ["todos/t1"]);
  cloud.failWrites = false;
  await engine.syncNow();
  assert.deepEqual(store.get().pendingSync, []);
  assert.equal(statuses.at(-1), "synced");
});

test("remote doc from the listener appears in the store with source cloud", async () => {
  const { store, cloud } = await setup();
  const sources = [];
  store.subscribe((d, meta) => sources.push(meta.source));
  cloud.push("notes_n9", { id: "n9", title: "From phone", content: "", editedAt: "2026-12-17T09:59:00.000Z" });
  assert.equal(store.get().notes[0].title, "From phone");
  assert.deepEqual(sources, ["cloud"]);
  assert.deepEqual(store.get().pendingSync, []);
});

test("pending local edit beats incoming remote", async () => {
  const { store, cloud, timers, now } = await setup();
  store.update((d) => { d.notes.push({ id: "n1", title: "Mine", content: "" }); });
  now.tick(1);
  cloud.push("notes_n1", { id: "n1", title: "Theirs", content: "", editedAt: "2026-12-17T10:00:01.000Z" });
  assert.equal(store.get().notes[0].title, "Mine");
  await timers.fire();
  assert.equal(cloud.docs.get("notes_n1").title, "Mine");
});

test("same-name course from another device is folded and the fold uploads", async () => {
  const { store, cloud, timers } = await setup();
  store.update((d) => {
    d.courses.push({ id: "c1", name: "Maths", createdAt: "2026-12-01T00:00:00.000Z" });
    d.classes.push({ id: "k1", courseId: "c1", day: 1, start: "09:00", end: "10:00" });
  });
  await timers.fire();
  cloud.push("courses_c2", { id: "c2", name: "maths", createdAt: "2026-12-05T00:00:00.000Z", editedAt: "2026-12-17T09:00:00.000Z" });
  assert.deepEqual(store.get().courses.map((c) => c.id), ["c1"]);
  await timers.fire();
  assert.ok(cloud.docs.get("courses_c2").deletedAt);
});

test("account deleted elsewhere stops sync and calls onAccountDeleted", async () => {
  const { store, cloud, timers, deleted } = await setup();
  store.update((d) => { d.todos.push({ id: "t1", title: "HW" }); });
  cloud.userListener({ deletedAt: "2026-12-17T10:00:00.000Z" });
  await flush();
  assert.equal(deleted(), 1);
  assert.deepEqual(store.get().pendingSync, []);
  assert.equal(cloud.itemListener, null);
  await timers.fire();
  assert.equal(cloud.writes.length, 0);
});

test("stop ends uploads and listening", async () => {
  const { store, cloud, timers, engine } = await setup();
  engine.stop();
  store.update((d) => { d.todos.push({ id: "t1", title: "HW" }); });
  await timers.fire();
  assert.equal(cloud.writes.length, 0);
  assert.equal(cloud.itemListener, null);
});

test("cloud load failure reports offline", async () => {
  const now = clock("2026-12-17T10:00:00.000Z");
  const store = createStore({ storage: fakeStorage(), now, key: USER_KEY, trackPending: true });
  const cloud = fakeCloud(now);
  cloud.failListen = true;
  cloud.listenUser = async () => { throw new Error("load-failed"); };
  const statuses = [];
  startSync({ store, uid: "u1", cloud, now, onStatus: (s) => statuses.push(s), onAccountDeleted() {}, setTimer: () => 0, clearTimer() {} });
  await flush();
  assert.equal(statuses.at(-1), "offline");
});

test("the listener reporting cached-only data shows offline, and server data shows synced again", async () => {
  const { cloud, statuses } = await setup();
  cloud.itemListener([], { fromCache: true });
  assert.equal(statuses.at(-1), "offline");
  cloud.itemListener([], { fromCache: false });
  assert.equal(statuses.at(-1), "synced");
});
