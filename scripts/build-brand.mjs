// Builds clean, trimmed, transparent logo files in public/brand/ from the supplied
// white-background artwork in design/logos/. Run: pnpm brand:build
//
// Each pixel is snapped to one of the two brand inks (forest or pink) and given an alpha
// from how far it sits between white and that ink. That removes the white matte without
// the speckle left behind by the supplied "-Transparent" exports. Two tones per style:
//   <style>.png         forest + pink, for ivory/white backgrounds
//   <style>-on-dark.png ivory + pink, for the forest navigation
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require("sharp");
} catch {
  // sharp ships with Next.js; under pnpm it is not hoisted, so resolve it through next.
  sharp = createRequire(require.resolve("next/package.json"))("sharp");
}

const STYLES = ["horizontal", "script", "sport", "stacked", "varsity"];
const SRC = "design/logos";
const OUT = "public/brand";
const MAX_WIDTH = 1200;

const FOREST = [0x09, 0x3d, 0x32]; // design token --color-forest
const PINK = [0xe8, 0x4f, 0x7e]; // logo pink (mascot accent, never an action colour)
const IVORY = [0xfc, 0xf8, 0xf2];

/** Projection of p onto the white→ink line: 0 = white, 1 = full ink. Returns [t, distance²]. */
function project(r, g, b, ink) {
  const wx = 255 - ink[0], wy = 255 - ink[1], wz = 255 - ink[2];
  const px = 255 - r, py = 255 - g, pz = 255 - b;
  const len2 = wx * wx + wy * wy + wz * wz;
  const t = Math.max(0, Math.min(1, (px * wx + py * wy + pz * wz) / len2));
  const dx = px - t * wx, dy = py - t * wy, dz = pz - t * wz;
  return [t, dx * dx + dy * dy + dz * dz];
}

mkdirSync(OUT, { recursive: true });
for (const style of STYLES) {
  const file = path.join(SRC, `${style[0].toUpperCase()}${style.slice(1)}-White.png`);
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const light = Buffer.alloc(info.width * info.height * 4);
  const dark = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0, o = 0; i < data.length; i += 3, o += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const [tf, df] = project(r, g, b, FOREST);
    const [tp, dp] = project(r, g, b, PINK);
    const pink = dp < df;
    let a = pink ? tp : tf;
    // Clean edges: drop faint noise, make near-solid pixels solid.
    a = a < 0.12 ? 0 : a > 0.88 ? 1 : (a - 0.12) / 0.76;
    const alpha = Math.round(a * 255);
    const lightInk = pink ? PINK : FOREST;
    const darkInk = pink ? PINK : IVORY;
    light.set([...lightInk, alpha], o);
    dark.set([...darkInk, alpha], o);
  }
  for (const [suffix, buf] of [["", light], ["-on-dark", dark]]) {
    const raw = { raw: { width: info.width, height: info.height, channels: 4 } };
    // Trim on alpha, then pad a little so descenders and flourishes never touch the edge.
    const trimmed = await sharp(buf, raw).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).png().toBuffer();
    const out = await sharp(trimmed)
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .extend({ top: 8, bottom: 8, left: 8, right: 8, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9, palette: true, quality: 90 })
      .toBuffer({ resolveWithObject: true });
    const target = path.join(OUT, `${style}${suffix}.png`);
    writeFileSync(target, out.data);
    console.log(`${target}  ${out.info.width}x${out.info.height}  ${(out.data.length / 1024).toFixed(0)} KB`);
  }
}
