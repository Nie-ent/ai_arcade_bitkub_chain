"use client";

/** Full-screen boss attack effects (pixel style, < 1s). Render with a changing key to replay. */
export type AttackKind = "rock" | "claw" | "quake";
export const ATTACKS: AttackKind[] = ["rock", "claw", "quake"];

export default function BossAttack({ kind }: { kind: AttackKind }) {
  if (kind === "rock")
    return (
      <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/rock.png" alt="" className="pixel absolute left-1/2 top-[28%] h-24 w-24 -translate-x-1/2 animate-[rockfly_0.38s_ease-in_forwards]" />
        <svg viewBox="0 0 64 64" shapeRendering="crispEdges" className="absolute left-1/2 top-1/2 h-[70vmin] w-[70vmin] -translate-x-1/2 -translate-y-1/2 opacity-0 animate-[crack_0.9s_ease-out_0.33s_forwards]">
          <g fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="square">
            <path d="M32 32 L26 22 L28 14 L22 4" />
            <path d="M32 32 L42 26 L50 28 L60 20" />
            <path d="M32 32 L36 44 L32 52 L36 62" />
            <path d="M32 32 L20 36 L12 34 L2 40" />
            <path d="M32 32 L40 38 L46 48" />
            <path d="M26 22 L18 20" />
            <path d="M42 26 L44 16" />
          </g>
          <circle cx="32" cy="32" r="4" fill="#fff" opacity="0.8" />
        </svg>
        <div className="absolute inset-0 animate-[impact_0.5s_ease-out_0.33s_both] bg-white/40" />
      </div>
    );
  if (kind === "claw")
    return (
      <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" shapeRendering="crispEdges" className="absolute inset-0 h-full w-full animate-[clawfade_0.85s_ease-out_forwards]">
          {[0, 1, 2].map((i) => (
            <g key={i}>
              <path d={`M${18 + i * 18} 8 L${44 + i * 18} 92`} stroke="#07071a" strokeWidth="7" pathLength={1} strokeDasharray="1" strokeDashoffset="1" className="animate-[slash_0.18s_ease-out_forwards]" style={{ animationDelay: `${i * 0.06}s` }} />
              <path d={`M${18 + i * 18} 8 L${44 + i * 18} 92`} stroke="#ff4040" strokeWidth="4.5" pathLength={1} strokeDasharray="1" strokeDashoffset="1" className="animate-[slash_0.18s_ease-out_forwards]" style={{ animationDelay: `${i * 0.06}s` }} />
              <path d={`M${18 + i * 18} 8 L${44 + i * 18} 92`} stroke="#fff" strokeWidth="1.2" pathLength={1} strokeDasharray="1" strokeDashoffset="1" className="animate-[slash_0.18s_ease-out_forwards]" style={{ animationDelay: `${i * 0.06}s` }} />
            </g>
          ))}
        </svg>
        <div className="absolute inset-0 animate-[impact_0.45s_ease-out_0.1s_both] bg-red-600/40" />
      </div>
    );
  // quake: ground slam shockwave + falling debris
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      <div className="absolute bottom-[18%] left-1/2 h-10 w-10 -translate-x-1/2 border-4 border-yellow-300 [image-rendering:pixelated] animate-[shockwave_0.6s_ease-out_forwards]" />
      {[8, 22, 37, 55, 70, 86].map((x, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={x} src="/assets/rock.png" alt="" className="pixel absolute -top-10 h-6 w-6 animate-[debris_0.8s_ease-in_forwards]" style={{ left: `${x}%`, animationDelay: `${(i % 3) * 0.08}s` }} />
      ))}
      <div className="absolute inset-0 animate-[impact_0.5s_ease-out_both] bg-yellow-200/25" />
    </div>
  );
}
