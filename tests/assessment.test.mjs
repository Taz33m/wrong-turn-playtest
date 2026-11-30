import assert from "node:assert/strict";
import test from "node:test";
import {
  assessResponse,
  frameTimes,
  readAssessment,
  scriptedQuote,
} from "../src/capture/assessment.ts";
import { pack, unpack } from "../src/capture/file.ts";
import {
  evidenceRows,
  cloudRecord,
  summarize,
} from "../src/capture/library.ts";
const note = "I followed the arrow but could not tell where to land.";
const h = {
  mechanism: "ambiguous-route",
  relation: "supports",
  frame: "F1",
  observed: "A right arrow is printed above the gap.",
  invitation: "follow-route",
  quote: "I followed the arrow",
  change: "mark-landing",
  metric: "reported-stuck",
};
const second = {
  ...h,
  mechanism: "unlabelled-affordance",
  relation: "contradicts",
  frame: "F2",
  observed: "A platform is outlined beyond the gap.",
  invitation: "look-for-action",
  quote: "could not tell where to land",
  change: "label-action",
};
const assess = (inputs) =>
  assessResponse({ hypotheses: inputs }, note, "ON_DEVICE");
test("0–2 grounded hypotheses retain exact quotes, frame references and competing readings", () => {
  assert.equal(assess([]).reason, "insufficient-evidence");
  assert.equal(
    assessResponse({ hypotheses: [h] }, "", "ON_DEVICE").reason,
    "no-account",
  );
  assert.deepEqual(assess([h, second]).hypotheses, [h, second]);
  assert.equal(assess([h, h]).hypotheses.length, 1);
  assert.equal(assess([h, second, h]).reason, "invalid-evidence");
  for (const patch of [
    { frame: "F4" },
    { quote: "I gave up" },
    { change: "jump backwards" },
    { change: "label-code-purpose" },
    { observed: "Player looked at the screen" },
    { invitation: "invented" },
    { invitation: "enter-number" },
  ])
    assert.equal(assess([{ ...h, ...patch }]).reason, "invalid-evidence");
  assert.deepEqual(
    frameTimes(0.1, 9, "manual").map((n) => n.toFixed(2)),
    ["0.00", "0.10", "0.52"],
  );
  assert.deepEqual(frameTimes(8, 9, "return"), [6.5, 8, 8.92]);
});
test("designer rejection and recheck travel separately from the player's cloud-approved evidence", async () => {
  const assessment = assess([h, second]),
    recheck = assess([]);
  const moment = {
    kind: "manual",
    at: 2,
    until: 2,
    visits: [],
    verdict: "stuck",
    note,
    approved: true,
    assessment,
    designer: {
      choice: "neither",
      verdict: "open",
      note: "Keep the cue.",
      assessment,
    },
  };
  const run = {
    id: "r1",
    game: "Example",
    build: "One",
    outcome: "unreported",
    experience: "first",
  };
  const review = { host: "site", duration: 8, moments: [moment], run };
  assert.deepEqual(
    (await unpack(pack(review, new Blob(["video"], { type: "video/mp4" }))))
      .review,
    review,
  );
  const edited = {
    ...moment,
    designer: { ...moment.designer, choice: undefined, assessment: recheck },
  };
  const other = { ...review, moments: [edited] };
  const publicRow = cloudRecord(
    evidenceRows([{ review: other, group: "A", id: "local" }])[0],
  );
  assert.deepEqual(publicRow.assessment, assessment);
  assert.equal(JSON.stringify(publicRow).includes("Keep the cue"), false);
  assert.equal(summarize([{ review: other }]).unresolved, 1);
  assert.throws(() =>
    readAssessment({ ...assessment, reason: "no-account" }, note),
  );
  assert.throws(() => readAssessment(assessment, scriptedQuote));
  const bad = {
    ...review,
    moments: [
      { ...moment, designer: { ...moment.designer, choice: "reads-as-code" } },
    ],
  };
  await assert.rejects(
    unpack(pack(bad, new Blob(["video"], { type: "video/mp4" }))),
  );
  const scripted = { ...review, run: { ...run, sample: true } };
  assert.equal(summarize([{ review: scripted }]).reviewed, 0);
});

test("the wrong direction and an absent number cannot support a finding", () => {
  const quote = "The RELAY sign pointed left.";
  const visible = { ...h, quote, observed: "RELAY ->" };
  const check = (hypothesis) =>
    assessResponse({ hypotheses: [hypothesis] }, quote, "ON_DEVICE");
  assert.equal(check(visible).reason, "invalid-evidence");
  for (const observed of ["RELAY", "RELAY" + String.fromCharCode(15)])
    assert.equal(check({ ...visible, observed }).reason, "invalid-evidence");
  assert.equal(
    check({ ...visible, relation: "contradicts" }).hypotheses.length,
    1,
  );
  assert.equal(
    check({
      ...visible,
      mechanism: "reads-as-code",
      change: "label-code-purpose",
      invitation: "enter-number",
    }).reason,
    "invalid-evidence",
  );
});
