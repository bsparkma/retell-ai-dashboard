/**
 * TE-1 — hygiene note templates as data, on screen.
 *
 *   1. The visit form reads the office's EFFECTIVE template: a saved one's
 *      controls and labels, no "(draft)" on a type the office has made its own,
 *      and a named warning when the stored template is unusable. No templates
 *      (absent, or a failed read) shows exactly the shipped form.
 *   2. The Users page's "Can edit hygiene note templates" checkbox: an admin is
 *      on and locked, a disabled account cannot be turned on, a change sends
 *      `{ granted }` only and shows the server's answer, and a refusal is shown
 *      inline by name.
 *   3. The tray names the new stale reason.
 *
 * NO NETWORK, NO PHI. Synthetic staff only ("Avery Example").
 */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { emptySlip, StagedWriteSchema, type HygSlip } from "@shared/hyg/contract";
import { NOTE_TEMPLATES, controlsFor, type NoteLine, type VisitType } from "@shared/hyg/noteTemplates";
import type { EffectiveNoteTemplate, TemplateEditResponse } from "@shared/hyg/noteTemplateData";
import { VisitNoteFields } from "@/features/hyg/visit/VisitNoteFields";
import type { NoteTemplateMap } from "@/features/hyg/api";
import { TenantUserEditor, type UserDoor } from "@/components/users/TenantUserEditor";
import { ApiError } from "@/lib/api";

(globalThis as Record<string, unknown>).React = React;

vi.mock("sonner", () => ({ toast: { error: () => {}, success: () => {} } }));

afterEach(cleanup);

const DOCTORS = ["Drew Example"];
const VT: VisitType = "adult_prophy_recall";

function slipFor(visitType: VisitType): HygSlip {
  return { ...emptySlip(), visitType, visitTypeSource: "manual" };
}

/** The shipped recall template with mallampati dropped and plaque relabelled. */
function customLines(): NoteLine[] {
  return NOTE_TEMPLATES[VT].lines
    .filter((l) => !(l.t === "control" && l.id === "mallampati"))
    .map((l) => (l.t === "control" && l.id === "plaque" ? { ...l, label: "Plaque level" } : l));
}

function office(visitType: VisitType, lines: NoteLine[], version = 1): EffectiveNoteTemplate {
  return { ok: true, visitType, source: "office", version, isDraft: false, lines };
}

function fields(slip: HygSlip, templates?: NoteTemplateMap | null) {
  return render(
    <VisitNoteFields slip={slip} doctorOptions={DOCTORS} suggestion={null} onChange={() => {}} templates={templates} />,
  );
}

describe("the visit form reads the office's effective template", () => {
  it("no templates (absent or null) renders exactly the shipped form", () => {
    const { container: shipped } = fields(slipFor(VT));
    const shippedHtml = shipped.innerHTML;
    cleanup();
    const { container: nulled } = fields(slipFor(VT), null);
    expect(nulled.innerHTML).toBe(shippedHtml);
    cleanup();
    // A map holding only the shipped answer changes nothing either.
    const { container: mapped } = fields(slipFor(VT), {
      [VT]: { ok: true, visitType: VT, source: "shipped", version: null, isDraft: false, lines: NOTE_TEMPLATES[VT].lines },
    });
    expect(mapped.innerHTML).toBe(shippedHtml);
  });

  it("a saved template's controls and labels are the form's", () => {
    fields(slipFor(VT), { [VT]: office(VT, customLines()) });
    const text = screen.getByTestId("hyg-note-fields").textContent ?? "";
    expect(text).toContain("Plaque level");
    expect(text).not.toMatch(/Mallampati/i);
    expect(controlsFor(VT, customLines())).not.toContain("mallampati");
    expect(screen.queryByTestId("hyg-note-template-unusable")).toBeNull();
  });

  it("a draft type the office has saved its own template for loses '(draft)'; others keep it", () => {
    fields(slipFor("srp"), { srp: office("srp", NOTE_TEMPLATES.srp.lines) });
    expect(screen.getByTestId("hyg-note-type-srp").textContent).toBe("SRP");
    expect(screen.getByTestId("hyg-note-type-sealant").textContent).toMatch(/\(draft\)$/);
  });

  it("an unusable stored template is named, and the form falls back to shipped fields for display only", () => {
    fields(slipFor(VT), { [VT]: { ok: false, visitType: VT, version: 3, code: "NOTE_TEMPLATE_INVALID", reasons: ["x"] } });
    const alert = screen.getByTestId("hyg-note-template-unusable");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toMatch(/can.t be staged/);
    expect(screen.getByTestId("hyg-note-fields").textContent).toMatch(/Mallampati/i);
  });

});

// ─────────────────────────────────────────────────────────────────────────────
// The Users page checkbox
// ─────────────────────────────────────────────────────────────────────────────

type Person = { email: string; role: "admin" | "hygiene" | "office"; status: "active" | "disabled"; granted: boolean };

function makeDoor(people: Person[], opts: { refuse?: { code: string; message: string } } = {}) {
  const saves: Array<{ email: string; input: unknown }> = [];
  const view = (p: Person): TemplateEditResponse => ({
    success: true,
    templateEdit: {
      email: p.email,
      granted: p.granted,
      viaRole: p.role === "admin",
      disabled: p.status === "disabled",
      effective: p.status !== "disabled" && (p.role === "admin" || p.granted),
    },
  });
  const door: UserDoor = {
    list: async () => ({
      users: people.map((p) => ({ email: p.email, role: p.role, status: p.status, lastLoginAt: null, homeOffice: null })),
      roles: ["admin", "office", "tc", "hygiene"],
      offices: [{ officeId: "roland", officeName: "Roland" }],
      actor: "boss.example@carein.ai",
    }),
    create: async () => {
      throw new Error("not used");
    },
    update: async () => {
      throw new Error("not used");
    },
    getSignature: async () => ({ success: true, office: "roland", signature: null, usingBuiltInList: false }),
    saveSignature: async () => {
      throw new Error("not used");
    },
    getTemplateEdit: async (email) => view(people.find((p) => p.email === email)!),
    saveTemplateEdit: async (email, input) => {
      saves.push({ email, input });
      if (opts.refuse) throw new ApiError(opts.refuse.message, 409, opts.refuse.code);
      const p = people.find((x) => x.email === email)!;
      p.granted = input.granted;
      return view(p);
    },
  };
  return { door, saves };
}

async function openPanel(email: string) {
  fireEvent.click(await screen.findByTestId(`template-edit-toggle-${email}`));
  return screen.findByTestId(`template-edit-checkbox-${email}`) as Promise<HTMLInputElement>;
}

describe("Can edit hygiene note templates", () => {
  it("a hygienist: off, then ticked sends { granted: true } only and shows the server's answer", async () => {
    const { door, saves } = makeDoor([{ email: "avery.example@carein.ai", role: "hygiene", status: "active", granted: false }]);
    render(<TenantUserEditor door={door} />);
    const box = await openPanel("avery.example@carein.ai");
    expect(box.checked).toBe(false);
    expect(box.disabled).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(saves).toEqual([{ email: "avery.example@carein.ai", input: { granted: true } }]));
    await waitFor(() => expect((screen.getByTestId("template-edit-checkbox-avery.example@carein.ai") as HTMLInputElement).checked).toBe(true));
  });

  it("an admin is shown on and locked", async () => {
    const { door } = makeDoor([{ email: "admin.example@carein.ai", role: "admin", status: "active", granted: false }]);
    render(<TenantUserEditor door={door} />);
    const box = await openPanel("admin.example@carein.ai");
    expect(box.checked).toBe(true);
    expect(box.disabled).toBe(true);
    expect(screen.getByTestId("template-edit-hint-admin.example@carein.ai").textContent).toMatch(/admins can always/i);
  });

  it("a disabled account cannot be turned on; its grant reads as ignored", async () => {
    const { door } = makeDoor([{ email: "off.example@carein.ai", role: "hygiene", status: "disabled", granted: false }]);
    render(<TenantUserEditor door={door} />);
    const box = await openPanel("off.example@carein.ai");
    expect(box.checked).toBe(false);
    expect(box.disabled).toBe(true);
    expect(screen.getByTestId("template-edit-hint-off.example@carein.ai").textContent).toMatch(/ignored/);
  });

  it("a refusal is shown inline by name and the box stays as the server last said", async () => {
    const { door } = makeDoor([{ email: "avery.example@carein.ai", role: "hygiene", status: "active", granted: false }], {
      refuse: { code: "USER_DISABLED", message: "This account is disabled." },
    });
    render(<TenantUserEditor door={door} />);
    const box = await openPanel("avery.example@carein.ai");
    fireEvent.click(box);
    const note = await screen.findByTestId("template-edit-refusal-avery.example@carein.ai");
    expect(note.getAttribute("data-code")).toBe("USER_DISABLED");
    expect(note.textContent).toMatch(/Account disabled\. This account is disabled\./);
    expect((screen.getByTestId("template-edit-checkbox-avery.example@carein.ai") as HTMLInputElement).checked).toBe(false);
  });

  it("a door without the grant functions shows no toggle", async () => {
    const { door } = makeDoor([{ email: "avery.example@carein.ai", role: "hygiene", status: "active", granted: false }]);
    const { getTemplateEdit: _g, saveTemplateEdit: _s, ...bare } = door;
    render(<TenantUserEditor door={bare} />);
    await screen.findByTestId("user-row-avery.example@carein.ai");
    expect(screen.queryByTestId("template-edit-toggle-avery.example@carein.ai")).toBeNull();
  });
});

describe("the staged-write contract", () => {
  it("accepts the note_template stale reason", () => {
    const parsed = StagedWriteSchema.shape.staleReason.safeParse("note_template");
    expect(parsed.success).toBe(true);
  });
});
