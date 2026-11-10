// Generates PNG app icons (no dependencies): dark rounded tile with a Nordic cross.
const fs = require('fs'), zlib = require('zlib'), path = require('path');
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); }
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; for (let x = 0; x < size; x++) { const [r, g, b, a] = px(x, y); const o = y * (size * 4 + 1) + 1 + x * 4; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function draw(size) {
  const bgTop = [24, 32, 45], bgBot = [12, 13, 16], ac = [124, 184, 255], white = [236, 238, 242];
  return png(size, (x, y) => {
    const u = x / size, v = y / size;
    let c = mix(bgTop, bgBot, v);
    // nordic cross, offset left; thickness scaled
    const t1 = 0.15, t2 = 0.075;
    const cx = 0.40, cy = 0.5;
    const outerV = Math.abs(u - cx) < t1 / 2, outerH = Math.abs(v - cy) < t1 / 2;
    const innerV = Math.abs(u - cx) < t2 / 2, innerH = Math.abs(v - cy) < t2 / 2;
    const inArea = u > 0.16 && u < 0.84 && v > 0.22 && v < 0.78;
    if (inArea && (outerV || outerH)) c = white;
    if (inArea && (innerV || innerH)) c = ac;
    return [...c, 255];
  });
}
const out = path.join(__dirname, '..', 'icons');
for (const s of [180, 192, 512]) fs.writeFileSync(path.join(out, `icon-${s}.png`), draw(s));
console.log('icons ok');
