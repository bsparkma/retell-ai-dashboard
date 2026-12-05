/**
 * CB-1 — the Consult Builder page (/tc/cases/:id/consult).
 *
 *   - the section list, in presenting order, with switches; coming-soon
 *     sections cannot be switched on
 *   - autosave's honest states: unsaved → pending → saving → saved, and a
 *     failure / a conflict is shown as NOT saved (never "Saved" first)
 *   - "Start from the plan" fills one finding per procedure in patient wording
 *   - the consent action (confirmed, then pickable); unconsented cannot be picked
 *   - financing: at most four ticks
 *   - a gallery case's `title` is never rendered
 *   - /tc/cases/:id/prep redirects to the builder
 *   - the pure helpers
 *
 * NO NETWORK, NO BACKEND, NO PHI (synthetic names; the 12827 fixture).
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Route, Router as WouterRouter, Switch as WouterSwitch } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import {
  defaultConsultDocument,
  type TcCase,
  type TcCasePhase,
  type TcConsult,
  type TcConsultSaveRequest,
  type TcGalleryCase,
} from "@shared/tc/contract";

(globalThis as Record<string, unknown>).React = React;

const api = vi.hoisted(() => ({ markGalleryConsent: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/api", async (orig) => ({
  ...(await orig<typeof import("@/features/tc/api")>()),
  markGalleryConsent: api.markGalleryConsent,
}));
// Photos stream through the media proxy; not under test here.
vi.mock("@/features/tc/gallery/GalleryGrid", () => ({
  TcMediaPair: ({ altBase }: { altBase: string }) => <div data-testid="media-pair" data-alt={altBase} />,
}));

import { ConsultBuilder } from "@/pages/tc/TcConsultBuilder";
import TcPrepRedirect from "@/pages/tc/TcPrepRedirect";
import { TcApiError, type TcLibrary } from "@/features/tc/api";
import {
  findingsFromPlan,
  moveItem,
  offerableOptions,
  parseTeeth,
  setSectionOn,
  teethInputText,
  toggleChoice,
  togglePick,
} from "@/features/tc/consult/consultBuilder";

const CASE_ID = "6f9619ff-8b86-4d01-b42d-00cf4fc964ff";
const SECRET_TITLE = "Gallery title with someone's name";

const PHASE: TcCasePhase = {
  phaseId: "0b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
  position: 0,
  name: "Phase 1",
  description: "",
  items: [
    {
      itemId: "1b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
      legacyItemId: null,
      odProcNum: null,
      position: 0,
      tooth: "#3",
      procedureName: "D2740 Crown porcelain",
      patientDescription: "A crown to protect the cracked back tooth",
      feeCents: 150000,
      insuranceEstCents: 50000,
      patientPortionCents: 100000,
      urgency: "high",
      timeEstimate: "",
      benefits: [],
      risksOfDelay: [],
      expectedOutcome: "",
    },
    {
      itemId: "2b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
      legacyItemId: null,
      odProcNum: null,
      position: 1,
      tooth: "14, 15",
      procedureName: "D2392 Composite",
      patientDescription: "",
      feeCents: 40000,
      insuranceEstCents: 0,
      patientPortionCents: 40000,
      urgency: "medium",
      timeEstimate: "",
      benefits: [],
      risksOfDelay: [],
      expectedOutcome: "",
    },
  ],
};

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
    caseType: "Crown",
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
    statusChangedAt: "2026-12-01T15:00:00.000Z",
    nurtureCadence: "standard",
    inLongTailMode: false,
    nurtureEnrolledAt: null,
    nurturePhaseChangedAt: null,
    nurturePhase1DaysOverride: null,
    nurturePhase2DaysOverride: null,
    nurtureUnsubscribed: false,
    phases: [PHASE],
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
    ...overrides,
  };
}

function gallery(id: string, consentOnFile: boolean, fromSimulation = false): TcGalleryCase {
  return {
    galleryId: id,
    legacyId: null,
    officeId: "roland",
    title: SECRET_TITLE,
    category: "Crowns",
    description: `Crown case ${id.slice(-1)}`,
    doctorName: "DOC1",
    beforeBlobKey: `b-${id}`,
    afterBlobKey: `a-${id}`,
    createdAt: "2026-11-01T00:00:00.000Z",
    consentOnFile,
    consentBy: consentOnFile ? "tc@carein.ai" : null,
    consentAt: consentOnFile ? "2026-11-02T00:00:00.000Z" : null,
    fromSimulation,
  };
}

const LIBRARY: TcLibrary = {
  financing_providers: [
    {
      key: "lender",
      label: "Lender",
      logo: "",
      color: "#000",
      description: "",
      terms: [6, 12, 18, 24, 36, 48],
      promoTerms: [],
      minAmountCents: 0,
      promoApr: 0,
      regularApr: 9.9,
      enabled: true,
    },
  ],
};

/** A save that answers like the server: the stored row, version + 1. */
function serverSave() {
  return vi.fn(async (_o: string, _id: string, body: TcConsultSaveRequest): Promise<TcConsult> => {
    const { baseVersion, ...doc } = body;
    return consult({ ...doc, version: baseVersion + 1, updatedAt: "2026-12-04T12:00:00.000Z", updatedBy: "tc@carein.ai" });
  });
}

function view(opts: { save?: ReturnType<typeof serverSave>; initial?: TcConsult; galleryCases?: TcGalleryCase[]; library?: TcLibrary } = {}) {
  const save = opts.save ?? serverSave();
  const onGalleryChange = vi.fn();
  const utils = render(
    <ConsultBuilder
      office="roland"
      tcCase={tcCase()}
      initial={opts.initial ?? consult()}
      library={opts.library ?? {}}
      gallery={opts.galleryCases ?? []}
      galleryError={null}
      onGalleryChange={onGalleryChange}
      save={save}
      autosaveDelayMs={0}
    />,
  );
  return { save, onGalleryChange, ...utils };
}

const saveState = () => screen.getByTestId("consult-save-state").textContent;
const openSection = (label: string) =>
  fireEvent.click(within(screen.getByRole("navigation", { name: "Consult sections" })).getByText(label));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("the section list", () => {
  // CB-T: ten sections (Welcome and About your treatment added); "If we wait"
  // is built now (if-we-wait blocks), so only images and new smile are coming
  // soon. The block-only sections start OFF but can be switched on.
  it("lists all ten sections in presenting order; coming-soon ones are off and cannot be switched on", () => {
    view();
    const rows = screen.getAllByTestId(/^consult-section-/).map((r) => r.getAttribute("data-testid"));
    expect(rows).toEqual([
      "consult-section-intro",
      "consult-section-images",
      "consult-section-found",
      "consult-section-education",
      "consult-section-wait",
      "consult-section-new_smile",
      "consult-section-patients_like_you",
      "consult-section-plan",
      "consult-section-investment",
      "consult-section-next_step",
    ]);
    for (const key of ["intro", "education", "wait"]) {
      const row = screen.getByTestId(`consult-section-${key}`);
      expect(within(row).queryByText("Coming soon")).toBeNull();
      const sw = within(row).getByRole("switch");
      expect(sw.getAttribute("aria-checked")).toBe("false");
      expect((sw as HTMLButtonElement).disabled).toBe(false);
    }
    for (const key of ["images", "new_smile"]) {
      const row = screen.getByTestId(`consult-section-${key}`);
      expect(within(row).getByText("Coming soon")).toBeTruthy();
      const sw = within(row).getByRole("switch");
      expect(sw.getAttribute("aria-checked")).toBe("false");
      expect((sw as HTMLButtonElement).disabled).toBe(true);
    }
    for (const key of ["found", "patients_like_you", "plan", "investment", "next_step"]) {
      const sw = within(screen.getByTestId(`consult-section-${key}`)).getByRole("switch");
      expect(sw.getAttribute("aria-checked")).toBe("true");
    }
  });

  it("switching a section off saves the document without it, in presenting order", async () => {
    const { save } = view();
    fireEvent.click(within(screen.getByTestId("consult-section-plan")).getByRole("switch"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]?.[2].sectionsOn).toEqual(["found", "patients_like_you", "investment", "next_step"]);
    expect(save.mock.calls[0]?.[2].baseVersion).toBe(0);
  });
});

describe("autosave states are honest", () => {
  it("unsaved → unsaved changes → saving → saved, and only after the server answers", async () => {
    let resolve: (c: TcConsult) => void = () => {};
    const save = vi.fn(
      () =>
        new Promise<TcConsult>((r) => {
          resolve = r;
        }),
    );
    view({ save: save as unknown as ReturnType<typeof serverSave> });
    expect(saveState()).toBe("Not saved yet");
    fireEvent.click(screen.getByText("Add finding"));
    expect(saveState()).toBe("Unsaved changes");
    await waitFor(() => expect(saveState()).toMatch(/Saving/));
    expect(saveState()).not.toMatch(/^Saved/);
    await act(async () => resolve(consult({ version: 1, updatedAt: "2026-12-04T12:00:00.000Z" })));
    await waitFor(() => expect(saveState()).toBe("Saved"));
  });

  it("a failed save says NOT saved, with the reason; Try again saves on the same version", async () => {
    const save = serverSave();
    save.mockRejectedValueOnce(new TcApiError("Network down", 0, null, null, []));
    view({ save });
    fireEvent.click(screen.getByText("Add finding"));
    const banner = await screen.findByTestId("consult-save-failed");
    expect(banner.textContent).toMatch(/NOT saved: Network down/);
    expect(saveState()).toBe("Not saved");
    fireEvent.click(within(banner).getByText("Try again"));
    await waitFor(() => expect(saveState()).toBe("Saved"));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]?.[2].baseVersion).toBe(0);
    expect(screen.queryByTestId("consult-save-failed")).toBeNull();
  });

  it("a version conflict stops autosaving and asks for a reload", async () => {
    const save = serverSave();
    save.mockRejectedValueOnce(new TcApiError("conflict", 409, "CONSULT_VERSION_CONFLICT", null, []));
    view({ save, initial: consult({ version: 3, updatedAt: "2026-12-04T11:00:00.000Z" }) });
    expect(saveState()).toBe("Saved");
    fireEvent.click(screen.getByText("Add finding"));
    expect(await screen.findByTestId("consult-save-conflict")).toBeTruthy();
    expect(saveState()).toMatch(/changed elsewhere/);
    fireEvent.click(screen.getByText("Add finding"));
    await new Promise((r) => setTimeout(r, 20));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("the next save rides the version the last one returned", async () => {
    const { save } = view();
    fireEvent.click(screen.getByText("Add finding"));
    await waitFor(() => expect(saveState()).toBe("Saved"));
    fireEvent.click(screen.getByText("Add finding"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1]?.[2].baseVersion).toBe(1);
    expect(save.mock.calls[1]?.[2].findings).toHaveLength(2);
  });
});

describe("What we found", () => {
  it("Start from the plan fills one finding per procedure in patient wording, with teeth", async () => {
    const { save } = view();
    fireEvent.click(screen.getByText("Start from the plan"));
    const inputs = screen.getAllByLabelText(/^Finding \d+$/) as HTMLInputElement[];
    expect(inputs.map((i) => i.value)).toEqual([
      "A crown to protect the cracked back tooth",
      "D2392 Composite",
    ]);
    expect((screen.getByLabelText("Teeth for finding 2") as HTMLInputElement).value).toBe("14, 15");
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[2].findings).toEqual([
      { text: "A crown to protect the cracked back tooth", teeth: [3] },
      { text: "D2392 Composite", teeth: [14, 15] },
    ]);
  });

  it("asks before replacing findings she already has", () => {
    view({ initial: consult({ version: 1, findings: [{ text: "Mine", teeth: [] }] }) });
    fireEvent.click(screen.getByText("Start from the plan"));
    expect(screen.getByText(/Replace your 1 finding with 2 from the plan/)).toBeTruthy();
    expect((screen.getByLabelText("Finding 1") as HTMLInputElement).value).toBe("Mine");
    fireEvent.click(screen.getByText("Replace"));
    expect((screen.getByLabelText("Finding 1") as HTMLInputElement).value).toMatch(/^A crown/);
  });
});

describe("Patients like you", () => {
  const CONSENTED = "00000000-0000-4000-8000-00000000000a";
  const UNMARKED = "00000000-0000-4000-8000-00000000000b";

  it("never renders a gallery case's title, and only consented cases can be picked", async () => {
    const { save } = view({ galleryCases: [gallery(CONSENTED, true), gallery(UNMARKED, false)] });
    openSection("Patients like you");
    fireEvent.click(screen.getByText("Browse gallery"));
    expect(document.body.textContent).not.toContain(SECRET_TITLE);
    for (const pair of screen.getAllByTestId("media-pair")) {
      expect(pair.getAttribute("data-alt")).not.toContain(SECRET_TITLE);
    }
    expect(screen.getAllByText("Crown case a").length).toBeGreaterThan(0);

    const unmarked = screen.getAllByTestId(`gallery-tile-${UNMARKED}`)[0] as HTMLElement;
    expect(within(unmarked).queryByText("Pick")).toBeNull();
    expect(within(unmarked).getByText(/Mark consent on file \(teeth only\)/)).toBeTruthy();

    const consented = screen.getAllByTestId(`gallery-tile-${CONSENTED}`)[0] as HTMLElement;
    fireEvent.click(within(consented).getByText("Pick"));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[2].galleryPicks).toEqual([CONSENTED]);
  });

  it("marking consent asks first, then records it through the API and hands back the marked case", async () => {
    api.markGalleryConsent.mockResolvedValue(gallery(UNMARKED, true));
    const { onGalleryChange } = view({ galleryCases: [gallery(UNMARKED, false)] });
    openSection("Patients like you");
    const tile = screen.getAllByTestId(`gallery-tile-${UNMARKED}`)[0] as HTMLElement;
    fireEvent.click(within(tile).getByText(/Mark consent on file/));
    expect(api.markGalleryConsent).not.toHaveBeenCalled();
    expect(screen.getByText("Mark consent on file?")).toBeTruthy();
    fireEvent.click(screen.getByText("Consent is on file"));
    await waitFor(() => expect(api.markGalleryConsent).toHaveBeenCalledWith("roland", UNMARKED));
    await waitFor(() => expect(onGalleryChange).toHaveBeenCalled());
    const next = onGalleryChange.mock.calls[0]?.[0] as TcGalleryCase[];
    expect(next[0]?.consentOnFile).toBe(true);
  });
});

describe("Patients like you: real results only (PM ruling)", () => {
  const SIM = "00000000-0000-4000-8000-00000000000d";
  const REAL = "00000000-0000-4000-8000-00000000000e";

  it("a smile-simulation case is shown disabled as an AI simulation and cannot be picked, even with consent", async () => {
    const { save } = view({ galleryCases: [gallery(SIM, true, true), gallery(REAL, true)] });
    openSection("Patients like you");
    // Not offered among the suggestions at all.
    expect(screen.queryAllByTestId(`gallery-tile-${SIM}`)).toHaveLength(0);
    fireEvent.click(screen.getByText("Browse gallery"));
    const tile = screen.getByTestId(`gallery-tile-${SIM}`);
    const label = within(tile).getByText("AI simulation: not a real result");
    expect((label.closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect(within(tile).queryByText("Pick")).toBeNull();
    expect(within(tile).queryByText(/Mark consent on file/)).toBeNull();
    fireEvent.click(label);
    await new Promise((r) => setTimeout(r, 20));
    expect(save).not.toHaveBeenCalled();
    // The real case next to it is still pickable.
    expect(within(screen.getAllByTestId(`gallery-tile-${REAL}`).at(-1) as HTMLElement).getByText("Pick")).toBeTruthy();
  });

  it("canPick / togglePick refuse a simulation but still let a stale pick be removed", () => {
    const sim = gallery(SIM, true, true);
    expect(togglePick(sim, [])).toEqual([]);
    expect(togglePick(sim, [SIM])).toEqual([]);
  });
});

describe("Your plan", () => {
  it("is read live from the case and keeps the unpriced guard visible", () => {
    const c = tcCase();
    c.phases = [{ ...PHASE, name: "Hygiene visit 2026-12-01", items: [{ ...PHASE.items[0]!, feeCents: 0, patientPortionCents: 0 }] }];
    render(
      <ConsultBuilder
        office="roland"
        tcCase={c}
        initial={consult()}
        library={{}}
        gallery={[]}
        galleryError={null}
        onGalleryChange={vi.fn()}
        save={serverSave()}
        autosaveDelayMs={0}
      />,
    );
    openSection("Your plan");
    expect(screen.getByTestId("consult-plan-unpriced").textContent).toMatch(/unpriced hygiene-visit items/);
    expect(screen.getByText("Edit the plan")).toBeTruthy();
    expect(screen.getByText("Pull from Open Dental")).toBeTruthy();
  });
});

describe("Your investment", () => {
  it("defaults a never-saved consult to the deck's pick and refuses a fifth tick", async () => {
    const { save } = view({ library: LIBRARY });
    openSection("Your investment");
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes).toHaveLength(6);
    expect(boxes.filter((b) => b.checked)).toHaveLength(4);
    for (const b of boxes.filter((x) => !x.checked)) expect(b.disabled).toBe(true);
    expect(screen.getByText(/Up to 4 options/)).toBeTruthy();
    expect(save).not.toHaveBeenCalled(); // a default is not an edit

    fireEvent.click(boxes.find((b) => b.checked)!);
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[2].financingChoices).toHaveLength(3);
  });
});

describe("Next step", () => {
  it("saves the next step and the private presenter notes", async () => {
    const { save } = view();
    openSection("Next step");
    expect(screen.getByText(/private — never shown to the patient/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Next step/), { target: { value: "Book the first visit" } });
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls.at(-1)?.[2].nextStep).toBe("Book the first visit");
  });
});

describe("Consult Prep is retired", () => {
  it("/tc/cases/:id/prep redirects to the Consult Builder", async () => {
    const memory = memoryLocation({ path: `/tc/cases/${CASE_ID}/prep`, record: true });
    render(
      <WouterRouter hook={memory.hook}>
        <WouterSwitch>
          <Route path="/tc/cases/:id/prep" component={TcPrepRedirect} />
          <Route path="/tc/cases/:id/consult">
            <div>builder here</div>
          </Route>
        </WouterSwitch>
      </WouterRouter>,
    );
    expect(await screen.findByText("builder here")).toBeTruthy();
    expect(memory.history?.at(-1)).toBe(`/tc/cases/${CASE_ID}/consult`);
  });
});

describe("pure helpers", () => {
  it("parseTeeth reads numbers, # and primary letters; drops junk and repeats", () => {
    expect(parseTeeth("#3, 14 15")).toEqual([3, 14, 15]);
    expect(parseTeeth("B; i")).toEqual([102, 109]);
    expect(parseTeeth("33, 0, UL, Whole mouth, 3, 3")).toEqual([3]);
    expect(teethInputText([3, 102])).toBe("3, B");
  });

  it("findingsFromPlan prefers patient wording and caps the text", () => {
    const c = tcCase();
    c.phases = [{ ...PHASE, items: [{ ...PHASE.items[0]!, patientDescription: "x".repeat(400) }] }];
    const f = findingsFromPlan(c);
    expect(f[0]?.text).toHaveLength(300);
    expect(f[0]?.teeth).toEqual([3]);
  });

  it("sections stay in presenting order; moves and toggles respect their limits", () => {
    expect(setSectionOn(["found", "plan", "next_step"], ["next_step"], "found", true)).toEqual(["found", "next_step"]);
    expect(moveItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    const four = [6, 12, 18, 24].map((termMonths) => ({ providerKey: "p", termMonths }));
    expect(toggleChoice(four, { providerKey: "p", termMonths: 36 })).toEqual(four);
    expect(toggleChoice(four, { providerKey: "p", termMonths: 6 })).toHaveLength(3);
    const unmarked = gallery("00000000-0000-4000-8000-00000000000c", false);
    expect(togglePick(unmarked, [])).toEqual([]);
    expect(
      offerableOptions([
        { providerKey: "p", providerLabel: "P", months: 12, apr: 0, isPromo: false, monthlyCents: 100, totalCents: 1200, interestCents: 0, eligible: false, minAmountCents: 999 },
      ]),
    ).toEqual([]);
  });
});
