// Draws the Gargantua picture in a headless browser. Needs Playwright with Chromium.
const { chromium } = require("playwright");
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error.message));
  await page.goto(`file://${join(__dirname, "gargantua.html")}`);
  for (let y = 0; y < 1152; y += 48) await page.evaluate((from) => window.strip(from, 48), y);
  const picture = await page.evaluate(() => window.picture());
  writeFileSync(join(__dirname, "../../src/assets/gargantua.jpg"), Buffer.from(picture.split(",")[1], "base64"));
  await browser.close();
})();
