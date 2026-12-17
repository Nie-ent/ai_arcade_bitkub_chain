"use client";

import { useEffect, useRef, useState } from "react";

export type ChatMsg = { id: number; by: number; name: string; text: string; at: number };

const COLORS = ["text-cyan-300", "text-yellow-300", "text-pink-300", "text-green-300", "text-orange-300", "text-violet-300", "text-sky-300", "text-lime-300", "text-rose-300"];

/** Chat box for an online room: the last messages and a one-line input. */
export function RoomChat({ chat, me, onSend }: { chat: ChatMsg[]; me: number; onSend: (text: string) => Promise<string | null> }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const lastId = chat.at(-1)?.id ?? 0;

  // keep the newest message in view
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    const error = await onSend(t);
    setBusy(false);
    setErr(error);
    if (!error) setText("");
  };

  return (
    <div className="pixel-panel flex flex-col gap-2 p-2">
      <div ref={box} className="flex max-h-28 min-h-10 flex-col gap-0.5 overflow-y-auto px-1 text-sm">
        {chat.length === 0 && <span className="text-white/40">💬 Say hi to the room…</span>}
        {chat.map((m) => (
          <div key={m.id} className="break-words leading-snug">
            <b className={COLORS[m.by % COLORS.length]}>
              {m.name}
              {m.by === me ? " (you)" : ""}:
            </b>{" "}
            <span className="text-white/90">{m.text}</span>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={120}
          enterKeyHint="send"
          placeholder="💬 Chat…"
          aria-label="Chat message"
          className="min-w-0 flex-1 border-2 border-white/20 bg-black/40 px-2 py-1.5 text-sm outline-none focus:border-yellow-300"
        />
        <button disabled={busy || !text.trim()} className="pixel-btn bg-cyan-400 px-3 text-sm font-bold text-black disabled:opacity-40">
          {busy ? "…" : "Send"}
        </button>
      </form>
      {err && <p className="text-center text-xs font-bold text-red-300">{err}</p>}
    </div>
  );
}
