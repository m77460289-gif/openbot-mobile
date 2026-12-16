#!/usr/bin/env bun
/**
 * Generates the Openbot Mobile icon, adaptive icon, splash and favicon.
 * Pure TypeScript + zlib, no image libraries required.
 *
 * Usage: bun scripts/generate-assets.ts
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(import.meta.dir, '..', 'apps', 'mobile', 'assets');
mkdirSync(OUT, { recursive: true });

/* ------------------------------- PNG writer ------------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, Buffer.from(data), crc]);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // no filter
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array()),
  ]);
}

/* -------------------------------- drawing -------------------------------- */

interface RGB {
  r: number;
  g: number;
  b: number;
}

const COLORS = {
  violetTop: { r: 124, g: 92, b: 255 },
  violetBottom: { r: 74, g: 46, b: 196 },
  white: { r: 255, g: 255, b: 255 },
  dot: { r: 104, g: 86, b: 246 },
  mint: { r: 74, g: 222, b: 178 },
};

function mix(a: RGB, b: RGB, t: number): RGB {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function roundedRectSdf(x: number, y: number, cx: number, cy: number, w: number, h: number, r: number): number {
  const qx = Math.abs(x - cx) - (w / 2 - r);
  const qy = Math.abs(y - cy) - (h / 2 - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}

function circleSdf(x: number, y: number, cx: number, cy: number, r: number): number {
  return Math.hypot(x - cx, y - cy) - r;
}

function insideTriangle(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/** Renders a design at 3x resolution and downsamples for anti-aliasing. */
function render(size: number, painter: (x: number, y: number, u: number, v: number) => RGB & { a?: number } | null): Uint8Array {
  const ss = 3;
  const hi = size * ss;
  const hiBuf = new Float32Array(hi * hi * 4);
  for (let y = 0; y < hi; y += 1) {
    for (let x = 0; x < hi; x += 1) {
      const u = (x + 0.5) / hi;
      const v = (y + 0.5) / hi;
      const px = painter(x / ss, y / ss, u, v);
      if (!px) continue;
      const idx = (y * hi + x) * 4;
      const a = px.a === undefined ? 1 : px.a;
      hiBuf[idx] = px.r * a;
      hiBuf[idx + 1] = px.g * a;
      hiBuf[idx + 2] = px.b * a;
      hiBuf[idx + 3] = a;
    }
  }
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const idx = ((y * ss + sy) * hi + (x * ss + sx)) * 4;
          r += hiBuf[idx]!;
          g += hiBuf[idx + 1]!;
          b += hiBuf[idx + 2]!;
          a += hiBuf[idx + 3]!;
        }
      }
      const n = ss * ss;
      const alpha = a / n;
      const o = (y * size + x) * 4;
      if (alpha > 0.0001) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

/** The logo mark: a chat bubble with three dots and a tail, in white. */
function logoPixel(px: number, py: number, cx: number, cy: number, scale: number): { white: boolean; dot: boolean } {
  const s = scale;
  const bubbleW = 560 * s;
  const bubbleH = 430 * s;
  const bubbleR = 130 * s;
  const bubbleCx = cx;
  const bubbleCy = cy - 30 * s;
  const inBubble = roundedRectSdf(px, py, bubbleCx, bubbleCy, bubbleW, bubbleH, bubbleR) <= 0;
  const tail = insideTriangle(
    px,
    py,
    bubbleCx - 160 * s,
    bubbleCy + bubbleH / 2 - 20 * s,
    bubbleCx - 210 * s,
    bubbleCy + bubbleH / 2 + 150 * s,
    bubbleCx + 70 * s,
    bubbleCy + bubbleH / 2 + 20 * s,
  );
  const tailRound = circleSdf(px, py, bubbleCx - 180 * s, bubbleCy + bubbleH / 2 + 95 * s, 52 * s) <= 0;
  const inShape = inBubble || tail || tailRound;
  if (!inShape) return { white: false, dot: false };
  const dotY = bubbleCy + 10 * s;
  const dotR = 38 * s;
  const inDots =
    circleSdf(px, py, bubbleCx - 112 * s, dotY, dotR) <= 0 ||
    circleSdf(px, py, bubbleCx, dotY, dotR) <= 0 ||
    circleSdf(px, py, bubbleCx + 112 * s, dotY, dotR) <= 0;
  return { white: true, dot: inDots };
}

function drawIcon(size: number): Uint8Array {
  return render(size, (x, y, u, v) => {
    // Diagonal gradient background.
    const t = Math.min(1, Math.max(0, (u * 0.7 + v * 0.7) / 1.4));
    const bg = mix(COLORS.violetTop, COLORS.violetBottom, t * t * (3 - 2 * t));
    // Soft radial highlight in the top-left.
    const hl = Math.max(0, 1 - Math.hypot(u - 0.22, v - 0.18) / 0.55);
    const withHighlight = mix(bg, { r: 160, g: 138, b: 255 }, hl * 0.25);
    const { white, dot } = logoPixel(x, y, size / 2, size / 2 + 20 * (size / 1024), size / 1024);
    if (white) return dot ? COLORS.dot : COLORS.white;
    // Small mint sparkle top-right.
    const sparkleCx = size * 0.79;
    const sparkleCy = size * 0.21;
    const dx = Math.abs(x - sparkleCx);
    const dy = Math.abs(y - sparkleCy);
    const sparkle = (dx / (46 * (size / 1024)) + dy / (10 * (size / 1024)) < 1) || (dx / (10 * (size / 1024)) + dy / (46 * (size / 1024)) < 1);
    if (sparkle) return { ...COLORS.mint, a: 0.85 };
    return withHighlight;
  });
}

function drawAdaptiveForeground(size: number): Uint8Array {
  return render(size, (x, y) => {
    // Logo occupies the inner 66% safe zone.
    const { white, dot } = logoPixel(x, y, size / 2, size / 2, (size / 1024) * 0.62);
    if (!white) return null;
    return dot ? COLORS.dot : COLORS.white;
  });
}

function drawSplash(size: number): Uint8Array {
  return render(size, (x, y, u, v) => {
    const { white, dot } = logoPixel(x, y, size / 2, size / 2, (size / 1024) * 0.62);
    if (white) return dot ? { r: 139, g: 125, b: 255 } : COLORS.white;
    // Soft violet glow behind the mark.
    const d = Math.hypot(u - 0.5, v - 0.5);
    if (d < 0.42) {
      const a = Math.max(0, (0.42 - d) / 0.42) * 0.16;
      return { ...COLORS.violetTop, a };
    }
    return null;
  });
}

function drawFavicon(size: number): Uint8Array {
  return drawIcon(size);
}

writeFileSync(join(OUT, 'icon.png'), encodePng(1024, 1024, drawIcon(1024)));
writeFileSync(join(OUT, 'adaptive-icon.png'), encodePng(1024, 1024, drawAdaptiveForeground(1024)));
writeFileSync(join(OUT, 'splash.png'), encodePng(1024, 1024, drawSplash(1024)));
writeFileSync(join(OUT, 'favicon.png'), encodePng(48, 48, drawFavicon(48)));
console.log(`Assets written to ${OUT}`);
