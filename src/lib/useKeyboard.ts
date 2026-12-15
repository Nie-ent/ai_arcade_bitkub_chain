"use client";

import { useEffect, useState } from "react";

/** Detects the on-screen keyboard via visualViewport and reports the visible area above it. */
export function useKeyboard() {
  const [kb, setKb] = useState<{ open: boolean; top: number; height: number }>({ open: false, top: 0, height: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const open = window.innerHeight - vv.height > 140 && window.matchMedia("(pointer: coarse)").matches;
      setKb({ open, top: vv.offsetTop, height: vv.height });
      if (open) window.scrollTo(0, 0);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return kb;
}
