/**
 * Consult Builder autosave (CB-1).
 *
 * Every edit marks the document dirty and schedules ONE whole-document save
 * a moment later. Honest states only:
 *
 *   unsaved   nothing has been saved and nothing has been edited (version 0)
 *   pending   edited, the save has not started yet
 *   saving    a save is in flight
 *   saved     the server confirmed the save AND nothing was edited since
 *   failed    the save was refused or did not arrive — the banner says so
 *   conflict  someone saved this consult elsewhere (409): autosave stops
 *             until the page is reloaded, so neither copy is overwritten
 *
 * "saved" is never shown before the server answers. One save is in flight at
 * a time; edits made during it are saved next, on the version it returned.
 * Nothing is kept in browser storage.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { OfficeId, TcConsult, TcConsultDocument, TcConsultSaveRequest } from "@shared/tc/contract";
import { saveConsult, TcApiError, tcErrorMessage } from "../api";

export type ConsultSaveState =
  | { kind: "unsaved" }
  | { kind: "pending" }
  | { kind: "saving" }
  | { kind: "saved"; at: string | null }
  | { kind: "failed"; message: string }
  | { kind: "conflict" };

export type SaveConsultFn = (
  office: OfficeId,
  caseId: string,
  body: TcConsultSaveRequest,
) => Promise<TcConsult>;

export function documentOf(c: TcConsult): TcConsultDocument {
  return {
    sectionsOn: c.sectionsOn,
    findings: c.findings,
    galleryPicks: c.galleryPicks,
    financingChoices: c.financingChoices,
    showPayInFull: c.showPayInFull,
    nextStep: c.nextStep,
    presenterNotes: c.presenterNotes,
    caseType: c.caseType,
    personalNote: c.personalNote,
    blocks: c.blocks,
  };
}

export function useConsultAutosave({
  office,
  caseId,
  initial,
  delayMs = 800,
  save = saveConsult,
}: {
  office: OfficeId;
  caseId: string;
  initial: TcConsult;
  delayMs?: number;
  save?: SaveConsultFn;
}) {
  const [doc, setDoc] = useState<TcConsultDocument>(() => documentOf(initial));
  const [state, setState] = useState<ConsultSaveState>(() =>
    initial.version === 0 ? { kind: "unsaved" } : { kind: "saved", at: initial.updatedAt },
  );

  const docRef = useRef(doc);
  const versionRef = useRef(initial.version);
  // CB-P1: the version the server last confirmed, for the plan page's send
  // (it must name the version the coordinator previewed).
  const [savedVersion, setSavedVersion] = useState(initial.version);
  const editSeq = useRef(0);
  const savedSeq = useRef(0);
  const inFlight = useRef(false);
  const stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const argsRef = useRef({ office, caseId, save, delayMs });
  argsRef.current = { office, caseId, save, delayMs };

  const flush = useCallback(async (): Promise<void> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (stopped.current || inFlight.current || editSeq.current === savedSeq.current) return;
    inFlight.current = true;
    const seq = editSeq.current;
    const { office: o, caseId: id, save: fn } = argsRef.current;
    setState({ kind: "saving" });
    try {
      const saved = await fn(o, id, { ...docRef.current, baseVersion: versionRef.current });
      versionRef.current = saved.version;
      setSavedVersion(saved.version);
      savedSeq.current = seq;
      setState(editSeq.current === seq ? { kind: "saved", at: saved.updatedAt } : { kind: "pending" });
    } catch (err: unknown) {
      if (err instanceof TcApiError && err.code === "CONSULT_VERSION_CONFLICT") {
        stopped.current = true;
        setState({ kind: "conflict" });
      } else {
        setState({ kind: "failed", message: tcErrorMessage(err) });
      }
      inFlight.current = false;
      return;
    }
    inFlight.current = false;
    // Edits that arrived while the save was in flight go next.
    if (editSeq.current !== savedSeq.current && !stopped.current) {
      timer.current = setTimeout(() => void flush(), argsRef.current.delayMs);
    }
  }, []);

  /** Apply an edit. Marks the document dirty and schedules a save. */
  const update = useCallback(
    (fn: (d: TcConsultDocument) => TcConsultDocument) => {
      const next = fn(docRef.current);
      docRef.current = next;
      setDoc(next);
      if (stopped.current) return;
      editSeq.current += 1;
      if (!inFlight.current) setState({ kind: "pending" });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), argsRef.current.delayMs);
    },
    [flush],
  );

  /**
   * Fill a default WITHOUT marking the document dirty (e.g. the deck's
   * financing picks on a never-saved consult). It is saved with the first edit.
   */
  const seed = useCallback((fn: (d: TcConsultDocument) => TcConsultDocument) => {
    const next = fn(docRef.current);
    docRef.current = next;
    setDoc(next);
  }, []);

  /** Try the failed save again now. */
  const retry = useCallback(() => void flush(), [flush]);

  const dirty = state.kind === "pending" || state.kind === "saving" || state.kind === "failed";

  // Leaving with an unsaved edit: save what we can, and let the browser warn.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (editSeq.current !== savedSeq.current && !stopped.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) void flush();
    },
    [flush],
  );

  return { doc, state, update, seed, retry, dirty, savedVersion };
}
