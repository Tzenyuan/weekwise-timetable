// The only module that talks to Firestore. Loaded on demand (dynamic import), only while signed in,
// so guests never load it or send anything. Every function rejects with code "load-failed" when
// Firebase can't be loaded (offline start); callers treat that as offline.
import { loadFirebase } from "./auth.js";

const BATCH_LIMIT = 450; // Firestore allows 500 writes per batch
let loading = null;

function loadCloud() {
  if (!loading) {
    loading = Promise.all([loadFirebase(), import("../vendor/firebase/firebase-firestore.js")])
      .then(([{ app }, fs]) => ({ db: fs.getFirestore(app), fs }))
      .catch((error) => {
        loading = null;
        const failure = new Error("load-failed", { cause: error });
        failure.code = "load-failed";
        throw failure;
      });
  }
  return loading;
}

// Firestore snapshot -> { id, doc } with the server time as updatedAtMs (null while only local).
function plain(snapshot) {
  const doc = snapshot.data({ serverTimestamps: "none" }) ?? {};
  const updatedAtMs = typeof doc.updatedAt?.toMillis === "function" ? doc.updatedAt.toMillis() : null;
  delete doc.updatedAt;
  return { id: snapshot.id, doc: { ...doc, updatedAtMs } };
}

// Live changes to the person's items. onDocs(changedDocs, { fromCache }); fromCache true means the
// server can't be reached right now. Resolves to an unsubscribe function.
export async function listenItems(uid, onDocs, onError) {
  const { db, fs } = await loadCloud();
  return fs.onSnapshot(
    fs.collection(db, "users", uid, "items"),
    { includeMetadataChanges: true },
    (snapshot) => {
      const changes = snapshot.docChanges().filter((c) => c.type !== "removed").map((c) => plain(c.doc));
      onDocs(changes, { fromCache: snapshot.metadata.fromCache });
    },
    onError,
  );
}

// The account document. onUser({ deletedAt }) once the account was deleted (or its document is gone
// on the server); onUser({ deletedAt: null }) otherwise. Cache-only "missing" is not trusted.
export async function listenUser(uid, onUser) {
  const { db, fs } = await loadCloud();
  return fs.onSnapshot(fs.doc(db, "users", uid), (snapshot) => {
    if (snapshot.exists()) onUser({ deletedAt: snapshot.get("deletedAt") ? String(snapshot.get("deletedAt")) : null });
    else if (!snapshot.metadata.fromCache) onUser({ deletedAt: "missing" });
  }, () => {});
}

// Upload documents ({ id, doc } from sync.docFor). Resolves only when the server has accepted them.
export async function writeDocs(uid, docs) {
  const { db, fs } = await loadCloud();
  for (let start = 0; start < docs.length; start += BATCH_LIMIT) {
    const batch = fs.writeBatch(db);
    for (const { id, doc } of docs.slice(start, start + BATCH_LIMIT)) {
      batch.set(fs.doc(db, "users", uid, "items", id), { ...doc, updatedAt: fs.serverTimestamp() });
    }
    await batch.commit();
  }
}

// Everything in the account (first sign-in on a device). Creates the account document if missing.
export async function readAll(uid) {
  const { db, fs } = await loadCloud();
  const userRef = fs.doc(db, "users", uid);
  const user = await fs.getDocFromServer(userRef).catch(() => null);
  if (user === null) throw Object.assign(new Error("offline"), { code: "unavailable" });
  if (!user.exists()) await fs.setDoc(userRef, { dataVersion: 4, createdAt: fs.serverTimestamp() });
  const items = await fs.getDocsFromServer(fs.collection(db, "users", uid, "items"));
  return items.docs.map(plain);
}

// Delete account: mark it deleted first (other signed-in devices stop and sign out), then remove
// every item and the account document.
export async function deleteAll(uid) {
  const { db, fs } = await loadCloud();
  const userRef = fs.doc(db, "users", uid);
  await fs.setDoc(userRef, { deletedAt: new Date().toISOString() }, { merge: true });
  const items = await fs.getDocsFromServer(fs.collection(db, "users", uid, "items"));
  for (let start = 0; start < items.docs.length; start += BATCH_LIMIT) {
    const batch = fs.writeBatch(db);
    for (const snapshot of items.docs.slice(start, start + BATCH_LIMIT)) batch.delete(snapshot.ref);
    await batch.commit();
  }
  await fs.deleteDoc(userRef);
}
