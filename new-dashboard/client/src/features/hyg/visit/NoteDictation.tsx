/**
 * VD-1 — dictation into the visit's "Additional notes" box.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHERE THINGS GO
 * ═════════════════════════════════════════════════════════════════════════════
 *   - Audio: microphone → Azure Speech, directly from this browser, through the
 *     ONE shared session (lib/speech/speechSession.ts) with a token from the
 *     SAME route and the SAME daily budget the perio sheet uses
 *     (POST /api/hyg/voice/token). Never to CareIN, never to disk.
 *   - Text: Azure → this component's memory → the box's `insert` → the box's
 *     existing `onChange` → the slip → the page's existing autosave. That is
 *     the only way a dictated word reaches CareIN, and it is the way a typed
 *     word goes. No transcript route, no upload, no browser storage, and the
 *     words are never logged.
 *   - Only FINAL results go in, as Azure's display text. The words she is
 *     still saying show in a "hearing…" line and are gone when the final lands.
 *   - VD-1b: "new paragraph" comes back as a final whose display text is only
 *     line breaks. That is speech, not a NoMatch: it goes in (the box keeps
 *     breaks) and resets the silence clock. Spoken words are never mapped to
 *     symbols here; only what Azure already returns is kept.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ONE TOKEN, REUSED (each mint reserves 10 budget minutes)
 * ═════════════════════════════════════════════════════════════════════════════
 * The minted token lives in a ref in THIS component and nowhere else. Every
 * start within 9.5 minutes of its mint reuses it, so tapping the microphone on
 * and off through a visit costs one reservation, not one per tap. Its age is
 * counted from when the request was SENT (a slight over-count, the safe side).
 * Past 9.5 minutes the next start mints a new one; a session still running at
 * 9.5 minutes stops itself, as the perio sheet does.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * IT STOPS ITSELF, AND SAYS WHY
 * ═════════════════════════════════════════════════════════════════════════════
 * 60 seconds with no final result; the page hidden, left or unloaded; the box
 * locking (note staged or sent); unmount; 9.5 minutes after the mint; a final
 * that would pass the cap (nothing of it goes in); any recognition error. The
 * pattern — a generation counter that kills a late session, timers cleared on
 * every stop — is PerioVoiceEntry's.
 *
 * Typing always works: nothing here disables the box.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

import { ADDITIONAL_NOTES_MAX, type OfficeId } from "@shared/hyg/contract";
import { HygApiError, mintHygVoiceToken } from "@/features/hyg/api";
import type { SpeechSession } from "@/lib/speech/speechSession";
import { cn } from "@/lib/utils";
import { AdditionalNotesField, type AdditionalNotesHandle } from "./AdditionalNotesField";
import { DICTATION_PHRASES } from "./dictationPhrases";

/** Reuse the token, and stop a running session, this long after its mint (the token lives 10). */
export const DICTATION_TOKEN_REUSE_MS = 9.5 * 60 * 1000;
/** Stop after this long with no final result. */
export const DICTATION_SILENCE_MS = 60 * 1000;

const MAX_LABEL = ADDITIONAL_NOTES_MAX.toLocaleString("en-US");

/** VD-1b: the one line under the box whenever voice is on for this server. */
export const DICTATION_HELP = "Pause and CareIN adds the punctuation. Say 'new paragraph' to start a new one.";

export const DICTATION_STOP = Object.freeze({
  silence: "Dictation stopped: nothing was heard for a minute. Tap the microphone to carry on.",
  hidden: "Dictation stopped: the page was hidden.",
  locked: "Dictation stopped: the note is staged or sent, so this box is locked.",
  token: "Dictation stopped: its 10-minute voice token is about to run out. Tap the microphone to carry on.",
  cap: `Dictation stopped: that would take the note past ${MAX_LABEL} characters, so none of it was added.`,
});

/**
 * The same refusals the perio sheet reports — budget used up, speech not
 * configured, voice not switched on, microphone refused — worded for a box she
 * can always keep typing in.
 */
export function describeDictationError(err: unknown): string {
  if (err instanceof HygApiError) {
    if (err.status === 404) return "Dictation is not switched on for this server. Typing still works.";
    if (err.code === "HYG_VOICE_BUDGET_EXHAUSTED") {
      const used = err.details.usedMinutes;
      const cap = err.details.capMinutes;
      const counts = typeof used === "number" && typeof cap === "number" ? ` (${used} of ${cap} minutes reserved)` : "";
      return (
        `Today's voice budget is used up${counts}. It resets at midnight Central. ` +
        "Typing still works; nothing already in the note is affected."
      );
    }
    if (err.code === "HYG_VOICE_SPEECH_UNCONFIGURED") {
      return "Azure Speech is not configured on this server, so dictation cannot start. Typing still works.";
    }
    return `${err.message} Typing still works.`;
  }
  if (err instanceof Error && /permission|notallowed/i.test(err.name + err.message)) {
    return "The browser did not allow the microphone. Allow it for this site, then tap the microphone again. Typing still works.";
  }
  return err instanceof Error
    ? `Dictation could not start: ${err.message} Typing still works.`
    : "Dictation could not start. Typing still works.";
}

interface HeldToken {
  token: string;
  region: string;
  /** Date.now() when the mint request was SENT. */
  mintedAt: number;
}

export interface DictatedAdditionalNotesProps {
  office: OfficeId;
  value: string;
  onChange: (next: string) => void;
  disabled: boolean;
  /** /auth/me's hygVoice. False ⇒ the plain box, with no voice UI at all. */
  voice: boolean;
}

/** The Additional notes box, with a microphone when voice is on for this server. */
export function DictatedAdditionalNotes({ office, value, onChange, disabled, voice }: DictatedAdditionalNotesProps) {
  if (!voice) return <AdditionalNotesField value={value} onChange={onChange} disabled={disabled} />;
  return <NotesWithDictation office={office} value={value} onChange={onChange} disabled={disabled} />;
}

function NotesWithDictation({
  office,
  value,
  onChange,
  disabled,
}: Omit<DictatedAdditionalNotesProps, "voice">) {
  const [listening, setListening] = useState(false);
  const [starting, setStarting] = useState(false);
  const [partial, setPartial] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const fieldRef = useRef<AdditionalNotesHandle>(null);
  const sessionRef = useRef<SpeechSession | null>(null);
  /** The one place the token is kept. Memory only; gone on unmount. */
  const tokenRef = useRef<HeldToken | null>(null);
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tokenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Bumped by every stop, so a start still in flight closes its late session. */
  const generationRef = useRef(0);
  const startingRef = useRef(false);
  /** A mint still out: a second start waits for it rather than reserving again. */
  const mintInFlight = useRef<Promise<HeldToken> | null>(null);
  /** The last session's close: a new microphone never opens before the old one is shut. */
  const closing = useRef<Promise<void> | null>(null);

  const clearTimers = () => {
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    if (tokenTimer.current) clearTimeout(tokenTimer.current);
    silenceTimer.current = null;
    tokenTimer.current = null;
  };

  const stop = useCallback(async (reason?: string) => {
    generationRef.current += 1;
    clearTimers();
    const session = sessionRef.current;
    sessionRef.current = null;
    startingRef.current = false;
    setListening(false);
    setStarting(false);
    setPartial("");
    setNotice(reason ?? null);
    if (session) {
      const closed = session.stop();
      closing.current = closed;
      await closed;
      if (closing.current === closed) closing.current = null;
    }
  }, []);

  const armSilence = useCallback(() => {
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    silenceTimer.current = setTimeout(() => void stop(DICTATION_STOP.silence), DICTATION_SILENCE_MS);
  }, [stop]);

  const onFinal = useCallback(
    (text: string) => {
      setPartial("");
      // VD-1b: a final with no visible characters but a line break is "new
      // paragraph" — speech, and it goes in. Empty or only spaces/tabs is a
      // NoMatch: not a final result, so the silence clock runs on.
      if (text.trim() === "" && !/[\r\n]/.test(text)) return;
      armSilence();
      const outcome = fieldRef.current?.insert(text) ?? "locked";
      if (outcome === "over_cap") void stop(DICTATION_STOP.cap);
      // "locked": the lock effect below stops the session; the words are dropped.
    },
    [armSilence, stop],
  );

  const start = useCallback(async () => {
    if (sessionRef.current || startingRef.current || disabled) return;
    startingRef.current = true;
    setStarting(true);
    setNotice(null);
    const generation = generationRef.current;
    const live = () => generation === generationRef.current;
    try {
      let held = tokenRef.current;
      if (held === null || Date.now() - held.mintedAt >= DICTATION_TOKEN_REUSE_MS) {
        // One mint at a time. A mint that outlives the start that asked for it
        // is still kept: the token is paid for, so the next start reuses it.
        if (mintInFlight.current === null) {
          const requestedAt = Date.now();
          const minting = mintHygVoiceToken(office).then(({ token, region }): HeldToken => {
            const minted = { token, region, mintedAt: requestedAt };
            tokenRef.current = minted;
            return minted;
          });
          mintInFlight.current = minting;
          void minting.then(
            () => {
              if (mintInFlight.current === minting) mintInFlight.current = null;
            },
            () => {
              if (mintInFlight.current === minting) mintInFlight.current = null;
            },
          );
        }
        held = await mintInFlight.current;
      }
      if (!live()) return;
      if (closing.current) await closing.current;
      if (!live()) return;
      // Loaded on demand: the Speech SDK stays out of the bundle until she taps.
      const { startSpeechSession } = await import("@/lib/speech/speechSession");
      if (!live()) return;
      const session = await startSpeechSession(
        held.token,
        held.region,
        DICTATION_PHRASES,
        {
          onPartial: (r) => {
            if (live()) setPartial(r.text);
          },
          onFinal: (r) => {
            if (live()) onFinal(r.text);
          },
          onError: (message) => {
            if (live()) void stop(`Dictation stopped: ${message} Typing still works.`);
          },
        },
        { dictation: true },
      );
      if (!live()) {
        // A late session is closed like any other, and a next start waits for it.
        const closed = session.stop();
        closing.current = closed;
        await closed;
        if (closing.current === closed) closing.current = null;
        return;
      }
      sessionRef.current = session;
      setListening(true);
      armSilence();
      tokenTimer.current = setTimeout(
        () => void stop(DICTATION_STOP.token),
        Math.max(0, DICTATION_TOKEN_REUSE_MS - (Date.now() - held.mintedAt)),
      );
    } catch (err) {
      if (live()) setNotice(describeDictationError(err));
    } finally {
      if (live()) {
        startingRef.current = false;
        setStarting(false);
      }
    }
  }, [disabled, office, onFinal, armSilence, stop]);

  // Hidden, left, unloaded or unmounted: the microphone closes.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && (sessionRef.current || startingRef.current)) {
        void stop(DICTATION_STOP.hidden);
      }
    };
    const onPageHide = () => void stop();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      void stop();
    };
  }, [stop]);

  // The box locking (note staged or sent) closes the microphone.
  useEffect(() => {
    if (disabled && (sessionRef.current || startingRef.current)) void stop(DICTATION_STOP.locked);
  }, [disabled, starting, stop]);

  const toggle = () => {
    if (listening || starting) void stop();
    else void start();
  };

  return (
    <AdditionalNotesField ref={fieldRef} value={value} onChange={onChange} disabled={disabled} listening={listening}>
      <div className="space-y-1" data-testid="hyg-notes-dictation" data-listening={listening ? "true" : "false"}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            // Keep the caret where she left it: the tap must not take focus from the box.
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggle}
            disabled={!listening && !starting && disabled}
            aria-pressed={listening}
            data-testid="hyg-notes-dictation-toggle"
            className={cn(
              "flex min-h-11 items-center gap-1.5 rounded-lg border px-4 text-sm font-semibold transition-colors disabled:opacity-40",
              listening
                ? "border-red-700 bg-red-600 text-white hover:bg-red-700"
                : "border-border bg-background hover:bg-accent/50",
            )}
          >
            {listening ? (
              <>
                <Square size={14} /> Stop dictating
              </>
            ) : starting ? (
              "Starting…"
            ) : (
              <>
                <Mic size={16} /> Dictate
              </>
            )}
          </button>
          {listening ? (
            <span
              role="status"
              className="rounded-md bg-red-600 px-2 py-1 text-sm font-black uppercase tracking-wider text-white"
              data-testid="hyg-notes-dictation-listening"
            >
              ● Listening
            </span>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground" data-testid="hyg-notes-dictation-help">
          {DICTATION_HELP}
        </p>
        {listening ? (
          <>
            <p className="text-sm font-medium text-red-700 dark:text-red-400" data-testid="hyg-notes-dictation-warning">
              The microphone hears everyone in the room while it is on.
            </p>
            <p className="min-h-5 text-sm italic text-muted-foreground" data-testid="hyg-notes-dictation-hearing">
              {partial ? `hearing… ${partial}` : "hearing…"}
            </p>
          </>
        ) : null}
        {notice !== null ? (
          <p className="text-sm text-muted-foreground" role="status" data-testid="hyg-notes-dictation-notice">
            {notice}
          </p>
        ) : null}
      </div>
    </AdditionalNotesField>
  );
}
