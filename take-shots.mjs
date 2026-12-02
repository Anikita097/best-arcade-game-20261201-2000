// Takes the game's screenshots with headless Chrome: serves game/ on localhost, opens each
// scene from shots.json, waits for the page to set window.__shotReady, and saves a JPEG.
// Run from the bot directory:  node take-shots.mjs [port]
// Chrome must be installed (google-chrome-stable on PATH) or CHROME_PATH set.

import { chromium } from 'playwright-core';
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const port = Number.parseInt(process.argv[2] ?? '8091', 10);
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));

const server = execFile('node', ['serve.ts'], {
  cwd: here,
  env: { ...process.env, PORT: String(port) },
});
server.stdout?.on('data', (chunk) => process.stdout.write(`[serve] ${chunk}`));
server.stderr?.on('data', (chunk) => process.stderr.write(`[serve] ${chunk}`));

// Wait until the server answers.
async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`http://localhost:${port}/`);
      if (response.ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('game server did not start');
}

try {
  await waitForServer();
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? 'google-chrome-stable',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (message) => {
    if (message.type() === 'error') console.error('[page error]', message.text());
  });
  page.on('pageerror', (error) => console.error('[pageerror]', error.message));
  for (const shot of shots) {
    await page.goto(`http://localhost:${port}/${shot.query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(here, 'screenshots', shot.name), type: 'jpeg', quality: 88 });
    console.log('shot:', shot.name, shot.query);
  }
  await browser.close();
  console.log('all screenshots taken');
} finally {
  server.kill();
}
