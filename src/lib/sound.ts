"use client";

import { useSyncExternalStore } from "react";

/**
 * Game audio: a theme song on the menus, a looping track during play, plus short effects, with a mute switch and separate
 * music / effects volumes saved in localStorage. Browsers block sound until the player taps or
 * types once, so music starts on the first gesture.
 */
export type Sfx = "click" | "correct" | "wrong" | "countdown" | "victory" | "gameover";
export type MusicMode = "menu" | "play" | "off";
type Settings = { muted: boolean; music: number; sfx: number };

const KEY = "wca:sound";
const DEFAULTS: Settings = { muted: false, music: 0.5, sfx: 0.8 };
const SFX_GAIN: Record<Sfx, number> = { click: 0.35, correct: 0.9, wrong: 0.9, countdown: 0.7, victory: 1, gameover: 1 };
// music is quieter during play so the effects stand out
const MUSIC_GAIN: Record<MusicMode, number> = { menu: 0.6, play: 0.35, off: 0 };
const TRACK: Record<Exclude<MusicMode, "off">, string> = { menu: "/audio/theme.mp3", play: "/audio/music.mp3" };

let settings: Settings = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();
let music: HTMLAudioElement | null = null; // the track playing now
const tracks = new Map<string, HTMLAudioElement>();
let mode: MusicMode = "off";
let unlocked = false;
let lastClick = 0;
const pools = new Map<Sfx, HTMLAudioElement[]>();
const playing = new Map<Sfx, HTMLAudioElement>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {}
  // every tap or key press retries the music if the browser blocked it before (cheap when playing)
  const unlock = (e: Event) => {
    if (!e.isTrusted) return;
    unlocked = true;
    if (!music || music.paused) applyMusic();
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

function applyMusic() {
  if (typeof window === "undefined") return;
  const vol = settings.muted ? 0 : settings.music * MUSIC_GAIN[mode];
  if (vol <= 0 || mode === "off") {
    music?.pause();
    return;
  }
  const src = TRACK[mode];
  let next = tracks.get(src);
  if (!next) {
    next = new Audio(src);
    next.loop = true;
    next.preload = "auto";
    tracks.set(src, next);
  }
  if (music && music !== next) {
    // switching screens: stop the other track; the theme starts over each time the menu comes back
    music.pause();
    next.currentTime = 0;
  }
  music = next;
  music.volume = Math.min(1, vol);
  if (unlocked && music.paused) music.play().catch(() => {});
}

export function setMusic(next: MusicMode) {
  load();
  if (mode === next) return;
  mode = next;
  applyMusic();
}

export function sfx(name: Sfx) {
  load();
  if (typeof window === "undefined" || settings.muted || settings.sfx <= 0) return;
  if (name === "click") {
    const t = performance.now();
    if (t - lastClick < 45) return; // fast typing: don't stack clicks
    lastClick = t;
  }
  const pool = pools.get(name) ?? [];
  pools.set(name, pool);
  let a = pool.find((x) => x.paused || x.ended);
  if (!a) {
    if (pool.length >= 4) return;
    a = new Audio(`/audio/${name}.mp3`);
    pool.push(a);
  }
  a.volume = Math.min(1, settings.sfx * SFX_GAIN[name]);
  a.currentTime = 0;
  a.play().catch(() => {});
  playing.set(name, a);
}

/** Stops an effect that may still be playing (e.g. the countdown once the player answers). */
export function stopSfx(name: Sfx) {
  const a = playing.get(name);
  if (a && !a.paused) a.pause();
}

/** Preloads the effects so the first one plays without a delay. */
export function preloadSfx() {
  load();
  if (typeof window === "undefined") return;
  for (const n of Object.keys(SFX_GAIN) as Sfx[]) {
    if (pools.get(n)?.length) continue;
    const a = new Audio(`/audio/${n}.mp3`);
    a.preload = "auto";
    pools.set(n, [a]);
  }
}

export function getSound(): Settings {
  load();
  return settings;
}

export function setSound(patch: Partial<Settings>) {
  load();
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {}
  if (settings.muted) for (const a of playing.values()) a.pause();
  applyMusic();
  listeners.forEach((l) => l());
}

export function useSound(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSound,
    () => DEFAULTS,
  );
}
