// Export pixel art to PNG. Run: node --experimental-strip-types scripts/export-art.ts
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { PALETTE, golem, MAGE, mage, OUTFITS, logo, starTile, HEART, ROCK, SLIME, BAT, storyMap, arenaScene, stage, type Grid } from "../src/art/pixel.ts";

type Canvas = { w: number; h: number; px: Uint8Array };
const canvas = (w: number, h: number, bg?: string): Canvas => {
  const c = { w, h, px: new Uint8Array(w * h * 4) };
  if (bg) fill(c, 0, 0, w, h, bg);
  return c;
};
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function fill(c: Canvas, x: number, y: number, w: number, h: number, color: string) {
  const [r, g, b] = hex(color);
  for (let j = Math.max(0, y); j < Math.min(c.h, y + h); j++)
    for (let i = Math.max(0, x); i < Math.min(c.w, x + w); i++) {
      const o = (j * c.w + i) * 4;
      c.px[o] = r; c.px[o + 1] = g; c.px[o + 2] = b; c.px[o + 3] = 255;
    }
}
function blit(c: Canvas, grid: Grid, ox: number, oy: number, s = 1) {
  grid.forEach((row, j) => [...row].forEach((k, i) => k !== "." && PALETTE[k] && fill(c, ox + i * s, oy + j * s, s, s, PALETTE[k])));
}
const gw = (g: Grid) => g[0].length;
const gh = (g: Grid) => g.length;

// minimal PNG encoder
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Uint8Array) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type: string, data: Uint8Array) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(c: Canvas): Buffer {
  const raw = Buffer.alloc((c.w * 4 + 1) * c.h);
  for (let y = 0; y < c.h; y++) {
    raw[y * (c.w * 4 + 1)] = 0;
    Buffer.from(c.px.buffer, y * c.w * 4, c.w * 4).copy(raw, y * (c.w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(c.w, 0); ihdr.writeUInt32BE(c.h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array())]);
}
function sprite(grid: Grid, s = 1) {
  const c = canvas(gw(grid) * s, gh(grid) * s);
  blit(c, grid, 0, 0, s);
  return c;
}
function tiled(c: Canvas, tile: Grid, s: number) {
  for (let y = 0; y < c.h; y += gh(tile) * s) for (let x = 0; x < c.w; x += gw(tile) * s) blit(c, tile, x, y, s);
}

const out = "public/assets";
mkdirSync(out, { recursive: true });
const save = (p: string, c: Canvas) => { writeFileSync(p, png(c)); console.log(p, `${c.w}x${c.h}`); };

save(`${out}/golem.png`, sprite(golem("idle")));
save(`${out}/golem-hit.png`, sprite(golem("hit")));
save(`${out}/mage.png`, sprite(mage("apprentice")));
for (const id of Object.keys(OUTFITS)) save(`${out}/mage-${id}.png`, sprite(mage(id)));
save(`${out}/logo.png`, sprite(logo()));
save(`${out}/stars.png`, sprite(starTile()));
save(`${out}/heart.png`, sprite(HEART));
save(`${out}/rock.png`, sprite(ROCK));
save(`${out}/slime.png`, sprite(SLIME));
save(`${out}/map.png`, sprite(storyMap()));
save(`${out}/bat.png`, sprite(BAT));
save(`${out}/arena.png`, sprite(arenaScene()));
save(`${out}/stage.png`, sprite(stage()));

// PWA icons: golem head-and-shoulders on navy with neon frame
for (const size of [192, 512]) {
  const c = canvas(size, size, PALETTE.N);
  const s = Math.floor(size / 48);
  const frame = Math.max(2, Math.floor(size / 48));
  fill(c, 0, 0, size, frame, PALETTE.C); fill(c, 0, size - frame, size, frame, PALETTE.P);
  fill(c, 0, 0, frame, size, PALETTE.C); fill(c, size - frame, 0, frame, size, PALETTE.P);
  const g = golem("idle");
  blit(c, g, Math.floor((size - gw(g) * s) / 2), Math.floor((size - gh(g) * s) / 2) + s, s);
  save(`public/icon-${size}.png`, c);
}
// maskable icon (no frame, more padding)
{
  const size = 512, c = canvas(size, size, PALETTE.N), s = 9, g = golem("idle");
  blit(c, g, Math.floor((size - gw(g) * s) / 2), Math.floor((size - gh(g) * s) / 2), s);
  save(`public/icon-maskable-512.png`, c);
}
// apple touch icon
{
  const size = 180, c = canvas(size, size, PALETTE.N), s = 4, g = golem("idle");
  blit(c, g, Math.floor((size - gw(g) * s) / 2), Math.floor((size - gh(g) * s) / 2), s);
  save(`public/apple-touch-icon.png`, c);
}
// OG image 1200x630
{
  const c = canvas(1200, 630, PALETTE.N);
  tiled(c, starTile(), 4);
  fill(c, 0, 600, 1200, 30, PALETTE.U);
  fill(c, 0, 596, 1200, 4, PALETTE.G);
  const L = logo();
  const ls = 9;
  blit(c, L, Math.floor((1200 - gw(L) * ls) / 2), 40, ls);
  const g = golem("idle");
  blit(c, g, 700, 240, 9);
  blit(c, mage("apprentice"), 260, 420, 11);
  save(`public/og.png`, c);
}
