/** Screenshot limits, shared by the upload form and the server. */
export const SHOT_MAX_BYTES = 1.5 * 1024 * 1024;
export const SHOT_MAX_SIDE = 1920;
export const SHOTS_PER_ITEM = 12;
export const SHOT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type ShotMime = (typeof SHOT_TYPES)[number];

/** What the bytes really are, from their signature; never trust the name or the browser's type. */
export function sniffImage(b: Uint8Array): ShotMime | undefined {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return undefined;
}
