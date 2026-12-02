/**
 * VD-1: THE SHARED SPEECH SESSION'S DICTATION OPTION IS ADDITIVE.
 *
 * The Speech SDK is mocked at its module boundary, so this drives the REAL
 * lib/speech/speechSession.ts and records every call made on the SpeechConfig.
 *
 *   - Without the option (the perio sheet, the voice lab) the configuration is
 *     EXACTLY what it was before VD-1: the same properties, the same calls, and
 *     enableDictation is never touched.
 *   - With `{ dictation: true }` (the notes box) the ONLY difference is one call
 *     to enableDictation.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  /** Every property set and method called on the SpeechConfig, in order. */
  configLog: [] as string[],
  phrases: [] as string[][],
  fromAuthorizationToken: [] as Array<[string, string]>,
}));

vi.mock("microsoft-cognitiveservices-speech-sdk", () => {
  const OutputFormat = { Simple: 0, Detailed: 1 } as const;
  const ResultReason = { NoMatch: 0, RecognizingSpeech: 2, RecognizedSpeech: 3 } as const;
  class SpeechRecognizer {
    recognizing?: unknown;
    recognized?: unknown;
    canceled?: unknown;
    startContinuousRecognitionAsync(ok: () => void) {
      ok();
    }
    stopContinuousRecognitionAsync(ok: () => void) {
      ok();
    }
    close() {}
  }
  return {
    OutputFormat,
    ResultReason,
    PropertyId: { SpeechServiceResponse_RecognitionLatencyMs: 9999 },
    Recognizer: { enableTelemetry: vi.fn() },
    SpeechConfig: {
      fromAuthorizationToken: vi.fn((token: string, region: string) => {
        sdk.fromAuthorizationToken.push([token, region]);
        // A proxy so ANY property write or method call is seen — a new setting
        // slipped in without the option would show up in the log.
        const target: Record<string, unknown> = {};
        return new Proxy(target, {
          set(t, key, value) {
            sdk.configLog.push(`set ${String(key)}=${JSON.stringify(value)}`);
            t[key as string] = value;
            return true;
          },
          get(t, key) {
            if (key in t) return t[key as string];
            if (typeof key !== "string") return undefined;
            return (...args: unknown[]) => {
              sdk.configLog.push(`call ${key}(${args.map((a) => JSON.stringify(a)).join(",")})`);
            };
          },
        });
      }),
    },
    AudioConfig: { fromDefaultMicrophoneInput: vi.fn(() => ({ close: vi.fn() })) },
    PhraseListGrammar: {
      fromRecognizer: vi.fn(() => ({ addPhrases: (p: string[]) => sdk.phrases.push(p) })),
    },
    SpeechRecognizer,
  };
});

import { startSpeechSession } from "@/lib/speech/speechSession";

const handlers = { onPartial: () => {}, onFinal: () => {}, onError: () => {} };

/** The configuration every caller had before VD-1 — the perio sheet and the lab still get exactly this. */
const TODAY = ['set speechRecognitionLanguage="en-US"', "set outputFormat=1"];

beforeEach(() => {
  sdk.configLog = [];
  sdk.phrases = [];
  sdk.fromAuthorizationToken = [];
});

describe("VD-1: the dictation option is additive", () => {
  it("no option (the perio sheet's call): exactly today's configuration, and no dictation", async () => {
    await startSpeechSession("tok", "southcentralus", ["next tooth"], handlers);
    expect(sdk.configLog).toEqual(TODAY);
    expect(sdk.fromAuthorizationToken).toEqual([["tok", "southcentralus"]]);
    expect(sdk.phrases).toEqual([["next tooth"]]);
  });

  it("an empty options object and dictation:false are the same as no option", async () => {
    await startSpeechSession("tok", "southcentralus", [], handlers, {});
    expect(sdk.configLog).toEqual(TODAY);
    sdk.configLog = [];
    await startSpeechSession("tok", "southcentralus", [], handlers, { dictation: false });
    expect(sdk.configLog).toEqual(TODAY);
  });

  it("dictation:true adds ONE enableDictation call and nothing else", async () => {
    await startSpeechSession("tok", "southcentralus", ["prophy"], handlers, { dictation: true });
    expect(sdk.configLog).toEqual([...TODAY, "call enableDictation()"]);
    expect(sdk.phrases).toEqual([["prophy"]]);
  });
});
