"use client";
/**
 * Landing intro (owner, 17 Dec): the hook dives into a black, wavy sea of encrypted glyphs, "like going underwater but
 * not actually". About 3.6 s, then the site shows through.
 * - 0.25 to 1.05 s: the lime mark falls onto a perspective surface of hex glyphs that rolls in sine waves.
 * - 1.05 s: impact. Ripple rings run out across the surface, hex glyphs splash up and fall back.
 * - 1.2 to 2.8 s: the camera follows it down. The surface rises off the top, the screen fills with a refracted glyph
 *   field, and the submerged part of the mark wobbles in horizontal strips (refraction, no blue, no water).
 * - 2.6 to 3.6 s: the glyph field thins out, the overlay fades, and the mark hands over to the background ASCII mark
 *   at the same spot (AsciiField re-decodes on the `hookium:dive` event).
 * Plays only when the visit LANDS on the home page (not on client navigation back to it). Click, key, wheel or touch
 * skips it. Reduced motion: never shown. CSS fades the overlay out at 7 s even if this script fails.
 * `window.__diveSeek = t` freezes time for QA.
 */
import { useEffect, useRef, useState } from "react";
import { MARK_PATH } from "@/lib/mark";

const HEX = "0123456789abcdef";
const END = 3.6;
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lin = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const eio = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eout = (k: number) => 1 - Math.pow(1 - k, 3);

type W = Window & { __hkLanding?: string; __diveSeek?: number };
// The path the visit landed on (also set in Providers, whichever module runs first wins).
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
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      verdict = false;
      setOn(false);
      return;
    }
    if (box.current) box.current.style.animation = "none"; // the script has it: drop the CSS safety fade
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const sprite = document.createElement("canvas");
    const sctx = sprite.getContext("2d")!;
    const mark = new Path2D(MARK_PATH);
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace";
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    scrollTo(0, 0);

    let Wd = 0, Ht = 0, dpr = 1;
    const size = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      Wd = innerWidth;
      Ht = innerHeight;
      cv.width = Math.round(Wd * dpr);
      cv.height = Math.round(Ht * dpr);
    };
    size();
    addEventListener("resize", size);

    // splash glyphs, seeded once
    const splash = Array.from({ length: 46 }, (_, i) => ({
      vx: (hash(i, 1) - 0.5) * 2,
      vy: 0.55 + hash(i, 2) * 0.75,
      ch: HEX[Math.floor(hash(i, 3) * 16)],
      big: hash(i, 4) > 0.75,
    }));

    let skipAt = -1, done = false, fired = false;
    const t0 = performance.now();
    const skip = () => {
      if (skipAt < 0) skipAt = (performance.now() - t0) / 1000;
    };
    const ev = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    ev.forEach((e) => addEventListener(e, skip, { passive: true }));

    const draw = (t: number) => {
      const narrow = Wd < 760;
      const fs = narrow ? 11 : 13;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, Wd, Ht);
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";

      const tI = 1.05; // impact
      const cam = eio(lin(t, 1.2, 2.8));
      const horizon = Ht * (0.62 - 0.95 * cam);
      const thin = lin(t, 2.55, 3.4); // glyphs drop out
      const fieldA = 1 - thin;
      const markM = narrow ? Math.min(Wd * 0.34, 150) : Math.min(Ht * 0.2, 170);

      // where the background mark sits (AsciiField)
      const bgW = narrow ? Wd * 0.95 : Math.min(Wd * 0.38, 720, Ht * 0.82);
      const bgX = narrow ? Wd * 0.55 : Wd * 0.75;
      const bgY = narrow ? Ht * 0.3 : Ht * 0.47;

      // impact point and ripple
      const ix = Wd / 2, iy = Ht * 0.62;
      const since = t - tI;
      const ripple = (x: number, y: number) => {
        if (since < 0) return 0;
        const d = Math.hypot(x - ix, (y - iy) * 3.2);
        let s = 0;
        for (let k = 0; k < 3; k++) {
          const tk = since - k * 0.16;
          if (tk <= 0) continue;
          const front = tk * 820;
          const x0 = d - front;
          s += Math.exp(-(x0 * x0) / 1800) * Math.exp(-tk * 1.4) * (1 - k * 0.25);
        }
        return s;
      };

      // ---- the mark: submerged strips are painted first (glyphs roll over them), the dry part last ----
      const fall = lin(t, 0.25, tI);
      const sink = eout(lin(t, tI, 2.9));
      let mx: number, my: number, ms: number, rot: number;
      if (t < tI) {
        mx = Wd / 2;
        my = mix(-markM, iy - markM * 0.05, fall * fall);
        ms = markM;
        rot = mix(-0.35, 0, eout(fall));
      } else {
        const hand = eio(lin(t, 1.5, 3.0));
        mx = mix(Wd / 2, bgX, hand);
        my = Math.min(horizon + Ht * 0.83 * sink, mix(iy + markM * 0.3, bgY, hand) + (1 - hand) * Ht * 0.08);
        my = mix(my, bgY, hand * hand);
        ms = mix(markM, bgW, hand);
        rot = mix(0, (-14 * Math.PI) / 180, hand);
      }
      const markA = 1 - lin(t, 2.7, 3.25);
      const paintMark = (sub: boolean) => {
      if (markA > 0 && my > -ms) {
        // rasterise the mark into a sprite, then copy it in strips: below the surface each strip wobbles
        const S = Math.ceil(ms * 1.5 * dpr);
        if (sprite.width !== S) { sprite.width = S; sprite.height = S; }
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.clearRect(0, 0, S, S);
        sctx.translate(S / 2, S / 2);
        sctx.rotate(rot);
        sctx.scale((ms * dpr) / 64, (ms * dpr) / 64);
        sctx.translate(-32, -32);
        sctx.fillStyle = "#c6f24a";
        sctx.fill(mark);
        const top = my - (S / dpr) / 2, left = mx - (S / dpr) / 2;
        const strip = 3;
        const under = t >= tI - 0.04;
        ctx.globalAlpha = markA;
        for (let sy = 0; sy < S / dpr; sy += strip) {
          const y = top + sy;
          const below = under && y > horizon + Math.sin(y * 0.05 + t * 2.2) * 6 - 4;
          const k = below ? clamp((y - horizon) / 60) : 0;
          const dx = below ? (Math.sin(y * 0.06 + t * 7) * 7 + Math.sin(y * 0.021 - t * 3) * 6) * k : 0;
          if (below !== sub) continue;
          ctx.globalAlpha = markA * (below ? mix(1, 0.62, k) : 1);
          ctx.drawImage(sprite, 0, sy * dpr, S, strip * dpr, left + dx, y, S / dpr, strip);
        }
        ctx.globalAlpha = 1;
      }
      };
      paintMark(true);

      // ---- underwater field: refracted, rising hex glyphs (only below the surface) ----
      const uw = Math.max(0, horizon + Ht * 0.38); // surface band depth
      if (uw < Ht && fieldA > 0) {
        const cw = narrow ? 11 : 13, ch = narrow ? 16 : 19;
        ctx.font = `500 ${fs}px ${font}`;
        const shift = cam * Ht * 0.95; // camera travel, so the field scrolls up with the surface
        const r0 = Math.floor((uw + shift) / ch);
        for (let r = r0; r * ch - shift < Ht + ch; r++) {
          const y = r * ch - shift;
          if (y < uw) continue;
          const bend = Math.sin(y * 0.018 + t * 2.4) * 7 + Math.sin(y * 0.041 - t * 3.1) * 3;
          for (let c = 0; c * cw < Wd + cw; c++) {
            const h = hash(c, r);
            if (h < thin * 1.05) continue;
            const flick = hash(c + Math.floor(t * 9 + h * 30), r);
            const glyph = HEX[Math.floor(flick * 16)];
            const crest = 0.5 + 0.5 * Math.sin(c * 0.22 + r * 0.31 - t * 3.6 + h * 2);
            const fadeIn = clamp((y - uw) / (Ht * 0.25));
            let a = (0.05 + 0.16 * crest * crest + (h > 0.985 ? 0.35 : 0)) * fadeIn * fieldA;
            a += ripple(c * cw, y) * 0.3 * fieldA;
            if (a < 0.012) continue;
            ctx.fillStyle = `rgba(198,242,74,${a.toFixed(3)})`;
            ctx.fillText(glyph, c * cw + cw / 2 + bend, y);
          }
        }
      }

      // ---- the surface: perspective rows of hex glyphs rolling in waves ----
      if (horizon > -Ht * 0.45 && fieldA > 0) {
        const N = 26;
        for (let i = 0; i < N; i++) {
          const z = i / (N - 1); // 0 far, 1 near
          const yb = horizon + Ht * 0.38 * Math.pow(z, 1.7);
          const sp = mix(7, narrow ? 14 : 17, z); // glyph spacing
          const amp = mix(1.2, 11, z);
          const size2 = mix(8, fs + 3, z);
          ctx.font = `500 ${size2.toFixed(1)}px ${font}`;
          const n = Math.ceil(Wd / sp) + 2;
          const off = (t * mix(14, 40, z)) % sp;
          for (let j = -1; j < n; j++) {
            const x = j * sp + off;
            const ph = x * mix(0.05, 0.012, z) + t * 2.2 + i * 0.7;
            const rp = ripple(x, yb);
            const y = yb + Math.sin(ph) * amp + Math.sin(ph * 0.47 - t) * amp * 0.5 - rp * 22 * mix(0.4, 1, z);
            const crest = 0.5 + 0.5 * Math.cos(ph);
            const h = hash(j + Math.floor(t * 6 * (0.5 + hash(j, i))), i);
            let a = (0.08 + 0.5 * z) * (0.35 + 0.65 * crest) + rp * 0.6;
            a *= fieldA * clamp(1 - Math.abs(x - Wd / 2) / (Wd * 0.75)) * 0.95 + 0.05 * fieldA;
            if (a < 0.015) continue;
            const white = clamp(rp * 0.9 + (crest > 0.96 && z > 0.5 ? 0.3 : 0));
            ctx.fillStyle = `rgba(${Math.round(198 + 57 * white)},${Math.round(242 + 13 * white)},${Math.round(74 + 181 * white)},${clamp(a).toFixed(3)})`;
            ctx.fillText(HEX[Math.floor(h * 16)], x, y);
          }
        }
      }

      paintMark(false); // the part above the surface goes on top of the glyphs

      // ---- splash: hex glyphs thrown up from the impact ----
      if (since > 0 && since < 1.3) {
        ctx.font = `600 ${fs + 2}px ${font}`;
        for (const p of splash) {
          const vx = p.vx * 260, vy = -p.vy * 620;
          const x = ix + vx * since;
          const y = iy + vy * since + 0.5 * 1500 * since * since - cam * Ht * 0.95;
          if (y > iy - cam * Ht * 0.95 + 10) continue;
          const a = (1 - since / 1.3) * (p.big ? 1 : 0.65);
          ctx.fillStyle = `rgba(${p.big ? "240,255,200" : "198,242,74"},${a.toFixed(3)})`;
          ctx.fillText(p.ch, x, y);
        }
        // the impact flash ring on the surface
        const k = lin(since, 0, 0.5);
        if (k < 1) {
          ctx.strokeStyle = `rgba(230,255,170,${(0.55 * (1 - k)).toFixed(3)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(ix, iy - cam * Ht * 0.95, 20 + k * 260, (20 + k * 260) / 3.2, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    };

    let raf = 0;
    const frame = (now: number) => {
      const seek = w.__diveSeek;
      let t = seek ?? (now - t0) / 1000;
      if (skipAt >= 0 && seek === undefined) t = Math.max(t, 2.6 + (t - skipAt) * 2.5);
      // overlay background fades as the field thins
      const bgA = 1 - eio(lin(t, 2.65, END));
      if (box.current) box.current.style.backgroundColor = `rgba(7,8,10,${bgA.toFixed(3)})`;
      if (!fired && t >= 2.45) {
        fired = true;
        dispatchEvent(new Event("hookium:dive"));
      }
      draw(Math.min(t, END));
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
      if (performance.now() - t0 > 300) verdict = false; // left mid-intro (not React's dev double run)
      if (!done && !fired) dispatchEvent(new Event("hookium:dive"));
    };
  }, [on]);

  if (!on) return null;
  return (
    <div ref={box} className="dive" aria-hidden>
      <canvas ref={ref} />
    </div>
  );
}
