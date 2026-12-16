"use client";
// Word book: every word seen in a game (yours, the golem's, teammates'), stored on this device.
export type VocabEntry = { w: string; n: number; at: number; mine: boolean; th?: string; pos?: string; ex?: string };
const KEY = "wca:vocab";

export function loadVocab(): VocabEntry[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as VocabEntry[];
  } catch {
    return [];
  }
}
export function saveVocab(v: VocabEntry[]) {
  localStorage.setItem(KEY, JSON.stringify(v.slice(0, 1000)));
}
/** Adds the words of a finished chain. `mineAt(i)` tells whether word i was the player's. */
export function addWords(chain: string[], mineAt: (i: number) => boolean) {
  const v = loadVocab();
  const byW = new Map(v.map((e) => [e.w, e]));
  const now = Date.now();
  chain.forEach((w, i) => {
    if (!/^[a-z]{2,20}$/.test(w)) return;
    const e = byW.get(w);
    if (e) {
      e.n += 1;
      e.at = now;
      e.mine = e.mine || mineAt(i);
    } else {
      const ne: VocabEntry = { w, n: 1, at: now, mine: mineAt(i) };
      byW.set(w, ne);
      v.push(ne);
    }
  });
  saveVocab(v.sort((a, b) => b.at - a.at));
}
