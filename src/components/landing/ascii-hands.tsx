"use client";

import { useEffect, useRef } from "react";

// Two reaching hands, drawn in a 1000 x 400 world, sampled into characters.
const RAMP = " .:-=+*#%@";
const GLYPHS = ["₹", "₹", "₹", "$", "€", "¥", "£"];
const GAP = { x: 503, y: 226 };
const SUPERSAMPLE = 4;

type Particle = { from: [number, number]; to: [number, number]; lift: number; t: number; speed: number; glyph: string };

function drawHands(ctx: CanvasRenderingContext2D) {
  const shade = ctx.createLinearGradient(0, 60, 0, 360);
  shade.addColorStop(0, "rgba(255,255,255,1)");
  shade.addColorStop(1, "rgba(255,255,255,0.45)");
  ctx.strokeStyle = shade;
  ctx.fillStyle = shade;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const stroke = (width: number, ...points: [number, number][]) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.stroke();
  };
  const palm = (x: number, y: number, rx: number, ry: number, rotation: number) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
    ctx.fill();
  };

  // The relaxed hand, reaching up from the lower left with a drooping finger.
  stroke(74, [-40, 360], [150, 290]);
  stroke(60, [150, 290], [300, 248]);
  stroke(46, [300, 248], [378, 236]);
  palm(404, 234, 40, 27, -0.08);
  stroke(14, [430, 226], [462, 230], [486, 242]);
  stroke(13, [418, 248], [440, 262], [432, 274]);
  stroke(12, [402, 254], [420, 270], [410, 280]);
  stroke(11, [388, 252], [402, 268], [392, 276]);
  stroke(14, [392, 214], [420, 204], [434, 208]);

  // The reaching hand, arriving from the upper right with a straight finger.
  stroke(80, [1040, 70], [880, 128]);
  stroke(64, [880, 128], [740, 178]);
  stroke(50, [740, 178], [640, 204]);
  palm(606, 210, 40, 27, 0.1);
  stroke(14, [580, 206], [548, 210], [520, 214]);
  stroke(13, [590, 228], [570, 244], [580, 256]);
  stroke(12, [606, 234], [588, 250], [598, 262]);
  stroke(11, [622, 232], [606, 248], [614, 258]);
  stroke(14, [616, 190], [590, 184], [576, 190]);
}

export function AsciiHands() {
  const baseRef = useRef<HTMLPreElement>(null);
  const flowRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const base = baseRef.current;
    const flow = flowRef.current;
    if (!base || !flow) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let visible = true;
    let grid = { cols: 0, rows: 0, toCell: (x: number, y: number): [number, number] => [x, y] };
    let particles: Particle[] = [];

    const layout = () => {
      const probe = document.createElement("span");
      probe.textContent = "M".repeat(10);
      base.appendChild(probe);
      const cellW = probe.getBoundingClientRect().width / 10;
      const cellH = parseFloat(getComputedStyle(base).lineHeight);
      probe.remove();
      const { width, height } = base.parentElement!.getBoundingClientRect();
      const cols = Math.max(20, Math.floor(width / cellW));
      const rows = Math.max(10, Math.floor(height / cellH));
      const scale = Math.min((cols * cellW) / 1000, (rows * cellH * 0.78) / 400);
      const offX = (cols * cellW - 1000 * scale) / 2;
      // Anchor to the bottom so the hands sit below the footer headline.
      const offY = rows * cellH - 400 * scale;

      const canvas = document.createElement("canvas");
      canvas.width = cols * SUPERSAMPLE;
      canvas.height = rows * SUPERSAMPLE;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.setTransform((scale / cellW) * SUPERSAMPLE, 0, 0, (scale / cellH) * SUPERSAMPLE, (offX / cellW) * SUPERSAMPLE, (offY / cellH) * SUPERSAMPLE);
      drawHands(ctx);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

      let text = "";
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          let sum = 0;
          for (let dy = 0; dy < SUPERSAMPLE; dy++) {
            for (let dx = 0; dx < SUPERSAMPLE; dx++) {
              sum += pixels[((row * SUPERSAMPLE + dy) * canvas.width + col * SUPERSAMPLE + dx) * 4 + 3];
            }
          }
          const level = sum / (SUPERSAMPLE * SUPERSAMPLE * 255);
          text += RAMP[Math.min(RAMP.length - 1, Math.round(level * (RAMP.length - 1)))];
        }
        text += "\n";
      }
      base.textContent = text;
      grid = {
        cols, rows,
        toCell: (x, y) => [Math.round((offX + x * scale) / cellW), Math.round((offY + y * scale) / cellH)],
      };
    };

    const spawn = (t = 0): Particle => {
      const along = Math.random();
      return {
        from: [700 + along * 280, 180 - along * 90 + (Math.random() - 0.5) * 40],
        to: [60 + Math.random() * 300, 270 + Math.random() * 70],
        lift: 40 + Math.random() * 110,
        t,
        speed: 0.0025 + Math.random() * 0.003,
        glyph: GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
      };
    };

    // Each coin travels from the reaching arm, through the gap between fingertips,
    // and settles along the other arm.
    const position = (p: Particle): [number, number] => {
      const curve = (a: [number, number], b: [number, number], k: number, lift: number): [number, number] => [
        a[0] + (b[0] - a[0]) * k,
        a[1] + (b[1] - a[1]) * k - Math.sin(k * Math.PI) * lift,
      ];
      return p.t < 0.5
        ? curve(p.from, [GAP.x, GAP.y], p.t * 2, p.lift)
        : curve([GAP.x, GAP.y], p.to, (p.t - 0.5) * 2, -p.lift * 0.6);
    };

    const paint = () => {
      const cells = new Map<number, string>();
      for (const p of particles) {
        const [col, row] = grid.toCell(...position(p));
        if (col >= 0 && col < grid.cols && row >= 0 && row < grid.rows) cells.set(row * grid.cols + col, p.glyph);
      }
      let text = "";
      for (let row = 0; row < grid.rows; row++) {
        for (let col = 0; col < grid.cols; col++) text += cells.get(row * grid.cols + col) ?? " ";
        text += "\n";
      }
      flow.textContent = text;
    };

    const tick = () => {
      for (const p of particles) {
        p.t += p.speed;
        if (p.t >= 1) Object.assign(p, spawn());
      }
      paint();
      frame = visible ? window.setTimeout(() => requestAnimationFrame(tick), 60) : 0;
    };

    layout();
    particles = Array.from({ length: 18 }, (_, i) => spawn(i / 18));
    paint();
    if (!reduced) tick();

    const resize = new ResizeObserver(() => { layout(); paint(); });
    resize.observe(base.parentElement!);
    const seen = new IntersectionObserver(([entry]) => {
      const wasVisible = visible;
      visible = entry.isIntersecting;
      if (visible && !wasVisible && !reduced && !frame) tick();
    });
    seen.observe(base);
    return () => {
      window.clearTimeout(frame);
      visible = false;
      resize.disconnect();
      seen.disconnect();
    };
  }, []);

  const pre = "absolute inset-0 m-0 overflow-hidden whitespace-pre font-[family-name:var(--font-geist-mono)] text-[9px] leading-[10px] select-none";
  return (
    <div aria-hidden className="absolute inset-0">
      <pre ref={baseRef} className={`${pre} text-[#8a8f89]`} />
      <pre ref={flowRef} className={`${pre} text-[#5fd49a]`} />
    </div>
  );
}
