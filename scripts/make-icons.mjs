// Renders the logo mark (half turmeric, half night) into the PNG icons the web app manifest needs.
// Run: PW_CHROMIUM_PATH=... node scripts/make-icons.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const mark = (size, padding, bg) => `<!doctype html><body style="margin:0">
<div style="width:${size}px;height:${size}px;background:${bg};display:grid;place-items:center">
<svg viewBox="0 0 32 32" width="${size - padding * 2}" height="${size - padding * 2}">
<path d="M16 2a14 14 0 0 0 0 28Z" fill="#E8A317"/><path d="M16 2a14 14 0 0 1 0 28Z" fill="#26306E"/></svg></div></body>`;

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH || undefined,
});
const page = await browser.newPage();
for (const [file, size, padding, bg] of [
  ["icon-192.png", 192, 12, "#F6F7FB"],
  ["icon-512.png", 512, 32, "#F6F7FB"],
  ["maskable-512.png", 512, 110, "#F6F7FB"], // safe zone: the mark stays inside the inner 80%
  ["apple-touch-icon.png", 180, 18, "#F6F7FB"],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(mark(size, padding, bg));
  await page.screenshot({ path: `public/icons/${file}` });
}
// favicon.ico (browsers ask for it even when icon.svg is declared): one 32px PNG inside an ICO wrapper.
await page.setViewportSize({ width: 32, height: 32 });
await page.setContent(mark(32, 1, "transparent"));
const png = await page.screenshot({ omitBackground: true });
const ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2); // type: icon
ico.writeUInt16LE(1, 4); // one image
ico.writeUInt8(32, 6); // width
ico.writeUInt8(32, 7); // height
ico.writeUInt16LE(1, 10); // colour planes
ico.writeUInt16LE(32, 12); // bits per pixel
ico.writeUInt32LE(png.length, 14);
ico.writeUInt32LE(22, 18); // image data starts after this header
writeFileSync("src/app/favicon.ico", Buffer.concat([ico, png]));

await browser.close();
console.log("Icons written to public/icons/ and src/app/favicon.ico");
