/**
 * The `slip_answers` and `treatment_items` reasons, as the visit page's tray
 * says them.
 *
 * The SERVER decides a staged unit is out of date because an answer it prints,
 * or the treatment identified today, changed after it was staged
 * (backend/services/hyg/existingTxStale.js). The tray only reads the flag and
 * the reason — so the one thing this side can get wrong is not knowing the
 * word. These pin that it does:
 *
 *   - the contract accepts both;
 *   - the tray says each on the unit's card, offers "Stage again", and holds
 *     the Send with a sentence that says why — and the two read differently
 *     from each other and from the existing-treatment reason;
 *   - EVERY reason the contract knows renders a label in both places, so the
 *     next word added to the vocabulary cannot print as "undefined".
 *
 * NO NETWORK, NO PHI. Synthetic names; roland 12827 is the fixture.
 */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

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
  it("accepts slip_answers and treatment_items, and still refuses a word it does not know", () => {
    for (const reason of ["slip_answers", "treatment_items"] as const) {
      expect(StagedWriteSchema.shape.staleReason.safeParse(reason).success).toBe(true);
      expect(REASONS).toContain(reason);
      // A whole staged write carrying it parses, as a visit response delivers it.
      expect(StagedWriteSchema.safeParse(stagedWrite("note", { existingTxStale: true, staleReason: reason })).success).toBe(true);
    }
    // The name this reason had before it shipped is not a word any more.
    expect(StagedWriteSchema.shape.staleReason.safeParse("note_fields").success).toBe(false);
    // The order is the server's order of checks: the four older reasons, then these two.
    expect(REASONS.slice(-2)).toEqual(["slip_answers", "treatment_items"]);
  });
});

describe("the tray, when an answer the note prints changed after it was staged", () => {
  it("says the note is out of date and why, offers Stage again, and holds the Send", () => {
    const onStage = vi.fn();
    const onSend = vi.fn();
    tray({
      staged: [stagedWrite("note", { existingTxStale: true, staleReason: "slip_answers" }), stagedWrite("router")],
      onStage,
      onSend,
    });

    const line = screen.getByTestId("hyg-stale-note");
    expect(line.textContent).toBe("Out of date — an answer it prints changed. Stage againStage again");
    // The staged words stay visible, struck through and labelled.
    expect(screen.getByTestId("hyg-staged-preview-stale-note").textContent).toMatch(/Out of date — not what will be sent/);
    expect(screen.getByTestId("hyg-staged-preview-note").className).toMatch(/line-through/);
    // The Router beside it is not out of date.
    expect(screen.queryByTestId("hyg-stale-router")).toBeNull();

    // The Send waits for the re-stage, and says what to do in words.
    const sendAll = screen.getByTestId("hyg-send-all") as HTMLButtonElement;
    expect(sendAll.disabled).toBe(true);
    expect(screen.getByTestId("hyg-send-all-reason").textContent).toBe(
      "Stage the visit note again first — an answer it prints changed after it was staged.",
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
          staleReason: "slip_answers",
        }),
      ],
    });
    expect(screen.getByTestId("hyg-stale-note").textContent).toBe(
      "Out of date — an answer it prints changed. Retry, then stage again",
    );
    expect(screen.queryByTestId("hyg-restage-note")).toBeNull();
  });

  it("current again after the re-stage: no line, and the Send is back", () => {
    tray({ staged: [stagedWrite("note", { existingTxStale: false })] });
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
    expect((screen.getByTestId("hyg-send-all") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("the tray, when the treatment identified today changed after staging", () => {
  it("says so in its own words — not the existing-treatment words, and not the answer words", () => {
    const onStage = vi.fn();
    tray({
      staged: [stagedWrite("note", { existingTxStale: true, staleReason: "treatment_items" })],
      itemCount: 2,
      onStage,
    });
    expect(screen.getByTestId("hyg-stale-note").textContent).toBe(
      "Out of date — treatment identified today changed. Stage againStage again",
    );
    expect((screen.getByTestId("hyg-send-all") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("hyg-send-all-reason").textContent).toBe(
      "Stage the visit note again first — the treatment identified today changed after it was staged.",
    );
    fireEvent.click(screen.getByTestId("hyg-restage-note"));
    expect(onStage).toHaveBeenCalledWith("note");
  });

  it("reads correctly on the ROUTING SLIP's card too, and names both units when both are out of date", () => {
    tray({
      staged: [
        stagedWrite("note", { existingTxStale: true, staleReason: "treatment_items" }),
        stagedWrite("router", { existingTxStale: true, staleReason: "treatment_items" }),
      ],
      itemCount: 2,
    });
    expect(screen.getByTestId("hyg-stale-router").textContent).toBe(
      "Out of date — treatment identified today changed. Stage againStage again",
    );
    expect(screen.getByTestId("hyg-stale-note").textContent).toMatch(/treatment identified today changed/);
    expect(screen.getByTestId("hyg-restage-router")).toBeTruthy();
    // One sentence for both units, the reason said once.
    expect(screen.getByTestId("hyg-send-all-reason").textContent).toBe(
      "Stage the visit note and routing slip again first — the treatment identified today changed after it was staged.",
    );
    cleanup();

    // A different reason on each: both are said.
    tray({
      staged: [
        stagedWrite("note", { existingTxStale: true, staleReason: "treatment_items" }),
        stagedWrite("router", { existingTxStale: true, staleReason: "slip_answers" }),
      ],
    });
    expect(screen.getByTestId("hyg-stale-router").textContent).toBe(
      "Out of date — an answer it prints changed. Stage againStage again",
    );
    const reason = screen.getByTestId("hyg-send-all-reason").textContent ?? "";
    expect(reason).toMatch(/an answer it prints changed/);
    expect(reason).toMatch(/the treatment identified today changed/);
  });

  it("the three reasons a hygienist could confuse read differently on the card and in the Send's reason", () => {
    const seen = new Set<string>();
    for (const reason of ["existing_tx", "slip_answers", "treatment_items"] as const) {
      tray({ staged: [stagedWrite("note", { existingTxStale: true, staleReason: reason })] });
      const card = screen.getByTestId("hyg-stale-note").textContent ?? "";
      const send = screen.getByTestId("hyg-send-all-reason").textContent ?? "";
      expect(seen.has(card)).toBe(false);
      expect(seen.has(send)).toBe(false);
      seen.add(card);
      seen.add(send);
      cleanup();
    }
    expect(seen.size).toBe(6);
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

describe("Send, pressed: the page is asked to store first (onBeforeSend)", () => {
  const flush = async () => {
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        await Promise.resolve();
      });
    }
  };

  it("`true` opens the confirm in the same tick; no prop at all does the same", () => {
    tray({ staged: [stagedWrite("note")], onBeforeSend: () => true });
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    expect(screen.getByTestId("hyg-confirm-send")).toBeTruthy();
    cleanup();
    tray({ staged: [stagedWrite("note")] });
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    expect(screen.getByTestId("hyg-confirm-send")).toBeTruthy();
  });

  it("`false` never opens it", async () => {
    const onSend = vi.fn();
    tray({ staged: [stagedWrite("note")], onBeforeSend: () => false, onSend });
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await flush();
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("a promise of `true` opens it once the page has answered; of `false`, never", async () => {
    tray({ staged: [stagedWrite("note")], onBeforeSend: () => Promise.resolve(true) });
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
    await flush();
    expect(screen.getByTestId("hyg-confirm-send")).toBeTruthy();
    cleanup();

    tray({ staged: [stagedWrite("note")], onBeforeSend: () => Promise.resolve(false) });
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await flush();
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
  });

  it("F3: a REJECTED promise is a refusal — no confirm, nothing sent, nothing left stuck, no unhandled rejection", async () => {
    const onSend = vi.fn();
    let attempts = 0;
    const onBeforeSend = () => {
      attempts += 1;
      // The first press is rejected; the second is fine.
      return attempts === 1 ? Promise.reject(new Error("the store blew up")) : Promise.resolve(true);
    };
    tray({ staged: [stagedWrite("note")], onBeforeSend, onSend });
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await flush();
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
    // Nothing is stuck: the button still answers, and the next press goes through.
    const sendAll = screen.getByTestId("hyg-send-all") as HTMLButtonElement;
    expect(sendAll.disabled).toBe(false);
    fireEvent.click(sendAll);
    await flush();
    expect(screen.getByTestId("hyg-confirm-send")).toBeTruthy();
  });
});

