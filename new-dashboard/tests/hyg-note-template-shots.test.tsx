/**
 * Screenshot DUMP for the note template editor (TE-2). Same shape as
 * hyg-shots.test.tsx: renders into jsdom with fixture data that lives in THIS
 * file and writes the markup to `tests/.shots/hyg-te2-*.html`, which
 * `scripts/shoot-hyg.mjs` wraps in the app's real built CSS and photographs.
 *
 *   hyg-te2-01-editing      an editor mid-edit: a line moved, a fixed-text line
 *                           added, Save live, the Filled sample beside it
 *   hyg-te2-02-problem      a blank fixed-text line: its problem beside it,
 *                           Save disabled with the reason
 *   hyg-te2-03-save-confirm the save confirm, in plain words
 *   hyg-te2-04-read-only    a hygienist without the grant
 *   hyg-te2-05-unusable     an unusable stored template: reasons, Restore, Reset
 *
 *   pnpm exec vite build
 *   HYG_SHOTS=1 pnpm exec vitest run tests/hyg-note-template-shots.test.tsx
 *   node scripts/shoot-hyg.mjs
 *
 * NO NETWORK, NO BACKEND, NO PHI: synthetic staff only. Skipped unless HYG_SHOTS=1.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { HYG_NOTE_LINE_TRIGGERS } from "@shared/hyg/noteLines";
import { NOTE_TEMPLATES, VISIT_TYPES, type VisitType } from "@shared/hyg/noteTemplates";
import type { EffectiveNoteTemplate, NoteTemplateVersion } from "@shared/hyg/noteTemplateData";

(globalThis as Record<string, unknown>).React = React;

const VT: VisitType = "adult_prophy_recall";

const state = vi.hoisted(() => ({
  canEdit: true,
  map: {} as Record<string, unknown>,
  versions: [] as unknown[],
}));

vi.mock("sonner", () => ({ toast: { error: () => {}, success: () => {} } }));
vi.mock("@/contexts/OfficeContext", () => ({
  ALL_OFFICES: "all",
  useOffice: () => ({
    office: "roland",
    offices: [
      { officeId: "roland", officeName: "Roland Family Dental" },
      { officeId: "valley", officeName: "Riley Family Dental" },
    ],
    loading: false,
    error: null,
  }),
}));
vi.mock("@/features/hyg/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/hyg/api")>();
  return {
    ...real,
    loadNoteTemplates: vi.fn(async () => ({ status: "loaded", map: state.map, canEdit: state.canEdit })),
    fetchNoteLines: vi.fn(async () =>
      HYG_NOTE_LINE_TRIGGERS.map((trigger) => ({
        trigger,
        text: trigger === "fluoride" ? "5% sodium fluoride varnish applied." : "",
        enabled: trigger === "fluoride",
        saved: trigger === "fluoride",
        updatedAt: null,
        updatedBy: null,
      })),
    ),
    fetchNoteTemplateVersions: vi.fn(async () => state.versions),
  };
});

import HygNoteTemplates from "@/pages/hyg/HygNoteTemplates";

const OUT = resolve(import.meta.dirname, ".shots");
function dump(name: string) {
  mkdirSync(dirname(resolve(OUT, `${name}.html`)), { recursive: true });
  writeFileSync(resolve(OUT, `${name}.html`), document.body.innerHTML, "utf8");
}

function tpl(vt: VisitType, over: Partial<Extract<EffectiveNoteTemplate, { ok: true }>> = {}): EffectiveNoteTemplate {
  return { ok: true, visitType: vt, source: "shipped", version: null, isDraft: false, lines: NOTE_TEMPLATES[vt].lines.slice(), ...over };
}
const v = (version: number, over: Partial<NoteTemplateVersion> = {}): NoteTemplateVersion => ({
  version,
  action: "save",
  restoredFromVersion: null,
  copiedFromOffice: null,
  createdAt: `2026-12-0${version}T15:0${version}:00.000Z`,
  createdBy: "avery.example@carein.ai",
  ...over,
});

const SHOOT = process.env.HYG_SHOTS === "1";

beforeEach(() => {
  state.canEdit = true;
  state.map = { ...Object.fromEntries(VISIT_TYPES.map((t) => [t, tpl(t)])), [VT]: tpl(VT, { source: "office", version: 3 }) };
  state.versions = [v(3), v(2, { action: "restore", restoredFromVersion: 1 }), v(1)];
  window.history.replaceState(null, "", `/hyg/note-templates?office=roland&type=${VT}`);
});
afterEach(() => cleanup());

describe.skipIf(!SHOOT)("note template editor shots", () => {
  it("01 editing", async () => {
    render(<HygNoteTemplates />);
    await screen.findByTestId("note-template-version-3");
    fireEvent.click(screen.getByTestId("note-template-add-1-text"));
    fireEvent.change(screen.getByTestId("note-template-line-input-1-text"), { target: { value: "Reviewed home care with the patient." } });
    fireEvent.click(screen.getByTestId("note-template-line-down-3"));
    dump("hyg-te2-01-editing@1180x1500");
  });

  it("02 problem", async () => {
    render(<HygNoteTemplates />);
    await screen.findByTestId("note-template-version-3");
    fireEvent.click(screen.getByTestId("note-template-add-1-text"));
    dump("hyg-te2-02-problem");
  });

  it("03 save confirm", async () => {
    render(<HygNoteTemplates />);
    await screen.findByTestId("note-template-version-3");
    fireEvent.click(screen.getByTestId("note-template-add-1-blank"));
    fireEvent.click(screen.getByTestId("note-template-save"));
    await screen.findByTestId("note-template-confirm");
    dump("hyg-te2-03-save-confirm");
  });

  it("04 read-only", async () => {
    state.canEdit = false;
    render(<HygNoteTemplates />);
    await screen.findByTestId("note-template-version-3");
    dump("hyg-te2-04-read-only");
  });

  it("05 unusable", async () => {
    state.map = {
      ...(state.map as Record<string, EffectiveNoteTemplate>),
      [VT]: { ok: false, visitType: VT, version: 3, code: "NOTE_TEMPLATE_INVALID", reasons: ["Keep the A: line: it fills itself in from the visit."] },
    };
    render(<HygNoteTemplates />);
    await screen.findByTestId("note-template-restore-2");
    dump("hyg-te2-05-unusable");
  });
});
