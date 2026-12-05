/**
 * CB-T — the Consult Builder's case types and CONTENT BLOCKS.
 *
 * "Easy beats flexible." A treatment coordinator picks a CASE TYPE; the consult
 * fills itself from content blocks; her only typing is a short personal note.
 * Content blocks are patient-facing wording, so:
 *
 *   - CareIN ships a library of blocks (SHIPPED_CONSULT_BLOCKS below) and a
 *     default TEMPLATE per case type (the ordered block keys it starts with).
 *   - An office uses a block only once it has APPROVED the block's CURRENT
 *     wording. CareIN's wording starts unapproved in every office.
 *   - Only an admin or office manager (permission `tc.consult_content`) edits,
 *     approves, resets, disables or adds blocks. A coordinator chooses among
 *     approved blocks; she cannot edit them.
 *
 * What an approval approves is the WORDING, by content hash
 * (consultBlockContentHash). If CareIN's shipped wording for a block changes
 * in a later release, an approval given to the old wording no longer matches
 * and the block reads as "outdated" — not usable until approved again. Nothing
 * carries over silently.
 *
 * PLAIN TEXT ONLY, everywhere: no HTML, no markdown, no web addresses in the
 * wording, no control characters (plainTextProblem). Everything is rendered as
 * text. An education block's video link is STORED ONLY in this slice — never
 * embedded, linked or fetched.
 *
 * The office's own rows live in tc_consult_blocks (tenant migration
 * 1796900000000). effectiveConsultLibrary() merges CareIN's shipped blocks with
 * those rows; the server and the tests both use it, so there is one rule.
 *
 * This file imports nothing from contract.ts (contract.ts imports it).
 */
import { z } from "zod";

// ── Case types ──────────────────────────────────────────────────────────────

/** The seven case types, in the order the builder offers them. */
export const CONSULT_CASE_TYPES = [
  "implant",
  "clear_aligners",
  "crown_bridge",
  "perio",
  "sleep_appliance",
  "general_restorative",
  "smile_makeover",
] as const;
export const ConsultCaseType = z.enum(CONSULT_CASE_TYPES);
export type ConsultCaseType = z.infer<typeof ConsultCaseType>;

/** What a coordinator sees. Total over the enum. */
export const CONSULT_CASE_TYPE_LABELS: Record<ConsultCaseType, string> = {
  implant: "Implant",
  clear_aligners: "Clear aligners",
  crown_bridge: "Crown or bridge",
  perio: "Gum health",
  sleep_appliance: "Sleep appliance",
  general_restorative: "Fillings and repairs",
  smile_makeover: "Smile makeover",
};

// ── Block kinds ─────────────────────────────────────────────────────────────

/** The four kinds, in the order a consult presents them. */
export const CONSULT_BLOCK_KINDS = ["intro", "education", "if_we_wait", "next_steps"] as const;
export const ConsultBlockKind = z.enum(CONSULT_BLOCK_KINDS);
export type ConsultBlockKind = z.infer<typeof ConsultBlockKind>;

export const CONSULT_BLOCK_KIND_LABELS: Record<ConsultBlockKind, string> = {
  intro: "Welcome",
  education: "About the treatment",
  if_we_wait: "If we wait",
  next_steps: "Next steps",
};

/** How many blocks of each kind one consult may carry. */
export const CONSULT_BLOCK_KIND_MAX: Record<ConsultBlockKind, number> = {
  intro: 1,
  education: 1,
  if_we_wait: 4,
  next_steps: 1,
};

/** The most blocks one consult may carry (the sum of the kind limits). */
export const CONSULT_BLOCKS_MAX = 7;

// ── Caps (documented in docs/TC_SCHEMA.md) ──────────────────────────────────

export const CONSULT_BLOCK_TITLE_MAX = 80;
export const CONSULT_BLOCK_BODY_MAX = 1200;
export const CONSULT_BLOCK_PARAGRAPHS_MAX = 4;
export const CONSULT_BLOCK_PARAGRAPH_MAX = 500;
export const CONSULT_WAIT_CONDITION_MAX = 60;
export const CONSULT_WAIT_STAGES_MIN = 3;
export const CONSULT_WAIT_STAGES_MAX = 4;
export const CONSULT_WAIT_STAGE_LABEL_MAX = 40;
export const CONSULT_WAIT_STAGE_SENTENCE_MAX = 200;
export const CONSULT_VIDEO_URL_MAX = 300;
export const CONSULT_PERSONAL_NOTE_MAX = 600;
/** How many blocks of its own one office may add. */
export const CONSULT_CUSTOM_BLOCKS_MAX = 30;

/** Hosts an education block's video link may name (https only). */
export const CONSULT_VIDEO_HOSTS = ["youtube.com", "www.youtube.com", "youtu.be", "vimeo.com", "player.vimeo.com"] as const;

// ── Block keys ──────────────────────────────────────────────────────────────

/**
 * A block's key: a slug, also the audit resource id. CareIN's are
 * `intro_<case type>`, `edu_<case type>`, `next_<case type>`,
 * `wait_<condition>`; an office's own are `custom_<12 hex>` (server-made).
 */
export const CONSULT_BLOCK_KEY_PATTERN = /^[a-z][a-z0-9_]{2,47}$/;
export const ConsultBlockKey = z.string().regex(CONSULT_BLOCK_KEY_PATTERN, "Not a block key");
export type ConsultBlockKey = z.infer<typeof ConsultBlockKey>;

// ── Plain text rules ────────────────────────────────────────────────────────

/**
 * A web address, without enumerating endings: any scheme (`://`), `www.`, or
 * a bare domain — a word, a dot, then 2+ letters, with NO space after the dot
 * and followed by a path, a space, punctuation or the end ("yt.be/x",
 * "ourpractice.com today"). Ordinary prose keeps a space after a full stop,
 * so "Dr. Smith" and "the end." are fine; "e.g." has one letter after a dot.
 */
const WEB_ADDRESS = /:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,}(?=[/\s:?#,;.!)]|$)/i;
const MARKDOWN_LINE = /(^|\n)[ \t]*(#{1,6}[ \t]|[-*+][ \t]|>|\d+[.)][ \t]|```)/;
const MARKDOWN_INLINE = /\*\*|__|~~|`|\[[^\]\n]*\]\([^)\n]*\)/;
// Every C0 control except a newline (and the tab, which reads as a space),
// DEL and the C1 controls; bidi embedding/override/isolate controls (which can
// make text read differently from how it is stored); zero-width characters;
// and the Unicode line/paragraph separators.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200D\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/;

/**
 * Why `text` is not plain text, or null when it is. Patient-facing wording is
 * rendered as text, never as HTML or markdown, and carries no web address.
 */
export function plainTextProblem(text: string): string | null {
  if (CONTROL.test(text)) return "Remove the hidden control characters";
  if (/[<>]/.test(text)) return "Plain text only: remove the < and > characters";
  if (WEB_ADDRESS.test(text)) return "No web addresses in the wording";
  if (MARKDOWN_LINE.test(text) || MARKDOWN_INLINE.test(text)) {
    return "Plain text only: no lists, headings, bold or links (markdown)";
  }
  return null;
}

/** One line of plain text, 1..max characters after trimming. */
function oneLine(max: number, what: string) {
  return z
    .string()
    .max(max, `${what}: up to ${max} characters`)
    .superRefine((s, ctx) => {
      if (s.trim() === "") ctx.addIssue({ code: "custom", message: `${what} is empty` });
      else if (/\n/.test(s)) ctx.addIssue({ code: "custom", message: `${what} must be one line` });
      const p = plainTextProblem(s);
      if (p) ctx.addIssue({ code: "custom", message: `${what}: ${p}` });
    });
}

/** Short paragraphs of plain text, separated by a blank line. */
const Body = z
  .string()
  .max(CONSULT_BLOCK_BODY_MAX, `Wording: up to ${CONSULT_BLOCK_BODY_MAX} characters`)
  .superRefine((s, ctx) => {
    if (s.trim() === "") {
      ctx.addIssue({ code: "custom", message: "Wording is empty" });
      return;
    }
    const p = plainTextProblem(s);
    if (p) ctx.addIssue({ code: "custom", message: `Wording: ${p}` });
    const paragraphs = paragraphsOf(s);
    if (paragraphs.length > CONSULT_BLOCK_PARAGRAPHS_MAX) {
      ctx.addIssue({ code: "custom", message: `Wording: up to ${CONSULT_BLOCK_PARAGRAPHS_MAX} short paragraphs` });
    }
    if (paragraphs.some((x) => x.length > CONSULT_BLOCK_PARAGRAPH_MAX)) {
      ctx.addIssue({ code: "custom", message: `Wording: each paragraph up to ${CONSULT_BLOCK_PARAGRAPH_MAX} characters` });
    }
  });

/** A body's paragraphs, as the patient page and the builder show them. */
export function paragraphsOf(body: string): string[] {
  return body
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
}

/** Abbreviations whose full stop does not end a sentence. */
const ABBREVIATIONS = /\b(?:Dr|Mr|Mrs|Ms|vs)\.|\b(?:e\.g|i\.e)\./gi;

/**
 * ONE sentence: exactly one closing . ! or ? and it is at the end. A full stop
 * in a common abbreviation (Dr., Mr., Mrs., Ms., vs., e.g., i.e.) does not
 * count, so "Dr. Smith can help." is one sentence.
 */
export function isOneSentence(raw: string): boolean {
  const s = raw.trim().replace(ABBREVIATIONS, (m) => m.replace(/\./g, ""));
  return /^[^.!?]*[^.!?\s][.!?]$/.test(s);
}

const OneSentence = oneLine(CONSULT_WAIT_STAGE_SENTENCE_MAX, "Sentence").refine(
  isOneSentence,
  "Sentence: write one plain sentence ending with a full stop",
);

/**
 * Why a video link is refused, or null. The next slice renders this link, so
 * the rule is strict and lives here, in the one schema the server enforces:
 *   - no whitespace, control character, backslash or angle bracket anywhere
 *     in the raw string (refused BEFORE parsing — URL parsing would quietly
 *     strip a tab or newline and turn a backslash into a slash);
 *   - parses as a URL; https only; host exactly one of CONSULT_VIDEO_HOSTS
 *     (no look-alikes, no trailing dot); no port; no login part;
 *   - the raw string IS the parsed `href`. Anything URL parsing would rewrite
 *     (a default port, a case change, a percent-encoding) is refused, so what
 *     is stored is exactly the parsed href.
 */
export function videoUrlProblem(raw: string): string | null {
  if (raw.length > CONSULT_VIDEO_URL_MAX) return `Video link: up to ${CONSULT_VIDEO_URL_MAX} characters`;
  if (/[\s\\<>]/.test(raw) || CONTROL.test(raw)) {
    return "Video link: remove spaces, line breaks, backslashes and angle brackets";
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "Video link: not a web address";
  }
  if (url.protocol !== "https:") return "Video link: must start with https://";
  if (url.username !== "" || url.password !== "") return "Video link: must not carry a login";
  if (url.port !== "") return "Video link: must not name a port";
  if (!(CONSULT_VIDEO_HOSTS as readonly string[]).includes(url.hostname)) {
    return "Video link: YouTube or Vimeo only";
  }
  if (url.href !== raw) return "Video link: paste the link exactly as the browser shows it";
  return null;
}

const VideoUrl = z.string().superRefine((s, ctx) => {
  const p = videoUrlProblem(s);
  if (p) ctx.addIssue({ code: "custom", message: p });
});

// ── Block content, by kind ──────────────────────────────────────────────────

export const ConsultTextBlockFields = {
  title: oneLine(CONSULT_BLOCK_TITLE_MAX, "Title"),
  body: Body,
};

export const ConsultIntroContent = z.object({ kind: z.literal("intro"), ...ConsultTextBlockFields }).strict();
export const ConsultNextStepsContent = z.object({ kind: z.literal("next_steps"), ...ConsultTextBlockFields }).strict();
export const ConsultEducationContent = z
  .object({
    kind: z.literal("education"),
    ...ConsultTextBlockFields,
    /** STORED ONLY in this slice: never embedded, linked or fetched. */
    videoUrl: VideoUrl.nullable(),
  })
  .strict();

export const ConsultWaitStage = z
  .object({
    label: oneLine(CONSULT_WAIT_STAGE_LABEL_MAX, "Stage label"),
    sentence: OneSentence,
  })
  .strict();
export type ConsultWaitStage = z.infer<typeof ConsultWaitStage>;

export const ConsultIfWeWaitContent = z
  .object({
    kind: z.literal("if_we_wait"),
    condition: oneLine(CONSULT_WAIT_CONDITION_MAX, "Condition"),
    // Text stages only. An illustration per stage is a later slice; it will
    // sit beside each stage (the patient page leaves room for it).
    stages: z
      .array(ConsultWaitStage)
      .min(CONSULT_WAIT_STAGES_MIN, `${CONSULT_WAIT_STAGES_MIN} or ${CONSULT_WAIT_STAGES_MAX} stages`)
      .max(CONSULT_WAIT_STAGES_MAX, `${CONSULT_WAIT_STAGES_MIN} or ${CONSULT_WAIT_STAGES_MAX} stages`),
  })
  .strict();

export const ConsultBlockContent = z.discriminatedUnion("kind", [
  ConsultIntroContent,
  ConsultEducationContent,
  ConsultIfWeWaitContent,
  ConsultNextStepsContent,
]);
export type ConsultBlockContent = z.infer<typeof ConsultBlockContent>;

/**
 * Shown under EVERY "If we wait" block, shipped or the office's own, and not
 * editable: a progression is a general illustration, never this patient's
 * tooth. It is part of what an approval approves (see the hash).
 */
export const CONSULT_IF_WE_WAIT_NOTE =
  "This is a general example of how this kind of problem can change over time. It does not describe your own teeth. Your dentist can tell you what they see in your mouth.";

/** The block's display title: the title, or an "If we wait" block's condition. */
export function consultBlockTitle(content: ConsultBlockContent): string {
  return content.kind === "if_we_wait" ? content.condition : content.title;
}

/** The personal note: the coordinator's only typing. Shown to the patient. */
export const ConsultPersonalNote = z
  .string()
  .max(CONSULT_PERSONAL_NOTE_MAX, `Personal note: up to ${CONSULT_PERSONAL_NOTE_MAX} characters`)
  .superRefine((s, ctx) => {
    const p = plainTextProblem(s);
    if (p) ctx.addIssue({ code: "custom", message: `Personal note: ${p}` });
  });

// ── The approval hash ───────────────────────────────────────────────────────

/** SHA-256 of a UTF-8 string, as 64 lowercase hex characters. Pure; runs in the browser and Node. */
export function sha256Hex(input: string): string {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
    0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
    0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
    0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2,
  ];
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const total = Math.ceil((bytes.length + 9) / 64) * 64;
  const msg = new Uint8Array(total);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(total - 4, bitLen >>> 0);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array<number>(64).fill(0);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15] ?? 0;
      const b = w[i - 2] ?? 0;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[i] = ((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + (K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = ((h[0] ?? 0) + a) >>> 0;
    h[1] = ((h[1] ?? 0) + b) >>> 0;
    h[2] = ((h[2] ?? 0) + c) >>> 0;
    h[3] = ((h[3] ?? 0) + d) >>> 0;
    h[4] = ((h[4] ?? 0) + e) >>> 0;
    h[5] = ((h[5] ?? 0) + f) >>> 0;
    h[6] = ((h[6] ?? 0) + g) >>> 0;
    h[7] = ((h[7] ?? 0) + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, "0")).join("");
}

/**
 * What an approval approves: the hash of the wording EXACTLY as the patient
 * reads it — every field, in a fixed order, plus the fixed note under an
 * "If we wait" block. Any change to any word changes the hash.
 */
export function consultBlockContentHash(content: ConsultBlockContent): string {
  let canonical: unknown[];
  switch (content.kind) {
    case "intro":
    case "next_steps":
      canonical = ["v1", content.kind, content.title, content.body];
      break;
    case "education":
      canonical = ["v1", content.kind, content.title, content.body, content.videoUrl];
      break;
    case "if_we_wait":
      canonical = [
        "v1",
        content.kind,
        content.condition,
        content.stages.map((s) => [s.label, s.sentence]),
        CONSULT_IF_WE_WAIT_NOTE,
      ];
      break;
  }
  return sha256Hex(JSON.stringify(canonical));
}

// ── CareIN's shipped library ────────────────────────────────────────────────

export interface ShippedConsultBlock {
  key: string;
  caseTypes: readonly ConsultCaseType[];
  content: ConsultBlockContent;
}

function intro(caseType: ConsultCaseType, title: string, body: string): ShippedConsultBlock {
  return { key: `intro_${caseType}`, caseTypes: [caseType], content: { kind: "intro", title, body } };
}
function edu(caseType: ConsultCaseType, title: string, body: string): ShippedConsultBlock {
  return { key: `edu_${caseType}`, caseTypes: [caseType], content: { kind: "education", title, body, videoUrl: null } };
}
function next(caseType: ConsultCaseType, title: string, body: string): ShippedConsultBlock {
  return { key: `next_${caseType}`, caseTypes: [caseType], content: { kind: "next_steps", title, body } };
}
function wait(
  name: string,
  caseTypes: readonly ConsultCaseType[],
  condition: string,
  stages: ReadonlyArray<readonly [string, string]>,
): ShippedConsultBlock {
  return {
    key: `wait_${name}`,
    caseTypes,
    content: { kind: "if_we_wait", condition, stages: stages.map(([label, sentence]) => ({ label, sentence })) },
  };
}

const THANKS = "Thank you for meeting with us";
const NEXT = "What happens next";

/**
 * CareIN's wording. Written for a patient reading on a phone (about a 6th to
 * 8th grade level): "can" and "often", never "will"; no guarantees, prices,
 * statistics, claims about other providers or diagnosis of the reader. The
 * office's dentist reviews every word before approving it. The full text is
 * reproduced for that review in docs/reports/feature-tc-consult-templates.md.
 */
export const SHIPPED_CONSULT_BLOCKS: readonly ShippedConsultBlock[] = [
  // ── Implant ──
  intro(
    "implant",
    THANKS,
    "We put this page together so you can look over our visit at your own pace. It covers dental implants, an option many people choose to replace a missing tooth.\n\nTake your time. Write down any questions and bring them to us. There are no silly questions, and we are happy to go over anything again.",
  ),
  edu(
    "implant",
    "What is a dental implant?",
    "A dental implant is a small post, usually made of titanium, that is placed in the jawbone where a tooth is missing. Over a few months, the bone can grow around the post and hold it firmly.\n\nOnce it has healed, a crown that looks like a natural tooth is attached on top. An implant can often help you chew and smile with more confidence, and it does not lean on the teeth next to it for support.\n\nImplants are not right for everyone. Your dentist looks at your bone, gums and overall health to decide if an implant is a good fit for you.",
  ),
  next(
    "implant",
    NEXT,
    "If you decide an implant is right for you, our team can help you schedule the first visit and explain each step along the way. Treatment usually happens over several visits, with time for healing in between.\n\nIf you would like time to think, that is completely fine. Call or message us whenever questions come up.",
  ),
  // ── Clear aligners ──
  intro(
    "clear_aligners",
    THANKS,
    "This page sums up our talk about clear aligners, a way to gently move teeth into a new position using a series of clear, removable trays.\n\nLook it over whenever you like, and share it with anyone who helps you make decisions. If anything is unclear, just ask. We are glad to explain it again.",
  ),
  edu(
    "clear_aligners",
    "How clear aligners work",
    "Clear aligners are thin plastic trays made to fit your teeth. Each set is shaped a little differently, so wearing them in order can slowly move teeth over time.\n\nAligners are worn most of the day and night. They come out when you eat, drink anything other than water, and brush. Because they are removable, wearing them as directed makes a big difference in how well they work.\n\nAfter teeth move, a retainer is often used to help keep them in their new place. Your dentist can tell you if aligners are a good fit for your teeth.",
  ),
  next(
    "clear_aligners",
    NEXT,
    "If you would like to move forward, the next step is often a set of scans or photos so your aligners can be planned. Our team can walk you through the timeline and answer your questions.\n\nIf you need more time, that is fine. Reach out whenever you are ready.",
  ),
  // ── Crown or bridge ──
  intro(
    "crown_bridge",
    THANKS,
    "This page goes over what we talked about: protecting or replacing a tooth with a crown or a bridge.\n\nRead it at your own pace. If a question comes up later, write it down and ask us. We want you to feel comfortable with your choice.",
  ),
  edu(
    "crown_bridge",
    "Crowns and bridges",
    "A crown is a cap that covers a tooth. It can help protect a tooth that is cracked, worn or weakened by a large filling, and it is shaped and colored to blend in with your other teeth.\n\nA bridge can fill the space left by a missing tooth. It is held in place by crowns on the teeth on each side of the space.\n\nA crown or bridge usually takes one or two visits. Your dentist can explain which choice may suit you and why.",
  ),
  next(
    "crown_bridge",
    NEXT,
    "If you are ready to go ahead, our team can help you schedule your visit and explain what to expect that day.\n\nIf you would like to think it over first, that is completely fine. Call or message us with any questions.",
  ),
  // ── Gum health ──
  intro(
    "perio",
    THANKS,
    "This page sums up our talk about gum health. Healthy gums help hold your teeth in place, so caring for them is an important part of caring for your smile.\n\nTake your time with it. If something is not clear, ask us. We are happy to go over it again.",
  ),
  edu(
    "perio",
    "About gum disease and deep cleaning",
    "Gum disease is an infection of the gums and the bone that support the teeth. It often starts without pain, which is one reason regular checkups matter.\n\nA deep cleaning, sometimes called scaling and root planing, cleans below the gumline, where a regular cleaning does not reach. This can help the gums heal and fit more snugly around the teeth.\n\nAfter treatment, more frequent cleanings are often recommended to help keep the gums healthy. Your dentist and hygienist can explain what they see and what they suggest.",
  ),
  next(
    "perio",
    NEXT,
    "If you decide to move forward, our team can help you schedule your treatment visits. Caring for your gums is ongoing, and we are here to help along the way.\n\nIf questions come up first, we are glad to help. Call or message us whenever you like.",
  ),
  // ── Sleep appliance ──
  intro(
    "sleep_appliance",
    THANKS,
    "This page goes over our talk about a sleep appliance, a custom mouthpiece worn at night.\n\nLook it over at your own pace, and share it with anyone who helps you decide. If questions come up, write them down and ask us.",
  ),
  edu(
    "sleep_appliance",
    "How a sleep appliance works",
    "A sleep appliance is a custom mouthpiece, a little like a sports guard, that is worn while you sleep. Some appliances gently hold the lower jaw slightly forward, which can help keep the airway more open.\n\nFor some people, an appliance can help reduce snoring. It may also be one option for sleep apnea, alongside the care of your physician. Whether it is a good fit depends on what your physician and your dentist find.\n\nIt can take a little time to get used to wearing one. Our team can help adjust it so it feels comfortable.",
  ),
  next(
    "sleep_appliance",
    NEXT,
    "If you would like to move forward, the next step is often taking impressions or scans so your appliance can be made to fit. We may also work with your physician.\n\nIf you would like time to think, that is fine. Reach out with any questions.",
  ),
  // ── Fillings and repairs ──
  intro(
    "general_restorative",
    THANKS,
    "This page sums up our talk about repairing teeth, such as fillings and other treatment that restores a tooth's shape and strength.\n\nRead it whenever you like. If anything is unclear, just ask. We are glad to explain.",
  ),
  edu(
    "general_restorative",
    "About fillings and tooth repairs",
    "When part of a tooth is damaged by decay or wear, it can often be repaired. A filling replaces the damaged part with a material that can be shaped and colored to match the tooth.\n\nSmall problems are usually easier to repair than large ones. Treating a tooth earlier can often mean a simpler visit.\n\nYour dentist can explain what they found and what kind of repair may work best.",
  ),
  next(
    "general_restorative",
    NEXT,
    "If you are ready, our team can help you schedule a visit. Many repairs can be done in a single appointment.\n\nIf you would like to think it over or have questions, call or message us whenever you like.",
  ),
  // ── Smile makeover ──
  intro(
    "smile_makeover",
    THANKS,
    "This page goes over our talk about ways to change how your smile looks. A smile makeover is planned around your goals, so your thoughts matter most here.\n\nTake your time looking it over. If questions or new ideas come up, bring them to us.",
  ),
  edu(
    "smile_makeover",
    "What a smile makeover can include",
    "A smile makeover is a plan that can combine more than one treatment, such as whitening, bonding, veneers, crowns or straightening teeth.\n\nBefore starting, your dentist talks with you about what you would like to change. Photos, scans or a preview may be used to help plan the look together.\n\nEvery smile is different, and results vary from person to person. Your dentist can explain which options may fit your goals.",
  ),
  next(
    "smile_makeover",
    NEXT,
    "If you would like to move forward, the next step is often a planning visit to talk through your goals in more detail. Our team can explain the steps and the timeline.\n\nIf you need time to decide, that is perfectly fine. Reach out whenever you are ready.",
  ),
  // ── If we wait ──
  wait("cracked_tooth", ["crown_bridge", "general_restorative"], "A cracked tooth", [
    ["Small crack", "A small crack may cause little or no pain at first."],
    ["The crack grows", "Chewing can make a crack slowly grow deeper into the tooth."],
    ["The nerve is reached", "If a crack reaches the nerve, the tooth can become sore and may need a root canal."],
    ["The tooth splits", "A crack that keeps growing can split the tooth, and a split tooth sometimes cannot be saved."],
  ]),
  wait("worn_teeth", ["clear_aligners", "crown_bridge", "general_restorative", "smile_makeover"], "Worn teeth", [
    ["Early wear", "Early wear often makes the edges of teeth look a little flat or uneven."],
    ["Thinner enamel", "As wear goes on, the hard outer layer can get thinner and teeth may feel sensitive."],
    ["Chips and shorter teeth", "Worn teeth can chip more easily and may start to look shorter."],
    ["Bigger repairs", "Heavy wear can lead to larger repairs to rebuild the shape of the teeth."],
  ]),
  wait("missing_tooth", ["implant", "crown_bridge"], "A missing tooth", [
    ["An open space", "Right after a tooth is lost, the space may not seem like a big problem."],
    ["Teeth shift", "Over time, nearby teeth can tip or drift into the open space."],
    ["Bone changes", "The jawbone where the tooth used to be can slowly shrink."],
    ["The bite changes", "Shifting teeth and bone loss can change the bite and make replacing the tooth more involved later."],
  ]),
  wait("decay", ["general_restorative", "crown_bridge"], "Tooth decay", [
    ["Early decay", "Early decay is often small and may not hurt."],
    ["Decay spreads", "Without treatment, decay can spread deeper into the softer layer of the tooth."],
    ["The nerve is reached", "Decay that reaches the nerve can cause pain and may need a root canal."],
    ["Infection or tooth loss", "Deep decay can lead to infection, and a badly damaged tooth sometimes needs to be removed."],
  ]),
  wait("gum_disease", ["perio", "implant"], "Gum disease", [
    ["Inflamed gums", "Gums may look red or puffy and can bleed when brushing."],
    ["Pockets form", "As gum disease goes on, spaces can form between the gums and teeth where germs collect."],
    ["Bone loss", "The bone that supports the teeth can slowly be lost."],
    ["Loose teeth", "With more bone loss, teeth can become loose and may eventually be lost."],
  ]),
  wait("failing_filling", ["general_restorative", "crown_bridge"], "A large filling that is wearing out", [
    ["Small gaps", "Over time, the edges of a large filling can wear and small gaps can form."],
    ["Decay underneath", "Germs can get into these gaps and cause decay under the filling."],
    ["The tooth weakens", "A tooth with a large, worn filling can crack or break more easily."],
    ["Bigger treatment", "Waiting can mean a larger repair, such as a crown or a root canal, is needed later."],
  ]),
  wait("crowding", ["clear_aligners", "smile_makeover"], "Crowded teeth", [
    ["Hard to clean", "Teeth that overlap can be harder to brush and floss well."],
    ["Plaque builds up", "Plaque can build up in tight spots and raise the chance of decay and gum problems."],
    ["Uneven wear", "Crowded teeth can meet unevenly and wear down faster in some spots."],
    ["More crowding", "Crowding can sometimes increase as teeth shift over the years."],
  ]),
];

/**
 * CareIN's default TEMPLATE per case type: the block keys a consult of that
 * type starts with, in presenting order (intro, education, if-we-wait…, next
 * steps). Smile makeover and sleep appliance start with no "If we wait".
 */
export const SHIPPED_CONSULT_TEMPLATES: Record<ConsultCaseType, readonly string[]> = {
  implant: ["intro_implant", "edu_implant", "wait_missing_tooth", "next_implant"],
  clear_aligners: ["intro_clear_aligners", "edu_clear_aligners", "wait_crowding", "next_clear_aligners"],
  crown_bridge: ["intro_crown_bridge", "edu_crown_bridge", "wait_cracked_tooth", "wait_failing_filling", "next_crown_bridge"],
  perio: ["intro_perio", "edu_perio", "wait_gum_disease", "next_perio"],
  sleep_appliance: ["intro_sleep_appliance", "edu_sleep_appliance", "next_sleep_appliance"],
  general_restorative: [
    "intro_general_restorative",
    "edu_general_restorative",
    "wait_decay",
    "wait_failing_filling",
    "next_general_restorative",
  ],
  smile_makeover: ["intro_smile_makeover", "edu_smile_makeover", "next_smile_makeover"],
};

const SHIPPED_BY_KEY: ReadonlyMap<string, ShippedConsultBlock> = new Map(SHIPPED_CONSULT_BLOCKS.map((b) => [b.key, b]));

/** CareIN's block for `key`, if it ships one. */
export function shippedConsultBlock(key: string): ShippedConsultBlock | undefined {
  return SHIPPED_BY_KEY.get(key);
}

// ── The office's library, merged ────────────────────────────────────────────

/** Where an office's block stands. */
export const CONSULT_APPROVAL_STATES = ["approved", "not_approved", "outdated"] as const;
export const ConsultApprovalState = z.enum(CONSULT_APPROVAL_STATES);
export type ConsultApprovalState = z.infer<typeof ConsultApprovalState>;

/** One block as an office sees it: CareIN's or its own, merged with its row. */
export const TcConsultBlock = z
  .object({
    key: ConsultBlockKey,
    kind: ConsultBlockKind,
    /** "careIn" = one of CareIN's shipped blocks; "custom" = added by this office. */
    source: z.enum(["careIn", "custom"]),
    /** Whose wording `content` is. */
    wording: z.enum(["careIn", "office"]),
    /** Empty only for an office block whose stored case types need attention. */
    caseTypes: z.array(ConsultCaseType),
    /** The wording; null only while `attention` is set (the stored wording fails today's rules). */
    content: ConsultBlockContent.nullable(),
    /** consultBlockContentHash(content): what "Approve as written" approves. Null with `content`. */
    contentHash: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
    /**
     * "This office's wording needs attention": the office's STORED wording no
     * longer passes today's rules. It is never discarded or replaced: it stays
     * in the row, untouched by approve / disable / enable, and the block is
     * not usable until someone fixes it (Edit) or chooses CareIN's wording.
     */
    attention: z
      .object({
        /** The rule that fails, in plain words. */
        problem: z.string().max(300),
        /** The stored wording as it is (the office's own patient education text). */
        stored: z.unknown(),
      })
      .strict()
      .nullable(),
    approval: ConsultApprovalState,
    approvedBy: z.string().max(320).nullable(),
    approvedAt: z.string().datetime({ offset: true }).nullable(),
    disabled: z.boolean(),
    /** Approved (current wording) and not disabled: a coordinator may use it. */
    usable: z.boolean(),
    /** The office row's version; 0 = the office has not acted on this block. */
    version: z.number().int().min(0),
    updatedBy: z.string().max(320).nullable(),
    updatedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export type TcConsultBlock = z.infer<typeof TcConsultBlock>;

/** An office's library: every block, the templates, and whether the caller may change it. */
export const TcConsultContentLibrary = z
  .object({
    blocks: z.array(TcConsultBlock),
    templates: z.record(ConsultCaseType, z.array(ConsultBlockKey)),
    customCount: z.number().int().min(0),
    customMax: z.number().int().min(0),
    /** Blocks that are not disabled and not approved (outdated included). */
    needsApproval: z.number().int().min(0),
    /** The caller holds tc.consult_content (the server's answer; UX only). */
    canEdit: z.boolean(),
  })
  .strict();
export type TcConsultContentLibrary = z.infer<typeof TcConsultContentLibrary>;

/** An office row as the store reads it (tc_consult_blocks), already decoded. */
export interface ConsultBlockRow {
  blockKey: string;
  source: "shipped" | "custom";
  kind: string;
  caseTypes: readonly string[];
  ownContent: unknown;
  disabled: boolean;
  approved: boolean;
  approvedHash: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  version: number;
  updatedBy: string | null;
  updatedAt: string | null;
  createdAt: string | null;
}

/** Parse stored wording: the content, or the rule it fails. */
function storedContent(raw: unknown, kind: string): { ok: true; content: ConsultBlockContent } | { ok: false; problem: string } {
  const parsed = ConsultBlockContent.safeParse(raw);
  if (!parsed.success) return { ok: false, problem: parsed.error.issues[0]?.message ?? "The wording does not pass the content rules" };
  if (parsed.data.kind !== kind) return { ok: false, problem: "The wording is a different kind of block" };
  return { ok: true, content: parsed.data };
}

function approvalOf(row: ConsultBlockRow | undefined, hash: string): ConsultApprovalState {
  if (!row || !row.approved) return "not_approved";
  return row.approvedHash === hash ? "approved" : "outdated";
}

/**
 * One office's library: CareIN's shipped blocks merged with the office's rows,
 * then the office's own blocks. THE rule, used by the server for the library
 * and for validating a consult save.
 *
 *   - A shipped block with no row: CareIN's wording, not approved.
 *   - A shipped block with a row: the office's own wording if it saved one,
 *     else CareIN's; approved only while the stored approval hash equals the
 *     hash of that wording NOW (a changed CareIN wording reads "outdated").
 *   - A stored office wording that no longer passes today's rules is NEVER
 *     discarded or swapped for CareIN's: the block is listed with `attention`
 *     (the failing rule and the stored wording), no `content`, not usable.
 *     Only Edit (fixing it) or "Use CareIN's wording" changes it.
 *   - A row for a key CareIN no longer ships is left out.
 */
export function effectiveConsultLibrary(rows: readonly ConsultBlockRow[]): TcConsultBlock[] {
  const byKey = new Map(rows.map((r) => [r.blockKey, r]));
  const out: TcConsultBlock[] = [];
  const merge = (
    key: string,
    kind: ConsultBlockKind,
    source: "careIn" | "custom",
    caseTypes: readonly ConsultCaseType[],
    wording: "careIn" | "office",
    row: ConsultBlockRow | undefined,
    parsed: { ok: true; content: ConsultBlockContent } | { ok: false; problem: string },
  ) => {
    const disabled = row ? row.disabled : false;
    const common = {
      key,
      kind,
      source,
      wording,
      caseTypes: [...caseTypes],
      disabled,
      version: row ? row.version : 0,
      updatedBy: row ? row.updatedBy : null,
      updatedAt: row ? row.updatedAt : null,
    };
    if (!parsed.ok) {
      out.push({
        ...common,
        content: null,
        contentHash: null,
        attention: { problem: parsed.problem, stored: row ? row.ownContent : null },
        approval: "not_approved",
        approvedBy: null,
        approvedAt: null,
        usable: false,
      });
      return;
    }
    const contentHash = consultBlockContentHash(parsed.content);
    const approval = approvalOf(row, contentHash);
    out.push({
      ...common,
      content: parsed.content,
      contentHash,
      attention: null,
      approval,
      approvedBy: approval === "not_approved" ? null : (row?.approvedBy ?? null),
      approvedAt: approval === "not_approved" ? null : (row?.approvedAt ?? null),
      usable: approval === "approved" && !disabled,
    });
  };

  for (const shipped of SHIPPED_CONSULT_BLOCKS) {
    const raw = byKey.get(shipped.key);
    const row = raw && raw.source === "shipped" ? raw : undefined;
    const kind = shipped.content.kind;
    if (row && row.ownContent != null) {
      merge(shipped.key, kind, "careIn", shipped.caseTypes, "office", row, storedContent(row.ownContent, kind));
    } else {
      merge(shipped.key, kind, "careIn", shipped.caseTypes, "careIn", row, { ok: true, content: shipped.content });
    }
  }
  const customs = rows
    .filter((r) => r.source === "custom" && !SHIPPED_BY_KEY.has(r.blockKey))
    .slice()
    .sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) || a.blockKey.localeCompare(b.blockKey));
  for (const row of customs) {
    const kind = ConsultBlockKind.safeParse(row.kind);
    if (!kind.success) continue; // the kind CHECK makes this unreachable
    const validTypes = row.caseTypes.filter((t): t is ConsultCaseType => (CONSULT_CASE_TYPES as readonly string[]).includes(t));
    const parsed = storedContent(row.ownContent, kind.data);
    const typesOk = validTypes.length > 0 && validTypes.length === row.caseTypes.length;
    merge(
      row.blockKey,
      kind.data,
      "custom",
      validTypes,
      "office",
      row,
      parsed.ok && !typesOk ? { ok: false, problem: "The case types need attention" } : parsed,
    );
  }
  const kindOrder = (k: ConsultBlockKind) => CONSULT_BLOCK_KINDS.indexOf(k);
  // Stable: within a kind, CareIN's in shipped order, then the office's own.
  return out
    .map((b, i) => ({ b, i }))
    .sort((x, y) => kindOrder(x.b.kind) - kindOrder(y.b.kind) || x.i - y.i)
    .map(({ b }) => b);
}

/** A block's title for lists: its wording's title, else the stored title of wording that needs attention, else its key. */
export function consultBlockDisplayTitle(b: Pick<TcConsultBlock, "key" | "content" | "attention">): string {
  if (b.content) return consultBlockTitle(b.content);
  const stored = b.attention?.stored;
  if (stored && typeof stored === "object") {
    const o = stored as Record<string, unknown>;
    for (const f of ["title", "condition"]) {
      const v = o[f];
      if (typeof v === "string" && v.trim() !== "") return v.slice(0, CONSULT_BLOCK_TITLE_MAX);
    }
  }
  return b.key;
}

/**
 * Wording that needs attention, as an editable starting point of `kind`: every
 * string field the stored wording has, the rest empty. For the editor only —
 * it is saved only once it passes the rules.
 */
export function consultEditableFromStored(kind: ConsultBlockKind, stored: unknown): ConsultBlockContent {
  const o = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  switch (kind) {
    case "intro":
    case "next_steps":
      return { kind, title: str(o.title), body: str(o.body) };
    case "education":
      return { kind, title: str(o.title), body: str(o.body), videoUrl: typeof o.videoUrl === "string" ? o.videoUrl : null };
    case "if_we_wait": {
      const raw = Array.isArray(o.stages) ? o.stages : [];
      const stages = raw.slice(0, CONSULT_WAIT_STAGES_MAX).map((x: unknown) => {
        const st = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
        return { label: str(st.label), sentence: str(st.sentence) };
      });
      while (stages.length < CONSULT_WAIT_STAGES_MIN) stages.push({ label: "", sentence: "" });
      return { kind, condition: str(o.condition), stages };
    }
  }
}

/** How many blocks still need an approval (not disabled, not approved). */
export function consultBlocksNeedingApproval(blocks: readonly TcConsultBlock[]): number {
  return blocks.filter((b) => !b.disabled && b.approval !== "approved").length;
}

/** Does `block` fit a consult of `caseType`? */
export function consultBlockFits(block: Pick<TcConsultBlock, "caseTypes">, caseType: ConsultCaseType): boolean {
  return block.caseTypes.includes(caseType);
}

/**
 * The blocks a consult of `caseType` starts with: the template's keys that are
 * usable in this office and fit, in order, within the kind limits.
 */
export function templateFill(
  blocks: readonly TcConsultBlock[],
  templates: Partial<Record<ConsultCaseType, readonly string[]>>,
  caseType: ConsultCaseType,
): string[] {
  const byKey = new Map(blocks.map((b) => [b.key, b]));
  const out: string[] = [];
  const perKind: Record<ConsultBlockKind, number> = { intro: 0, education: 0, if_we_wait: 0, next_steps: 0 };
  for (const key of templates[caseType] ?? []) {
    const b = byKey.get(key);
    if (!b || !b.usable || !consultBlockFits(b, caseType) || out.includes(key)) continue;
    if (perKind[b.kind] >= CONSULT_BLOCK_KIND_MAX[b.kind]) continue;
    perKind[b.kind] += 1;
    out.push(key);
  }
  return out;
}

/**
 * `keys` in presenting order: by kind (intro, education, if we wait, next
 * steps), keeping the order within a kind. Keys the library does not know go
 * last, in their order.
 */
export function orderConsultBlockKeys(keys: readonly string[], blocks: readonly TcConsultBlock[]): string[] {
  const kindOf = new Map(blocks.map((b) => [b.key, b.kind]));
  const rank = (k: string) => {
    const kind = kindOf.get(k);
    return kind ? CONSULT_BLOCK_KINDS.indexOf(kind) : CONSULT_BLOCK_KINDS.length;
  };
  return keys
    .map((k, i) => ({ k, i }))
    .sort((a, b) => rank(a.k) - rank(b.k) || a.i - b.i)
    .map(({ k }) => k);
}

// ── Write bodies (the content library routes) ───────────────────────────────

/** POST /blocks/:key/approve — approve the wording the approver was shown. */
export const ConsultBlockApproveRequest = z
  .object({
    baseVersion: z.number().int().min(0),
    /** The contentHash the approver saw; a different current wording is a 409. */
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type ConsultBlockApproveRequest = z.infer<typeof ConsultBlockApproveRequest>;

/** PUT /blocks/:key — save the office's own wording (saving = approving). */
export const ConsultBlockSaveRequest = z
  .object({
    baseVersion: z.number().int().min(0),
    content: ConsultBlockContent,
    /** The office's own blocks only: which case types it fits. */
    caseTypes: z
      .array(ConsultCaseType)
      .min(1, "Pick at least one case type")
      .max(CONSULT_CASE_TYPES.length)
      .refine((l) => new Set(l).size === l.length, "A case type is listed twice")
      .optional(),
  })
  .strict();
export type ConsultBlockSaveRequest = z.infer<typeof ConsultBlockSaveRequest>;

/** POST /blocks/:key/reset — back to CareIN's wording, unapproved. */
export const ConsultBlockResetRequest = z.object({ baseVersion: z.number().int().min(0) }).strict();
export type ConsultBlockResetRequest = z.infer<typeof ConsultBlockResetRequest>;

/** PUT /blocks/:key/disabled — disable or enable a block. */
export const ConsultBlockDisableRequest = z
  .object({ baseVersion: z.number().int().min(0), disabled: z.boolean() })
  .strict();
export type ConsultBlockDisableRequest = z.infer<typeof ConsultBlockDisableRequest>;

/** POST /blocks — add the office's own block (saving = approving). */
export const ConsultBlockCreateRequest = z
  .object({
    content: ConsultBlockContent,
    caseTypes: z
      .array(ConsultCaseType)
      .min(1, "Pick at least one case type")
      .max(CONSULT_CASE_TYPES.length)
      .refine((l) => new Set(l).size === l.length, "A case type is listed twice"),
  })
  .strict();
export type ConsultBlockCreateRequest = z.infer<typeof ConsultBlockCreateRequest>;
