"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { loadVocab } from "@/lib/vocab";

type Gloss = { th: string; pos: string; ex: string };
const memo = new Map<string, Gloss | null>();

/** A word in the chain you can tap to see its Thai meaning (yours, the golem's or a friend's). */
export function TapWord({ word, className, children }: { word: string; className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [g, setG] = useState<Gloss | null | undefined>(undefined);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const show = () => {
    setOpen((o) => !o);
    if (g !== undefined) return;
    const cached = memo.get(word) ?? loadVocab().find((e) => e.w === word && e.th);
    if (cached) {
      setG(cached as Gloss);
      return;
    }
    fetch("/api/vocab", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ words: [word] }) })
      .then((r) => r.json())
      .then((d: { glosses?: Record<string, Gloss | null> }) => {
        const v = d.glosses?.[word] ?? null;
        memo.set(word, v);
        setG(v);
      })
      .catch(() => setG(null));
  };

  return (
    <span ref={ref} className="relative inline-block">
      <button type="button" onClick={show} className={`${className ?? ""} cursor-help underline decoration-dotted decoration-white/30 underline-offset-4`}>
        {children ?? word}
      </button>
      {open && (
        <span className="absolute bottom-full left-1/2 z-40 mb-2 w-max max-w-[15rem] -translate-x-1/2 rounded-md border-2 border-yellow-300 bg-[#141433] px-3 py-2 text-left text-sm shadow-[3px_3px_0_#07071a]">
          <span className="block font-pixel text-base text-cyan-200">
            {word} {g?.pos && <span className="text-xs italic text-white/50">{g.pos}</span>}
          </span>
          <span className="block text-yellow-200">{g === undefined ? "…" : g ? g.th : "No translation right now"}</span>
          {g?.ex && <span className="mt-1 block text-xs text-white/60">{g.ex}</span>}
        </span>
      )}
    </span>
  );
}
