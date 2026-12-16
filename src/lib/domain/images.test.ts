import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffImage } from "./images.ts";

test("image type comes from the bytes, not the name", () => {
  assert.equal(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "image/png");
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
  assert.equal(sniffImage(new TextEncoder().encode("<svg xmlns=...>")), undefined, "SVG refused: it can carry script");
  assert.equal(sniffImage(new TextEncoder().encode("GIF89a")), undefined);
  assert.equal(sniffImage(new Uint8Array([])), undefined);
});
