'use strict';

/**
 * (CB-P2) Tiny image byte strings for the office-logo tests. NOT a test file.
 * Only the headers the magic-byte reader looks at are real; the rest is filler.
 */

function u32be(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

/** A PNG: the signature and an IHDR chunk naming w × h. */
function png(w = 120, h = 40, pad = 32) {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    u32be(13),
    Buffer.from('IHDR', 'latin1'),
    u32be(w),
    u32be(h),
    Buffer.from([8, 6, 0, 0, 0]),
    Buffer.alloc(4),
    Buffer.alloc(pad, 0x11),
  ]);
}

/** A JPEG: SOI, an APP0, an SOF0 naming w × h, EOI. */
function jpeg(w = 200, h = 60) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 0xff, w >> 8, w & 0xff, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from([0xff, 0xd9])]);
}

/** A WEBP (VP8X) naming w × h. */
function webp(w = 300, h = 100) {
  const body = Buffer.concat([
    Buffer.from('WEBP', 'latin1'),
    Buffer.from('VP8X', 'latin1'),
    Buffer.from([10, 0, 0, 0]),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from([(w - 1) & 0xff, ((w - 1) >> 8) & 0xff, ((w - 1) >> 16) & 0xff]),
    Buffer.from([(h - 1) & 0xff, ((h - 1) >> 8) & 0xff, ((h - 1) >> 16) & 0xff]),
  ]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from('RIFF', 'latin1'), size, body]);
}

/** An SVG with a script — the thing that must never be a logo. */
const SVG = Buffer.from(
  '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>',
  'utf8'
);

/** A GIF89a header — a real image type, but not an allowed one. */
const GIF = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.from([10, 0, 10, 0, 0, 0, 0]), Buffer.alloc(16)]);

module.exports = { png, jpeg, webp, SVG, GIF };
