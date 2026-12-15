// Pixel art defined in code. Self-contained (no imports) so scripts/export-art.ts can run it with
// `node --experimental-strip-types`. Each sprite is a grid of palette keys; "." is transparent.

export const PALETTE: Record<string, string> = {
  K: "#07071a", // outline
  N: "#141433", // navy
  n: "#1d1d4a", // navy light
  U: "#4b2a8a", // purple
  u: "#6b3fc0", // purple light
  S: "#34345a", // stone dark
  s: "#4f4f80", // stone mid
  L: "#7a7ab0", // stone light
  C: "#3ff0ff", // neon cyan
  c: "#1a9cc4", // cyan dim
  P: "#ff3fa4", // hot pink
  p: "#b0206e", // pink dim
  G: "#4dff88", // green
  g: "#1f9c52", // green dim
  W: "#ffffff",
  f: "#ffd2a8", // skin
  y: "#a0703a", // wood
  R: "#ff4040", // red (hit)
};

export type Grid = string[]; // rows of palette keys

export function makeGrid(w: number, h: number, fill = "."): string[][] {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => fill));
}
export const toGrid = (g: string[][]): Grid => g.map((r) => r.join(""));

function rect(g: string[][], x: number, y: number, w: number, h: number, c: string) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (g[j] && i >= 0 && i < g[j].length) g[j][i] = c;
}
function box(g: string[][], x: number, y: number, w: number, h: number, fill: string, light: string, dark: string) {
  rect(g, x, y, w, h, "K");
  rect(g, x + 1, y + 1, w - 2, h - 2, fill);
  rect(g, x + 1, y + 1, w - 2, 1, light);
  rect(g, x + 1, y + 1, 1, h - 2, light);
  rect(g, x + 1, y + h - 2, w - 2, 1, dark);
  rect(g, x + w - 2, y + 1, 1, h - 2, dark);
}

// 3x5 font for block letters
const F3: Record<string, string[]> = {
  A: ["###", "#.#", "###", "#.#", "#.#"],
  B: ["##.", "#.#", "##.", "#.#", "##."],
  C: ["###", "#..", "#..", "#..", "###"],
  E: ["###", "#..", "##.", "#..", "###"],
  K: ["#.#", "#.#", "##.", "#.#", "#.#"],
  L: ["#..", "#..", "#..", "#..", "###"],
  O: ["###", "#.#", "#.#", "#.#", "###"],
  U: ["#.#", "#.#", "#.#", "#.#", "###"],
  W: ["#.#", "#.#", "#.#", "###", "#.#"],
  X: ["#.#", "#.#", ".#.", "#.#", "#.#"],
  Z: ["###", "..#", ".#.", "#..", "###"],
};
function glyph3(g: string[][], ch: string, x: number, y: number, c: string) {
  const f = F3[ch];
  if (!f) return;
  f.forEach((row, j) => [...row].forEach((v, i) => v === "#" && rect(g, x + i, y + j, 1, 1, c)));
}
function letterBlock(g: string[][], x: number, y: number, ch: string, glow: string) {
  box(g, x, y, 7, 9, "s", "L", "S");
  glyph3(g, ch, x + 2, y + 2, glow);
}

/** Lexicon Golem, 40x40. pose: "idle" | "hit" */
export function golem(pose: "idle" | "hit" = "idle"): Grid {
  const g = makeGrid(40, 40);
  const hit = pose === "hit";
  const dx = hit ? 2 : 0;
  const eye = hit ? "W" : "C";
  // legs
  box(g, 11 + dx, 31, 7, 8, "S", "s", "K");
  box(g, 22 + dx, 31, 7, 8, "S", "s", "K");
  // torso of letter blocks
  letterBlock(g, 9 + dx, 15, "W", "P");
  letterBlock(g, 16 + dx, 15, "O", "G");
  letterBlock(g, 23 + dx, 15, "R", "P");
  letterBlock(g, 12 + dx, 23, "D", "C");
  letterBlock(g, 19 + dx, 23, "S", "G");
  // arms
  const armY = hit ? 12 : 16;
  box(g, 2 + dx, armY, 7, 7, "s", "L", "S");
  box(g, 2 + dx, armY + 6, 7, 7, "S", "s", "K");
  box(g, 31 + dx, 16, 7, 7, "s", "L", "S");
  box(g, 31 + dx, 22, 7, 7, "S", "s", "K");
  // fists glow
  rect(g, 4 + dx, armY + 9, 3, 2, "p");
  rect(g, 33 + dx, 25, 3, 2, "p");
  // head
  box(g, 13 + dx, 3, 14, 12, "s", "L", "S");
  rect(g, 15 + dx, 7, 10, 3, "K"); // visor
  rect(g, 16 + dx, 8, 3, 1, eye);
  rect(g, 21 + dx, 8, 3, 1, eye);
  if (!hit) {
    rect(g, 16 + dx, 7, 3, 1, "c");
    rect(g, 21 + dx, 7, 3, 1, "c");
  }
  rect(g, 17 + dx, 12, 6, 1, "K"); // mouth
  // crown runes
  rect(g, 15 + dx, 1, 2, 2, "G");
  rect(g, 19 + dx, 0, 2, 3, "P");
  rect(g, 23 + dx, 1, 2, 2, "G");
  if (hit) {
    // cracks + impact sparks
    rect(g, 18 + dx, 4, 1, 3, "K");
    rect(g, 19 + dx, 5, 1, 1, "K");
    rect(g, 26 + dx, 18, 1, 4, "K");
    for (const [x, y] of [[0, 4], [2, 2], [36, 6], [38, 3], [1, 30], [37, 33]]) rect(g, x, y, 1, 1, "W");
    rect(g, 0, 8, 2, 1, "C");
    rect(g, 36, 10, 2, 1, "C");
  }
  // letter "S" wasn't in F3: draw manually on block (19,23)
  return toGrid(g);
}
F3.R = ["##.", "#.#", "##.", "#.#", "#.#"];
F3.D = ["##.", "#.#", "#.#", "#.#", "##."];
F3.S = [".##", "#..", ".#.", "..#", "##."];

/** Word mage, 16x16 */
export const MAGE: Grid = [
  ".......PP.......",
  "......PPPP......",
  ".....PPPPPP.....",
  "....PPPGPPPP....",
  "...PPPPPPPPPP...",
  "..KKKKKKKKKKKK..",
  "....KffffffK..C.",
  "....KfCffCfK.CGC",
  "....KffffffK..C.",
  ".....KUUUUK...y.",
  "....KUUUUUUK..y.",
  "...KUUuWuUUUKKy.",
  "...KUUuWuUUUK.y.",
  "....KUUUUUUK..y.",
  "....KUUKKUUK..y.",
  "....KKK..KKK....",
].map((r) => r.padEnd(16, ".").slice(0, 16));

// 5x7 font for the logo
const F5: Record<string, string[]> = {
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};

export function textGrid(text: string, color: string, shadow = "K"): Grid {
  const w = text.length * 6 + 1;
  const g = makeGrid(w, 9);
  [...text].forEach((ch, k) => {
    const f = F5[ch] ?? F5[" "];
    f.forEach((row, j) =>
      [...row].forEach((v, i) => {
        if (v !== "#") return;
        rect(g, k * 6 + i + 1, j + 1, 1, 1, shadow); // drop shadow (offset +1,+1)
      }),
    );
    f.forEach((row, j) => [...row].forEach((v, i) => v === "#" && rect(g, k * 6 + i, j, 1, 1, color)));
  });
  return toGrid(g);
}

/** Two-line logo "WORD CHAIN" / "ARENA" */
export function logo(): Grid {
  const top = textGrid("WORD CHAIN", "C");
  const bot = textGrid("ARENA", "P");
  const w = top[0].length;
  const g = makeGrid(w, 20);
  const blit = (src: Grid, ox: number, oy: number) =>
    src.forEach((row, j) => [...row].forEach((v, i) => v !== "." && (g[oy + j][ox + i] = v)));
  blit(top, 0, 0);
  blit(bot, Math.floor((w - bot[0].length) / 2), 10);
  // green chain links underline
  for (let x = 2; x < w - 2; x += 4) rect(g, x, 19, 2, 1, "G");
  return toGrid(g);
}

/** Starfield tile 64x64 for backgrounds */
export function starTile(): Grid {
  const g = makeGrid(64, 64, "N");
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 40; k++) {
    const x = Math.floor(rnd() * 64), y = Math.floor(rnd() * 64);
    g[y][x] = rnd() < 0.15 ? "C" : rnd() < 0.3 ? "P" : rnd() < 0.5 ? "u" : "n";
  }
  return toGrid(g);
}

/** Outfit recolors of the mage: hat (P), gem (G), robe (U), robe trim (u) */
export const OUTFITS: Record<string, { hat: string; gem: string; robe: string; trim: string }> = {
  apprentice: { hat: "P", gem: "G", robe: "U", trim: "u" },
  chrono: { hat: "C", gem: "W", robe: "n", trim: "c" },
  guardian: { hat: "G", gem: "P", robe: "g", trim: "L" },
  fortune: { hat: "y", gem: "C", robe: "p", trim: "P" },
};
PALETTE.y = "#ffc83d"; // gold (fortune hat); staff wood uses "w"
PALETTE.w = "#a0703a";

export function mage(outfit: keyof typeof OUTFITS = "apprentice"): Grid {
  const o = OUTFITS[outfit];
  return MAGE.map((row) =>
    [...row]
      .map((k) => (k === "y" ? "w" : k === "P" ? o.hat : k === "G" ? o.gem : k === "U" ? o.robe : k === "u" ? o.trim : k))
      .join(""),
  );
}

export const HEART: Grid = [
  ".PP.PP.",
  "PWPPPPP",
  "PPPPPPP",
  "PPPPPPP",
  ".PPPPP.",
  "..PPP..",
  "...P...",
];

/** Arena backdrop 128x72: night sky, moon, mountains, ruined pillars, tiled floor. */
export function arenaScene(): Grid {
  const W = 128, H = 72;
  const g = makeGrid(W, H, "N");
  // sky bands
  for (let y = 0; y < 44; y++) for (let x = 0; x < W; x++) g[y][x] = y < 14 ? "K" : y < 28 ? "N" : "n";
  // dithered band edges
  for (let x = 0; x < W; x += 2) { g[14][x] = "N"; g[28][x + (x % 4 === 0 ? 1 : 0)] = "n"; }
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 60; k++) { const x = Math.floor(rnd() * W), y = Math.floor(rnd() * 30); g[y][x] = rnd() < 0.2 ? "C" : rnd() < 0.4 ? "P" : "u"; }
  // moon
  for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (x * x + y * y <= 36) g[12 + y][100 + x] = x * x + y * y > 25 ? "c" : "W";
  for (let y = -3; y <= 1; y++) for (let x = -2; x <= 0; x++) if (x * x + y * y <= 4) g[11 + y][98 + x] = "L";
  // far mountains (purple) and near hills (navy dark)
  let h = 32;
  for (let x = 0; x < W; x++) { h += Math.round((rnd() - 0.5) * 3); h = Math.max(24, Math.min(38, h)); for (let y = h; y < 48; y++) g[y][x] = "U"; }
  h = 40;
  for (let x = 0; x < W; x++) { h += Math.round((rnd() - 0.5) * 2); h = Math.max(36, Math.min(44, h)); for (let y = h; y < 52; y++) g[y][x] = "S"; }
  // ruined pillars
  for (const [px, ph] of [[10, 22], [26, 14], [92, 18], [114, 24]]) {
    rect(g, px, 52 - ph, 6, ph, "s"); rect(g, px, 52 - ph, 1, ph, "L"); rect(g, px + 5, 52 - ph, 1, ph, "S");
    rect(g, px - 1, 52 - ph, 8, 2, "L"); rect(g, px + 2, 52 - ph + 4, 1, 2, "K");
    rect(g, px + 1, 52 - ph + 6, 4, 1, "C"); // rune glow
  }
  // floor tiles
  for (let y = 52; y < H; y++) for (let x = 0; x < W; x++) {
    const tile = (Math.floor(x / 8) + Math.floor((y - 52) / 4)) % 2 === 0;
    g[y][x] = y === 52 ? "G" : y === 53 ? "g" : tile ? "N" : "n";
    if ((y - 52) % 4 === 0 && y > 53) g[y][x] = "K";
  }
  return toGrid(g);
}

/** Glowing stage disc under the boss, 48x8 */
export function stage(): Grid {
  const g = makeGrid(48, 8);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 48; x++) {
    const dx = (x - 23.5) / 24, dy = (y - 3.5) / 4;
    const r = dx * dx + dy * dy;
    if (r <= 1) g[y][x] = r > 0.75 ? "C" : r > 0.45 ? "c" : "U";
  }
  return toGrid(g);
}

export const ROCK: Grid = [
  "....KKKK....",
  "..KKLLsSKK..",
  ".KLLLssssSK.",
  ".KLssssSSSK.",
  "KLLssSsssSSK",
  "KLsssssSsSSK",
  "KssSssssSSSK",
  "KsssssSSsSSK",
  ".KsSssSSSSK.",
  ".KSSsSSSSSK.",
  "..KKSSSSKK..",
  "....KKKK....",
];

export const SLIME: Grid = [
  "................",
  "................",
  "......KKKK......",
  "....KKGGGGKK....",
  "...KGGWWGGGGK...",
  "..KGGWWGGGGGGK..",
  "..KGGGGGGGGGGK..",
  ".KGGKKGGGGKKGGK.",
  ".KGGKWGGGGKWGGK.",
  ".KGGGGGGGGGGGGK.",
  ".KGGGGKKKKGGGGK.",
  ".KgGGGGPPGGGGgK.",
  ".KggGGGGGGGGggK.",
  "..KggggggggggK..",
  "...KKKKKKKKKK...",
  "................",
];

export const BAT: Grid = [
  "................",
  "................",
  "KK....K..K....KK",
  "KUK...KKKK...KUK",
  "KuUK.KUUUUK.KUuK",
  "KuuUKUUUUUUKUuuK",
  "KuuuUUWKKWUUuuuK",
  "KuuuUUWKKWUUuuuK",
  ".KuuUUUUUUUUuuK.",
  ".KuUKUUPPUUKUuK.",
  "..KK.KUWWUK.KK..",
  ".....KUUUUK.....",
  "......KUUK......",
  ".......KK.......",
  "................",
  "................",
];
