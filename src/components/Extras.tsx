"use client";

import { useState } from "react";
import { BOX_COST, OUTFITS, cleanName, openBox, type OutfitId, type Progress } from "@/lib/progress";

export function NameModal({ initial, onSave, onClose }: { initial: string; onSave: (n: string) => void; onClose?: () => void }) {
  const [v, setV] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = cleanName(v);
    if (!r.ok) return setErr(r.reason);
    onSave(r.name);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
      <form onSubmit={submit} className="pixel-panel w-full max-w-sm animate-[pop_0.3s_ease-out] p-5">
        <h3 className="text-xl font-black text-cyan-300">What should the golem call you?</h3>
        <p className="mt-1 text-sm text-white/70">Shown on the on-chain leaderboard. You can change it later.</p>
        <input
          autoFocus
          value={v}
          maxLength={16}
          onChange={(e) => {
            setV(e.target.value);
            setErr(null);
          }}
          className="mt-3 w-full rounded-md border-2 border-white/20 bg-black/40 px-4 py-3 text-xl font-bold outline-none focus:border-cyan-400"
        />
        {err && <p className="mt-2 text-sm font-bold text-red-300">{err}</p>}
        <div className="mt-4 flex justify-end gap-3">
          {onClose && (
            <button type="button" onClick={onClose} className="px-3 text-white/70 underline">
              Cancel
            </button>
          )}
          <button className="pixel-btn bg-fuchsia-500 px-5 py-2 text-lg font-black">Save</button>
        </div>
      </form>
    </div>
  );
}

export function Wardrobe({ progress, onChange }: { progress: Progress; onChange: (p: Progress) => void }) {
  const [opened, setOpened] = useState<string | null>(null);
  const open = () => {
    const { next, got } = openBox(progress);
    if (next === progress) return;
    onChange(next);
    setOpened(got ? `🎉 New outfit: ${OUTFITS[got].name}!` : "You own every outfit: +25 coins back");
    setTimeout(() => setOpened(null), 2500);
  };
  return (
    <div className="pixel-panel p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-black">🧙 Wardrobe</h3>
        <span className="rounded bg-yellow-400/15 px-2 py-0.5 text-base font-black text-yellow-300">🪙 {progress.coins}</span>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {(Object.keys(OUTFITS) as OutfitId[]).map((id) => {
          const own = progress.owned.includes(id);
          const on = progress.equipped === id;
          return (
            <button
              key={id}
              disabled={!own}
              onClick={() => onChange({ ...progress, equipped: id })}
              className={`flex flex-col items-center rounded-md border-2 p-1.5 text-center ${on ? "border-cyan-400 bg-cyan-400/10" : "border-white/10"} ${own ? "" : "opacity-40"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={OUTFITS[id].img} alt="" className={`pixel h-10 w-10 ${own ? "" : "brightness-0"}`} />
              <span className="mt-1 text-[11px] font-bold leading-tight">{own ? OUTFITS[id].name : "???"}</span>
              <span className="text-[10px] leading-tight text-white/60">{OUTFITS[id].bonus}</span>
            </button>
          );
        })}
      </div>
      <button
        onClick={open}
        disabled={progress.coins < BOX_COST}
        className="pixel-btn mt-3 w-full bg-yellow-400 py-2 text-base font-black text-black disabled:opacity-40"
      >
        🎁 Open mystery box ({BOX_COST} 🪙)
      </button>
      <p className="mt-1 text-center text-[11px] text-white/50">Coins are earned in-game only. Beat the golem to earn more.</p>
      {opened && <p className="mt-2 animate-[pop_0.3s_ease-out] text-center font-black text-yellow-300">{opened}</p>}
    </div>
  );
}
