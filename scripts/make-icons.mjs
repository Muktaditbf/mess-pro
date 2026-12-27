// Renders the logo (src/app/icon.svg: the taka on a plate) into the PNG icons the web app manifest needs.
// Run: PW_CHROMIUM_PATH=... node scripts/make-icons.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync("src/app/icon.svg", "utf8");
const mark = (size, padding, bg) => `<!doctype html><body style="margin:0">
<div style="width:${size}px;height:${size}px;background:${bg};display:grid;place-items:center">
${svg.replace("<svg ", `<svg width="${size - padding * 2}" height="${size - padding * 2}" `)}</div></body>`;

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH || undefined,
});
const page = await browser.newPage();
for (const [file, size, padding, bg] of [
  ["icon-192.png", 192, 0, "transparent"],
  ["icon-512.png", 512, 0, "transparent"],
  // Phones cut these to their own shape, so the yellow goes to the edge and the plate stays in the middle.
  ["maskable-512.png", 512, 36, "linear-gradient(#ffc24d,#f09a12)"],
  ["apple-touch-icon.png", 180, 0, "linear-gradient(#ffc24d,#f09a12)"],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(mark(size, padding, bg));
  await page.screenshot({ path: `public/icons/${file}`, omitBackground: true });
}
// favicon.ico (browsers ask for it even when icon.svg is declared): one 32px PNG inside an ICO wrapper.
await page.setViewportSize({ width: 32, height: 32 });
await page.setContent(mark(32, 0, "transparent"));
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
