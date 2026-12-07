import test from "node:test";
import assert from "node:assert/strict";
import { imageSize } from "../utils/imageSize.js";

const bytes = (...parts) => Buffer.concat(parts.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(part))));
const u16be = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u16le = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32be = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const u32le = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u24le = (n) => Buffer.from([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff]);

test("PNG and GIF headers", () => {
  const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], u32be(13), "IHDR", u32be(1200), u32be(630));
  assert.deepEqual(imageSize(png), { width: 1200, height: 630 });
  assert.deepEqual(imageSize(bytes("GIF89a", u16le(320), u16le(200))), { width: 320, height: 200 });
});

test("JPEG: skips segments until the frame header", () => {
  const app0 = bytes([0xff, 0xe0], u16be(16), Buffer.alloc(14));
  const sof0 = bytes([0xff, 0xc0], u16be(17), [8], u16be(500), u16be(800), Buffer.alloc(12));
  assert.deepEqual(imageSize(bytes([0xff, 0xd8], app0, sof0)), { width: 800, height: 500 });
  // DHT (C4) n'est pas un début d'image.
  const dht = bytes([0xff, 0xc4], u16be(4), [0, 0]);
  assert.deepEqual(imageSize(bytes([0xff, 0xd8], dht, sof0)), { width: 800, height: 500 });
  assert.equal(imageSize(bytes([0xff, 0xd8], app0)), null);
});

test("WebP: lossy, lossless and extended", () => {
  const lossy = bytes("RIFF", u32le(0), "WEBP", "VP8 ", u32le(0), [0, 0, 0], [0x9d, 0x01, 0x2a], u16le(800), u16le(500));
  assert.deepEqual(imageSize(lossy), { width: 800, height: 500 });
  const bits = (800 - 1) | ((500 - 1) << 14);
  const lossless = bytes("RIFF", u32le(0), "WEBP", "VP8L", u32le(0), [0x2f], u32le(bits), Buffer.alloc(8));
  assert.deepEqual(imageSize(lossless), { width: 800, height: 500 });
  const extended = bytes("RIFF", u32le(0), "WEBP", "VP8X", u32le(10), Buffer.alloc(4), u24le(1199), u24le(629));
  assert.deepEqual(imageSize(extended), { width: 1200, height: 630 });
});

test("unknown, truncated or empty data gives null", () => {
  for (const value of [Buffer.alloc(0), Buffer.from("hello world"), bytes([0x89, 0x50, 0x4e, 0x47]), null, "string", bytes("GIF89a", u16le(0), u16le(10))]) {
    assert.equal(imageSize(value), null);
  }
});
