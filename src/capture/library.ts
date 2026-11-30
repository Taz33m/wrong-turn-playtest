import type { Review } from "./file";
import type { Moment } from "./moments";

export type SavedRun = {
  id: string;
  game: string;
  build: string;
  review: Review;
  video: Blob;
};

let database: Promise<IDBDatabase> | undefined;
function openLibrary() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("wrong-turn-builds", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("runs", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    database = undefined;
    throw error;
  });
  return database;
}
export async function savedRuns(): Promise<SavedRun[]> {
  const db = await openLibrary();
  return new Promise((resolve, reject) => {
    const request = db.transaction("runs").objectStore("runs").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// Reimports keep the existing account and count a recording once, including old files.
export async function addRun(
  review: Review,
  video: Blob,
  game: string,
  build: string,
  refreshBundledExample = false,
) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await video.arrayBuffer(),
  );
  const id =
    (review.run?.sample ? "example:" : "recording:") +
    Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  const db = await openLibrary();
  return new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction("runs", "readwrite");
    const store = tx.objectStore("runs");
    let added = false;
    const existing = store.get(id);
    existing.onsuccess = () => {
      if (existing.result !== undefined) {
        if (refreshBundledExample && review.run?.sample) {
          const saved: SavedRun = existing.result;
          for (const published of review.moments.filter((m) => m.assessment)) {
            const original = saved.review.moments.find(
              (m) =>
                m.at === published.at &&
                m.kind === published.kind &&
                m.note === published.note,
            );
            if (!original) saved.review.moments.push(published);
            else if (!original.assessment)
              original.assessment = published.assessment;
          }
          store.put(saved);
        }
        return;
      }
      store.add({ id, game, build, review, video } satisfies SavedRun);
      added = true;
    };
    tx.oncomplete = () => resolve(added);
    tx.onabort = () => reject(tx.error);
  });
}
export async function removeRun(id: string) {
  const db = await openLibrary();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("runs", "readwrite");
    tx.objectStore("runs").delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export function summarize(runs: SavedRun[]) {
  const stuck = (r: SavedRun) =>
    !!r.review.run &&
    !r.review.run.sample &&
    r.review.moments.some(
      (m) => m.addedBy !== "designer" && m.verdict === "stuck",
    );
  return {
    total: runs.length,
    checks: runs.reduce(
      (n, r) =>
        n +
        r.review.moments.filter((m) => m.designer?.assessment ?? m.assessment)
          .length,
      0,
    ),
    unresolved: runs.reduce(
      (n, r) =>
        n +
        r.review.moments.filter(
          (m) => (m.designer?.assessment ?? m.assessment)?.reason,
        ).length,
      0,
    ),
    reviewed: runs.filter(
      (r) =>
        r.review.run &&
        !r.review.run.sample &&
        r.review.moments.some(
          (m) => m.addedBy !== "designer" && m.verdict !== "unreviewed",
        ),
    ).length,
    stuck: runs.filter(stuck).length,
    flagged: runs.filter((r) =>
      r.review.moments.some((m) => m.kind !== "manual"),
    ).length,
    finished: runs.filter(
      (r) => !r.review.run?.sample && r.review.run?.outcome === "finished",
    ).length,
    reported: runs.filter(
      (r) =>
        r.review.run &&
        !r.review.run.sample &&
        r.review.run.outcome !== "unreported",
    ).length,
    seconds: runs.reduce((s, r) => s + r.review.duration, 0),
  };
}

export type Evidence = ReturnType<typeof evidenceRows>[number];
export function evidenceRows(
  runs: { id: string; review: Review; group: string }[],
) {
  return runs
    .flatMap(({ id, review, group }) =>
      review.moments.flatMap((m: Moment, index) =>
        review.run && m.approved && m.addedBy !== "designer"
          ? [
              {
                id,
                index,
                ref: "",
                group,
                seconds: m.at,
                signal: m.kind,
                screen: m.screen ?? null,
                ...(m.assessment ? { assessment: m.assessment } : {}),
                ...(review.run.sample ? { scripted: true } : {}),
                player: m.verdict,
                note: m.note,
              },
            ]
          : [],
      ),
    )
    .slice(0, 40)
    .map((row, i) => ({ ...row, ref: "E" + (i + 1) }));
}
// Deliberately omit local file IDs, hosts, game links, frames and designer annotations.
export function cloudRecord({
  ref,
  group,
  seconds,
  signal,
  screen,
  assessment,
  scripted,
  player,
  note,
}: Evidence) {
  return {
    ref,
    group,
    seconds,
    signal,
    screen,
    player,
    note,
    ...(assessment ? { assessment } : {}),
    ...(scripted ? { scripted: true } : {}),
  };
}

export async function saveDesignerReview(
  id: string,
  original: Review,
  updated: Review,
) {
  const db = await openLibrary();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("runs", "readwrite");
    const store = tx.objectStore("runs"),
      request = store.get(id);
    let conflict = false;
    request.onsuccess = () => {
      const saved: SavedRun | undefined = request.result;
      if (!saved || JSON.stringify(saved.review) !== JSON.stringify(original)) {
        conflict = true;
        tx.abort();
        return;
      }
      store.put({ ...saved, review: updated });
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(
        conflict
          ? Error(
              "The saved run changed in another tab. Export your copy before reopening it.",
            )
          : tx.error,
      );
  });
}
