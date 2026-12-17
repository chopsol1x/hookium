"use client";
/**
 * Smooth scrolling (owner, 17 Dec: "add smoother scrolling"). Lenis, the same setup as Klaxon/Covra: wheel and trackpad
 * input glides to a stop instead of stepping; touch keeps the phone's native momentum (Lenis leaves touch alone by
 * default, which is what feels right on phones). Off under reduced motion.
 * - Route change jumps to the top at once (no glide across a new page).
 * - `pauseScroll()` / `resumeScroll()` for the landing intro; `[data-lenis-prevent]` keeps inner scrollers native.
 */
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

let lenis: Lenis | null = null;
let paused = false;

export function pauseScroll() {
  paused = true;
  lenis?.stop();
}
export function resumeScroll() {
  paused = false;
  lenis?.start();
}

export function SmoothScroll() {
  const pathname = usePathname();
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const l = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      wheelMultiplier: 0.9,
      // the wallet picker and anything marked data-lenis-prevent scroll natively
      prevent: (node) => !!node.closest?.(".wallet-adapter-modal, [data-lenis-prevent]"),
    });
    lenis = l;
    if (paused) l.stop();
    let id = 0;
    const raf = (time: number) => {
      l.raf(time);
      id = requestAnimationFrame(raf);
    };
    id = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(id);
      l.destroy();
      if (lenis === l) lenis = null;
    };
  }, []);
  useEffect(() => {
    lenis?.scrollTo(0, { immediate: true, force: true });
  }, [pathname]);
  return null;
}
