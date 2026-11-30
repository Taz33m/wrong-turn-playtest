import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";

// Shared invitations and exported review links open the desk at /capture/.
await mkdir("dist/capture", { recursive: true });
await copyFile("dist/index.html", "dist/capture/index.html");

const assets = (await readdir("dist", { recursive: true }))
  .filter(path => path !== "sw.js" && /\.(js|css|webp|woff2|svg|png|jpg|mp4)$/.test(path))
  .sort();
const template = await readFile("public/sw.js", "utf8");
const hash = createHash("sha256").update(template);
for (const path of ["index.html", ...assets]) {
  hash.update(path).update(await readFile("dist/" + path));
}
const worker = template
  .replace("BUILD_ID", hash.digest("hex").slice(0, 14))
  .replace("PRECACHE_FILES", JSON.stringify(assets.map(path => "/" + path)));
await writeFile("dist/sw.js", worker);
