import assert from "node:assert/strict";
import test from "node:test";
import { findMoments, gameUrl } from "../src/capture/moments.ts";
import { pack, unpack } from "../src/capture/file.ts";
const frame = (at, level) => ({
  at,
  pixels: new Uint8ClampedArray([level, level, level, 255]),
});
test("repeated visual returns, sustained stillness after play and static opening screen", () => {
  const flat = Array.from({ length: 20 }, (_, i) => frame(i, 40));
  assert.deepEqual(findMoments(flat, 20), []);
  const repeat = Array.from({ length: 22 }, (_, i) =>
    frame(i, Math.floor(i / 4) % 2 ? 190 : 30),
  );
  const found = findMoments(repeat, 22).find((m) => m.kind === "return");
  assert.ok(found.visits.length >= 3);
  const rest = Array.from({ length: 21 }, (_, i) =>
    frame(i, Math.min(120, i * 30)),
  );
  assert.ok(
    findMoments(rest, 21).some((m) => m.kind === "still" && m.at === 4),
  );
});
test("a single scene transition is insufficient for a repeated visit", () => {
  assert.deepEqual(
    findMoments([frame(0, 1), frame(1, 210), frame(2, 210), frame(3, 1)], 4),
    [],
  );
});
test("game links accept ordinary web origins and keep script schemes and credentials out", () => {
  assert.equal(gameUrl("game.example/path").href, "https://game.example/path");
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,test",
    "https://user:password@localhost/",
  ])
    assert.throws(() => gameUrl(url));
});
test("portable playtest file preserves timestamps, notes and media; malformed files fail", async () => {
  const review = {
    host: "game.example",
    duration: 8,
    moments: [
      {
        at: 4,
        until: 4,
        kind: "manual",
        visits: [],
        note: "Which exit?",
        verdict: "stuck",
      },
    ],
  };
  const video = new Blob(["bytes"], { type: "video/webm;codecs=vp8" });
  const restored = await unpack(pack(review, video));
  assert.deepEqual(restored.review, review);
  assert.equal(await restored.video.text(), "bytes");
  await assert.rejects(unpack(new Blob(["1234"])));
  await assert.rejects(
    unpack(
      pack({ ...review, moments: [{ ...review.moments[0], at: 700 }] }, video),
    ),
  );
});

test("a single clear return with a substantial excursion still gets a review timestamp", () => {
  const rows = Array.from({ length: 9 }, (_, i) =>
    frame(i, i >= 3 && i < 6 ? 180 : 35),
  );
  assert.deepEqual(
    findMoments(rows, 9).find((m) => m.kind === "return").visits,
    [0, 6],
  );
});
