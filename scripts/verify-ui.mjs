import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";

const baseUrl = process.env.UI_URL ?? "http://localhost:5173";
const artifactsDir = new URL("../artifacts/", import.meta.url);
const artifactsPath = fileURLToPath(artifactsDir);
const systemChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH ?? (existsSync(systemChrome) ? systemChrome : undefined);
const desktopScreenshot = fileURLToPath(new URL("dashboard-desktop.png", artifactsDir));
const mobileScreenshot = fileURLToPath(new URL("dashboard-mobile.png", artifactsDir));

await mkdir(artifactsPath, { recursive: true });

const browser = await chromium.launch({ executablePath });

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.screenshot({ path: desktopScreenshot, fullPage: true });

  const firstLead = page.getByRole("button", { name: /Нужен ретушер для портретной серии/i });
  await firstLead.click();
  await page.getByRole("button", { name: /^Забрать$/i }).click();
  await page.getByText("Забрана").first().waitFor({ timeout: 3000 });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(baseUrl, { waitUntil: "networkidle" });
  await mobile.screenshot({ path: mobileScreenshot, fullPage: true });

  console.log("UI verification passed");
  console.log(`Desktop screenshot: ${desktopScreenshot}`);
  console.log(`Mobile screenshot: ${mobileScreenshot}`);
} finally {
  await browser.close();
}
