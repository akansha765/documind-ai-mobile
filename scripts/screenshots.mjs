/**
 * Regenerates the README screenshots from the real app.
 *
 * Expects the web build served at http://127.0.0.1:8090, built with
 * EXPO_PUBLIC_DOCUMIND_URL=http://127.0.0.1:8798, and server/dist built.
 * Used by .github/workflows/screenshots.yml.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import sharp from 'sharp';

const OUT = process.env.SCREENSHOT_DIR ?? 'docs/screenshots';
const APP_URL = 'http://127.0.0.1:8090/';
const API_URL = 'http://127.0.0.1:8798';

async function save(page, name) {
  const png = await page.screenshot();
  await sharp(png).resize({ width: 300 }).webp({ quality: 62, effort: 6 }).toFile(`${OUT}/${name}.webp`);
  console.log(`saved ${name}.webp`);
}

await mkdir(OUT, { recursive: true });
const server = spawn('node', ['server/dist/index.js'], {
  env: { ...process.env, PORT: '8798', LOG_LEVEL: 'warn' },
  stdio: 'inherit',
});
await sleep(2500);
const seed = spawnSync('npx', ['tsx', 'scripts/seed.ts'], {
  cwd: 'server',
  env: { ...process.env, DOCUMIND_URL: API_URL },
  stdio: 'inherit',
});
if (seed.status !== 0) throw new Error('seeding failed');
await sleep(1500);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();

try {
  await page.goto(APP_URL);
  await page.waitForSelector('text=All documents (3)', { timeout: 20_000 });
  await page.waitForTimeout(500);
  await save(page, '01-ask');

  await page.getByRole('tab', { name: /Library/ }).click();
  await page.waitForSelector('text=searchable passages', { timeout: 10_000 });
  await page.waitForTimeout(500);
  await save(page, '02-library');

  await page.getByRole('tab', { name: 'Ask' }).click();
  const input = page.getByPlaceholder('Ask across your documents…');
  await input.fill('How many leave days do I get and what is the hotel limit?');
  await page.getByLabel('Ask', { exact: true }).click();
  await page.waitForSelector('text=total', { timeout: 20_000 });
  await page.waitForTimeout(500);
  await save(page, '03-answer');

  await page.getByLabel('Source 2').first().click();
  await page.waitForTimeout(800);
  await save(page, '04-sources');
} finally {
  await browser.close();
  server.kill();
}
