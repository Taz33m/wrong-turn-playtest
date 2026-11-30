import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chromium } from "@playwright/test";

const base = process.env.QA_BASE || "http://127.0.0.1:4173";
const publicGame = process.env.QA_FLOPPY_BIRD === "1";
const title = publicGame ? "Floppy Bird" : "Gate Practice";
const server = createServer((_req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/html",
    "X-Frame-Options": "DENY",
  });
  res.end(
    `<!doctype html><title>Gate Practice</title><style>body{margin:0;font:900 8vw system-ui;color:white;background:#204b87}main{padding:18vh 10vw}body.go{background:#c3591e}</style><main><b>North gate</b><p>Press Space to attempt the crossing.</p></main><script>onkeydown=e=>{if(e.code==="Space"){const moving=document.body.classList.toggle("go");document.querySelector("b").textContent=moving?"Crossing":"North gate"}}</script>`,
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const gameUrl = publicGame
  ? "https://nebezb.com/floppybird/"
  : "http://127.0.0.1:" + server.address().port + "/";
const browser = await chromium.launch({
  channel: "chrome",
  headless: process.env.QA_HEADED !== "1",
  args: [
    "--auto-select-tab-capture-source-by-title=" + title,
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const delay = (t) => new Promise((r) => setTimeout(r, t));
try {
  const ctx = await browser.newContext({
    viewport: { width: 840, height: 630 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.error("page error", e.message));
  await p.goto(base + "/capture/");
  await p.locator("#game-url").fill(gameUrl);
  await p.locator("#invite").click();
  const invitation = await p.evaluate(() => navigator.clipboard.readText());
  const play = await browser.newContext({
    viewport: { width: 840, height: 630 },
  });
  const player = await play.newPage();
  await player.goto(invitation);
  assert.equal(await player.locator("#game-url").inputValue(), gameUrl);
  const next = play.waitForEvent("page");
  await player.getByRole("button", { name: "Open game" }).click();
  const game = await next;
  await game.waitForLoadState("domcontentloaded");
  await game.waitForFunction((want) => document.title === want, title);
  await player.bringToFront();
  await player.locator("#capture").click();
  try {
    await player.locator("#live").waitFor({ timeout: 12000 });
  } catch (err) {
    console.error(
      "Native picker status:",
      await player.locator("#setup-status").textContent(),
    );
    throw err;
  }
  console.log("Native browser-tab capture started:", title);
  await game.bringToFront();
  await delay(2100);
  if (publicGame) {
    for (let i = 0; i < 3; i++) {
      await game.keyboard.press("Space");
      await delay(3100);
      await game.locator("#replay").click({ timeout: 5000 });
      await delay(2300);
    }
  } else {
    for (let i = 0; i < 6; i++) {
      await game.keyboard.press("Space");
      await delay(2600);
    }
  }
  if (publicGame) await game.close();
  else {
    await player.bringToFront();
    await player.locator("#stop").click();
  }
  await player.bringToFront();
  await player.waitForFunction(
    () =>
      !document.querySelector("#save").disabled ||
      (!document.querySelector("#another").disabled &&
        !document.querySelector("#review").hidden),
    {},
    { timeout: 45000 },
  );
  console.log(
    "Review status:",
    await player.locator("#review-status").innerText(),
  );
  console.log("Detected:", await player.locator("#moments").innerText());
  if (process.env.QA_EVIDENCE_DIR) {
    const fs = await import("node:fs/promises");
    const bytes = await player
      .locator("#replay")
      .evaluate(async (v) =>
        Array.from(new Uint8Array(await (await fetch(v.src)).arrayBuffer())),
      );
    await fs.writeFile(
      process.env.QA_EVIDENCE_DIR + "/" + title + ".webm",
      Buffer.from(bytes),
    );
    await player.screenshot({
      path: process.env.QA_EVIDENCE_DIR + "/" + title + ".png",
    });
    console.log(
      "Recorded seconds",
      await player.locator("#duration").innerText(),
      bytes.length,
    );
  }
  assert.equal(await player.locator("#save").isEnabled(), true);
  await player
    .getByRole("button", { name: /Returned to a similar screen/ })
    .first()
    .click();
  assert.ok(
    (await player.locator("#visits button").count()) >= (publicGame ? 2 : 3),
  );
  await player.locator("#verdict").selectOption("stuck");
  await player.locator("#note").fill("I kept returning to this screen.");
  await player.locator("#replay").evaluate((v) => v.pause());
  const dl = player.waitForEvent("download");
  await player.locator("#save").click();
  const downloaded = await dl;
  const path = await downloaded.path();
  const reviewer = await browser.newContext();
  const r = await reviewer.newPage();
  await r.goto(base + "/capture/");
  await r.locator("#import").setInputFiles({
    name: "review.wtr",
    mimeType: "application/octet-stream",
    buffer: await (await import("node:fs/promises")).readFile(path),
  });
  await r
    .getByRole("button", { name: /Returned to a similar screen.*Stuck/ })
    .click();
  assert.equal(
    await r.locator("#note").inputValue(),
    "I kept returning to this screen.",
  );
  await r.locator("#mark").click();
  assert.equal(
    await r
      .locator("#moments button")
      .filter({ hasText: "Marked during review" })
      .count(),
    1,
  );
  console.log(
    "Export, fresh designer import, player verdict, note, manual timestamp and playable replay passed.",
  );
} finally {
  await browser.close();
  server.close();
}
