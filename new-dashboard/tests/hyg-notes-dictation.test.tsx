/**
 * VD-1 — dictation into the visit's "Additional notes" box.
 *
 *   flag     /auth/me hygVoice false ⇒ no voice UI at all and no token asked
 *            for; true ⇒ a microphone on the box.
 *   on       tap to start, tap to stop; while on, an unmistakable Listening
 *            state on the box and the "hears everyone in the room" line.
 *   words    partials show in a "hearing…" line only; FINALS go into the box as
 *            display text, at the caret (or the end when not focused), with
 *            sensible spacing, through the box's own onChange → the slip's
 *            autosave and nothing else. No storage, no console, no other request.
 *   cap      a final that would pass the cap inserts NOTHING and stops, saying why.
 *   stops    60 s with no final; hidden / pagehide; the box locking; unmount;
 *            9.5 min after the mint. Each says why.
 *   token    reused for every start within 9.5 min of its mint — one mint, not
 *            one per tap — and minted again only after.
 *   refusals budget used up, speech unconfigured, voice off (404), microphone
 *            refused: honest messages, and typing still works.
 *   session  the shared session is asked for dictation mode with the dental
 *            phrase list.
 *
 * The speech session is mocked: these tests "speak" by calling its handlers.
 * NO NETWORK, NO BACKEND, NO PHI — the names and words below are synthetic.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Route, Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

import {
  ADDITIONAL_NOTES_MAX,
  emptySlip,
  type HygAppointment,
  type HygSlip,
  type HygVisit as HygVisitRow,
  type StagedWrite,
} from "@shared/hyg/contract";

(globalThis as Record<string, unknown>).React = React;
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver ??= ResizeObserverStub;

// ── mocks ───────────────────────────────────────────────────────────────────

const authState = vi.hoisted(() => ({ hygVoice: false }));

vi.mock("@/lib/auth", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...real,
    fetchCurrentUser: vi.fn(async () => ({
      name: "Hyg User",
      email: "hygienist@carein.ai",
      tenantId: "tenant-1",
      tenant: { slug: "carein", displayName: "CareIN Dental", modules: ["hyg"] },
      role: "hygiene" as const,
      isSuperAdmin: false,
      permissions: ["hyg.read", "hyg.write"],
      homeOffice: null,
      voiceLab: false,
      hygVoice: authState.hygVoice,
    })),
  };
});

const server = vi.hoisted(() => ({
  visit: null as unknown,
  saved: [] as unknown[],
  /** Every argument list any hyg API function was called with, by name. */
  calls: [] as Array<{ name: string; args: unknown[] }>,
  mints: 0,
  mint: null as null | (() => Promise<unknown>),
  /** When set, unstageWrite waits for it — an action that is slow to answer. */
  unstageGate: null as null | Promise<void>,
  /** When > 0, that many saveSlip calls fail. */
  failSaves: 0,
}));

interface Recognized {
  text: string;
  lexical?: string | null;
  atMs: number;
  offsetTicks: number;
  durationTicks: number;
  sdkLatencyMs: number | null;
}

const speech = vi.hoisted(() => ({
  starts: [] as Array<{ token: string; region: string; phrases: readonly string[]; options: unknown }>,
  handlers: null as null | {
    onPartial: (r: Recognized) => void;
    onFinal: (r: Recognized) => void;
    onError: (message: string) => void;
  },
  stop: vi.fn(async () => {}),
  fail: null as null | Error,
}));

vi.mock("@/lib/speech/speechSession", () => ({
  startSpeechSession: vi.fn(
    async (token: string, region: string, phrases: readonly string[], handlers: typeof speech.handlers, options: unknown) => {
      if (speech.fail) throw speech.fail;
      speech.starts.push({ token, region, phrases, options });
      speech.handlers = handlers;
      return { streamStartMs: 0, stop: speech.stop };
    },
  ),
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/checkout/checkoutApi", () => ({
  getCheckoutHandoff: vi.fn(async () => null),
  claimCheckout: vi.fn(),
  recordCheckoutOutcome: vi.fn(),
}));

const APPOINTMENT: HygAppointment = {
  aptNum: 900001,
  patNum: 12827,
  identity: "resolved",
  patientName: "Synthetic, Patient",
  start: "2026-09-08 08:00:00",
  lengthMin: 60,
  opNum: 2,
  opName: "Hygiene 1",
  isHygiene: true,
  opIsHygiene: true,
  provNum: 1,
  provHyg: 7,
  providerName: "HYG1",
  apptTypeLabel: "Prophy Adult",
  confirmedStatus: "Confirmed",
  aptStatus: "Scheduled",
  isNewPatient: false,
  flags: {
    premed: false,
    medicalAlerts: false,
    allergies: null,
    lastPerioDate: null,
    xraysDue: null,
    examNeeded: null,
    openTcCase: null,
  },
};

function baseVisit(slip: HygSlip, stagedWrites: StagedWrite[] = []): HygVisitRow {
  return {
    visitId: "visit-0001",
    office: "roland",
    aptNum: 900001,
    patNum: 12827,
    visitDate: "2026-09-08",
    slip,
    items: [],
    stagedWrites,
    orthoSend: null,
    checkoutSend: null,
    createdBy: "hygienist@carein.ai",
    createdAt: "2026-09-08T13:00:00.000Z",
    updatedBy: null,
    updatedAt: "2026-09-08T13:00:00.000Z",
  };
}

function stagedNote(state: StagedWrite["state"], kind: StagedWrite["kind"] = "note"): StagedWrite {
  return {
    id: `staged-${kind}`,
    kind,
    state,
    title: "Visit note",
    summary: "The slip for 2026-09-08",
    preview: [],
    previewFingerprint: "fp-note",
    errorMessage: null,
    writtenRef: null,
    stagedBy: "hygienist@carein.ai",
    stagedAt: "2026-09-08T13:10:00.000Z",
    sentBy: null,
    sentAt: null,
    updatedAt: "2026-09-08T13:10:00.000Z",
  };
}

vi.mock("@/features/hyg/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/hyg/api")>();
  const record = (name: string, args: unknown[]) => server.calls.push({ name, args });
  const payload = () => ({
    success: true as const,
    visit: server.visit as HygVisitRow,
    recordsNeeded: [],
    handoffCategory: "Other" as const,
    doctorOptions: ["Drew Example"],
  });
  return {
    ...real,
    fetchVisit: vi.fn(async (office: string, aptNum: number, date: string) => {
      record("fetchVisit", [office, aptNum, date]);
      return {
        success: true as const,
        office: office as "roland",
        officeName: "Roland Family Dental",
        date,
        appointment: APPOINTMENT,
        flagSources: { premed: "od" as const },
        visit: server.visit,
        recordsNeeded: [],
        handoffCategory: "Other" as const,
        doctorOptions: ["Drew Example"],
        checkoutEnabled: false,
      };
    }),
    openVisit: vi.fn(async (...args: unknown[]) => {
      record("openVisit", args);
      return payload();
    }),
    saveSlip: vi.fn(async (o: string, a: number, slip: HygSlip) => {
      record("saveSlip", [o, a, slip]);
      if (server.failSaves > 0) {
        server.failSaves -= 1;
        throw new real.HygApiError("CareIN could not save the slip", 503, "SAVE_FAILED");
      }
      server.saved.push(slip);
      server.visit = { ...(server.visit as HygVisitRow), slip };
      return payload();
    }),
    fetchPerioSend: vi.fn(async () => {
      throw new real.HygApiError("CareIN could not be reached", 0, null);
    }),
    fetchPerio: vi.fn(async () => {
      throw new real.HygApiError("CareIN could not be reached", 0, null);
    }),
    unstageWrite: vi.fn(async (o: string, a: number, kind: string) => {
      record("unstageWrite", [o, a, kind]);
      // The answer is built from what was stored when the action STARTED.
      const before = server.visit as HygVisitRow;
      if (server.unstageGate) await server.unstageGate;
      const v = { ...before, stagedWrites: (server.visit as HygVisitRow).stagedWrites };
      server.visit = { ...v, stagedWrites: v.stagedWrites.filter((w) => w.kind !== kind) };
      return payload();
    }),
    mintHygVoiceToken: vi.fn(async (...args: unknown[]) => {
      record("mintHygVoiceToken", args);
      server.mints += 1;
      if (server.mint) return server.mint();
      return { success: true as const, token: `tok-${server.mints}`, region: "southcentralus" };
    }),
  };
});

import HygVisit from "@/pages/hyg/HygVisit";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HygApiError } from "@/features/hyg/api";
import { spliceDictated } from "@/features/hyg/visit/AdditionalNotesField";
import { additionalNotesLines } from "@shared/hyg/additionalNotes";
import {
  DICTATION_HELP,
  DICTATION_SILENCE_MS,
  DICTATION_STOP,
  DICTATION_TOKEN_REUSE_MS,
  DictatedAdditionalNotes,
} from "@/features/hyg/visit/NoteDictation";
import { DICTATION_PHRASES } from "@/features/hyg/visit/dictationPhrases";
import { VOICE_AUTO_DISARM_MS } from "@/features/hyg/perio/PerioVoiceEntry";
// Loaded up front so the component's on-demand import resolves from the cache.
import "@/lib/speech/speechSession";

beforeEach(() => {
  authState.hygVoice = false;
  server.visit = baseVisit(emptySlip());
  server.saved = [];
  server.calls = [];
  server.mints = 0;
  server.mint = null;
  server.unstageGate = null;
  server.failSaves = 0;
  speech.starts = [];
  speech.handlers = null;
  speech.stop.mockClear();
  speech.fail = null;
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// ── helpers ─────────────────────────────────────────────────────────────────

function Host({
  initial = "",
  disabled = false,
  onValue,
}: {
  initial?: string;
  disabled?: boolean;
  onValue?: (v: string) => void;
}) {
  const [value, setValue] = React.useState(initial);
  return (
    <DictatedAdditionalNotes
      office="roland"
      voice
      value={value}
      disabled={disabled}
      onChange={(next) => {
        setValue(next);
        onValue?.(next);
      }}
    />
  );
}

const box = () => screen.getByTestId("hyg-additional-notes-text") as HTMLTextAreaElement;
const toggle = () => screen.getByTestId("hyg-notes-dictation-toggle");
const listening = () => screen.getByTestId("hyg-notes-dictation").dataset.listening;
const notice = () => screen.queryByTestId("hyg-notes-dictation-notice")?.textContent ?? null;

/** Let the start's promises (mint → import → session) settle, timers untouched. */
async function settle() {
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function startDictating() {
  fireEvent.click(toggle());
  await settle();
  expect(listening()).toBe("true");
}

function partial(text: string) {
  act(() => speech.handlers?.onPartial({ text, atMs: 1, offsetTicks: 0, durationTicks: 0, sdkLatencyMs: null }));
}
function final(text: string) {
  act(() => speech.handlers?.onFinal({ text, atMs: 2, offsetTicks: 0, durationTicks: 0, sdkLatencyMs: null }));
}

function useClock() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(new Date("2026-12-02T15:00:00.000Z"));
}
async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await settle();
}

// ── the spacing rule ────────────────────────────────────────────────────────

describe("spliceDictated: sensible spacing", () => {
  it("into an empty box: the words alone", () => {
    expect(spliceDictated("", 0, 0, "Gums look healthy.")).toEqual({ next: "Gums look healthy.", caret: 18 });
  });
  it("at the end after a word: one space before", () => {
    expect(spliceDictated("Gums pink.", 10, 10, "Home care good.").next).toBe("Gums pink. Home care good.");
  });
  it("after a space or a new line: no extra space", () => {
    expect(spliceDictated("Gums pink. ", 11, 11, "Home care good.").next).toBe("Gums pink. Home care good.");
    expect(spliceDictated("Gums pink.\n", 11, 11, "Home care good.").next).toBe("Gums pink.\nHome care good.");
  });
  it("in the middle: one space either side, and the caret lands after the words", () => {
    const r = spliceDictated("Gums pink.Home care good.", 10, 10, "Mild recession.");
    expect(r).toEqual({ next: "Gums pink. Mild recession. Home care good.", caret: 26 });
  });
  it("punctuation attaches to the word in front, and nothing is added before a following mark", () => {
    expect(spliceDictated("Gums pink", 9, 9, ".").next).toBe("Gums pink.");
    expect(spliceDictated("Gums pink.", 9, 9, "and firm").next).toBe("Gums pink and firm.");
  });
  it("replaces a selection, and trims Azure's surrounding spaces", () => {
    expect(spliceDictated("Gums red.", 5, 8, "  pink  ").next).toBe("Gums pink.");
  });
  it("an empty final is not an insert", () => {
    expect(spliceDictated("x", 1, 1, "   ")).toBeNull();
  });
});

// ── VD-1b: line breaks are kept ─────────────────────────────────────────────

describe("spliceDictated: VD-1b keeps line breaks", () => {
  it("a break-only phrase after a sentence starts a new paragraph, with no padding space", () => {
    expect(spliceDictated("Gums pink.", 10, 10, "\n\n")).toEqual({ next: "Gums pink.\n\n", caret: 12 });
  });
  it("the next phrase after a break lands on the new line with no leading space", () => {
    expect(spliceDictated("Gums pink.\n\n", 12, 12, "Home care good.").next).toBe("Gums pink.\n\nHome care good.");
  });
  it("a leading break in a phrase is kept, with no space before it", () => {
    expect(spliceDictated("Gums pink.", 10, 10, "\n\nHome care good.").next).toBe("Gums pink.\n\nHome care good.");
  });
  it("a trailing break in a phrase is kept, and the caret lands after it", () => {
    expect(spliceDictated("Gums pink.", 10, 10, "Home care good.\n\n")).toEqual({
      next: "Gums pink. Home care good.\n\n",
      caret: 28,
    });
  });
  it("a break inside a phrase is kept", () => {
    expect(spliceDictated("", 0, 0, "Gums pink.\n\nHome care good.").next).toBe("Gums pink.\n\nHome care good.");
  });
  it("only spaces and tabs are trimmed from the ends, not breaks", () => {
    expect(spliceDictated("Gums pink.", 10, 10, " \t\n\nHome care good.\t ").next).toBe(
      "Gums pink.\n\nHome care good.",
    );
  });
  it("\\r\\n and \\r are normalised to \\n", () => {
    expect(spliceDictated("Gums pink.", 10, 10, "\r\n\r\nHome care.").next).toBe("Gums pink.\n\nHome care.");
    expect(spliceDictated("Gums pink.", 10, 10, "\rHome care.").next).toBe("Gums pink.\nHome care.");
  });
  it("4 line breaks become 2 — never more than one blank line", () => {
    expect(spliceDictated("Gums pink.", 10, 10, "\n\n\n\nHome care.").next).toBe("Gums pink.\n\nHome care.");
    expect(spliceDictated("", 0, 0, "Gums pink.\n\n\n\nHome care.").next).toBe("Gums pink.\n\nHome care.");
  });
  it("counts the breaks already beside the caret: two paragraph breaks in a row make one blank line", () => {
    expect(spliceDictated("Gums pink.\n\n", 12, 12, "\n\n")).toBeNull();
    expect(spliceDictated("Gums pink.\n", 11, 11, "\n\nHome care.").next).toBe("Gums pink.\n\nHome care.");
    expect(spliceDictated("Gums pink.\n\nHome.", 10, 10, " more\n\n").next).toBe("Gums pink. more\n\nHome.");
  });
  it("a break in the middle of a line: no padding space either side", () => {
    const r = spliceDictated("Gums pink. Home care good.", 10, 11, "\n\n");
    expect(r).toEqual({ next: "Gums pink.\n\nHome care good.", caret: 12 });
  });
  it("a break as the first thing in an empty box adds nothing", () => {
    expect(spliceDictated("", 0, 0, "\n\n")).toBeNull();
    expect(spliceDictated("", 0, 0, "\n")).toBeNull();
    expect(spliceDictated("", 0, 0, "\n\nGums pink.").next).toBe("Gums pink.");
  });
  it("spaces-only and empty phrases are still not an insert", () => {
    expect(spliceDictated("x", 1, 1, "")).toBeNull();
    expect(spliceDictated("x", 1, 1, " \t ")).toBeNull();
    // Every whitespace but a break is trimmed, as trim() did: NBSP too.
    expect(spliceDictated("x", 1, 1, " ")).toBeNull();
    expect(spliceDictated("x", 1, 1, " \n").next).toBe("x\n");
  });
  it("a break dropped into an existing gap: breaks on BOTH sides share the one-blank-line budget", () => {
    expect(spliceDictated("a\n\nb", 2, 2, "\n\n")).toBeNull();
    expect(spliceDictated("a\n\n", 2, 2, "\n")).toBeNull();
    expect(spliceDictated("a\nb", 2, 2, "\n\n")).toEqual({ next: "a\n\nb", caret: 3 });
    expect(spliceDictated("a\nb", 1, 1, "\n")).toEqual({ next: "a\n\nb", caret: 2 });
  });
});

describe("the microphone: VD-1b paragraph breaks", () => {
  it("shows the help line while voice is on", () => {
    render(<Host />);
    expect(screen.getByTestId("hyg-notes-dictation-help").textContent).toBe(DICTATION_HELP);
    expect(DICTATION_HELP).toBe("Pause and CareIN adds the punctuation. Say 'new paragraph' to start a new one.");
  });

  it("a sentence, then a \\n\\n-only final, then a sentence: two paragraphs, through onChange", async () => {
    const values: string[] = [];
    render(<Host onValue={(v) => values.push(v)} />);
    await startDictating();
    final("Gums look healthy.");
    partial("new paragraph");
    final("\n\n");
    expect(box().value).toBe("Gums look healthy.\n\n");
    expect(screen.getByTestId("hyg-notes-dictation-hearing").textContent).toBe("hearing…");
    final("Home care is good.");
    expect(box().value).toBe("Gums look healthy.\n\nHome care is good.");
    expect(values).toEqual([
      "Gums look healthy.",
      "Gums look healthy.\n\n",
      "Gums look healthy.\n\nHome care is good.",
    ]);
    expect(listening()).toBe("true");
  });

  it("a single \\n final and a \\r\\n final are breaks too (new line)", async () => {
    render(<Host initial="Gums pink." />);
    await startDictating();
    final("\n");
    final("Home care good.");
    final("\r\n");
    final("Bitewings taken.");
    expect(box().value).toBe("Gums pink.\nHome care good.\nBitewings taken.");
  });

  it("a final with a break at either end keeps it", async () => {
    render(<Host initial="Gums pink." />);
    await startDictating();
    final("\n\nBitewings taken.\n\n");
    final("Fluoride applied.");
    expect(box().value).toBe("Gums pink.\n\nBitewings taken.\n\nFluoride applied.");
  });

  it("a break-only final as the first thing in an empty box adds nothing", async () => {
    const values: string[] = [];
    render(<Host onValue={(v) => values.push(v)} />);
    await startDictating();
    final("\n\n");
    expect(box().value).toBe("");
    expect(values).toEqual([]);
    expect(listening()).toBe("true");
  });

  it("a break-only final RESETS the 60 seconds", async () => {
    useClock();
    render(<Host initial="Gums pink." />);
    await startDictating();
    await advance(40_000);
    final("\n\n");
    await advance(40_000);
    expect(listening()).toBe("true");
    await advance(20_000);
    expect(listening()).toBe("false");
    expect(notice()).toBe(DICTATION_STOP.silence);
  });

  it("spaces-only and empty finals are still ignored and do NOT reset the 60 seconds", async () => {
    useClock();
    const values: string[] = [];
    render(<Host initial="Gums pink." onValue={(v) => values.push(v)} />);
    await startDictating();
    await advance(40_000);
    final("   ");
    final(" \t ");
    final("");
    expect(box().value).toBe("Gums pink.");
    expect(values).toEqual([]);
    await advance(20_000);
    expect(listening()).toBe("false");
    expect(notice()).toBe(DICTATION_STOP.silence);
  });

  it("CAP: a break-only final that would pass the cap inserts nothing and stops", async () => {
    const start = "x".repeat(ADDITIONAL_NOTES_MAX - 1);
    const values: string[] = [];
    render(<Host initial={start} onValue={(v) => values.push(v)} />);
    await startDictating();
    final("\n\n");
    await settle();
    expect(box().value).toBe(start);
    expect(values).toEqual([]);
    expect(listening()).toBe("false");
    expect(notice()).toBe(DICTATION_STOP.cap);
  });

  it("LOCK: a break-only final arriving locked is dropped", async () => {
    const values: string[] = [];
    const { rerender } = render(<Host initial="Gums pink." onValue={(v) => values.push(v)} />);
    await startDictating();
    rerender(<Host initial="Gums pink." disabled onValue={(v) => values.push(v)} />);
    final("\n\n");
    await settle();
    expect(box().value).toBe("Gums pink.");
    expect(values).toEqual([]);
    expect(listening()).toBe("false");
  });

  it("a break and a sentence as two finals in one tick: the second sees the first", async () => {
    render(<Host initial="Gums pink." />);
    await startDictating();
    act(() => {
      speech.handlers?.onFinal({ text: "\n\n", atMs: 1, offsetTicks: 0, durationTicks: 0, sdkLatencyMs: null });
      speech.handlers?.onFinal({ text: "Home care good.", atMs: 2, offsetTicks: 0, durationTicks: 0, sdkLatencyMs: null });
    });
    expect(box().value).toBe("Gums pink.\n\nHome care good.");
  });

  it("focused: a break goes in at the caret and the caret lands on the new line", async () => {
    render(<Host initial="Gums pink. Home care good." />);
    await startDictating();
    box().focus();
    box().setSelectionRange(11, 11);
    final("\n\n");
    expect(box().value).toBe("Gums pink. \n\nHome care good.");
    expect(box().selectionStart).toBe(13);
  });
});

// ── the component ───────────────────────────────────────────────────────────

describe("the dictation microphone on the box", () => {
  it("off (voice false): no microphone, nothing about voice at all", () => {
    render(<DictatedAdditionalNotes office="roland" voice={false} value="" onChange={() => {}} disabled={false} />);
    expect(screen.queryByTestId("hyg-notes-dictation")).toBeNull();
    expect(screen.queryByTestId("hyg-notes-dictation-toggle")).toBeNull();
    expect(screen.getByTestId("hyg-additional-notes-text")).toBeTruthy();
  });

  it("tap to start: one mint, the shared session in dictation mode with the dental phrase list, and a loud Listening state", async () => {
    render(<Host />);
    expect(listening()).toBe("false");
    expect(screen.queryByTestId("hyg-notes-dictation-listening")).toBeNull();
    await startDictating();
    expect(server.mints).toBe(1);
    expect(speech.starts).toEqual([
      { token: "tok-1", region: "southcentralus", phrases: DICTATION_PHRASES, options: { dictation: true } },
    ]);
    expect(screen.getByTestId("hyg-notes-dictation-listening").textContent).toMatch(/Listening/);
    expect(screen.getByTestId("hyg-notes-dictation-warning").textContent).toBe(
      "The microphone hears everyone in the room while it is on.",
    );
    expect(screen.getByTestId("hyg-additional-notes").dataset.listening).toBe("true");
    expect(box().className).toMatch(/border-red-600/);
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
  });

  it("tap to stop: the session closes and the Listening state goes", async () => {
    render(<Host />);
    await startDictating();
    fireEvent.click(toggle());
    await settle();
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(listening()).toBe("false");
    expect(screen.queryByTestId("hyg-notes-dictation-warning")).toBeNull();
    expect(screen.getByTestId("hyg-additional-notes").dataset.listening).toBe("false");
  });

  it("a partial shows in the hearing… line only; the FINAL goes into the box, through onChange", async () => {
    const values: string[] = [];
    render(<Host initial="Gums pink." onValue={(v) => values.push(v)} />);
    await startDictating();
    partial("home care");
    expect(screen.getByTestId("hyg-notes-dictation-hearing").textContent).toBe("hearing… home care");
    expect(box().value).toBe("Gums pink.");
    expect(values).toEqual([]);
    expect(screen.getByTestId("hyg-notes-dictation-warning")).toBeTruthy();
    final("Home care good.");
    expect(box().value).toBe("Gums pink. Home care good.");
    expect(values).toEqual(["Gums pink. Home care good."]);
    expect(screen.getByTestId("hyg-notes-dictation-hearing").textContent).toBe("hearing…");
    // The room warning stays up for as long as the microphone is on.
    expect(screen.getByTestId("hyg-notes-dictation-warning").textContent).toBe(
      "The microphone hears everyone in the room while it is on.",
    );
  });

  it("the room warning is shown exactly while the microphone is on — and only then", async () => {
    render(<Host />);
    expect(screen.queryByTestId("hyg-notes-dictation-warning")).toBeNull();
    fireEvent.click(toggle());
    await settle();
    expect(listening()).toBe("true");
    expect(screen.getByTestId("hyg-notes-dictation-warning")).toBeTruthy();
    for (const words of ["Calculus lingual.", "Bitewings taken."]) {
      partial(words.toLowerCase());
      expect(screen.getByTestId("hyg-notes-dictation-warning")).toBeTruthy();
      final(words);
      expect(screen.getByTestId("hyg-notes-dictation-warning")).toBeTruthy();
    }
    fireEvent.click(toggle());
    await settle();
    expect(screen.queryByTestId("hyg-notes-dictation-warning")).toBeNull();
  });

  it("two finals in one tick each see the text the one before left", async () => {
    render(<Host />);
    await startDictating();
    act(() => {
      speech.handlers?.onFinal({ text: "First.", atMs: 1, offsetTicks: 0, durationTicks: 0, sdkLatencyMs: null });
      speech.handlers?.onFinal({ text: "Second.", atMs: 2, offsetTicks: 0, durationTicks: 0, sdkLatencyMs: null });
    });
    expect(box().value).toBe("First. Second.");
  });

  it("focused, the final goes in at the caret — and tapping the microphone does not take the focus", async () => {
    render(<Host initial="Gums pink. Home care good." />);
    box().focus();
    box().setSelectionRange(10, 10);
    // The button refuses to take focus on press, so the caret stays where she left it.
    const down = fireEvent.mouseDown(toggle());
    expect(down).toBe(false); // default prevented
    await startDictating();
    box().focus();
    box().setSelectionRange(10, 10);
    final("Mild recession.");
    expect(box().value).toBe("Gums pink. Mild recession. Home care good.");
    expect(box().selectionStart).toBe(26);
  });

  it("she edits dictated text like typed text", async () => {
    render(<Host />);
    await startDictating();
    final("Gums look red.");
    fireEvent.change(box(), { target: { value: "Gums look pink." } });
    expect(box().value).toBe("Gums look pink.");
    expect(box().readOnly).toBe(false);
  });

  it("CAP: a final that would pass the cap inserts NOTHING, stops, and says why", async () => {
    const start = "x".repeat(ADDITIONAL_NOTES_MAX - 5);
    const values: string[] = [];
    render(<Host initial={start} onValue={(v) => values.push(v)} />);
    await startDictating();
    final("Ten words here.");
    await settle();
    expect(box().value).toBe(start);
    expect(values).toEqual([]);
    expect(listening()).toBe("false");
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(notice()).toBe(DICTATION_STOP.cap);
    // The box says so too — the same line an over-long paste gets.
    expect(screen.getByTestId("hyg-additional-notes-refused")).toBeTruthy();
  });

  it("a final that fits exactly at the cap goes in", async () => {
    const start = "x".repeat(ADDITIONAL_NOTES_MAX - 5);
    render(<Host initial={start} />);
    await startDictating();
    final("Ok.");
    expect(box().value).toBe(`${start} Ok.`);
    expect(box().value.length).toBe(ADDITIONAL_NOTES_MAX - 1);
  });
});

describe("it stops itself, and says why", () => {
  it("60 seconds with no final result", async () => {
    useClock();
    render(<Host />);
    await startDictating();
    await advance(DICTATION_SILENCE_MS - 1000);
    expect(listening()).toBe("true");
    await advance(1000);
    expect(listening()).toBe("false");
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(notice()).toBe(DICTATION_STOP.silence);
  });

  it("a final resets the 60 seconds; a NoMatch (empty final) does not", async () => {
    useClock();
    render(<Host />);
    await startDictating();
    await advance(40_000);
    final("Gums pink.");
    await advance(40_000);
    expect(listening()).toBe("true");
    final("");
    await advance(20_000);
    expect(listening()).toBe("false");
    expect(notice()).toBe(DICTATION_STOP.silence);
  });

  it("the page going hidden", async () => {
    render(<Host />);
    await startDictating();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    try {
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await settle();
    } finally {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    }
    expect(listening()).toBe("false");
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(notice()).toBe(DICTATION_STOP.hidden);
  });

  it("the page being unloaded (pagehide)", async () => {
    render(<Host />);
    await startDictating();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    await settle();
    expect(listening()).toBe("false");
    expect(speech.stop).toHaveBeenCalledTimes(1);
  });

  it("the box locking (note staged or sent) — and a final arriving locked is dropped", async () => {
    const { rerender } = render(<Host />);
    await startDictating();
    rerender(<Host disabled />);
    await settle();
    final("Late words.");
    await settle();
    expect(listening()).toBe("false");
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(notice()).toBe(DICTATION_STOP.locked);
    expect((toggle() as HTMLButtonElement).disabled).toBe(true);
  });

  it("unmount (leaving the page)", async () => {
    const { unmount } = render(<Host />);
    await startDictating();
    unmount();
    await settle();
    expect(speech.stop).toHaveBeenCalledTimes(1);
  });

  it("9.5 minutes after the mint", async () => {
    useClock();
    render(<Host />);
    await startDictating();
    // Keep talking so the silence rule never fires first.
    for (let t = 0; t < 11; t++) {
      await advance(50_000);
      final(`Line ${t}.`);
    }
    // 550 s spent (last final at 550 s); the token rule fires at 570 s after the mint.
    await advance(DICTATION_TOKEN_REUSE_MS - 550_000 - 1000);
    expect(listening()).toBe("true");
    await advance(1000);
    expect(listening()).toBe("false");
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(notice()).toBe(DICTATION_STOP.token);
  });

  it("a recognition error stops it and says so", async () => {
    render(<Host />);
    await startDictating();
    act(() => speech.handlers?.onError("The connection dropped."));
    await settle();
    expect(listening()).toBe("false");
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(notice()).toMatch(/Dictation stopped: The connection dropped\./);
    expect(notice()).toMatch(/Typing still works/);
  });

  it("a session that opens AFTER she tapped stop is closed at once — no live microphone left behind", async () => {
    let release: (v: unknown) => void = () => {};
    server.mint = () => new Promise((resolve) => (release = resolve));
    render(<Host />);
    fireEvent.click(toggle());
    await settle();
    expect(toggle().textContent).toMatch(/Starting/);
    fireEvent.click(toggle()); // stop while the mint is still out
    await settle();
    release({ success: true, token: "tok-late", region: "southcentralus" });
    await settle();
    expect(speech.starts).toEqual([]);
    expect(listening()).toBe("false");
  });
});

describe("one token, reused", () => {
  it("every start within 9.5 minutes of the mint reuses it: tapping on and off costs ONE mint", async () => {
    useClock();
    render(<Host />);
    for (let i = 0; i < 4; i++) {
      await startDictating();
      final(`Note ${i}.`);
      fireEvent.click(toggle());
      await settle();
      await advance(60_000);
    }
    expect(server.mints).toBe(1);
    expect(speech.starts.map((s) => s.token)).toEqual(["tok-1", "tok-1", "tok-1", "tok-1"]);
  });

  it("a start that is still inside the window but late only runs until the 9.5-minute mark", async () => {
    useClock();
    render(<Host />);
    await startDictating();
    fireEvent.click(toggle());
    await settle();
    await advance(DICTATION_TOKEN_REUSE_MS - 30_000);
    await startDictating();
    expect(server.mints).toBe(1);
    await advance(30_000);
    expect(listening()).toBe("false");
    expect(notice()).toBe(DICTATION_STOP.token);
  });

  it("at 9.5 minutes or later, the next start mints a new one", async () => {
    useClock();
    render(<Host />);
    await startDictating();
    fireEvent.click(toggle());
    await settle();
    await advance(DICTATION_TOKEN_REUSE_MS);
    await startDictating();
    expect(server.mints).toBe(2);
    expect(speech.starts.map((s) => s.token)).toEqual(["tok-1", "tok-2"]);
  });

  it("a microphone refusal keeps the token for the next try — no second mint", async () => {
    speech.fail = new Error("NotAllowedError: Permission denied");
    render(<Host />);
    fireEvent.click(toggle());
    await settle();
    expect(listening()).toBe("false");
    expect(notice()).toMatch(/did not allow the microphone/);
    speech.fail = null;
    await startDictating();
    expect(server.mints).toBe(1);
  });

  it("stop and start again while the first mint is still out: still ONE mint, and its token is used", async () => {
    let release: (v: unknown) => void = () => {};
    server.mint = () => new Promise((resolve) => (release = resolve));
    render(<Host />);
    fireEvent.click(toggle());
    await settle();
    fireEvent.click(toggle()); // stop during the mint
    await settle();
    fireEvent.click(toggle()); // start again, mint still out
    await settle();
    expect(server.mints).toBe(1);
    release({ success: true, token: "tok-shared", region: "southcentralus" });
    await settle();
    expect(listening()).toBe("true");
    expect(server.mints).toBe(1);
    expect(speech.starts.map((s) => s.token)).toEqual(["tok-shared"]);
  });

  it("a new microphone never opens before the last one has finished closing", async () => {
    let closed: () => void = () => {};
    render(<Host />);
    await startDictating();
    speech.stop.mockImplementationOnce(() => new Promise<void>((resolve) => (closed = resolve)));
    fireEvent.click(toggle()); // stop: the close is still in progress
    await settle();
    fireEvent.click(toggle()); // start again at once
    await settle();
    expect(speech.starts).toHaveLength(1);
    closed();
    await settle();
    expect(speech.starts).toHaveLength(2);
    expect(listening()).toBe("true");
  });

  it("a manual stop clears an earlier notice", async () => {
    speech.fail = new Error("NotAllowedError: Permission denied");
    render(<Host />);
    fireEvent.click(toggle());
    await settle();
    expect(notice()).toMatch(/did not allow the microphone/);
    speech.fail = null;
    await startDictating();
    fireEvent.click(toggle());
    await settle();
    expect(notice()).toBeNull();
  });

  it("the reuse window is the perio sheet's auto-disarm: one rule for one token", () => {
    expect(DICTATION_TOKEN_REUSE_MS).toBe(VOICE_AUTO_DISARM_MS);
  });
});

describe("honest refusals — and typing always still works", () => {
  const cases: Array<[string, () => unknown, RegExp]> = [
    [
      "budget used up",
      () => {
        throw new HygApiError("Today's perio voice budget is used up", 429, "HYG_VOICE_BUDGET_EXHAUSTED", {
          usedMinutes: 60,
          capMinutes: 60,
        });
      },
      /Today's voice budget is used up \(60 of 60 minutes reserved\)\. It resets at midnight Central\. Typing still works/,
    ],
    [
      "speech unconfigured",
      () => {
        throw new HygApiError("Azure Speech is not configured", 503, "HYG_VOICE_SPEECH_UNCONFIGURED");
      },
      /Azure Speech is not configured on this server, so dictation cannot start\. Typing still works/,
    ],
    [
      "voice switched off on the server",
      () => {
        throw new HygApiError("HTTP 404", 404, null);
      },
      /Dictation is not switched on for this server\. Typing still works/,
    ],
  ];
  for (const [name, fail, message] of cases) {
    it(name, async () => {
      server.mint = async () => fail();
      render(<Host />);
      fireEvent.click(toggle());
      await settle();
      expect(listening()).toBe("false");
      expect(notice()).toMatch(message);
      expect(speech.starts).toEqual([]);
      fireEvent.change(box(), { target: { value: "Typed instead." } });
      expect(box().value).toBe("Typed instead.");
    });
  }
});

// ── on the visit page ───────────────────────────────────────────────────────

function renderVisit() {
  const memory = memoryLocation({ path: "/hyg/visit/900001?office=roland&date=2026-09-08" });
  render(
    <WouterRouter hook={memory.hook} searchHook={memory.searchHook}>
      <ThemeProvider defaultTheme="light" switchable>
        <AuthProvider>
          <TooltipProvider>
            <Route path="/hyg/visit/:aptNum" component={HygVisit} />
          </TooltipProvider>
        </AuthProvider>
      </ThemeProvider>
    </WouterRouter>,
  );
}

describe("on the visit page", () => {
  it("/auth/me hygVoice false ⇒ the box has no voice UI at all, and no token is ever asked for", async () => {
    authState.hygVoice = false;
    renderVisit();
    await screen.findByTestId("hyg-additional-notes");
    await settle();
    expect(screen.queryByTestId("hyg-notes-dictation")).toBeNull();
    expect(server.calls.some((c) => c.name === "mintHygVoiceToken")).toBe(false);
  });

  it("/auth/me hygVoice true ⇒ the microphone; what she says reaches CareIN ONLY in the slip's autosave", async () => {
    authState.hygVoice = true;
    const logs = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "info"),
      vi.spyOn(console, "debug"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "error"),
    ];
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    // Every real network request the page makes (auth, and anything not mocked above).
    const realFetch = globalThis.fetch;
    const fetchBodies: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchBodies.push(`${String(input)} ${typeof init?.body === "string" ? init.body : ""}`);
      return realFetch ? realFetch(input, init) : new Response("{}", { status: 404 });
    }) as typeof fetch;
    try {
      renderVisit();
      await screen.findByTestId("hyg-notes-dictation-toggle");
      await startDictating();
      // A partial she never finishes: it must reach neither the box nor the slip.
      partial("sealant on the upper");
      expect(box().value).toBe("");
      partial("furcation involvement on the lower");
      final("Furcation involvement on the lower left molar.");
      await waitFor(() => expect(server.saved.length).toBeGreaterThan(0), { timeout: 3000 });
      const last = server.saved[server.saved.length - 1] as HygSlip;
      expect(last.additionalNotes).toBe("Furcation involvement on the lower left molar.");
      for (const slip of server.saved as HygSlip[]) {
        expect(JSON.stringify(slip)).not.toContain("sealant on the upper");
        expect(JSON.stringify(slip)).not.toContain("furcation involvement on the lower");
      }
      for (const b of fetchBodies) {
        for (const w of ["Furcation", "furcation", "sealant on the upper"]) expect(b).not.toContain(w);
      }
      for (const call of setItem.mock.calls) {
        for (const w of ["Furcation", "furcation", "sealant", "tok-1"]) expect(JSON.stringify(call)).not.toContain(w);
      }
    } finally {
      globalThis.fetch = realFetch;
      setItem.mockRestore();
    }

    // The words ride saveSlip and nothing else: not the mint, not any other call.
    const said = ["Furcation involvement", "furcation involvement on the lower", "sealant on the upper"];
    for (const c of server.calls.filter((x) => x.name !== "saveSlip")) {
      for (const s of said) expect(JSON.stringify(c.args)).not.toContain(s);
    }
    const mints = server.calls.filter((c) => c.name === "mintHygVoiceToken");
    expect(mints).toEqual([{ name: "mintHygVoiceToken", args: ["roland"] }]);
    // No browser storage holds the words or the token.
    for (const store of [localStorage, sessionStorage]) {
      for (let i = 0; i < store.length; i++) {
        const v = store.getItem(store.key(i) ?? "") ?? "";
        for (const s of [...said, "tok-1"]) expect(v).not.toContain(s);
      }
    }
    // No console line carries what was heard.
    for (const spy of logs) {
      for (const call of spy.mock.calls) {
        for (const s of said) expect(JSON.stringify(call)).not.toContain(s);
      }
      spy.mockRestore();
    }
  });

  it("VD-1b: a dictated paragraph break is autosaved and the note's Additional notes block prints it (existing renderer)", async () => {
    authState.hygVoice = true;
    renderVisit();
    await screen.findByTestId("hyg-notes-dictation-toggle");
    await startDictating();
    final("Gums look healthy.");
    final("\n\n");
    final("Home care is good.");
    await waitFor(
      () =>
        expect((server.saved[server.saved.length - 1] as HygSlip | undefined)?.additionalNotes).toBe(
          "Gums look healthy.\n\nHome care is good.",
        ),
      { timeout: 3000 },
    );
    const stored = (server.saved[server.saved.length - 1] as HygSlip).additionalNotes;
    expect(additionalNotesLines(stored, "Home care: good")).toEqual([
      "",
      "Additional notes:",
      "Gums look healthy.",
      "",
      "Home care is good.",
    ]);
  });

  it("a note that is staged locks the box and the microphone is disabled", async () => {
    authState.hygVoice = true;
    server.visit = baseVisit({ ...emptySlip(), additionalNotes: "Stored words." }, [stagedNote("Staged")]);
    renderVisit();
    const t = await screen.findByTestId("hyg-notes-dictation-toggle");
    expect((t as HTMLButtonElement).disabled).toBe(true);
    expect(box().readOnly).toBe(true);
  });

  it("a page action tapped right after a final does not rewind the dictated words (stored first, then the action)", async () => {
    authState.hygVoice = true;
    // Only the Router is staged, so the notes box stays editable.
    server.visit = baseVisit(emptySlip(), [stagedNote("Staged", "router")]);
    renderVisit();
    await screen.findByTestId("hyg-notes-dictation-toggle");
    await startDictating();
    final("Calculus on the lingual of the lower anteriors.");
    // Inside the 800 ms autosave debounce: the words are on screen, not yet stored.
    expect(server.saved).toEqual([]);
    fireEvent.click(screen.getByTestId("hyg-unstage-router"));
    await waitFor(() => expect(server.calls.some((c) => c.name === "unstageWrite")).toBe(true));
    await settle();
    // The slip was stored BEFORE the action, with her words in it…
    const names = server.calls.map((c) => c.name);
    expect(names.indexOf("saveSlip")).toBeGreaterThan(-1);
    expect(names.indexOf("saveSlip")).toBeLessThan(names.indexOf("unstageWrite"));
    expect((server.saved[0] as HygSlip).additionalNotes).toBe("Calculus on the lingual of the lower anteriors.");
    // …and the action's answer did not take them off the screen.
    expect(box().value).toBe("Calculus on the lingual of the lower anteriors.");
  });

  it("words dictated WHILE a slow action is out survive its answer, even after their own save has fired", async () => {
    authState.hygVoice = true;
    server.visit = baseVisit(emptySlip(), [stagedNote("Staged", "router")]);
    let open: () => void = () => {};
    server.unstageGate = new Promise<void>((resolve) => (open = resolve));
    renderVisit();
    await screen.findByTestId("hyg-notes-dictation-toggle");
    await startDictating();
    fireEvent.click(screen.getByTestId("hyg-unstage-router"));
    await waitFor(() => expect(server.calls.some((c) => c.name === "unstageWrite")).toBe(true));
    final("Bitewings taken today.");
    // The 800 ms autosave fires while the action is still out.
    await waitFor(() => expect(server.saved.length).toBe(1), { timeout: 3000 });
    open();
    await settle();
    // The action answered with the slip from before the words; the screen keeps them.
    expect(box().value).toBe("Bitewings taken today.");
  });

  it("a slip save that fails before an action REFUSES the action, and the words stay on screen", async () => {
    authState.hygVoice = true;
    server.visit = baseVisit(emptySlip(), [stagedNote("Staged", "router")]);
    renderVisit();
    await screen.findByTestId("hyg-notes-dictation-toggle");
    await startDictating();
    final("Fluoride varnish applied.");
    server.failSaves = 1;
    fireEvent.click(screen.getByTestId("hyg-unstage-router"));
    await waitFor(() => expect(server.calls.some((c) => c.name === "saveSlip")).toBe(true));
    await settle();
    // fix/hyg-slip-save-hardening item 2: the action's answer would have
    // replaced the draft over the unsaved words, so it does not run.
    expect(server.calls.some((c) => c.name === "unstageWrite")).toBe(false);
    expect(box().value).toBe("Fluoride varnish applied.");
  });

  it("words dictated while an SRP edit is held back (no quad yet) are not wiped by an action's answer", async () => {
    authState.hygVoice = true;
    // Stored SRP with no quad: every slip edit is held on screen, not saved.
    server.visit = baseVisit({ ...emptySlip(), visitType: "srp", visitTypeSource: "manual", srpQuads: [] }, [
      stagedNote("Staged", "router"),
    ]);
    renderVisit();
    await screen.findByTestId("hyg-notes-dictation-toggle");
    await startDictating();
    final("Scaling and root planing discussed.");
    fireEvent.click(screen.getByTestId("hyg-unstage-router"));
    await waitFor(() => expect(server.calls.some((c) => c.name === "unstageWrite")).toBe(true));
    await settle();
    expect(box().value).toBe("Scaling and root planing discussed.");
  });
});
