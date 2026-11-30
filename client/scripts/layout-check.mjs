#!/usr/bin/env node
/**
 * Layout check: opens the game (demo mode, `npm run dev`) at phone, tablet and
 * desktop sizes and fails when the layout breaks. Run it after changing CSS,
 * screens or graphics:
 *
 *   npm run dev                 # in another terminal (http://localhost:5173)
 *   npm run check:layout        # [--url http://localhost:5173] [--out .layout-check]
 *
 * Checks, per size: no sideways scroll, nothing in the UI past the screen edge,
 * the start button clear of the dock, dock items equal and aligned, touch targets
 * ≥ 40px on phones, and the map islands filling the free area (no empty bands).
 * Screenshots go to the output folder (git-ignored). Needs Chrome/Edge installed
 * (or CHROME_PATH).
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const URL = arg('url', 'http://localhost:5173');
const OUT = arg('out', '.layout-check');

const SIZES = [
  { name: 'phone-360x640', w: 360, h: 640, mobile: true },
  { name: 'phone-375x667', w: 375, h: 667, mobile: true },
  { name: 'phone-390x844', w: 390, h: 844, mobile: true },
  { name: 'phone-412x915', w: 412, h: 915, mobile: true },
  { name: 'phone-landscape-844x390', w: 844, h: 390, mobile: true },
  { name: 'tablet-768x1024', w: 768, h: 1024, mobile: true },
  { name: 'laptop-1024x768', w: 1024, h: 768, mobile: false },
  { name: 'laptop-1280x720', w: 1280, h: 720, mobile: false },
  { name: 'desktop-1366x768', w: 1366, h: 768, mobile: false },
  { name: 'desktop-1920x1080', w: 1920, h: 1080, mobile: false },
];
/** Islands should span at least this share of the free area's width or height. */
const MIN_MAP_FILL = 0.8;

const chrome = () => {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) throw new Error('Chrome/Edge not found: set CHROME_PATH');
  return found;
};

/** Runs in the page: layout problems on the current screen. */
const inspect = (opts) => {
  const problems = [];
  const vw = innerWidth;
  const r = (el) => el.getBoundingClientRect();
  const visible = (el) => {
    const b = r(el);
    const s = getComputedStyle(el);
    return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className).trim().split(/\s+/)[0] || ''}`;

  if (document.documentElement.scrollWidth > vw + 1) problems.push(`page scrolls sideways (${document.documentElement.scrollWidth - vw}px)`);
  const past = [...document.querySelectorAll('#ui *')].filter((el) => {
    if (!visible(el)) return false;
    const b = r(el);
    if (b.right <= vw + 1 && b.left >= -1) return false;
    // fine only when an ancestor clips it inside the screen (a sideways scroller is reported below)
    for (let p = el.parentElement; p && p.id !== 'ui'; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      const pb = r(p);
      const inside = pb.left >= -1 && pb.right <= vw + 1;
      if (inside && ox !== 'visible') return false;
    }
    return true;
  });
  if (past.length) problems.push(`past the screen edge: ${[...new Set(past.slice(0, 4).map(name))].join(', ')}`);
  const sideways = [...document.querySelectorAll('#ui *')].filter((el) => {
    const ox = getComputedStyle(el).overflowX;
    return (ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1 && !el.matches('[data-hscroll], table, .table-box');
  });
  if (sideways.length) problems.push(`scrolls sideways inside: ${[...new Set(sideways.slice(0, 3).map(name))].join(', ')}`);

  if (opts.mobile) {
    const small = [...document.querySelectorAll('#ui button, #ui a, #ui [data-action]')]
      .filter(visible)
      .filter((el) => !el.closest('.doc')) // words inside a text exercise are inline by design
      .filter((el) => { const b = r(el); return b.width < 40 || b.height < 40; });
    if (small.length) problems.push(`touch targets < 40px: ${[...new Set(small.slice(0, 5).map((el) => `${(el.textContent || el.getAttribute('aria-label') || name(el)).trim().slice(0, 18)} ${Math.round(r(el).width)}×${Math.round(r(el).height)}`))].join(' | ')}`);
  }

  if (opts.home) {
    const start = document.querySelector('.start-btn');
    const bubbles = [...document.querySelectorAll('.dock__bubble')];
    const items = [...document.querySelectorAll('.dock__item')];
    if (start && bubbles.length) {
      // rings + drop shadow + pulse reach ~14px below the button
      const gap = r(bubbles[0]).top - r(start).bottom;
      const sameRow = r(bubbles[0]).top < r(start).bottom && r(bubbles[0]).bottom > r(start).top;
      if (!sameRow && gap < 14) problems.push(`start button too close to the dock (${Math.round(gap)}px, need 14)`);
    }
    const widths = new Set(items.map((el) => Math.round(r(el).width)));
    if (widths.size > 1) problems.push(`dock items differ in width: ${[...widths].join('/')}`);
    const tops = new Set(bubbles.map((el) => Math.round(r(el).top)));
    if (tops.size > 1) problems.push('dock bubbles not aligned');

    const game = window.__PHASER_GAME__;
    const scene = game?.scene.getScene('Map');
    const area = document.querySelector('[data-safe-area]');
    if (scene?.layout && area) {
      const cam = scene.cameras.main;
      const dpr = game.canvas.width / innerWidth;
      const pts = Object.values(scene.layout.positions);
      const half = Math.max(150, (270 * scene.layout.labelScale) / 2);
      const sx = (x) => ((x - cam.worldView.x) * cam.zoom) / dpr;
      const sy = (y) => ((y - cam.worldView.y) * cam.zoom) / dpr;
      const a = r(area);
      const fillW = (Math.max(...pts.map((p) => sx(p.x + half))) - Math.min(...pts.map((p) => sx(p.x - half)))) / a.width;
      const fillH = (Math.max(...pts.map((p) => sy(p.y + 170))) - Math.min(...pts.map((p) => sy(p.y - 250)))) / a.height;
      opts.report.map = `${scene.mode}, fills ${Math.round(fillW * 100)}% × ${Math.round(fillH * 100)}%`;
      if (Math.max(fillW, fillH) < opts.minFill) problems.push(`map leaves empty bands (fills ${Math.round(fillW * 100)}% × ${Math.round(fillH * 100)}%)`);
    }
  }
  return { problems, report: opts.report };
};

const main = async () => {
  mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: chrome(), headless: true });
  let failures = 0;
  try {
    for (const size of SIZES) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewport({ width: size.w, height: size.h, deviceScaleFactor: 2, isMobile: size.mobile, hasTouch: size.mobile });
      await page.goto(URL, { waitUntil: 'networkidle0' });
      await page.waitForFunction(() => document.body.classList.contains('is-ready'), { timeout: 60_000 });
      const screens = [
        { id: 'home', open: async () => undefined },
        { id: 'games', open: () => page.click('.nav__item[data-screen="games"]') },
        { id: 'level', open: () => page.click('[data-action="try"][data-type="choice"]') },
      ];
      for (const s of screens) {
        await s.open();
        await new Promise((res) => setTimeout(res, 1200));
        const { problems, report } = await page.evaluate(inspect, { mobile: size.mobile, home: s.id === 'home', minFill: MIN_MAP_FILL, report: {} });
        if (errors.length) problems.push(`page errors: ${errors.splice(0).join(' | ')}`);
        await page.screenshot({ path: join(OUT, `${size.name}-${s.id}.png`) });
        const tag = problems.length ? 'FAIL' : 'ok  ';
        console.log(`${tag} ${size.name.padEnd(24)} ${s.id.padEnd(6)} ${report.map ?? ''}`);
        for (const p of problems) console.log(`       - ${p}`);
        failures += problems.length ? 1 : 0;
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  console.log(failures ? `\n${failures} screen(s) with layout problems. Screenshots: ${OUT}/` : `\nLayout ok at ${SIZES.length} sizes. Screenshots: ${OUT}/`);
  process.exit(failures ? 1 : 0);
};

main().catch((e) => {
  console.error(e.message);
  process.exit(2);
});
