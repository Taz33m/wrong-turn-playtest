import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { pack, unpack } from "../src/capture/file.ts";
const base = process.env.QA_BASE || "http://127.0.0.1:4173";
const browser = await chromium.launch({ channel: "chrome" });
async function saved(page) {
  const download = page.waitForEvent("download");
  await page.locator("#save").click();
  return readFile(await (await download).path());
}
const errors = [];
try {
  const author = await browser.newPage();
  author.on("pageerror", (e) => errors.push(e.message));
  await author.goto(base + "/capture/");
  await author
    .locator("#import")
    .setInputFiles("public/examples/night-relay.mp4");
  await author.locator("#verdict").waitFor();
  await author.locator("#review-game").fill("Crossing");
  await author.locator("#review-build").fill("R1");
  await author.locator("#experience").selectOption("first");
  await author.locator("#outcome").selectOption("stopped");
  await author.locator("#verdict").selectOption("stuck");
  await author.locator("#note").fill("I missed the ledge.");
  await author.locator("#approval").check();
  await author.locator("#note").fill("I missed the first ledge.");
  assert.equal(await author.locator("#approval").isChecked(), false);
  await author.locator("#approval").check();
  const player = await saved(author);
  const second = await browser.newPage();
  await second.goto(base + "/capture/");
  await second.locator("#import").setInputFiles("public/examples/walkway.mp4");
  await second.waitForFunction(() => !document.querySelector("#save").disabled);
  await second.locator("#review-game").fill("Crossing");
  await second.locator("#review-build").fill("R2");
  const r2 = await saved(second);
  const ctx = await browser.newContext();
  const desk = await ctx.newPage();
  desk.on("pageerror", (e) => errors.push(e.message));
  await desk.goto(base + "/capture/?view=builds");
  const file = (name, buffer) => ({
    name,
    mimeType: "application/octet-stream",
    buffer,
  });
  const add = desk.getByLabel("Add playtest files");
  await add.setInputFiles([
    file("one.wtr", player),
    file("two.wtr", r2),
    file("duplicate.wtr", player),
  ]);
  await desk.getByText("2 added · 1 already saved").waitFor();
  const a = desk.locator(".cohort-0"),
    b = desk.locator(".cohort-1");
  assert.equal(await a.locator(".cohort-total strong").innerText(), "1");
  assert.equal(await b.locator(".cohort-total strong").innerText(), "—");
  await desk.getByLabel("First-time runs only").check();
  assert.equal(await b.locator("li").count(), 0);
  await desk.getByLabel("First-time runs only").uncheck();
  await a.getByRole("button", { name: /Run 1/ }).click();
  await desk.locator("#designer-fields").waitFor();
  assert.equal(await desk.locator("#note").getAttribute("readonly"), "");
  assert.equal(await desk.locator("#verdict").isDisabled(), true);
  await desk.locator("#designer-verdict").selectOption("expected");
  await desk.locator("#designer-note").fill("Intentional retry.");
  const revised = await unpack(new Blob([await saved(desk)]));
  const m = revised.review.moments[0];
  assert.equal(m.note, "I missed the first ledge.");
  assert.equal(m.verdict, "stuck");
  assert.equal(m.designer.note, "Intentional retry.");
  await desk.locator("#add-run").click();
  await desk.locator("#compare").waitFor();
  await desk.reload();
  await a.getByRole("button", { name: /Run 1/ }).click();
  await desk.locator("#designer-fields").waitFor();
  assert.equal(
    await desk.locator("#designer-note").inputValue(),
    "Intentional retry.",
  );
  await desk.locator("#add-run").click();
  await desk.locator("#compare").waitFor();
  await desk.getByRole("button", { name: "Compare two example runs" }).click();
  await desk.getByText("Same scripted controls.", { exact: false }).waitFor();
  assert.equal(await desk.locator(".cohort li").count(), 2);
  await desk.locator("summary").filter({ hasText: "Preview" }).last().click();
  assert.ok(
    (await desk.locator("#compare details[open]").innerText()).includes(
      '"scripted":true',
    ),
  );
  const legacy = {
    host: "old.example",
    duration: 9,
    moments: [
      {
        at: 2,
        until: 2,
        visits: [],
        kind: "manual",
        verdict: "stuck",
        note: "Unknown author.",
      },
    ],
  };
  const otherVideo = new Blob(
    [await readFile("public/examples/night-relay.mp4"), new Uint8Array([0])],
    { type: "video/mp4" },
  );
  const old = Buffer.from(await pack(legacy, otherVideo).arrayBuffer());
  await add.setInputFiles(file("old.wtr", old));
  await desk.locator(".legacy-form").getByLabel("Game").fill("Archive");
  await desk.locator(".legacy-form").getByLabel("Build").fill("Older");
  await desk.getByRole("button", { name: "Add labeled recording" }).click();
  await desk.getByText("Older recording added.", { exact: false }).waitFor();
  assert.equal(await a.locator(".cohort-total strong").innerText(), "—");
  assert.deepEqual(errors, []);
  console.log(
    "Player consent and immutable handoff, two-build import, duplicate protection, persistence, designer correction, playable scripted comparison and legacy import passed.",
  );
} finally {
  await browser.close();
}
