/**
 * CB-P2 — the OFFICE LOGO: one image per office, uploaded in Admin → Office
 * settings and shown in the header of the patient's treatment plan page.
 *
 * WHAT A LOGO MAY BE. PNG, JPEG or WEBP only — never SVG (an SVG is a document
 * that can carry script), never GIF, never anything else. The type is decided
 * from the BYTES (officeLogoInspect), never from a filename or a claimed
 * content type, and the server stores the type it found. At most
 * OFFICE_LOGO_MAX_BYTES, and at most OFFICE_LOGO_MAX_SIDE pixels a side, read
 * from the image's own header (no image library, no new dependency).
 *
 * WHERE IT LIVES. The bytes are in the private print-assets Blob container
 * (backend services/tc/printAssetStore.js, the print-template logos' store),
 * under an office-scoped key; the tenant table tc_office_logos (tenant
 * migration 1797200000000) names the current one per office. A logo is not
 * part of a plan page's frozen snapshot: the page shows the office's CURRENT
 * logo when it is viewed, referenced by the version row's office.
 *
 * This file imports nothing from contract.ts.
 */
import { z } from "zod";

/** The largest logo file: about 500 KB. */
export const OFFICE_LOGO_MAX_BYTES = 500 * 1024;

/** The largest logo, in pixels a side (read from the image header). */
export const OFFICE_LOGO_MAX_SIDE = 4096;

/** The only types a logo may be, as stored and served. Equal to the tc_office_logos CHECK (pinned by its test). */
export const OFFICE_LOGO_CONTENT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const OfficeLogoContentType = z.enum(OFFICE_LOGO_CONTENT_TYPES);
export type OfficeLogoContentType = z.infer<typeof OfficeLogoContentType>;

/**
 * Refusal codes the office logo routes send (each with its HTTP status). The
 * client shows the server's sentence; adding one is a contract change.
 */
export const TC_OFFICE_LOGO_ERROR_CODES = [
  "OFFICE_LOGO_INVALID_UPLOAD", // 400 — not exactly one file in a multipart field named "file" (and nothing else)
  "OFFICE_LOGO_TOO_LARGE", // 413 — over OFFICE_LOGO_MAX_BYTES
  "OFFICE_LOGO_TYPE_NOT_ALLOWED", // 415 — the bytes are not a PNG, JPEG or WEBP image (an SVG never is)
  "OFFICE_LOGO_UNREADABLE", // 415 — its size could not be read, or it is over OFFICE_LOGO_MAX_SIDE a side
  "OFFICE_LOGO_STORAGE_UNAVAILABLE", // 503 — logo storage is not set up in this environment; nothing was saved
  "NO_OFFICE_LOGO", // 404 — the office has no logo
] as const;
export type TcOfficeLogoErrorCode = (typeof TC_OFFICE_LOGO_ERROR_CODES)[number];

/** The same codes by name, so the server never spells one by hand. */
export const TC_OFFICE_LOGO_ERROR: { readonly [K in TcOfficeLogoErrorCode]: K } = {
  OFFICE_LOGO_INVALID_UPLOAD: "OFFICE_LOGO_INVALID_UPLOAD",
  OFFICE_LOGO_TOO_LARGE: "OFFICE_LOGO_TOO_LARGE",
  OFFICE_LOGO_TYPE_NOT_ALLOWED: "OFFICE_LOGO_TYPE_NOT_ALLOWED",
  OFFICE_LOGO_UNREADABLE: "OFFICE_LOGO_UNREADABLE",
  OFFICE_LOGO_STORAGE_UNAVAILABLE: "OFFICE_LOGO_STORAGE_UNAVAILABLE",
  NO_OFFICE_LOGO: "NO_OFFICE_LOGO",
};

/** One office's current logo, as the settings card sees it. No blob key. */
export const TcOfficeLogo = z
  .object({
    /** Changes on every upload (also the page's cache-busting version). */
    logoId: z.string().uuid(),
    contentType: OfficeLogoContentType,
    byteSize: z.number().int().min(1).max(OFFICE_LOGO_MAX_BYTES),
    updatedAt: z.string().datetime({ offset: true }),
    updatedBy: z.string().max(320),
  })
  .strict();
export type TcOfficeLogo = z.infer<typeof TcOfficeLogo>;

/** GET /api/admin/office-settings/office-logos — every office of the practice. */
export const TcOfficeLogosResponse = z
  .object({
    success: z.literal(true),
    /** False: logo storage is not set up in this environment (an upload would be refused). */
    storageConfigured: z.boolean(),
    offices: z.array(z.object({ office: z.string().min(1).max(32), logo: TcOfficeLogo.nullable() }).strict()).max(50),
  })
  .strict();
export type TcOfficeLogosResponse = z.infer<typeof TcOfficeLogosResponse>;

/** An upload or a remove: the office's logo AS READ BACK (null: none). */
export const TcOfficeLogoSaveResponse = z
  .object({
    success: z.literal(true),
    office: z.string().min(1).max(32),
    logo: TcOfficeLogo.nullable(),
  })
  .strict();
export type TcOfficeLogoSaveResponse = z.infer<typeof TcOfficeLogoSaveResponse>;

/** POST …/office-logos/remove — no fields. */
export const TcOfficeLogoRemoveRequest = z.object({}).strict();

// ── Reading the bytes (pure; runs in Node and the browser) ─────────────────

/** What an image's own bytes say it is. */
export interface OfficeLogoInspection {
  contentType: OfficeLogoContentType;
  /** Pixels; 0 when the header could not be read. */
  width: number;
  height: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function ascii(b: Uint8Array, at: number, len: number): string {
  let s = "";
  for (let i = at; i < at + len && i < b.length; i += 1) s += String.fromCharCode(b[i] as number);
  return s;
}
function u16be(b: Uint8Array, at: number): number {
  return ((b[at] as number) << 8) | (b[at + 1] as number);
}
function u32be(b: Uint8Array, at: number): number {
  return (((b[at] as number) << 24) >>> 0) + ((b[at + 1] as number) << 16) + ((b[at + 2] as number) << 8) + (b[at + 3] as number);
}

function pngSize(b: Uint8Array): { width: number; height: number } {
  // The first chunk is IHDR: length(4) "IHDR"(4) width(4) height(4).
  if (b.length < 24 || ascii(b, 12, 4) !== "IHDR") return { width: 0, height: 0 };
  return { width: u32be(b, 16), height: u32be(b, 20) };
}

function jpegSize(b: Uint8Array): { width: number; height: number } {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = b[i + 1] as number;
    // Fill bytes and standalone markers carry no length.
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break;
    const len = u16be(b, i + 2);
    // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: u16be(b, i + 7), height: u16be(b, i + 5) };
    }
    if (len < 2) break;
    i += 2 + len;
  }
  return { width: 0, height: 0 };
}

function webpSize(b: Uint8Array): { width: number; height: number } {
  const chunk = ascii(b, 12, 4);
  const at = (k: number) => (b[k] as number) ?? 0;
  if (chunk === "VP8X" && b.length >= 30) {
    return { width: 1 + (at(24) | (at(25) << 8) | (at(26) << 16)), height: 1 + (at(27) | (at(28) << 8) | (at(29) << 16)) };
  }
  if (chunk === "VP8L" && b.length >= 25 && at(20) === 0x2f) {
    return { width: 1 + (at(21) | ((at(22) & 0x3f) << 8)), height: 1 + ((at(22) >> 6) | (at(23) << 2) | ((at(24) & 0x0f) << 10)) };
  }
  if (chunk === "VP8 " && b.length >= 30 && at(23) === 0x9d && at(24) === 0x01 && at(25) === 0x2a) {
    return { width: (at(26) | (at(27) << 8)) & 0x3fff, height: (at(28) | (at(29) << 8)) & 0x3fff };
  }
  return { width: 0, height: 0 };
}

/**
 * What these bytes are, by their MAGIC NUMBER — PNG, JPEG or WEBP — with the
 * size their header gives; null for anything else (an SVG, a GIF, HTML, a
 * PDF, a renamed file). A filename or a claimed content type plays no part.
 */
export function officeLogoInspect(bytes: Uint8Array): OfficeLogoInspection | null {
  const b = bytes;
  if (!b || b.length < 16) return null;
  if (PNG_SIGNATURE.every((v, i) => b[i] === v)) return { contentType: "image/png", ...pngSize(b) };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { contentType: "image/jpeg", ...jpegSize(b) };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return { contentType: "image/webp", ...webpSize(b) };
  return null;
}

/** The file extension a stored logo's blob key carries. */
export function officeLogoExtension(contentType: OfficeLogoContentType): "png" | "jpg" | "webp" {
  return contentType === "image/png" ? "png" : contentType === "image/jpeg" ? "jpg" : "webp";
}
