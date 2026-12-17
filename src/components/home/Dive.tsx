"use client";
/**
 * Landing intro, second cut (owner, 17 Dec: "the hook dives down into the black encrypted wavy website like it's going
 * underwater but not actually"; then "make the hook on the right, keep it professional"). About 2.8 s.
 * - A single lime hairline (the surface) crosses a black screen, rolling gently. Small mono labels ride it: ED25519
 *   above (the wallet key), SHA-256 below (the one-time keys); desktop only, on phones the mark spans the width.
 * - The mark, at the size and place of the background ASCII mark (right side), drops in flat and solid. Where it
 *   passes under the line it turns into the site's ASCII glyph rendering: the "underwater" look is encryption, not
 *   water. Just under the line the glyphs churn as hex; deeper they settle. The line ripples once.
 * - The camera follows it down: the line and labels rise away, the mark slows into its resting place, and the hero
 *   copy and nav rise in while the overlay fades. The last frame is the background mark on the background's own clock
 *   (`window.__fieldT0`), so the handoff has no jump.
 * Plays only when a visit lands on the home page. Click, key, wheel or touch skips. Reduced motion: never shown.
 * CSS fades the overlay at 7 s if this script never runs. `window.__diveSeek = t` freezes time for QA.
 */
import { useEffect, useRef, useState } from "react";
import { MARK_PATH } from "@/lib/mark";
import { pauseScroll, resumeScroll } from "@/components/shell/SmoothScroll";

const RAMP = " .:-=+*#%@";
const HEX = "0123456789abcdef";
const CW = 10; // the background field's cell size
const CH = 16;
const END = 2.6;
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lin = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const eio = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eout = (k: number) => 1 - Math.pow(1 - k, 3);

type W = Window & { __hkLanding?: string; __diveSeek?: number; __fieldT0?: number };
if (typeof window !== "undefined") (window as W).__hkLanding ??= location.pathname;

// Decided once per page load (React dev runs effects twice, so the effect must not re-decide), cleared when it ends.
let verdict: boolean | null = null;
function shouldPlay() {
  if (typeof window === "undefined") return true;
  if (verdict === null) verdict = (window as W).__hkLanding === "/";
  return verdict;
}

export function Dive() {
  const [on, setOn] = useState(shouldPlay);
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const w = window as W;
    if (!on) return;
    const root = document.documentElement;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      verdict = false;
      setOn(false);
      return;
    }
    if (box.current) box.current.style.animation = "none"; // the script has it: drop the CSS safety fade
    root.classList.add("dive-hold");
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const off = document.createElement("canvas");
    const octx = off.getContext("2d", { willReadFrequently: true })!;
    const mark = new Path2D(MARK_PATH);
    const font = getComputedStyle(root).getPropertyValue("--font-mono").trim() || "monospace";
    const prevOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    pauseScroll();
    scrollTo(0, 0);

    let Wd = 0, Ht = 0, dpr = 1, cols = 0, rows = 0;
    const size = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      Wd = innerWidth;
      Ht = innerHeight;
      cv.width = Math.round(Wd * dpr);
      cv.height = Math.round(Ht * dpr);
      cols = Math.ceil(Wd / CW) + 1;
      rows = Math.ceil(Ht / CH) + 1;
      off.width = cols;
      off.height = rows;
    };
    size();
    addEventListener("resize", size);

    const t0 = performance.now();
    let skipAt = -1, done = false, rose = false;
    const skip = () => {
      if (skipAt < 0) skipAt = (performance.now() - t0) / 1000;
    };
    const ev = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    ev.forEach((e) => addEventListener(e, skip, { passive: true }));

    const rise = () => {
      if (rose) return;
      rose = true;
      root.classList.add("dive-rise");
      requestAnimationFrame(() => root.classList.remove("dive-hold"));
      setTimeout(() => root.classList.remove("dive-rise"), 1800);
    };

    const draw = (t: number, now: number) => {
      const narrow = Wd < 760;
      // the background mark's own clock, so the last frame equals it
      const ft = (now - (w.__fieldT0 ?? t0)) / 1000;
      const markW = narrow ? Wd * 0.95 : Math.min(Wd * 0.38, 720, Ht * 0.82);
      const bgX = narrow ? Wd * 0.55 : Wd * 0.75;
      const bgY = (narrow ? Ht * 0.3 : Ht * 0.47) + Math.sin(ft * 0.21) * 12;
      const tilt = (-14 + Math.sin(ft * 0.13) * 3) * (Math.PI / 180);
      const yaw = Math.sin(ft * 0.17) * 0.3;
      const s = markW / 64;
      const markAlpha = narrow ? 0.38 : 1;

      // ---- the dive (screen space): it accelerates down, hits the surface and loses most of its speed (the drag
      // is the "water"), glides into its resting place, and the surface keeps rising over it (camera going down) ----
      const S0 = Ht * (narrow ? 0.18 : 0.3);
      const y0 = -markW * 0.62;
      const tA = 0.05, T1 = 0.62, tE = tA + T1;
      const vE = (2 * (S0 - y0)) / T1;
      const D = bgY - S0;
      const T2 = Math.max(0.45, (3 * D) / (vE * 0.42));
      const my = t < tE ? y0 + (S0 - y0) * Math.pow(lin(t, tA, tE), 2) : S0 + D * eout(lin(t, tE, tE + T2));
      const cam = (S0 + 50) * eio(lin(t, tE + 0.05, tE + 1.15));
      const surf0 = S0 - cam;
      const since = t - tE + 0.18; // the tip touches a little before the centre crosses
      const surfAt = (x: number) => {
        let y = surf0 + Math.sin(x * 0.011 + t * 1.6) * 2.2 + Math.sin(x * 0.027 - t * 2.3) * 1.1;
        if (since > 0) {
          const d = Math.abs(x - bgX);
          const front = d - since * 520;
          y += 11 * Math.exp(-since * 1.5) * Math.exp(-(front * front) / 9000) * Math.sin(front * 0.045);
          y += 6 * Math.exp(-since * 3) * Math.exp(-(d * d) / (markW * markW * 0.12)); // dent where it went in
        }
        return y;
      };
      const settle = 1 - lin(t, tE + 0.15, tE + 1.2); // refraction dies away as it comes to rest
      const fade = eio(lin(t, 1.8, END)); // overlay out

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, Wd, Ht);

      // ---- below the surface: a sparse field of hex glyphs, slow bands rolling through it ----
      ctx.font = `500 ${CH * 0.72}px ${font}`;
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      const fieldA = (1 - fade) * lin(t, 0.05, 0.5);
      if (fieldA > 0.01) {
        const rOff = cam / CH;
        const r0 = Math.max(0, Math.floor((surf0 - 6) / CH));
        for (let r = r0; r < rows; r++) {
          const rw = r + Math.floor(rOff);
          const y = r * CH - (cam % CH);
          for (let c = 0; c < cols; c++) {
            const x = c * CW;
            const sy = surfAt(x);
            if (y < sy + 4) continue;
            const h = hash(c, rw);
            const band = Math.sin(x * 0.0045 + (y + cam) * 0.016 - t * 1.7);
            const lit = band > 0.86 ? (band - 0.86) / 0.14 : 0;
            if (h < 0.955 && lit * h < 0.45) continue;
            const depth = clamp((y - sy) / 140);
            const a = (h > 0.955 ? 0.07 : 0) + lit * 0.11 * depth;
            if (a < 0.01) continue;
            ctx.fillStyle = `rgba(198,242,74,${(a * fieldA).toFixed(3)})`;
            ctx.fillText(HEX[Math.floor(hash(c + Math.floor(t * 4 * (0.4 + h)), rw) * 16)], x, y);
          }
        }
      }

      // ---- the mark ----
      const cx = bgX, cy = my;
      // coverage at one pixel per cell, exactly as the background field rasterises it
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, cols, rows);
      octx.translate(cx / CW, cy / CH);
      octx.rotate(tilt);
      octx.scale((s * Math.cos(yaw)) / CW, s / CH);
      octx.translate(-32, -32);
      octx.fillStyle = "#fff";
      octx.fill(mark);
      const cov = octx.getImageData(0, 0, cols, rows).data;
      const covAt = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : cov[(r * cols + c) * 4 + 3] / 255);

      // under the line: glyphs (the background's density ramp, light and shine), hex churn just below the surface
      ctx.font = `500 ${CH * 0.78}px ${font}`;
      const sweep = ((ft % 7) / 7) * 2.4 - 0.7;
      const glyphA = markAlpha * (1 - fade * 0.5);
      for (let r = 0; r < rows; r++) {
        const y = r * CH;
        const dx = Math.sin(r * 0.55 + t * 7) * 7 * settle + Math.sin(r * 0.21 - t * 3) * 4 * settle;
        for (let c = 0; c < cols; c++) {
          const a = cov[(r * cols + c) * 4 + 3] / 255;
          if (a <= 0.04) continue;
          const x = c * CW;
          const depth = y + CH / 2 - surfAt(x);
          if (depth < 0) continue;
          const h = hash(c, r);
          const u = x / Wd - (y / Ht) * 0.45;
          const shine = Math.exp(-((u - sweep) ** 2) / 0.004);
          const light = 0.5 + 0.5 * Math.max(-1, Math.min(1, ((cx - x) * 0.55 + (cy - y)) / (markW * 0.45)));
          const wave = 0.12 * Math.sin((x * 0.8 + y) / 70 - ft * 1.4);
          const rim = a * (1 - covAt(c - 1, r - 1));
          const lum = Math.min(1, a * (0.46 + 0.4 * light + wave) + shine * 0.5 + rim * 0.3);
          const churn = depth < 90 && h > depth / 90;
          const ch = churn ? HEX[Math.floor(hash(c + Math.floor(t * 18), r) * 16)] : RAMP[Math.max(1, Math.min(RAMP.length - 1, Math.round(lum * (RAMP.length - 1))))];
          const alpha = (0.18 + lum * 0.62 + (churn ? 0.15 : 0)) * glyphA;
          const white = Math.min(1, shine * 0.8 + rim * 0.3 + (churn ? 0.45 : 0));
          ctx.fillStyle = `rgba(${Math.round(198 + 57 * white)},${Math.round(242 + 13 * white)},${Math.round(74 + 181 * white)},${alpha.toFixed(3)})`;
          ctx.fillText(ch, x + dx * clamp(depth / 60), y);
        }
      }

      // above the line: the flat mark, clipped by the rolling surface
      if (surf0 > -40) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(Wd, -10);
        for (let x = Wd; x >= -8; x -= 8) ctx.lineTo(x, surfAt(x));
        ctx.closePath();
        ctx.clip();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.scale(s * Math.cos(yaw), s);
        ctx.translate(-32, -32);
        ctx.fillStyle = `rgba(198,242,74,${markAlpha === 1 ? 1 : 0.6})`;
        ctx.fill(mark);
        ctx.restore();
      }

      // the surface line and its labels
      const lineA = lin(t, 0.0, 0.35) * clamp((surf0 + 30) / 60);
      if (lineA > 0.01) {
        ctx.beginPath();
        for (let x = 0; x <= Wd + 8; x += 6) {
          const y = surfAt(x);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(198,242,74,${(0.7 * lineA).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        const lx = Math.max(32, (Wd - 1280) / 2 + 32);
        if (!narrow) {
        ctx.font = `500 11px ${font}`;
        ctx.textBaseline = "alphabetic";
        ctx.letterSpacing = "0.18em";
        ctx.fillStyle = `rgba(236,238,232,${(0.42 * lineA).toFixed(3)})`;
        ctx.fillText("ED25519 · WALLET KEY", lx, surfAt(lx) - 12);
        ctx.textBaseline = "top";
        ctx.fillStyle = `rgba(198,242,74,${(0.8 * lineA).toFixed(3)})`;
        ctx.fillText("SHA-256 · ONE-TIME KEYS", lx, surfAt(lx) + 12);
        ctx.letterSpacing = "0px";
        } // phones: the mark spans the width, so no labels
      }
    };

    let raf = 0;
    const frame = (now: number) => {
      const seek = w.__diveSeek;
      let t = seek ?? (now - t0) / 1000;
      if (skipAt >= 0 && seek === undefined) t = Math.max(t, 1.75 + (t - skipAt) * 2.5);
      if (box.current) box.current.style.backgroundColor = `rgba(7,8,10,${(1 - eio(lin(t, 1.8, END))).toFixed(3)})`;
      if (t >= 1.75 && seek === undefined) rise();
      draw(Math.min(t, END), now);
      if (t >= END && seek === undefined) {
        done = true;
        verdict = false;
        setOn(false);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", size);
      ev.forEach((e) => removeEventListener(e, skip));
      root.style.overflow = prevOverflow;
      resumeScroll();
      if (performance.now() - t0 > 300) verdict = false; // left mid-intro (not React's dev double run)
      if (!done) root.classList.remove("dive-hold");
    };
  }, [on]);

  if (!on) return null;
  return (
    <div ref={box} className="dive" aria-hidden>
      <canvas ref={ref} />
    </div>
  );
}
