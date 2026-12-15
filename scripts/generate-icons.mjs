// Renders logo B (docs/superpowers/specs/assets/mockup-v2-screens.html, symbol gB) to the app icons.
// Usage: npm run icons. Deterministic; the taka sign is the real ৳ outline as a vector path, so no fonts are needed.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEAL = '#0F766E';
const FOREST = '#0B2F2E';
const MARIGOLD = '#F5A623';
const WHITE = '#FFFFFF';

// The ৳ (U+09F3) outline from Noto Sans Bengali Bold (1000 units/em, y up), copied with fontTools; a hand-drawn
// imitation read as the letter চ. src/ui/Logo.tsx draws the same path (a test keeps them equal).
const TAKA = 'M291 -6Q204 -6 162.0 46.5Q120 99 120 195V719H205Q205 689 183.5 662.0Q162 635 123 635Q83 635 60.0 660.5Q37 686 37 720Q37 760 64.5 785.0Q92 810 136 810Q190 810 223.5 776.0Q257 742 257 669V180Q257 144 268.0 125.0Q279 106 308 106Q332 106 354.0 120.0Q376 134 393.0 156.5Q410 179 419.5 205.0Q429 231 429 255Q429 278 420.0 289.0Q411 300 386 300L390 402Q442 402 463.0 378.0Q484 354 484 318Q484 277 461.5 255.5Q439 234 405 234Q367 234 341.5 258.5Q316 283 316 323Q316 367 346.5 393.0Q377 419 424 419Q467 419 497.0 400.0Q527 381 542.0 348.0Q557 315 557 271Q557 219 537.0 169.5Q517 120 481.5 80.5Q446 41 397.5 17.5Q349 -6 291 -6ZM50 465V577H502V465Z';
// As the mockup's <text font-size="22" x="48" y="49" text-anchor="middle">: 22/1000 scale, baseline y 49, centred on x 48.
const TAKA_SCALE = 22 / 1000;
const TAKA_MID_X = (37 + 557) / 2;

// Pin + marigold disc + taka sign, in the logo's 96x96 design space.
const mark = `
  <path d="M48 83C48 83 23 59 23 41a25 25 0 0 1 50 0c0 18-25 42-25 42Z" fill="${WHITE}"/>
  <circle cx="48" cy="41" r="16" fill="${MARIGOLD}"/>
  <path d="${TAKA}" fill="${FOREST}" transform="translate(${48 - TAKA_MID_X * TAKA_SCALE} 49) scale(${TAKA_SCALE} ${-TAKA_SCALE})"/>`;

// Centre of the pin + disc artwork (x 23..73, y 16..83).
const CX = 48;
const CY = 49.5;
const PIN_HEIGHT = 67;

/** Mark centred on a size x size canvas with the pin `fraction` of the canvas tall. */
const centred = (size, fraction) => {
  const s = (size * fraction) / PIN_HEIGHT;
  return `<g transform="translate(${size / 2} ${size / 2}) scale(${s}) translate(${-CX} ${-CY})">${mark}</g>`;
};

const svg = (size, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`);

const outputs = {
  // Full-bleed square, no transparency: the OS applies its own mask.
  'icon.png': svg(1024, `<rect width="1024" height="1024" fill="${TEAL}"/>${centred(1024, 0.6)}`),
  // Foreground only, inside the Android adaptive-icon safe zone (centre 66%); background colour is set in app.json.
  'adaptive-icon.png': svg(1024, centred(1024, 0.52)),
  // The full logo B tile on transparent, shown at 200 dp by expo-splash-screen.
  'splash-icon.png': svg(
    400,
    `<rect width="400" height="400" rx="100" fill="${TEAL}"/><g transform="scale(${400 / 96})">${mark}</g>`,
  ),
};

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
await mkdir(dir, { recursive: true });
for (const [name, source] of Object.entries(outputs)) {
  await sharp(source).png().toFile(join(dir, name));
  console.log(`wrote assets/${name}`);
}

// Android launcher icons (square + round) at each density, written into the native project.
const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'android', 'app', 'src', 'main', 'res');
const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [density, px] of Object.entries(densities)) {
  const out = join(res, `mipmap-${density}`);
  await mkdir(out, { recursive: true });
  await sharp(outputs['icon.png']).resize(px, px).png().toFile(join(out, 'ic_launcher.png'));
  const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${px / 2}"/></svg>`);
  await sharp(outputs['icon.png']).resize(px, px).composite([{ input: circle, blend: 'dest-in' }]).png().toFile(join(out, 'ic_launcher_round.png'));
  // Adaptive-icon foreground (Android 8+): 108 dp canvas, the teal background comes from @color/iconBackground.
  await sharp(outputs['adaptive-icon.png']).resize(px * 2.25, px * 2.25).png().toFile(join(out, 'ic_launcher_foreground.png'));
  // Splash logo: the logo B tile, 200 dp, centred on a transparent 288 dp canvas.
  const canvas = px * 6;
  const tile = (px / 48) * 200;
  const offset = (canvas - tile) / 2;
  const splash = svg(canvas, `<g transform="translate(${offset} ${offset}) scale(${tile / 96})"><rect width="96" height="96" rx="24" fill="${TEAL}"/>${mark}</g>`);
  const drawable = join(res, `drawable-${density}`);
  await mkdir(drawable, { recursive: true });
  await sharp(splash).png().toFile(join(drawable, 'splashscreen_logo.png'));
}
console.log('wrote Android launcher icons and splash logos');
