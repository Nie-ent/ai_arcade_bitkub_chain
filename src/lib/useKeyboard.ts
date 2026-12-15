"use client";

import { useEffect, useState } from "react";

/**
 * On touch devices, typing opens the on-screen keyboard. iOS Safari does not shrink the layout
 * viewport and scrolls the page to the input instead, so we detect "typing" by input focus (plus
 * visualViewport shrink as a backup), lock page scroll, and report the visible area above the keyboard.
 */
export function useKeyboard() {
  const [kb, setKb] = useState<{ open: boolean; top: number; height: number }>({ open: false, top: 0, height: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    const touch = () => window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
    let focused = false;
    let timers: number[] = [];
    let blurTimer = 0;
    const update = () => {
      const h = vv?.height ?? window.innerHeight;
      const shrunk = window.innerHeight - h > 140;
      const open = touch() && (focused || shrunk);
      document.documentElement.classList.toggle("kb-lock", open);
      if (open && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0);
      setKb({ open, top: open ? (vv?.offsetTop ?? 0) : 0, height: h });
    };
    const settle = () => {
      timers.forEach(clearTimeout);
      timers = [0, 60, 150, 300, 600].map((ms) => window.setTimeout(update, ms));
    };
    const isField = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
    const onIn = (e: FocusEvent) => {
      if (isField(e.target)) {
        clearTimeout(blurTimer);
        focused = true;
        settle();
      }
    };
    const onOut = (e: FocusEvent) => {
      if (isField(e.target)) {
        // brief blurs (re-render, submit) should not make the layout jump
        clearTimeout(blurTimer);
        blurTimer = window.setTimeout(() => {
          focused = false;
          settle();
        }, 350);
      }
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(blurTimer);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("scroll", update);
      document.documentElement.classList.remove("kb-lock");
    };
  }, []);
  return kb;
}
