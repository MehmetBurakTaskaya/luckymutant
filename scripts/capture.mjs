/**
 * Records the README media from the production build.
 *
 *   npm run build && npm run capture
 *
 * Needs a Chromium-based browser and ffmpeg. The browser is looked up in CHROME_PATH, then
 * as an installed Chrome, then as a Playwright-managed Chromium.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(new URL('..', import.meta.url).pathname);
const media = resolve(root, 'docs/media');
const tmp = resolve(tmpdir(), 'luckymutant', 'capture');
const port = 4445;
const origin = `http://localhost:${port}/`;
const ffmpeg =
  process.env.FFMPEG_PATH ??
  (existsSync('/usr/local/bin/ffmpeg') ? '/usr/local/bin/ffmpeg' : 'ffmpeg');

const titleOf = (html) => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';

async function launch() {
  const attempts = [
    process.env.CHROME_PATH && { executablePath: process.env.CHROME_PATH },
    existsSync('/usr/bin/google-chrome') && { executablePath: '/usr/bin/google-chrome' },
    { channel: 'chrome' },
    {},
  ].filter(Boolean);
  let lastError;
  for (const options of attempts) {
    try {
      return await chromium.launch({ ...options, args: ['--no-sandbox'] });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`No usable browser found. Set CHROME_PATH.\n${lastError}`);
}

/** The title of whatever answers on the port, or null if nothing does. */
async function served() {
  try {
    const response = await fetch(origin);
    return titleOf(await response.text());
  } catch {
    return null;
  }
}

function startPreview() {
  // Vite is started directly rather than through npx, so killing this process stops the server.
  return spawn(
    process.execPath,
    [
      resolve(root, 'node_modules/vite/bin/vite.js'),
      'preview',
      '--port',
      String(port),
      '--strictPort',
    ],
    { cwd: root, stdio: 'ignore' },
  );
}

async function waitForServer(expected) {
  for (let i = 0; i < 50; i++) {
    const title = await served();
    if (title === expected) return;
    // Another project answering on this port would otherwise end up in the GIFs.
    if (title !== null) throw new Error(`Port ${port} serves "${title}", not "${expected}".`);
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Preview server did not start');
}

function frameDir(name) {
  const dir = resolve(tmp, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** ffmpeg needs every frame the same size, so the area is fixed once, at the start. */
async function clipOf(locator) {
  const box = await locator.boundingBox();
  return {
    x: Math.floor(box.x),
    y: Math.floor(box.y),
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
  };
}

function toGif(dir, output, { fps, width, colours = 64 }) {
  const filter =
    `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];` +
    `[a]palettegen=max_colors=${colours}:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
  const result = spawnSync(
    ffmpeg,
    [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      resolve(dir, '%04d.png'),
      '-vf',
      filter,
      '-loop',
      '0',
      output,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  if (result.status !== 0) throw new Error(`ffmpeg failed:\n${result.stderr}`);
  return `${(statSync(output).size / 1e6).toFixed(2)} MB`;
}

if (!existsSync(resolve(root, 'dist/index.html'))) {
  throw new Error('dist/ is missing. Run "npm run build" first.');
}
const expectedTitle = titleOf(readFileSync(resolve(root, 'dist/index.html'), 'utf8'));
const occupant = await served();
if (occupant !== null) {
  // Whatever is there was not started by this script, and is left alone.
  throw new Error(
    `Port ${port} is already in use (it serves "${occupant}"). Stop that server and try again.`,
  );
}

const server = startPreview();
let browser;
try {
  await waitForServer(expectedTitle);
  browser = await launch();
  mkdirSync(media, { recursive: true });

  const settle = (page) =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );

  // Hero: the default run, advanced with the page's own one-generation step so that every
  // frame covers the same stretch of time. The viewport is just too narrow for the settings
  // rail, so the lanes fill the frame.
  {
    const context = await browser.newContext({
      viewport: { width: 980, height: 1500 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    // With reduced motion the page opens on the finished count. Replaying starts it from the
    // inoculum, and the first step pauses it there.
    await page.keyboard.press(' ');
    await page.keyboard.press('.');
    await settle(page);
    const clockText = () => page.locator('#clock').textContent();
    if (!/^Generation 1\.0 /.test(await clockText())) {
      throw new Error(`Could not restart the run: "${await clockText()}"`);
    }

    const dir = frameDir('hero');
    const clip = await clipOf(page.locator('#lanes'));
    let frame = 0;
    const shoot = async () => {
      const path = resolve(dir, `${String(frame++).padStart(4, '0')}.png`);
      await page.screenshot({ path, clip });
    };
    for (let i = 0; i < 3; i++) await shoot();
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('.');
      await settle(page);
      await shoot();
      if (await page.locator('#finish').isDisabled()) break;
    }
    for (let i = 0; i < 18; i++) await shoot();
    const size = toGif(dir, resolve(media, 'hero.gif'), { fps: 5, width: 860, colours: 48 });
    console.log(`hero.gif: ${frame} frames, ${size}`);
    await context.close();
  }

  // The estimator study filling in as the worker reports back.
  {
    const context = await browser.newContext({
      viewport: { width: 1040, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(`${origin}?runs=5000`);
    await page.evaluate(() => document.fonts.ready);
    const dir = frameDir('study');
    const grid = page.locator('#study-grid');
    // Scrolling the panel into view is what starts the experiments.
    await grid.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const finished = () =>
      page.evaluate(() => document.getElementById('study-summary').textContent.length > 0);
    await page.waitForFunction(
      () => document.getElementById('study-summary').textContent.length > 0,
    );
    await grid.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const clip = await clipOf(grid);
    // The first pass only fixed the layout. The recording is of a second pass, started with
    // the page's own shortcut; the worker is quick, so frames are taken as fast as they come.
    await page.keyboard.press('m');
    let frame = 0;
    const shoot = async () => {
      const path = resolve(dir, `${String(frame++).padStart(4, '0')}.png`);
      await page.screenshot({ path, clip });
    };
    for (let i = 0; i < 400; i++) {
      await shoot();
      const done = await finished();
      if (done) break;
    }
    for (let i = 0; i < 30; i++) await shoot();
    const size = toGif(dir, resolve(media, 'study.gif'), { fps: 10, width: 900, colours: 48 });
    console.log(`study.gif: ${frame} frames, ${size}`);
    await context.close();
  }

  // Stills: the finished default run in the light theme and the split control in the dark one.
  {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.locator('#stage').screenshot({ path: resolve(media, 'run-light.png') });
    await context.close();
  }
  {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 1500 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(`${origin}?split=1`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.locator('#stage').screenshot({ path: resolve(media, 'control-dark.png') });
    await context.close();
  }

  // Social preview: the SVG is rendered inside the app's page so it picks up the same fonts.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 640 } });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    const svg = readFileSync(resolve(media, 'social-preview.svg'), 'utf8');
    await page.evaluate((markup) => {
      document.body.innerHTML = markup;
      document.body.style.margin = '0';
      document.body.style.overflow = 'hidden';
    }, svg);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(media, 'social-preview.png') });
    await page.screenshot({ path: resolve(root, 'public/social-preview.png') });
    await context.close();
    console.log('social-preview.png');
  }
} finally {
  await browser?.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
