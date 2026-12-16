"use client";

/** Full-screen "NEW CURSE" announcement shown before play goes on. */
export function CurseBanner({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/70 animate-[pop_0.35s_ease-out]">
      <div className="mx-4 w-full max-w-md border-4 border-red-400 bg-[#2a0a1e] px-6 py-8 text-center shadow-[6px_6px_0_#07071a]">
        <div className="text-5xl">☠️</div>
        <div className="mt-2 font-pixel text-2xl tracking-widest text-red-300">NEW CURSE!</div>
        <div className="mt-3 font-pixel text-3xl leading-tight text-white">{text}</div>
        <div className="mt-3 text-sm text-white/60">Your next words must follow it.</div>
      </div>
    </div>
  );
}
