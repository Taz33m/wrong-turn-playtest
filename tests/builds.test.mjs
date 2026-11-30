import assert from "node:assert/strict";
import test from "node:test";
import { pack, unpack } from "../src/capture/file.ts";
import {
  summarize,
  evidenceRows,
  cloudRecord,
} from "../src/capture/library.ts";

const video = new Blob(["clip"], { type: "video/mp4" });
const player = {
  at: 3,
  until: 4,
  visits: [1, 3],
  kind: "return",
  verdict: "stuck",
  note: "I missed the ledge.",
  screen: "gameplay",
  approved: true,
};
const review = {
  host: "private.example",
  duration: 7,
  run: {
    id: "run-1",
    game: "Relay",
    build: "r1",
    experience: "first",
    outcome: "stopped",
  },
  moments: [player],
};
test("player account, approval, model and contrary designer interpretation survive export", async () => {
  const source = {
    ...review,
    moments: [
      { ...player, designer: { verdict: "expected", note: "Designer only" } },
    ],
  };
  assert.deepEqual((await unpack(pack(source, video))).review, source);
  const rows = evidenceRows([{ review: source, id: "local-file", group: "A" }]);
  assert.deepEqual(rows.map(cloudRecord), [
    {
      ref: "E1",
      group: "A",
      seconds: 3,
      signal: "return",
      screen: "gameplay",
      player: "stuck",
      note: "I missed the ledge.",
    },
  ]);
});
test("legacy accounts, designer bookmarks and unapproved notes cannot enter synthesis", async () => {
  const { run, ...legacy } = review;
  const old = (await unpack(pack(legacy, video))).review;
  const current = {
    ...review,
    moments: [
      { ...player, approved: false },
      { ...player, addedBy: "designer" },
    ],
  };
  assert.deepEqual(
    evidenceRows(
      [old, current].map((r) => ({ review: r, id: "run", group: "A" })),
    ),
    [],
  );
  const counts = summarize(
    [old, current, { ...review, moments: [] }].map((review) => ({ review })),
  );
  assert.deepEqual(counts, {
    total: 3,
    checks: 0,
    unresolved: 0,
    reviewed: 1,
    stuck: 1,
    flagged: 2,
    finished: 0,
    reported: 2,
    seconds: 21,
  });
});
test("invalid run metadata or nested annotations fail before a file becomes evidence", async () => {
  for (const source of [
    { ...review, run: { ...review.run, experience: "yes" } },
    { ...review, moments: [{ ...player, screen: "gaze" }] },
    {
      ...review,
      moments: [{ ...player, designer: { verdict: "stuck", note: "" } }],
    },
  ]) {
    await assert.rejects(unpack(pack(source, video)));
  }
});
