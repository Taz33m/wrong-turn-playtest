import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { unpack } from "../src/capture/file.ts";
import { scriptedQuote } from "../src/capture/assessment.ts";

const browser = await chromium.launch({ channel: "chrome" });
const base = process.env.QA_BASE || "http://127.0.0.1:4173";
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 920 },
  });
  await page.goto(base + "/capture/#case-1");
  const panel = page.locator("#case-1");
  await panel.getByRole("button", { name: /Show F1/ }).click();
  await page.waitForFunction(
    () =>
      Math.abs(document.querySelector("#example-video").currentTime - 26 / 24) <
      0.03,
  );
  await panel.getByRole("button", { name: "No account", exact: true }).click();
  await panel.getByRole("heading", { name: "Cause unresolved" }).waitFor();
  await panel
    .getByRole("button", { name: "Authored account", exact: true })
    .click();
  const compare = await panel
    .getByRole("link", { name: /Compare the two/ })
    .getAttribute("href");
  await panel.getByRole("button", { name: "Review this moment" }).click();
  await page.getByRole("radio", { name: "Neither fits" }).waitFor();
  assert.equal(await page.locator("#note").inputValue(), scriptedQuote);
  await page.getByRole("radio", { name: "Neither fits" }).check();
  const download = page.waitForEvent("download");
  await page.locator("#save").click();
  const bytes = await readFile(await (await download).path());
  const { review } = await unpack(new Blob([bytes]));
  const crossing = review.moments.find((m) => m.note === scriptedQuote);
  assert.equal(crossing.assessment.hypotheses[0].frame, "F1");
  assert.equal(crossing.designer.choice, "neither");
  assert.equal(crossing.approved, true);
  const imported = await browser.newPage();
  await imported.goto(base + "/capture/");
  await imported.locator("#import").setInputFiles({
    name: "case.wtr",
    mimeType: "application/octet-stream",
    buffer: bytes,
  });
  await imported
    .locator("#moments button")
    .filter({ hasText: "Marked during review" })
    .click();
  assert.equal(
    await imported.getByRole("radio", { name: "Neither fits" }).isChecked(),
    true,
  );
  assert.equal(await imported.locator("#note").getAttribute("readonly"), "");
  assert.equal(
    await imported.locator("#check-count").innerText(),
    "2 of 2 checked · 1 unresolved",
  );
  await imported.goto(base + compare);
  await imported
    .getByText("Same scripted controls.", { exact: false })
    .waitFor();
  assert.equal(await imported.locator(".cohort li").count(), 2);
  console.log(
    "Cited frame seek, distinct abstention, designer disagreement across export/import, and two-script comparison passed.",
  );
} finally {
  await browser.close();
}
