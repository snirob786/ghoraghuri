// Renders logo B (docs/superpowers/specs/assets/mockup-v2-screens.html, symbol gB) to the app icons.
// Usage: npm run icons. Deterministic; the taka sign is drawn as vector paths so no fonts are needed.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEAL = '#0F766E';
const FOREST = '#0B2F2E';
const MARIGOLD = '#F5A623';
const WHITE = '#FFFFFF';

// Pin + marigold disc + taka sign, in the logo's 96x96 design space.
const mark = `
  <path d="M48 83C48 83 23 59 23 41a25 25 0 0 1 50 0c0 18-25 42-25 42Z" fill="${WHITE}"/>
  <circle cx="48" cy="41" r="16" fill="${MARIGOLD}"/>
  <g fill="none" stroke="${FOREST}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
    <path d="M40 34.5H56"/>
    <path d="M45 34.5V42.5C45 47.5 52.5 47.5 52.5 42.5C52.5 39.5 49.5 38.5 47 40"/>
  </g>`;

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
}
console.log('wrote Android launcher icons');
