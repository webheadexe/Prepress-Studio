import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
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
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, width, height, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const idx = (y * width + x) * 4;
  const alpha = Math.min(1, Math.max(0, a));
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = Math.round(255 * (alpha + (buf[idx + 3] / 255) * inv));
}

function sdRoundedRect(px, py, cx, cy, hw, hh, rad) {
  const dx = Math.abs(px - cx) - (hw - rad);
  const dy = Math.abs(py - cy) - (hh - rad);
  const ax = Math.max(dx, 0);
  const ay = Math.max(dy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - rad;
}

function sdSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const c1 = vx * wx + vy * wy;
  const c2 = vx * vx + vy * vy;
  const t = c2 > 0 ? Math.max(0, Math.min(1, c1 / c2)) : 0;
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size / 512;
  const contentScale = maskable ? 0.76 : 1.0;
  const half = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Base canvas coordinates mapped around center
      const nx = ((x + 0.5 - half) / contentScale + half) / s;
      const ny = ((y + 0.5 - half) / contentScale + half) / s;
      const gx = (x + 0.5) / s;
      const gy = (y + 0.5) / s;

      // Full-bleed background for maskable, rounded container for standard
      let bgAlpha = 1;
      if (!maskable) {
        const outerD = sdRoundedRect(gx, gy, 256, 256, 248, 248, 92);
        bgAlpha = Math.max(0, Math.min(1, 0.5 - outerD * s));
      }

      // Deep dark slate background #0B0F17 -> #131A26 inner panel
      let r = 11;
      let g = 15;
      let b = 23;

      const panelD = sdRoundedRect(gx, gy, 256, 256, 230, 230, 74);
      if (panelD < 1) {
        const panelMix = Math.max(0, Math.min(1, 0.5 - panelD * s));
        r = Math.round(r * (1 - panelMix) + 19 * panelMix);
        g = Math.round(g * (1 - panelMix) + 26 * panelMix);
        b = Math.round(b * (1 - panelMix) + 38 * panelMix);
      }

      // Subtle border on panel
      const panelEdge = Math.abs(panelD);
      if (panelEdge < 2.2) {
        const edgeA = Math.max(0, Math.min(1, (2.2 - panelEdge) * 0.55));
        r = Math.round(r * (1 - edgeA) + 45 * edgeA);
        g = Math.round(g * (1 - edgeA) + 58 * edgeA);
        b = Math.round(b * (1 - edgeA) + 79 * edgeA);
      }

      const idx = (y * size + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = Math.round(bgAlpha * 255);

      if (bgAlpha <= 0.01) continue;

      // Cropmarks
      const cropSegs = [
        [96, 144, 144, 144], [144, 144, 144, 96],
        [416, 144, 368, 144], [368, 144, 368, 96],
        [96, 368, 144, 368], [144, 368, 144, 416],
        [416, 368, 368, 368], [368, 368, 368, 416],
      ];
      for (const [x1, y1, x2, y2] of cropSegs) {
        const d = sdSegment(nx, ny, x1, y1, x2, y2) - 5;
        if (d < 1.2) {
          const a = Math.max(0, Math.min(1, 0.7 - d * s * contentScale)) * bgAlpha;
          blendPixel(buf, size, size, x, y, 148, 163, 184, a);
        }
      }

      // Cyan Trim Frame
      const sheetD = sdRoundedRect(nx, ny, 256, 256, 112, 112, 28);
      if (sheetD < 6) {
        const fillA = Math.max(0, Math.min(1, 0.5 - sheetD * s * contentScale)) * bgAlpha;
        blendPixel(buf, size, size, x, y, 15, 23, 42, fillA);
        const strokeD = Math.abs(sheetD) - 6;
        if (strokeD < 1.2) {
          const stA = Math.max(0, Math.min(1, 0.5 - strokeD * s * contentScale)) * bgAlpha;
          blendPixel(buf, size, size, x, y, 34, 211, 238, stA);
        }
      }

      // Registration Crosshair Ring + Lines
      const ringD = Math.abs(Math.hypot(nx - 256, ny - 256) - 56) - 5;
      if (ringD < 1.2) {
        const a = Math.max(0, Math.min(1, 0.5 - ringD * s * contentScale)) * bgAlpha;
        blendPixel(buf, size, size, x, y, 248, 250, 252, a);
      }
      const crossV = sdSegment(nx, ny, 256, 176, 256, 336) - 5;
      const crossH = sdSegment(nx, ny, 176, 256, 336, 256) - 5;
      const crossD = Math.min(crossV, crossH);
      if (crossD < 1.2) {
        const a = Math.max(0, Math.min(1, 0.5 - crossD * s * contentScale)) * bgAlpha;
        blendPixel(buf, size, size, x, y, 248, 250, 252, a);
      }

      // CMYK Corner Swatch Dots
      const dots = [
        [196, 196, 34, 211, 238],
        [316, 196, 236, 72, 153],
        [196, 316, 250, 204, 21],
        [316, 316, 248, 250, 252],
      ];
      for (const [dx, dy, cr, cg, cb] of dots) {
        const dd = Math.hypot(nx - dx, ny - dy) - 14;
        if (dd < 1.2) {
          const a = Math.max(0, Math.min(1, 0.5 - dd * s * contentScale)) * bgAlpha;
          blendPixel(buf, size, size, x, y, cr, cg, cb, a);
        }
      }
    }
  }

  return encodePng(size, size, buf);
}

const targets = [
  { file: 'public/pwa-192x192.png', size: 192, maskable: false },
  { file: 'public/pwa-512x512.png', size: 512, maskable: false },
  { file: 'public/pwa-maskable-512x512.png', size: 512, maskable: true },
  { file: 'public/apple-touch-icon.png', size: 180, maskable: true },
  { file: 'build/icon.png', size: 512, maskable: false },
];

for (const t of targets) {
  const outPath = path.resolve(process.cwd(), t.file);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, renderIcon(t.size, t.maskable));
  console.log(`Generated ${t.file} (${t.size}x${t.size})`);
}
