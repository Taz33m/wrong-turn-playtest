import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const base = process.env.QA_BASE || "http://127.0.0.1:4173";
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
try {
  for (const width of [1440, 768, 390, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: 860 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/capture/");
    await page.locator("#example-video").waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const hasOverflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(await hasOverflow(), false, "landing width " + width);
    if (width === 768) {
      await page.close();
      continue;
    }
    await page
      .getByRole("button", { name: "Play example replay", exact: true })
      .click();
    await page.waitForFunction(() => {
      const v = document.querySelector("#example-video");
      return !v.paused && v.currentTime > 0.2;
    });
    await page
      .getByRole("button", { name: "Pause replay", exact: true })
      .click();
    await page.getByRole("button", { name: /The missed crossing/ }).click();
    await page.waitForFunction(
      () =>
        Math.abs(
          document.querySelector("#example-video").currentTime - 44 / 24,
        ) < 0.05,
    );
    await page.getByRole("button", { name: "Expand replay" }).click();
    await page
      .getByRole("dialog", { name: "Expanded example replay" })
      .waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("dialog").count(), 0);
    if (width === 1440) {
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await page.context().setOffline(true);
      await page.reload();
    }
    await page.locator("#sample-review").click();
    await page.locator("#comparison-pair button").first().waitFor();
    assert.equal(await page.locator("#comparison-pair canvas").count(), 2);
    await page.locator("#comparison-pair button").last().click();
    assert.ok(
      await page
        .locator("#replay")
        .evaluate((v) => v.paused && v.currentTime > 0),
    );
    assert.equal(await hasOverflow(), false, "review width " + width);
    await page.locator("#review-ruler button").first().click();
    await page.waitForFunction(() => !document.querySelector("#replay").paused);
    await page.locator("#another").click();
    assert.equal(await page.locator("#game-url").isVisible(), true);
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Responsive capture and review, sample play/pause, frame seek, keyboard expansion, offline full review, paired frames and timestamp navigation passed.",
  );
} finally {
  await browser.close();
}
