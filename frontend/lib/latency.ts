import type { StageTimings } from './types';

/**
 * Client-side latency log for voice turns. Speech-to-text and text-to-speech
 * run in the browser, so their cost can only be measured here.
 *
 * After a few spoken turns, run `novaLatency()` in the browser console for a
 * p50 / p90 table per stage, or `copy(novaLatency.samples)` for the raw data.
 */
export interface VoiceTurnLatency {
  at: string;
  /** Last recognized speech -> final transcript (silence timer + recognizer finalization). */
  sttMs?: number;
  /** POST /api/agent/chat round trip as seen by the browser. */
  roundTripMs: number;
  /** Server-side stages, from the API response. */
  server?: StageTimings;
  /** Reply received -> first audio from speech synthesis. */
  ttsStartMs?: number;
}

const samples: VoiceTurnLatency[] = [];

function pct(v: number[], q: number) {
  if (!v.length) return undefined;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))];
}

function summarize() {
  const rows: Record<string, (x: VoiceTurnLatency) => number | undefined> = {
    'STT (end of speech -> text)': (x) => x.sttMs,
    'Network + server (round trip)': (x) => x.roundTripMs,
    '  server: analyze LLM': (x) => x.server?.analyzeMs,
    '  server: agent loop LLM': (x) => x.server?.agentLlmMs,
    '  server: retrieval': (x) => x.server?.retrievalMs,
    '  server: other tools': (x) => x.server?.toolsMs,
    '  server: verify LLM': (x) => x.server?.verifyMs,
    'TTS (reply -> first audio)': (x) => x.ttsStartMs,
    'Perceived (end of speech -> first audio)': (x) =>
      x.sttMs !== undefined && x.ttsStartMs !== undefined ? x.sttMs + x.roundTripMs + x.ttsStartMs : undefined,
  };
  const table: Record<string, { n: number; p50_ms?: number; p90_ms?: number }> = {};
  for (const [name, get] of Object.entries(rows)) {
    const v = samples.map(get).filter((n): n is number => typeof n === 'number');
    table[name] = { n: v.length, p50_ms: pct(v, 0.5), p90_ms: pct(v, 0.9) };
  }
  return table;
}

export function recordVoiceTurn(sample: VoiceTurnLatency) {
  samples.push(sample);
  if (typeof window !== 'undefined') {
    const w = window as any;
    if (!w.novaLatency) {
      const fn = () => {
        const t = summarize();
        console.table(t);
        return t;
      };
      fn.samples = samples;
      w.novaLatency = fn;
    }
  }
}
