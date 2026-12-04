/**
 * The staged note's `note_fields` reason, as the visit page's tray says it.
 *
 * The SERVER decides a staged note is out of date because a slip answer it
 * prints changed after it was staged (backend/services/hyg/existingTxStale.js).
 * The tray only reads the flag and the reason — so the one thing this side can
 * get wrong is not knowing the word. These pin that it does:
 *
 *   - the contract accepts `note_fields`;
 *   - the tray says it on the note's card, offers "Stage again", and holds the
 *     Send with a sentence that says why;
 *   - EVERY reason the contract knows renders a label in both places, so the
 *     next word added to the vocabulary cannot print as "undefined".
 *
 * NO NETWORK, NO PHI. Synthetic names; roland 12827 is the fixture.
 */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { StagedWriteSchema, type StagedWrite, type StaleReason } from "@shared/hyg/contract";

(globalThis as Record<string, unknown>).React = React;
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver ??= ResizeObserverStub;

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import { StagedWritesTray } from "@/features/hyg/visit/StagedWritesTray";

afterEach(() => cleanup());

function stagedWrite(kind: StagedWrite["kind"], over: Partial<StagedWrite> = {}): StagedWrite {
  return {
    id: `staged-${kind}`,
    kind,
    state: "Staged",
    title: kind === "note" ? "Visit note" : kind === "router" ? "Routing slip" : "Hygiene handoff",
    summary: "An unsigned Adult Prophy Recall note for 2026-09-08",
    preview: ["S:  Patient presents for recall appointment.  Chief complaint: First synthetic concern"],
    previewFingerprint: `fp-${kind}`,
    errorMessage: null,
    writtenRef: null,
    stagedBy: "hygienist@carein.ai",
    stagedAt: "2026-09-08T13:10:00.000Z",
    sentBy: null,
    sentAt: null,
    updatedAt: "2026-09-08T13:10:00.000Z",
    existingTxStale: false,
    ...over,
  };
}

function tray(props: Partial<React.ComponentProps<typeof StagedWritesTray>> = {}) {
  render(
    <StagedWritesTray
      staged={[]}
      handoffCategory="Other"
      patientName="Test 2, Stedi"
      itemCount={0}
      busy={false}
      sending={false}
      onStage={() => {}}
      onUnstage={() => {}}
      onSend={() => {}}
      onRetry={() => {}}
      refusal={null}
      perioHref="#"
      perio={null}
      onResumePerio={() => {}}
      {...props}
    />,
  );
}

/** Every reason the contract knows — read off the schema, not typed again here. */
const REASONS = StagedWriteSchema.shape.staleReason.unwrap().options as readonly StaleReason[];

describe("the staged-write contract", () => {
  it("accepts the note_fields stale reason, and still refuses a word it does not know", () => {
    expect(StagedWriteSchema.shape.staleReason.safeParse("note_fields").success).toBe(true);
    expect(REASONS).toContain("note_fields");
    expect(StagedWriteSchema.shape.staleReason.safeParse("note_answers").success).toBe(false);
    // A whole staged write carrying it parses, as a visit response delivers it.
    const parsed = StagedWriteSchema.safeParse(stagedWrite("note", { existingTxStale: true, staleReason: "note_fields" }));
    expect(parsed.success).toBe(true);
  });
});

describe("the tray, when a slip answer changed after the note was staged", () => {
  it("says the note is out of date and why, offers Stage again, and holds the Send", () => {
    const onStage = vi.fn();
    const onSend = vi.fn();
    tray({
      staged: [stagedWrite("note", { existingTxStale: true, staleReason: "note_fields" }), stagedWrite("router")],
      onStage,
      onSend,
    });

    const line = screen.getByTestId("hyg-stale-note");
    expect(line.textContent).toBe("Out of date — note answers changed. Stage againStage again");
    // The staged words stay visible, struck through and labelled.
    expect(screen.getByTestId("hyg-staged-preview-stale-note").textContent).toMatch(/Out of date — not what will be sent/);
    expect(screen.getByTestId("hyg-staged-preview-note").className).toMatch(/line-through/);
    // The Router beside it is not out of date.
    expect(screen.queryByTestId("hyg-stale-router")).toBeNull();

    // The Send waits for the re-stage, and says what to do in words.
    const sendAll = screen.getByTestId("hyg-send-all") as HTMLButtonElement;
    expect(sendAll.disabled).toBe(true);
    expect(screen.getByTestId("hyg-send-all-reason").textContent).toBe(
      "Stage the visit note again first — the note's answers changed after it was staged.",
    );
    fireEvent.click(sendAll);
    expect(onSend).not.toHaveBeenCalled();

    // One tap stages it again — the same door every other reason uses.
    fireEvent.click(screen.getByTestId("hyg-restage-note"));
    expect(onStage).toHaveBeenCalledTimes(1);
    expect(onStage).toHaveBeenCalledWith("note");
  });

  it("a Failed note that is also out of date says Retry first, and offers no Stage again", () => {
    tray({
      staged: [
        stagedWrite("note", {
          state: "Failed",
          errorMessage: "Open Dental refused it",
          existingTxStale: true,
          staleReason: "note_fields",
        }),
      ],
    });
    expect(screen.getByTestId("hyg-stale-note").textContent).toBe(
      "Out of date — note answers changed. Retry, then stage again",
    );
    expect(screen.queryByTestId("hyg-restage-note")).toBeNull();
  });

  it("current again after the re-stage: no line, and the Send is back", () => {
    tray({ staged: [stagedWrite("note", { existingTxStale: false })] });
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
    expect((screen.getByTestId("hyg-send-all") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("every stale reason the contract knows", () => {
  it.each(REASONS.map((reason) => [reason] as const))("%s renders a label on the card and in the Send's reason", (reason) => {
    // The handoff's own reason lives on the handoff's card; the rest on the note's.
    const kind: StagedWrite["kind"] = reason === "handoff" ? "tc-handoff" : "note";
    tray({ staged: [stagedWrite(kind, { existingTxStale: true, staleReason: reason })], itemCount: 1 });
    const card = screen.getByTestId(`hyg-stale-${kind}`).textContent ?? "";
    const send = screen.getByTestId("hyg-send-all-reason").textContent ?? "";
    expect(card).toMatch(/^Out of date — \S.* changed\. Stage again/);
    expect(send).toMatch(/again first — \S.* changed after it was staged\.$/);
    for (const text of [card, send]) expect(text).not.toMatch(/undefined/);
  });
});
