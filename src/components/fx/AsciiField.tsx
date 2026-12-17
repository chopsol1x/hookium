"use client";
/**
 * Site-wide background (BUILD_CONTEXT H6, the owner's preferred ASCII field from Harbor/Klaxon): the Hookium mark drawn
 * in lime mono glyphs (they read as hash output, which is what a one-time key is), tilted, on the right, slowly rocking
 * with a fake 3D yaw, over sparse glyph dust drifting up.
 * - The mark is rasterised each frame at one pixel per character cell; coverage picks a glyph from a density ramp.
 * - A shine band sweeps every ~7 s.
 * - First visit of a session: the glyphs decode in over ~1.6 s. The cursor brightens glyphs near it (fine pointers).
 * - Inner pages at about half strength; phones lower, centred and faint. ~30 fps, paused when hidden, one still frame
 *   under reduced motion, `window.__fieldSeek = t` freezes time for QA.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { MARK_PATH } from "@/lib/mark";

const RAMP = " .:-=+*#%@";
const NOISE = "01<>/\\|+-=*#%@$&";
const CW = 10;
const CH = 16;
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function AsciiField() {
  const ref = useRef<HTMLCanvasElement>(null);
  const path = usePathname();
  const home = useRef(path === "/");
  home.current = path === "/";

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const off = document.createElement("canvas");
    const octx = off.getContext("2d", { willReadFrequently: true })!;
    const mark = new Path2D(MARK_PATH);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = matchMedia("(pointer: fine)").matches;
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace";
    const t0 = performance.now();
    let fresh = !sessionStorage.getItem("hookium:field");
    // The landing intro hands its mark over here: decode the glyph mark in from that moment.
    let introAt = 0.15;
    const onDive = () => {
      fresh = true;
      introAt = (performance.now() - t0) / 1000;
    };
    addEventListener("hookium:dive", onDive);
    sessionStorage.setItem("hookium:field", "1");

    let W = 0, H = 0, cols = 0, rows = 0, dpr = 1;
    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = innerWidth;
      H = innerHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cols = Math.ceil(W / CW) + 1;
      rows = Math.ceil(H / CH) + 1;
      off.width = cols;
      off.height = rows;
    };
    size();
    addEventListener("resize", size);

    const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, on: 0, ton: 0 };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      mouse.tx = e.clientX;
      mouse.ty = e.clientY;
      if (mouse.ton === 0) {
        mouse.x = mouse.tx;
        mouse.y = mouse.ty;
      }
      mouse.ton = 1;
    };
    const leave = () => (mouse.ton = 0);
    if (fine) {
      addEventListener("pointermove", move, { passive: true });
      document.documentElement.addEventListener("pointerleave", leave);
    }
    let dim = home.current ? 1 : 0.5;

    const draw = (t: number) => {
      const narrow = W < 760;
      const sy = scrollY;
      dim += ((home.current ? 1 : 0.5) - dim) * 0.08;
      mouse.x += (mouse.tx - mouse.x) * 0.15;
      mouse.y += (mouse.ty - mouse.y) * 0.15;
      mouse.on += (mouse.ton - mouse.on) * 0.08;

      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, cols, rows);
      const markW = narrow ? W * 0.95 : Math.min(W * 0.38, 720, H * 0.82);
      const cx = narrow ? W * 0.55 : W * 0.75;
      const cy = (narrow ? H * 0.3 : H * 0.47) + Math.sin(t * 0.21) * 12 - Math.min(sy, H) * 0.14;
      const tilt = (-14 + Math.sin(t * 0.13) * 3) * (Math.PI / 180);
      const yaw = Math.sin(t * 0.17) * 0.3;
      const s = markW / 64;
      octx.translate(cx / CW, cy / CH);
      octx.rotate(tilt);
      octx.scale((s * Math.cos(yaw)) / CW, s / CH);
      octx.translate(-32, -32);
      octx.fillStyle = "#fff";
      octx.fill(mark);
      const cov = octx.getImageData(0, 0, cols, rows).data;
      const covAt = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : cov[(r * cols + c) * 4 + 3] / 255);


      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.font = `500 ${CH * 0.78}px ${font}`;
      ctx.textBaseline = "top";
      const intro = fresh && !reduce ? Math.min(1, Math.max(0, (t - introAt) / 1.3)) : 1;
      const markAlpha = dim * (narrow ? 0.38 : 1) * (1 - Math.min(Math.max((sy - H * 0.35) / H, 0), 1) * 0.55);
      const sweep = ((t % 7) / 7) * 2.4 - 0.7;
      const drift = t * 0.35;
      const mr = 190;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * CW, y = r * CH;
          const a = cov[(r * cols + c) * 4 + 3] / 255;
          const h = hash(c, r);
          let lit = 0;
          if (mouse.on > 0.01) {
            const dx = x - mouse.x, dy = y - mouse.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < mr * mr) lit = (1 - Math.sqrt(d2) / mr) * mouse.on;
          }
          if (a > 0.04) {
            const settled = h < intro;
            const u = x / W - (y / H) * 0.45;
            const shine = Math.exp(-((u - sweep) ** 2) / 0.004);
            const light = 0.5 + 0.5 * Math.max(-1, Math.min(1, ((cx - x) * 0.55 + (cy - y)) / (markW * 0.45)));
            const wave = 0.12 * Math.sin((x * 0.8 + y) / 70 - t * 1.4);
            const rim = a * (1 - covAt(c - 1, r - 1));
            const lum = Math.min(1, a * (0.46 + 0.4 * light + wave) + shine * 0.5 + lit * 0.35 + rim * 0.3);
            let ch: string;
            if (!settled) ch = NOISE[Math.floor(hash(c + Math.floor(t * 20), r) * NOISE.length)];
            else if (h < 0.03 && Math.sin(t * 3 + h * 90) > 0.6) ch = NOISE[Math.floor(hash(c, r + Math.floor(t * 8)) * NOISE.length)];
            else ch = RAMP[Math.max(1, Math.min(RAMP.length - 1, Math.round(lum * (RAMP.length - 1))))];
            const alpha = (settled ? 0.18 + lum * 0.62 : 0.25 * intro + 0.1) * markAlpha;
            const white = Math.min(1, shine * 0.8 + lit * 0.5 + rim * 0.3);
            ctx.fillStyle = `rgba(${Math.round(198 + 57 * white)},${Math.round(242 + 13 * white)},${Math.round(74 + 181 * white)},${alpha.toFixed(3)})`;
            ctx.fillText(ch, x, y);
          } else {
            const rr = r + Math.floor(drift);
            const hd = hash(c, rr);
            const star = hd > 0.972;
            if (star || lit > 0.05) {
              const off2 = (drift % 1) * CH;
              const show = star ? 0.05 + 0.035 * Math.sin(t * 1.3 + hd * 50) : 0;
              const alpha = (show + lit * 0.34) * dim;
              if (alpha < 0.01) continue;
              ctx.fillStyle = `rgba(${star ? "130,140,120" : "216,255,140"},${alpha.toFixed(3)})`;
              ctx.fillText(lit > 0.05 && !star ? (lit > 0.6 && hd > 0.7 ? ":" : hd > 0.5 ? "." : "·") : NOISE[Math.floor(hd * 997) % NOISE.length], x, y - off2);
            }
          }
        }
      }
    };

    let raf = 0, last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 33) return;
      last = now;
      const seek = (window as unknown as { __fieldSeek?: number }).__fieldSeek;
      draw(seek ?? (reduce ? 4 : (now - t0) / 1000));
    };
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) raf = requestAnimationFrame(frame);
    };
    if (reduce) draw(4);
    else raf = requestAnimationFrame(frame);
    document.addEventListener("visibilitychange", vis);
    const onScroll = () => reduce && draw(4);
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", size);
      removeEventListener("hookium:dive", onDive);
      removeEventListener("pointermove", move);
      removeEventListener("scroll", onScroll);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="ascii-field" />;
}
