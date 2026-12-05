/**
 * CB-T — the Consult Builder's case types and content blocks, and the
 * Settings → Consult content library.
 *
 *   builder: picking a case type fills the office's APPROVED template blocks
 *     and switches their sections on; changing it later asks first; blocks
 *     waiting for approval are shown as unavailable (the library link only for
 *     tc.consult_content); Swap; the personal note autosaves; the removed-block
 *     notice; a gallery title is never rendered
 *   library: the banner count, status chips, Approve as written, Edit (save =
 *     approve), Use CareIN's wording, Disable, Add a block; read-only without
 *     tc.consult_content
 *
 * NO NETWORK, NO BACKEND, NO PHI (synthetic names; the 12827 fixture).
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  defaultConsultDocument,
  type TcCase,
  type TcConsult,
  type TcConsultSaveRequest,
  type TcGalleryCase,
} from "@shared/tc/contract";
import {
  CONSULT_CUSTOM_BLOCKS_MAX,
  SHIPPED_CONSULT_TEMPLATES,
  consultBlockContentHash,
  consultBlocksNeedingApproval,
  effectiveConsultLibrary,
  shippedConsultBlock,
  type ConsultBlockContent,
  type ConsultBlockRow,
  type TcConsultContentLibrary,
} from "@shared/tc/consultContent";

(globalThis as Record<string, unknown>).React = React;

const api = vi.hoisted(() => ({
  getConsultContent: vi.fn(),
  approveConsultBlock: vi.fn(),
  saveConsultBlock: vi.fn(),
  resetConsultBlock: vi.fn(),
  setConsultBlockDisabled: vi.fn(),
  addConsultBlock: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/api", async (orig) => ({
  ...(await orig<typeof import("@/features/tc/api")>()),
  ...api,
}));
vi.mock("@/features/tc/gallery/GalleryGrid", () => ({
  TcMediaPair: ({ altBase }: { altBase: string }) => <div data-testid="media-pair" data-alt={altBase} />,
}));
// wouter's Link needs no router for an href in jsdom.

import { ConsultBuilder } from "@/pages/tc/TcConsultBuilder";
import { ConsultContentSection } from "@/features/tc/settings/ConsultContentSection";
import { TC_SETTINGS_SECTIONS } from "@/features/tc/settings/sections";
import { canVisit, requiredActionFor } from "@/lib/permissions";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  applyCaseType,
  setBlockOn,
  slotsFor,
  swapBlock,
  swapChoices,
} from "@/features/tc/consult/consultBlocks";

const CASE_ID = "6f9619ff-8b86-4d01-b42d-00cf4fc964ff";
const SECRET_TITLE = "Gallery title with someone's name";
const AT = "2026-12-04T12:00:00.000Z";

function approvedRow(key: string, content?: ConsultBlockContent): ConsultBlockRow {
  const c = content ?? (shippedConsultBlock(key)?.content as ConsultBlockContent);
  return {
    blockKey: key,
    source: "shipped",
    kind: c.kind,
    caseTypes: [],
    ownContent: content ?? null,
    disabled: false,
    approved: true,
    approvedHash: consultBlockContentHash(c),
    approvedBy: "om@carein.ai",
    approvedAt: AT,
    version: 1,
    updatedBy: "om@carein.ai",
    updatedAt: AT,
    createdAt: AT,
  };
}

function library(rows: ConsultBlockRow[], canEdit = true): TcConsultContentLibrary {
  const blocks = effectiveConsultLibrary(rows);
  return {
    blocks,
    templates: Object.fromEntries(Object.entries(SHIPPED_CONSULT_TEMPLATES).map(([k, v]) => [k, [...v]])),
    customCount: blocks.filter((b) => b.source === "custom").length,
    customMax: CONSULT_CUSTOM_BLOCKS_MAX,
    needsApproval: consultBlocksNeedingApproval(blocks),
    canEdit,
  };
}

/** Intro, education, the missing-tooth AND gum-disease progressions approved; next steps NOT. */
const IMPLANT_LIB = () =>
  library(["intro_implant", "edu_implant", "wait_missing_tooth", "wait_gum_disease", "intro_perio", "edu_perio"].map((k) => approvedRow(k)));

function tcCase(): TcCase {
  return {
    caseId: CASE_ID,
    legacyId: null,
    officeId: "roland",
    patientName: "Test 2, Stedi",
    patientAge: null,
    phone: null,
    email: null,
    odPatientId: 12827,
    caseType: "Implant",
    category: "single_tooth",
    status: "pending_tc",
    urgency: "high",
    doctorName: "DOC1",
    diagnosingProvider: "DOC1",
    assignedTc: "",
    caseValueCents: 0,
    readinessScore: 0,
    financingStatus: "",
    preferredFinancingProvider: null,
    decisionMakers: "",
    financialSituation: [],
    keyMotivators: [],
    contactPreference: null,
    bestTimeToReach: "",
    notes: "",
    referralSource: "hygiene",
    lostReason: null,
    diagnosedDate: null,
    statusChangedAt: AT,
    nurtureCadence: "standard",
    inLongTailMode: false,
    nurtureEnrolledAt: null,
    nurturePhaseChangedAt: null,
    nurturePhase1DaysOverride: null,
    nurturePhase2DaysOverride: null,
    nurtureUnsubscribed: false,
    phases: [],
    objections: [],
    followups: [],
    events: [],
    hygieneIntake: null,
  } as TcCase;
}

function consult(overrides: Partial<TcConsult> = {}): TcConsult {
  return {
    ...defaultConsultDocument(),
    caseId: CASE_ID,
    officeId: "roland",
    version: 0,
    createdAt: null,
    createdBy: null,
    updatedAt: null,
    updatedBy: null,
    droppedBlocks: [],
    ...overrides,
  };
}

function serverSave() {
  return vi.fn(async (_o: string, _id: string, body: TcConsultSaveRequest): Promise<TcConsult> => {
    const { baseVersion, ...doc } = body;
    return consult({ ...doc, version: baseVersion + 1, updatedAt: AT, updatedBy: "tc@carein.ai" });
  });
}

function galleryCase(): TcGalleryCase {
  return {
    galleryId: "aaaaaaaa-8b86-4d01-b42d-00cf4fc96401",
    legacyId: null,
    officeId: "roland",
    title: SECRET_TITLE,
    category: "Implants",
    description: "Implant case",
    doctorName: "DOC1",
    beforeBlobKey: "b",
    afterBlobKey: "a",
    createdAt: AT,
    consentOnFile: true,
    consentBy: "tc@carein.ai",
    consentAt: AT,
    fromSimulation: false,
  };
}

function view(
  opts: {
    lib?: TcConsultContentLibrary | null;
    initial?: TcConsult;
    save?: ReturnType<typeof serverSave>;
    contentError?: string | null;
    onRetryContent?: () => void;
  } = {},
) {
  const save = opts.save ?? serverSave();
  render(
    <ConsultBuilder
      office="roland"
      tcCase={tcCase()}
      initial={opts.initial ?? consult()}
      library={{}}
      gallery={[galleryCase()]}
      galleryError={null}
      onGalleryChange={vi.fn()}
      contentLibrary={opts.lib === undefined ? IMPLANT_LIB() : opts.lib}
      contentError={opts.contentError ?? null}
      onRetryContent={opts.onRetryContent}
      save={save}
      autosaveDelayMs={0}
    />,
  );
  return { save };
}

const openSection = (label: string) =>
  fireEvent.click(within(screen.getByRole("navigation", { name: "Consult sections" })).getByText(label));
const lastSaved = (save: ReturnType<typeof serverSave>) => save.mock.calls[save.mock.calls.length - 1]?.[2];

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("the builder: case type and blocks", () => {
  it("offers the seven case types; picking Implant fills the approved template blocks and switches their sections on", async () => {
    const { save } = view();
    const group = screen.getByRole("radiogroup", { name: "Case type" });
    expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual([
      "Implant",
      "Clear aligners",
      "Crown or bridge",
      "Gum health",
      "Sleep appliance",
      "Fillings and repairs",
      "Smile makeover",
    ]);
    fireEvent.click(screen.getByTestId("case-type-implant"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const body = lastSaved(save);
    expect(body?.caseType).toBe("implant");
    // next_implant is not approved, so it is not filled.
    expect(body?.blocks).toEqual(["intro_implant", "edu_implant", "wait_missing_tooth"]);
    expect(body?.sectionsOn).toEqual(["intro", "found", "education", "wait", "patients_like_you", "plan", "investment", "next_step"]);
    expect(screen.getByTestId("case-type-implant").getAttribute("aria-checked")).toBe("true");
  });

  it("shows a block waiting for approval as unavailable, with the library link only for tc.consult_content", () => {
    view({ initial: consult({ caseType: "implant", blocks: ["intro_implant"], version: 1, updatedAt: AT }) });
    openSection("Next step");
    const card = screen.getByTestId("consult-block-next_implant");
    expect(within(card).getByTestId("consult-block-unavailable").textContent).toMatch(
      /Waiting for an office manager to approve this wording/,
    );
    const sw = within(card).getByRole("switch");
    expect((sw as HTMLButtonElement).disabled).toBe(true);
    expect(within(card).getByText("Open the content library").getAttribute("href")).toBe("/admin/tc/settings#consult_content");
    cleanup();
    view({ lib: library(["intro_implant"].map((k) => approvedRow(k)), false), initial: consult({ caseType: "implant", blocks: ["intro_implant"], version: 1, updatedAt: AT }) });
    openSection("Next step");
    expect(within(screen.getByTestId("consult-block-next_implant")).queryByText("Open the content library")).toBeNull();
  });

  it("shows wording read-only (no inputs), switches a block off, and Swap replaces it with another approved block", async () => {
    const { save } = view({ initial: consult({ caseType: "implant", blocks: ["intro_implant", "wait_missing_tooth"], version: 1, updatedAt: AT }) });
    openSection("If we wait");
    const card = screen.getByTestId("consult-block-wait_missing_tooth");
    expect(within(card).queryByRole("textbox")).toBeNull();
    expect(card.textContent).toMatch(/general example/);
    fireEvent.click(within(card).getByText("Swap"));
    fireEvent.click(within(card).getByText(/Use “Gum disease”/));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(lastSaved(save)?.blocks).toEqual(["intro_implant", "wait_gum_disease"]);
    openSection("Welcome");
    fireEvent.click(within(screen.getByTestId("consult-block-intro_implant")).getByRole("switch"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(lastSaved(save)?.blocks).toEqual(["wait_gum_disease"]);
  });

  it("changing the case type later asks before replacing her picks", async () => {
    const { save } = view({ initial: consult({ caseType: "implant", blocks: ["intro_implant"], version: 1, updatedAt: AT }) });
    fireEvent.click(screen.getByTestId("case-type-perio"));
    expect(await screen.findByText("Change the case type?")).toBeTruthy();
    fireEvent.click(screen.getByText("Keep my picks"));
    await new Promise((r) => setTimeout(r, 10));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("case-type-perio"));
    fireEvent.click(await screen.findByText("Replace"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(lastSaved(save)?.caseType).toBe("perio");
    expect(lastSaved(save)?.blocks).toEqual(["intro_perio", "edu_perio", "wait_gum_disease"]);
  });

  it("the personal note autosaves and is labelled as shown to the patient; markup is flagged", async () => {
    const { save } = view();
    expect(screen.getByText("(shown to the patient)", { selector: "label span" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Personal note/), { target: { value: "So glad you came in today." } });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(lastSaved(save)?.personalNote).toBe("So glad you came in today.");
    await waitFor(() => expect(screen.getByTestId("consult-save-state").textContent).toBe("Saved"));
    fireEvent.change(screen.getByLabelText(/Personal note/), { target: { value: "<b>hi</b>" } });
    expect(screen.getByText(/Plain text only: remove the < and > characters/)).toBeTruthy();
  });

  it("says which blocks the server removed on read", () => {
    view({ initial: consult({ caseType: "implant", blocks: ["intro_implant"], droppedBlocks: ["next_implant"], version: 2, updatedAt: AT }) });
    expect(screen.getByTestId("consult-dropped-blocks").textContent).toMatch(/What happens next/);
  });

  it("a block section before a case type is picked asks for one", () => {
    view();
    openSection("Welcome");
    expect(screen.getByText(/Pick a case type at the top/)).toBeTruthy();
  });

  it("never renders a gallery case's title", () => {
    view({ initial: consult({ caseType: "implant", blocks: ["intro_implant"], version: 1, updatedAt: AT }) });
    openSection("Patients like you");
    expect(document.body.textContent).not.toContain(SECRET_TITLE);
    for (const el of Array.from(document.querySelectorAll("[alt],[data-alt],[title]"))) {
      expect(el.outerHTML).not.toContain(SECRET_TITLE);
    }
  });
});

describe("the pure block helpers", () => {
  it("applyCaseType / slotsFor / setBlockOn / swap respect approval, fit and kind limits", () => {
    const lib = IMPLANT_LIB();
    const d = applyCaseType(defaultConsultDocument(), "implant", lib);
    expect(d.blocks).toEqual(["intro_implant", "edu_implant", "wait_missing_tooth"]);
    const next = slotsFor("next_steps", d, lib);
    expect(next.map((s) => [s.block.key, s.on, s.block.usable])).toEqual([["next_implant", false, false]]);
    const intro = lib.blocks.find((b) => b.key === "intro_perio");
    if (!intro) throw new Error("fixture");
    expect(setBlockOn(d, intro, true, lib)).toBe(d); // does not fit implant
    const wait = lib.blocks.find((b) => b.key === "wait_missing_tooth");
    const gum = lib.blocks.find((b) => b.key === "wait_gum_disease");
    if (!wait || !gum) throw new Error("fixture");
    expect(swapChoices(d, wait, lib).map((b) => b.key)).toEqual(["wait_gum_disease"]);
    expect(swapBlock(d, wait, gum, lib).blocks).toEqual(["intro_implant", "edu_implant", "wait_gum_disease"]);
    expect(setBlockOn(d, gum, true, lib).blocks).toEqual(["intro_implant", "edu_implant", "wait_missing_tooth", "wait_gum_disease"]);
  });
});

// ── the library page ────────────────────────────────────────────────────────

describe("Settings → Consult content", () => {
  it("counts what needs approval, shows each status, and is read-only without tc.consult_content", async () => {
    api.getConsultContent.mockResolvedValue(
      library(
        [
          approvedRow("intro_implant"),
          approvedRow("edu_implant", { kind: "education", title: "Our implant page", body: "Our own wording.", videoUrl: null }),
          { ...approvedRow("next_implant"), disabled: true },
          { ...approvedRow("wait_decay"), approvedHash: "0".repeat(64) },
        ],
        false,
      ),
    );
    render(<ConsultContentSection office="roland" />);
    const banner = await screen.findByTestId("consult-content-banner");
    expect(banner.textContent).toMatch(/^25 blocks still need approval/);
    expect(screen.getByTestId("content-block-status-intro_implant").textContent).toMatch(/Approved by om@carein\.ai on/);
    expect(screen.getByTestId("content-block-status-edu_implant").textContent).toMatch(/This office's own wording/);
    expect(screen.getByTestId("content-block-status-next_implant").textContent).toMatch(/Disabled/);
    expect(screen.getByTestId("content-block-status-wait_decay").textContent).toMatch(/Wording changed since it was approved/);
    expect(screen.getByTestId("content-block-status-intro_perio").textContent).toMatch(/CareIN's wording, not approved yet/);
    expect(screen.getByTestId("consult-content-readonly")).toBeTruthy();
    expect(screen.queryByText("Approve as written")).toBeNull();
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.queryByText("Add a block")).toBeNull();
    // Read expands the full wording.
    const card = screen.getByTestId("content-block-intro_perio");
    fireEvent.click(within(card).getByText("Read"));
    expect(card.textContent).toMatch(/Take your time with it/);
  });

  it("Approve as written sends the version and the hash shown; Use CareIN's wording; Disable", async () => {
    const lib = library([approvedRow("edu_implant", { kind: "education", title: "Ours", body: "Our own wording.", videoUrl: null })]);
    api.getConsultContent.mockResolvedValue(lib);
    const after = library([approvedRow("intro_implant"), approvedRow("edu_implant", { kind: "education", title: "Ours", body: "Our own wording.", videoUrl: null })]);
    api.approveConsultBlock.mockResolvedValue(after);
    api.resetConsultBlock.mockResolvedValue(after);
    api.setConsultBlockDisabled.mockResolvedValue(after);
    render(<ConsultContentSection office="roland" />);
    const intro = within(await screen.findByTestId("content-block-intro_implant"));
    fireEvent.click(intro.getByText("Approve as written"));
    const shown = lib.blocks.find((b) => b.key === "intro_implant");
    await waitFor(() =>
      expect(api.approveConsultBlock).toHaveBeenCalledWith("roland", "intro_implant", { baseVersion: 0, contentHash: shown?.contentHash }),
    );
    await waitFor(() => expect(screen.getByTestId("content-block-status-intro_implant").textContent).toMatch(/Approved by/));
    fireEvent.click(within(screen.getByTestId("content-block-edu_implant")).getByText("Use CareIN's wording"));
    await waitFor(() => expect(api.resetConsultBlock).toHaveBeenCalledWith("roland", "edu_implant", { baseVersion: 1 }));
    fireEvent.click(within(screen.getByTestId("content-block-intro_perio")).getByText("Disable"));
    await waitFor(() =>
      expect(api.setConsultBlockDisabled).toHaveBeenCalledWith("roland", "intro_perio", { baseVersion: 0, disabled: true }),
    );
  });

  it("Edit saves the office's own wording (saving approves); the editor refuses markup before Save", async () => {
    api.getConsultContent.mockResolvedValue(library([]));
    api.saveConsultBlock.mockResolvedValue(library([]));
    render(<ConsultContentSection office="roland" />);
    fireEvent.click(within(await screen.findByTestId("content-block-intro_implant")).getByText("Edit"));
    const editor = within(screen.getByTestId("content-editor-intro_implant"));
    fireEvent.change(editor.getByLabelText("Wording"), { target: { value: "Visit <b>us</b>" } });
    expect(editor.getByTestId("content-editor-problem").textContent).toMatch(/Plain text only/);
    expect((editor.getByText("Save and approve") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(editor.getByLabelText("Wording"), { target: { value: "Our own welcome." } });
    fireEvent.click(editor.getByText("Save and approve"));
    await waitFor(() =>
      expect(api.saveConsultBlock).toHaveBeenCalledWith("roland", "intro_implant", {
        baseVersion: 0,
        content: { kind: "intro", title: "Thank you for meeting with us", body: "Our own welcome." },
      }),
    );
  });

  it("Add a block: pick the kind and case types, write it, save", async () => {
    api.getConsultContent.mockResolvedValue(library([]));
    api.addConsultBlock.mockResolvedValue(library([]));
    render(<ConsultContentSection office="roland" />);
    fireEvent.click(await screen.findByText("Add a block"));
    const editor = within(screen.getByTestId("content-editor-new"));
    fireEvent.click(editor.getByRole("radio", { name: "Next steps" }));
    fireEvent.change(editor.getByLabelText("Title"), { target: { value: "After your visit" } });
    fireEvent.change(editor.getByLabelText("Wording"), { target: { value: "Call us with any questions." } });
    expect(editor.getByTestId("content-editor-problem").textContent).toMatch(/Pick at least one case type/);
    fireEvent.click(editor.getByLabelText("Implant"));
    fireEvent.click(editor.getByText("Save and approve"));
    await waitFor(() =>
      expect(api.addConsultBlock).toHaveBeenCalledWith("roland", {
        content: { kind: "next_steps", title: "After your visit", body: "Call us with any questions." },
        caseTypes: ["implant"],
      }),
    );
  });

  it("a refused write says it was NOT saved", async () => {
    api.getConsultContent.mockResolvedValue(library([]));
    const { TcApiError } = await import("@/features/tc/api");
    api.approveConsultBlock.mockRejectedValue(new TcApiError("This block was changed since you opened it.", 409, "CONSULT_CONTENT_VERSION_CONFLICT", null, []));
    render(<ConsultContentSection office="roland" />);
    fireEvent.click(within(await screen.findByTestId("content-block-intro_implant")).getByText("Approve as written"));
    expect((await screen.findByTestId("consult-content-error")).textContent).toMatch(/Not saved: This block was changed/);
  });
});

describe("where the library lives", () => {
  it("Settings shows it to tc.consult_content holders; /tc/consult-content is open to everyone with tc.full", () => {
    const section = TC_SETTINGS_SECTIONS.find((x) => x.key === "consult_content");
    expect(section?.requiresPermission).toBe("tc.consult_content");
    expect(requiredActionFor("/tc/consult-content")).toBe("tc.full");
    expect(canVisit(["voice.read", "tc.full", "tc.hygiene"], "/tc/consult-content")).toBe(true);
    expect(canVisit(["tc.hygiene"], "/tc/consult-content")).toBe(false);
    const app = readFileSync(path.resolve(import.meta.dirname, "..", "client", "src", "App.tsx"), "utf8");
    expect(app.includes('<Route path="/tc/consult-content" component={TcConsultContent} />')).toBe(true);
  });

  it("the builder links everyone to the library page", () => {
    view();
    expect(screen.getByText("See your office's consult content").getAttribute("href")).toBe("/tc/consult-content");
  });
});

describe("review round 1", () => {
  it("while the library is loading, the case types are disabled and say so; nothing saves", async () => {
    const { save } = view({ lib: null });
    for (const r of within(screen.getByRole("radiogroup", { name: "Case type" })).getAllByRole("radio")) {
      expect((r as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.getByTestId("consult-content-loading").textContent).toBe("Loading this office's wording…");
    fireEvent.click(screen.getByTestId("case-type-implant"));
    await new Promise((r) => setTimeout(r, 10));
    expect(save).not.toHaveBeenCalled();
  });

  it("when the library failed to load, the case types stay disabled and Try again reloads it", () => {
    const onRetryContent = vi.fn();
    view({ lib: null, contentError: "Network down", onRetryContent });
    expect((screen.getByTestId("case-type-implant") as HTMLButtonElement).disabled).toBe(true);
    const failed = screen.getByTestId("consult-content-load-failed");
    expect(failed.textContent).toMatch(/Couldn't load this office's wording: Network down/);
    fireEvent.click(within(failed).getByText("Try again"));
    expect(onRetryContent).toHaveBeenCalledTimes(1);
  });

  it("the library shows office wording that needs attention, as stored, with the failing rule; no Approve; Edit opens it", async () => {
    const stored = { kind: "intro", title: "Our old welcome", body: "Find us at ourpractice.com today." };
    const rows = [{ ...approvedRow("intro_implant", stored as ConsultBlockContent) }];
    api.getConsultContent.mockResolvedValue(library(rows));
    render(<ConsultContentSection office="roland" />);
    const card = within(await screen.findByTestId("content-block-intro_implant"));
    expect(screen.getByTestId("content-block-status-intro_implant").textContent).toMatch(/This office's wording needs attention/);
    expect(screen.getByTestId("content-block-attention-intro_implant").textContent).toMatch(/web address/);
    expect(card.getByTestId("stored-wording").textContent).toMatch(/Find us at ourpractice\.com today\./);
    expect(card.queryByText("Approve as written")).toBeNull();
    expect(card.getByText("Use CareIN's wording")).toBeTruthy();
    fireEvent.click(card.getByText("Edit"));
    const editor = within(screen.getByTestId("content-editor-intro_implant"));
    expect((editor.getByLabelText("Wording") as HTMLTextAreaElement).value).toBe(stored.body);
    expect(editor.getByTestId("content-editor-problem").textContent).toMatch(/web address/);
  });

  it("the builder never offers a block whose office wording needs attention", () => {
    const stored = { kind: "intro", title: "Our old welcome", body: "See ourpractice.com" };
    const lib = library([approvedRow("intro_implant", stored as ConsultBlockContent), approvedRow("edu_implant")]);
    view({ lib, initial: consult({ caseType: "implant", blocks: ["edu_implant"], version: 1, updatedAt: AT }) });
    openSection("Welcome");
    expect(screen.queryByTestId("consult-block-intro_implant")).toBeNull();
    expect(screen.getByText(/No content of this kind fits this case type/)).toBeTruthy();
  });
});
