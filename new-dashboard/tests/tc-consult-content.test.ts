/**
 * CB-T — the consult content vocabulary (shared/tc/consultContent.ts).
 *
 *   - every CareIN block passes the content rules, and CareIN's own house
 *     style (no "will", no guarantees, no numbers, prices or statistics)
 *   - every template references existing blocks of the right kinds, in order,
 *     fitting its case type, within the kind limits
 *   - the approval hash changes whenever any wording changes
 *   - the plain-text rules and the video-link rule
 *   - the office merge: unapproved by default, approved by hash, outdated when
 *     CareIN's wording changes, disabled, own wording, custom blocks
 */
import { describe, expect, it } from "vitest";
import {
  CONSULT_BLOCK_KIND_MAX,
  CONSULT_BLOCK_KINDS,
  CONSULT_CASE_TYPES,
  CONSULT_IF_WE_WAIT_NOTE,
  ConsultBlockContent,
  ConsultBlockCreateRequest,
  ConsultPersonalNote,
  SHIPPED_CONSULT_BLOCKS,
  SHIPPED_CONSULT_TEMPLATES,
  consultBlockContentHash,
  consultBlocksNeedingApproval,
  effectiveConsultLibrary,
  orderConsultBlockKeys,
  plainTextProblem,
  sha256Hex,
  shippedConsultBlock,
  templateFill,
  videoUrlProblem,
  type ConsultBlockContent as Content,
  type ConsultBlockRow,
} from "@shared/tc/consultContent";
import {
  CONSULT_BLOCK_KIND_SECTION,
  CONSULT_DEFAULT_SECTIONS_ON,
  CONSULT_SECTIONS,
  TcConsultSaveRequest,
  defaultConsultDocument,
} from "@shared/tc/contract";

/** Every patient-facing string in a block. */
function strings(c: Content): string[] {
  switch (c.kind) {
    case "intro":
    case "next_steps":
    case "education":
      return [c.title, c.body];
    case "if_we_wait":
      return [c.condition, ...c.stages.flatMap((s) => [s.label, s.sentence])];
  }
}

function row(over: Partial<ConsultBlockRow> & { blockKey: string }): ConsultBlockRow {
  return {
    source: "shipped",
    kind: "intro",
    caseTypes: [],
    ownContent: null,
    disabled: false,
    approved: false,
    approvedHash: null,
    approvedBy: null,
    approvedAt: null,
    version: 1,
    updatedBy: "om@carein.ai",
    updatedAt: "2026-12-04T12:00:00.000Z",
    createdAt: "2026-12-04T12:00:00.000Z",
    ...over,
  };
}

describe("CareIN's shipped blocks", () => {
  it("every block passes the content rules (the same schema an office's wording must pass)", () => {
    for (const b of SHIPPED_CONSULT_BLOCKS) {
      const parsed = ConsultBlockContent.safeParse(b.content);
      expect(parsed.success, `${b.key}: ${parsed.success ? "" : parsed.error.issues[0]?.message}`).toBe(true);
    }
  });

  it("keys are unique, slugs, and prefixed by kind", () => {
    const keys = SHIPPED_CONSULT_BLOCKS.map((b) => b.key);
    expect(new Set(keys).size).toBe(keys.length);
    const prefix: Record<string, string> = { intro: "intro_", education: "edu_", next_steps: "next_", if_we_wait: "wait_" };
    for (const b of SHIPPED_CONSULT_BLOCKS) expect(b.key.startsWith(prefix[b.content.kind] ?? "?"), b.key).toBe(true);
  });

  it("each case type has one intro, one education and one next-steps block", () => {
    for (const t of CONSULT_CASE_TYPES) {
      for (const kind of ["intro", "education", "next_steps"] as const) {
        const n = SHIPPED_CONSULT_BLOCKS.filter((b) => b.content.kind === kind && b.caseTypes.includes(t)).length;
        expect(n, `${t} ${kind}`).toBe(1);
      }
    }
  });

  it("ships the seven if-we-wait progressions, each with 3 or 4 one-sentence stages", () => {
    const waits = SHIPPED_CONSULT_BLOCKS.filter((b) => b.content.kind === "if_we_wait").map((b) => b.key);
    expect(waits.sort()).toEqual(
      ["wait_cracked_tooth", "wait_worn_teeth", "wait_missing_tooth", "wait_decay", "wait_gum_disease", "wait_failing_filling", "wait_crowding"].sort(),
    );
  });

  it("reads in CareIN's house style: can/often not will, no guarantees, no numbers, prices or statistics", () => {
    const BANNED = [
      /\bwill\b/i,
      /\bwon't\b/i,
      /guarantee/i,
      /\bpromise/i,
      /\bpermanent/i,
      /\bpainless\b/i,
      /\bcure/i,
      /\bbest dentist/i,
      /\bother (dentists|offices|practices)\b/i,
      /\byou have\b/i,
      /[0-9$%]/,
    ];
    for (const b of SHIPPED_CONSULT_BLOCKS) {
      for (const s of strings(b.content)) {
        for (const re of BANNED) expect(re.test(s), `${b.key}: "${s}" matches ${re}`).toBe(false);
      }
    }
  });

  it("the fixed if-we-wait note says it is a general example, not the patient's own teeth", () => {
    expect(CONSULT_IF_WE_WAIT_NOTE).toMatch(/general example/);
    expect(CONSULT_IF_WE_WAIT_NOTE).toMatch(/does not describe your own teeth/);
    expect(plainTextProblem(CONSULT_IF_WE_WAIT_NOTE)).toBeNull();
  });
});

describe("CareIN's templates", () => {
  it("covers every case type with existing blocks of the right kinds, in presenting order, that fit it", () => {
    for (const t of CONSULT_CASE_TYPES) {
      const keys = SHIPPED_CONSULT_TEMPLATES[t];
      const kinds = keys.map((k) => {
        const b = shippedConsultBlock(k);
        expect(b, `${t}: ${k} exists`).toBeTruthy();
        expect(b?.caseTypes.includes(t), `${t}: ${k} fits`).toBe(true);
        return b?.content.kind ?? "intro";
      });
      expect(kinds[0]).toBe("intro");
      expect(kinds[1]).toBe("education");
      expect(kinds[kinds.length - 1]).toBe("next_steps");
      const ranks = kinds.map((k) => CONSULT_BLOCK_KINDS.indexOf(k));
      expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
      for (const kind of CONSULT_BLOCK_KINDS) {
        expect(kinds.filter((k) => k === kind).length).toBeLessThanOrEqual(CONSULT_BLOCK_KIND_MAX[kind]);
      }
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("smile makeover starts with no if-we-wait", () => {
    expect(SHIPPED_CONSULT_TEMPLATES.smile_makeover.some((k) => k.startsWith("wait_"))).toBe(false);
  });

  it("every kind has a section to present in", () => {
    for (const kind of CONSULT_BLOCK_KINDS) expect(CONSULT_SECTIONS).toContain(CONSULT_BLOCK_KIND_SECTION[kind]);
  });
});

describe("the approval hash", () => {
  const base = shippedConsultBlock("edu_implant")?.content as Content;
  const wait = shippedConsultBlock("wait_missing_tooth")?.content as Content;

  it("is stable and is SHA-256", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(consultBlockContentHash(base)).toBe(consultBlockContentHash(structuredClone(base)));
    expect(consultBlockContentHash(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes when any word changes — title, body, video link, condition, a stage", () => {
    if (base.kind !== "education" || wait.kind !== "if_we_wait") throw new Error("fixture");
    const h = consultBlockContentHash(base);
    expect(consultBlockContentHash({ ...base, title: base.title + "!" })).not.toBe(h);
    expect(consultBlockContentHash({ ...base, body: base.body.replace("small", "little") })).not.toBe(h);
    expect(consultBlockContentHash({ ...base, videoUrl: "https://youtu.be/abc" })).not.toBe(h);
    const w = consultBlockContentHash(wait);
    expect(consultBlockContentHash({ ...wait, condition: "A lost tooth" })).not.toBe(w);
    const stages = wait.stages.map((s, i) => (i === 2 ? { ...s, sentence: "The bone can slowly shrink." } : s));
    expect(consultBlockContentHash({ ...wait, stages })).not.toBe(w);
  });
});

describe("plain text and links", () => {
  it("refuses HTML, markdown, web addresses and control characters; accepts ordinary prose", () => {
    expect(plainTextProblem("Your crown can often be done in one visit.")).toBeNull();
    expect(plainTextProblem("Line one.\n\nLine two, with a comma.")).toBeNull();
    expect(plainTextProblem("<b>bold</b>")).toMatch(/Plain text/);
    expect(plainTextProblem("Read **this**")).toMatch(/markdown/);
    expect(plainTextProblem("# Heading")).toMatch(/markdown/);
    expect(plainTextProblem("intro\n- a list")).toMatch(/markdown/);
    expect(plainTextProblem("[link](x)")).toMatch(/markdown/);
    expect(plainTextProblem("See https://example.org")).toMatch(/web address/);
    expect(plainTextProblem("Visit www.example")).toMatch(/web address/);
    expect(plainTextProblem("Visit ourpractice.com today")).toMatch(/web address/);
    expect(plainTextProblem("bell\u0007")).toMatch(/control/);
  });

  it("a stage is one sentence", () => {
    const content = structuredClone(shippedConsultBlock("wait_decay")?.content) as Content;
    if (content.kind !== "if_we_wait") throw new Error("fixture");
    const two = { ...content, stages: content.stages.map((s, i) => (i === 0 ? { ...s, sentence: "One. Two." } : s)) };
    expect(ConsultBlockContent.safeParse(two).success).toBe(false);
    const short = { ...content, stages: content.stages.slice(0, 2) };
    expect(ConsultBlockContent.safeParse(short).success).toBe(false);
  });

  it("a video link is https on YouTube or Vimeo only, stored as text", () => {
    expect(videoUrlProblem("https://www.youtube.com/watch?v=abc")).toBeNull();
    expect(videoUrlProblem("https://youtu.be/abc")).toBeNull();
    expect(videoUrlProblem("https://player.vimeo.com/video/1")).toBeNull();
    expect(videoUrlProblem("http://youtu.be/abc")).toMatch(/https/);
    expect(videoUrlProblem("https://evil.example/watch")).toMatch(/YouTube or Vimeo/);
    expect(videoUrlProblem("https://youtube.com.evil.example/x")).toMatch(/YouTube or Vimeo/);
    expect(videoUrlProblem("https://user:pw@youtu.be/abc")).toMatch(/login/);
    expect(videoUrlProblem("javascript:alert(1)")).toMatch(/https/);
  });

  it("the personal note is plain text, capped", () => {
    expect(ConsultPersonalNote.safeParse("Great to see you today, call me with questions.").success).toBe(true);
    expect(ConsultPersonalNote.safeParse("<script>").success).toBe(false);
    expect(ConsultPersonalNote.safeParse("x".repeat(601)).success).toBe(false);
  });

  it("a custom block needs a case type", () => {
    const content = { kind: "intro", title: "Hello", body: "Welcome to our office." };
    expect(ConsultBlockCreateRequest.safeParse({ content, caseTypes: [] }).success).toBe(false);
    expect(ConsultBlockCreateRequest.safeParse({ content, caseTypes: ["implant"] }).success).toBe(true);
  });
});

describe("the consult document", () => {
  it("defaults to no case type, no note, no blocks; the block-only sections start off", () => {
    const d = defaultConsultDocument();
    expect(d.caseType).toBeNull();
    expect(d.personalNote).toBe("");
    expect(d.blocks).toEqual([]);
    expect(CONSULT_DEFAULT_SECTIONS_ON).toEqual(["found", "patients_like_you", "plan", "investment", "next_step"]);
  });

  it("refuses blocks without a case type, a duplicate block, and more than seven", () => {
    const d = { ...defaultConsultDocument(), baseVersion: 0 };
    expect(TcConsultSaveRequest.safeParse({ ...d, blocks: ["intro_implant"] }).success).toBe(false);
    expect(TcConsultSaveRequest.safeParse({ ...d, caseType: "implant", blocks: ["intro_implant"] }).success).toBe(true);
    expect(TcConsultSaveRequest.safeParse({ ...d, caseType: "implant", blocks: ["intro_implant", "intro_implant"] }).success).toBe(false);
    const eight = Array.from({ length: 8 }, (_, i) => `custom_${String(i).padStart(12, "0")}`);
    expect(TcConsultSaveRequest.safeParse({ ...d, caseType: "implant", blocks: eight }).success).toBe(false);
  });
});

describe("the office merge (effectiveConsultLibrary)", () => {
  const introHash = consultBlockContentHash(shippedConsultBlock("intro_implant")?.content as Content);

  it("with no rows: every CareIN block, CareIN's wording, not approved, not usable", () => {
    const lib = effectiveConsultLibrary([]);
    expect(lib).toHaveLength(SHIPPED_CONSULT_BLOCKS.length);
    expect(lib.every((b) => b.approval === "not_approved" && !b.usable && b.version === 0 && b.wording === "careIn")).toBe(true);
    expect(consultBlocksNeedingApproval(lib)).toBe(SHIPPED_CONSULT_BLOCKS.length);
    expect(lib.map((b) => b.kind)).toEqual([...lib.map((b) => b.kind)].sort((a, b) => CONSULT_BLOCK_KINDS.indexOf(a) - CONSULT_BLOCK_KINDS.indexOf(b)));
  });

  it("approved by hash: usable; a changed CareIN wording reads outdated, not usable", () => {
    const ok = effectiveConsultLibrary([row({ blockKey: "intro_implant", approved: true, approvedHash: introHash, approvedBy: "om@carein.ai", approvedAt: "2026-12-04T12:00:00.000Z" })]);
    const b = ok.find((x) => x.key === "intro_implant");
    expect(b?.approval).toBe("approved");
    expect(b?.usable).toBe(true);
    expect(b?.approvedBy).toBe("om@carein.ai");
    const old = effectiveConsultLibrary([row({ blockKey: "intro_implant", approved: true, approvedHash: "0".repeat(64), approvedBy: "om@carein.ai", approvedAt: "2026-12-04T12:00:00.000Z" })]);
    const o = old.find((x) => x.key === "intro_implant");
    expect(o?.approval).toBe("outdated");
    expect(o?.usable).toBe(false);
  });

  it("disabled is never usable, even when approved", () => {
    const lib = effectiveConsultLibrary([row({ blockKey: "intro_implant", disabled: true, approved: true, approvedHash: introHash, approvedBy: "a", approvedAt: "2026-12-04T12:00:00.000Z" })]);
    const b = lib.find((x) => x.key === "intro_implant");
    expect(b?.disabled).toBe(true);
    expect(b?.usable).toBe(false);
    expect(consultBlocksNeedingApproval(lib)).toBe(SHIPPED_CONSULT_BLOCKS.length - 1);
  });

  it("the office's own wording replaces CareIN's; stored wording that breaks the rules falls back, unapproved", () => {
    const own = { kind: "intro", title: "Welcome to our office", body: "We are glad you came in." };
    const h = consultBlockContentHash(own as Content);
    const lib = effectiveConsultLibrary([row({ blockKey: "intro_implant", ownContent: own, approved: true, approvedHash: h, approvedBy: "a", approvedAt: "2026-12-04T12:00:00.000Z" })]);
    const b = lib.find((x) => x.key === "intro_implant");
    expect(b?.wording).toBe("office");
    expect(b?.content).toEqual(own);
    expect(b?.usable).toBe(true);
    const bad = { kind: "intro", title: "Hi", body: "<b>bold</b>" };
    const lib2 = effectiveConsultLibrary([row({ blockKey: "intro_implant", ownContent: bad, approved: true, approvedHash: consultBlockContentHash(bad as Content), approvedBy: "a", approvedAt: "2026-12-04T12:00:00.000Z" })]);
    const b2 = lib2.find((x) => x.key === "intro_implant");
    expect(b2?.wording).toBe("careIn");
    expect(b2?.usable).toBe(false);
  });

  it("custom blocks follow CareIN's, with their case types; a row for a key CareIN no longer ships is left out", () => {
    const content = { kind: "if_we_wait", condition: "A chipped tooth", stages: [
      { label: "A", sentence: "A chip can be small." },
      { label: "B", sentence: "It can grow." },
      { label: "C", sentence: "It can break." },
    ] };
    const lib = effectiveConsultLibrary([
      row({ blockKey: "custom_aaaaaaaaaaaa", source: "custom", kind: "if_we_wait", caseTypes: ["implant"], ownContent: content, approved: true, approvedHash: consultBlockContentHash(content as Content), approvedBy: "a", approvedAt: "2026-12-04T12:00:00.000Z" }),
      row({ blockKey: "intro_retired", source: "shipped" }),
    ]);
    const c = lib.find((x) => x.key === "custom_aaaaaaaaaaaa");
    expect(c?.source).toBe("custom");
    expect(c?.caseTypes).toEqual(["implant"]);
    expect(c?.usable).toBe(true);
    expect(lib.some((x) => x.key === "intro_retired")).toBe(false);
  });

  it("templateFill takes only usable, fitting template blocks, in order; orderConsultBlockKeys sorts by kind", () => {
    const approve = (key: string) => {
      const content = shippedConsultBlock(key)?.content as Content;
      return row({ blockKey: key, approved: true, approvedHash: consultBlockContentHash(content), approvedBy: "a", approvedAt: "2026-12-04T12:00:00.000Z" });
    };
    const lib = effectiveConsultLibrary([approve("intro_implant"), approve("next_implant"), approve("wait_missing_tooth")]);
    expect(templateFill(lib, SHIPPED_CONSULT_TEMPLATES, "implant")).toEqual(["intro_implant", "wait_missing_tooth", "next_implant"]);
    expect(templateFill(lib, SHIPPED_CONSULT_TEMPLATES, "perio")).toEqual([]);
    expect(orderConsultBlockKeys(["next_implant", "zzz_unknown", "wait_missing_tooth", "intro_implant"], lib)).toEqual([
      "intro_implant",
      "wait_missing_tooth",
      "next_implant",
      "zzz_unknown",
    ]);
  });
});
