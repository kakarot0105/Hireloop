"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth-client";

// Signed-in visitors go straight to the dashboard. Renders nothing, so the
// landing page itself stays server-rendered.
export function SignedInRedirect() {
  const { data, isPending } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!isPending && data) router.replace("/dashboard");
  }, [isPending, data, router]);
  return null;
}

/*
 * Hand-written 3D: perspective projection, yaw/pitch camera and painter's
 * depth sort on a 2D canvas. A resume card travels through three gates
 * (Tailor, Check, Apply) and fans out into small application cards.
 */
type P3 = [number, number, number];
type Draw = [number, () => void];

const MAUVE = "#cba6f7", GREEN = "#a6e3a1", PEACH = "#fab387", LAV = "#b4befe",
  BLUE = "#89b4fa", YELLOW = "#f9e2af", SUB = "#a6adc8", SURF = "#313244";
const STATIONS: [number, string, string][] = [[-3.2, "Tailor", MAUVE], [0, "Check", GREEN], [3.2, "Apply", PEACH]];
// [start, end] of each station's active window, as a fraction of the loop
const WIN = [[0.08, 0.24], [0.28, 0.46], [0.5, 0.63]];
const KEYS = [[0, -7.6], [0.1, -3.2], [0.22, -3.2], [0.3, 0], [0.44, 0], [0.52, 3.2], [1, 3.2]];
const LEN_A = [0.9, 0.62, 0.96, 0.48, 0.8, 0.58];
const LEN_B = [0.7, 0.94, 0.6, 0.88, 0.66, 0.84];
const FAN = 7, LOOP = 11;
const EDGE = "linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent)";

// Canvas text uses the page's loaded fonts (next/font sets these variables in
// app/layout.tsx); the system stack stays as the fallback.
const FALLBACK = "ui-sans-serif,system-ui,sans-serif";
type Fonts = { display: string; mono: string };
const SYSTEM_FONTS: Fonts = { display: FALLBACK, mono: FALLBACK };
function readFonts(): Fonts {
  const cs = getComputedStyle(document.body || document.documentElement);
  const pick = (name: string) => {
    const v = cs.getPropertyValue(name).trim();
    return v ? `${v},${FALLBACK}` : FALLBACK;
  };
  return { display: pick("--font-display"), mono: pick("--font-mono") };
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (v: number) => ((v = clamp(v)), v * v * (3 - 2 * v));
const pz = (x: number) => 0.55 * Math.sin(x * 0.55);
const rgba = (h: string, a: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
function cardX(t: number) {
  for (let i = 1; i < KEYS.length; i++) {
    const [t1, x1] = KEYS[i];
    if (t <= t1) {
      const [t0, x0] = KEYS[i - 1];
      return x0 + (x1 - x0) * ease((t - t0) / (t1 - t0));
    }
  }
  return 3.2;
}

function render(g: CanvasRenderingContext2D, W: number, H: number, t: number, secs: number,
  yaw: number, pitch: number, sc: number, still: boolean, fonts: Fonts) {
  const D = 11 + sc * 3.5, f = Math.min(W * (W < 500 ? 1 : 1.05), H * 2.1);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const P = (x: number, y: number, z: number): P3 => {
    x -= 1.1; y -= 0.7;
    const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
    const zc = D - y * sp + z1 * cp, s = f / zc;
    return [W * 0.5 + x1 * s, H * 0.56 - (y * cp + z1 * sp) * s, zc];
  };
  const line = (pts: P3[]) => {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  };
  const glow = (p: P3, r: number, c: string, a: number) => {
    const rr = (r * f) / p[2], gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], rr);
    gr.addColorStop(0, rgba(c, a));
    gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr;
    g.fillRect(p[0] - rr, p[1] - rr, rr * 2, rr * 2);
  };

  // --- state for this moment of the loop ---
  const act = WIN.map(([a, b]) => (still ? 0 : ease((t - a) / 0.03) * (1 - ease((t - b) / 0.06))));
  const done = WIN.map(([, b]) => (still ? 1 : t > b ? 1 : 0));
  if (still) act[1] = 1;
  const x = still ? 0 : cardX(t);
  const tailor = still ? 1 : ease((t - 0.12) / 0.09);
  const scan = still ? -1 : (t - 0.32) / 0.08;
  const score = still ? 1 : ease((t - 0.37) / 0.06);
  const scoreA = still ? 1 : ease((t - 0.36) / 0.02) * (1 - ease((t - 0.56) / 0.04));
  const split = still ? 1 : t - 0.62;
  const fade = still ? 1 : 1 - ease((t - 0.92) / 0.07);
  const mainA = still ? 1 : ease(t / 0.05) * (1 - ease((t - 0.62) / 0.02));

  g.clearRect(0, 0, W, H);
  g.lineCap = "round";

  // ground grid, fading towards the edges
  g.lineWidth = 1;
  for (let k = 0; k < 2; k++)
    for (let a = -8; a <= 8; a++)
      for (let b = -8; b < 8; b++) {
        const m = k ? [b + 0.5, a] : [a, b + 0.5], q = clamp(1 - Math.hypot((m[0] - 1) * 0.8, m[1] * 1.2) / 7.5), al = 0.22 * q * q;
        if (al <= 0.01) continue;
        g.strokeStyle = rgba(LAV, al);
        line(k ? [P(b, 0, a), P(b + 1, 0, a)] : [P(a, 0, b), P(a, 0, b + 1)]);
        g.stroke();
      }

  // path: dashed track plus the travelled trail
  const path = (from: number, to: number) => {
    const pts: P3[] = [];
    for (let px = from; px <= to + 0.01; px += 0.15) pts.push(P(px, 0, pz(px)));
    line(pts);
  };
  g.setLineDash([4, 7]);
  g.lineDashOffset = -secs * 14;
  g.strokeStyle = rgba(LAV, 0.4);
  g.lineWidth = 1.5;
  path(-7.6, 3.2);
  g.stroke();
  g.setLineDash([]);
  if (mainA > 0.02 || still) {
    g.strokeStyle = rgba(MAUVE, 0.75 * (still ? 1 : mainA));
    g.lineWidth = 2.5;
    path(Math.max(-7.6, x - 3), x);
    g.stroke();
  }

  // station pads (ground layer)
  const fs = Math.max(11, Math.min(14, W / 60));
  STATIONS.forEach(([sx, label, c], i) => {
    const z = pz(sx), on = act[i], base = 0.25 + 0.2 * done[i];
    glow(P(sx, 0, z), 1.6, c, 0.1 + 0.35 * on);
    const ring: P3[] = [];
    for (let k = 0; k <= 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      ring.push(P(sx + Math.cos(a) * 0.8, 0, z + Math.sin(a) * 0.8));
    }
    line(ring);
    g.fillStyle = rgba(c, 0.05 + 0.12 * on);
    g.fill();
    g.strokeStyle = rgba(c, base + 0.6 * on);
    g.lineWidth = 1.5;
    g.stroke();
    const lp = P(sx, 0, z - 1.25);
    g.font = `600 ${fs}px ${fonts.display}`;
    g.textAlign = "center";
    g.fillStyle = rgba(on > 0.3 ? c : SUB, 0.6 + 0.4 * Math.max(on, done[i] * 0.4));
    g.fillText(label, lp[0], lp[1] + fs);
  });

  const items: Draw[] = [];

  // gates: two posts and a lintel, each depth-sorted on its own
  STATIONS.forEach(([sx, , c], i) => {
    const z = pz(sx), h = 1.9, on = act[i];
    const seg = (a: P3, b: P3) =>
      items.push([(a[2] + b[2]) / 2, () => {
        g.strokeStyle = rgba(c, 0.35 + 0.15 * done[i] + 0.5 * on);
        g.lineWidth = 2 + 1.5 * on;
        line([a, b]);
        g.stroke();
      }]);
    for (const dz of [-0.85, 0.85]) seg(P(sx, 0, z + dz), P(sx, h, z + dz));
    seg(P(sx, h, z - 0.85), P(sx, h, z + 0.85));
  });

  // a card: w x h at (x,y,z) turned ry about the vertical axis
  const card = (cx: number, cyy: number, cz: number, w: number, h: number, ry: number, a: number,
    edge: string, lines: [number, number, string][], extra?: (L: (u: number, v: number) => P3, s: number) => void, rl = 0) => {
    const cr = Math.cos(ry), sr = Math.sin(ry), co = Math.cos(rl), so = Math.sin(rl);
    const L = (u: number, v: number) => {
      const a = (u - 0.5) * w, b = (0.5 - v) * h, lx = a * co - b * so;
      return P(cx + lx * cr, cyy + a * so + b * co, cz + lx * sr);
    };
    const mid = P(cx, cyy, cz);
    items.push([mid[2], () => {
      const s = (f / mid[2]) * h;
      g.globalAlpha = a;
      glow(P(cx, 0, cz), w * 1.1, edge, w > 0.8 ? 0.25 : 0.1);
      line([L(0, 0), L(1, 0), L(1, 1), L(0, 1)]);
      g.closePath();
      g.fillStyle = SURF;
      g.fill();
      g.strokeStyle = edge;
      g.lineWidth = 1.5;
      g.stroke();
      for (const [v, len, c] of lines) {
        g.strokeStyle = c;
        g.lineWidth = Math.max(1, s * (v < 0.2 ? 0.05 : 0.032));
        line([L(0.15, v), L(0.15 + len * 0.7, v)]);
        g.stroke();
      }
      extra?.(L, s);
      g.globalAlpha = 1;
    }]);
  };

  // the travelling resume
  if (mainA > 0.01) {
    const bob = still ? 0 : Math.sin(secs * 2.2) * 0.05;
    const flash = still ? 0 : act[2];
    const lines: [number, number, string][] = [[0.15, 0.5, MAUVE]];
    LEN_A.forEach((l, i) =>
      lines.push([0.3 + i * 0.1, l + (LEN_B[i] - l) * tailor, rgba(tailor > 0.5 && i % 2 ? LAV : SUB, 0.85)]));
    card(x, 0.95 + bob, pz(x), 1.05, 1.38, 0.25, mainA, flash > 0.3 ? PEACH : tailor > 0.5 ? LAV : SUB, lines,
      (L, s) => {
        if (scan > 0 && scan < 1) {
          g.strokeStyle = GREEN;
          g.lineWidth = Math.max(1.5, s * 0.025);
          g.shadowColor = GREEN;
          g.shadowBlur = 12;
          line([L(0.04, scan), L(0.96, scan)]);
          g.stroke();
          g.shadowBlur = 0;
        }
      });
  }

  // fan of sent applications
  if (split > 0) {
    for (let i = 0; i < FAN; i++) {
      const k = ease((split - i * 0.022) / 0.15);
      if (k <= 0) continue;
      // a hand of cards held up behind the Apply gate, facing the viewer
      const ph = (i / (FAN - 1) - 0.5) * 2.1 * (1 + sc * 0.3), r = 2.1 * (1 + sc * 0.2), q = Math.sin(ph) * r;
      const sx = 3.2, sz = pz(3.2);
      const ex = 3.05 + q * 0.8, ez = sz + 1 + q * 0.55, ey = 0.2 + Math.cos(ph) * r * 0.8;
      const c = [BLUE, LAV, MAUVE][i % 3];
      card(sx + (ex - sx) * k, 0.95 + (ey - 0.95) * k + Math.sin(k * Math.PI) * 0.3, sz + (ez - sz) * k,
        0.5, 0.66, 0.6, k * fade, c,
        [[0.2, 0.45, rgba(c, 0.9)], [0.42, 0.75, rgba(SUB, 0.7)], [0.58, 0.55, rgba(SUB, 0.7)], [0.74, 0.65, rgba(SUB, 0.7)]],
        (L) => {
          const p = L(0.8, 0.2);
          g.fillStyle = GREEN;
          g.beginPath();
          g.arc(p[0], p[1], Math.max(2, (f / p[2]) * 0.045), 0, 7);
          g.fill();
        }, -ph * 0.5 * k);
    }
  }

  items.sort((a, b) => b[0] - a[0]).forEach((d) => d[1]());

  // score read-out above the Check gate
  if (scoreA > 0.01) {
    const n = Math.round(score * 86), p = P(0, 2.7, pz(0));
    g.globalAlpha = scoreA;
    g.textAlign = "center";
    g.font = `700 ${fs * 2.2}px ${fonts.mono}`;
    g.fillStyle = n >= 80 ? GREEN : YELLOW;
    g.shadowColor = rgba(GREEN, 0.6);
    g.shadowBlur = n >= 80 ? 18 : 0;
    g.fillText(String(n), p[0], p[1]);
    g.shadowBlur = 0;
    g.font = `500 ${fs * 0.85}px ${fonts.mono}`;
    g.fillStyle = SUB;
    g.fillText("ATS score", p[0], p[1] + fs * 1.3);
    g.globalAlpha = 1;
  }
}

export default function HeroScene({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current, g = cv?.getContext("2d");
    if (!cv || !g) return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    let W = 0, H = 0, raf = 0, last = 0, time = 0.8, on = true, started = false, alive = true;
    let yaw = 0, pitch = 0, tyaw = 0, tpitch = 0, sc = 0;
    let fonts = SYSTEM_FONTS;

    const frame = (still: boolean) =>
      W && render(g, W, H, (time / LOOP) % 1, time, -0.6 + yaw, 0.5 + pitch + sc * 0.12, still ? 0 : sc, still, fonts);
    const size = () => {
      const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
      W = r.width; H = r.height;
      cv.width = Math.round(W * d); cv.height = Math.round(H * d);
      g.setTransform(d, 0, 0, d, 0, 0);
    };
    const tick = (now: number) => {
      raf = 0;
      time += Math.min(now - (last || now), 50) / 1000;
      last = now;
      const target = clamp(scrollY / (innerHeight * 0.9));
      yaw += (tyaw - yaw) * 0.05; pitch += (tpitch - pitch) * 0.05; sc += (target - sc) * 0.08;
      run();
      frame(false);
    };
    const run = () => {
      if (!raf && started && on && !mq.matches && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; };
    const sync = () => {
      if (!started) return;
      if (mq.matches) { stop(); frame(true); }
      else if (!on || document.hidden) stop();
      else run();
    };
    const move = (e: PointerEvent) => {
      tyaw = (e.clientX / innerWidth - 0.5) * 0.32;
      tpitch = (e.clientY / innerHeight - 0.5) * 0.12;
    };
    const ro = new ResizeObserver(() => {
      if (!started) return;
      size();
      if (mq.matches) frame(true); else if (!raf) frame(false);
    });
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; sync(); });
    const go = () => {
      started = true;
      fonts = readFonts();
      size();
      cv.style.opacity = "1";
      ro.observe(cv);
      io.observe(cv);
      sync();
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: object) => number; cancelIdleCallback?: (id: number) => void };
    const idle = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 700 }) : setTimeout(go, 150);

    // Canvas text does not repaint when a web font arrives: ask for the two
    // faces it uses, then draw once more with them (a still frame under
    // reduced motion, otherwise the next animation frame picks them up).
    const fontSet = document.fonts;
    if (fontSet) {
      const want = readFonts();
      Promise.all([
        fontSet.load(`600 14px ${want.display}`),
        fontSet.load(`700 30px ${want.mono}`),
      ])
        .catch(() => undefined)
        .then(() => fontSet.ready)
        .then(() => {
          if (!alive) return;
          fonts = readFonts();
          if (started && !raf) frame(mq.matches);
        });
    }

    addEventListener("pointermove", move, { passive: true });
    document.addEventListener("visibilitychange", sync);
    mq.addEventListener("change", sync);
    return () => {
      alive = false;
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle as number); else clearTimeout(idle);
      stop();
      ro.disconnect();
      io.disconnect();
      removeEventListener("pointermove", move);
      document.removeEventListener("visibilitychange", sync);
      mq.removeEventListener("change", sync);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-hero-scene=""
      style={{ maskImage: EDGE, WebkitMaskImage: EDGE }}
      className={`block h-full w-full opacity-0 transition-opacity duration-700 motion-reduce:transition-none ${className}`}
    />
  );
}
