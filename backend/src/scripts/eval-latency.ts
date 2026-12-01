/**
 * Latency benchmark against the REAL LLM: runs a fixed mix of turns several
 * times and reports p50 / p90 for the whole server turn and for each stage
 * (analyze, agent-loop LLM, retrieval, other tools, verify).
 *
 * Speech-to-text and text-to-speech run in the browser, so they are measured
 * there: open the app, talk to Nova, then run `novaLatency()` in the browser
 * console for the STT / network / TTS breakdown.
 *
 *   npm run eval:latency                       (3 rounds = 30 turns)
 *   EVAL_ROUNDS=5 EVAL_PAUSE_MS=6000 npm run eval:latency
 *   EVAL_OUT=../docs/eval/latency.json npm run eval:latency
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import * as fs from 'fs';
import * as path from 'path';
import { AgentService } from '../agent/agent.service';
import { StageTimings } from '../agent/agent.types';
import { AppModule } from '../app.module';
import { cfg } from '../config';
import { KbService } from '../kb/kb.service';

/** One round. Each inner array is a conversation (one session). */
const ROUND: { kind: string; say: string }[][] = [
  [{ kind: 'knowledge', say: 'How long do I have to get a full refund after I pay?' }],
  [{ kind: 'knowledge', say: 'What happens to stuff I throw away? Can I get it back?' }],
  [{ kind: 'knowledge', say: 'Can I pay with Bitcoin?' }],
  [{ kind: 'insufficient', say: 'Do you have a student discount?' }],
  [{ kind: 'troubleshooting', say: "My files aren't syncing to my phone. What's going on?" }],
  [{ kind: 'out_of_scope', say: "What's the weather in Lahore today?" }],
  [{ kind: 'account', say: 'This is ali at example dot com. If I cancel my Business plan now, how much would I get back?' }],
  [
    { kind: 'account', say: "Hi, I'm sara at example dot com. I think I got charged twice for Pro this month. Can I get my money back?" },
    { kind: 'follow_up', say: 'Yes please, open a ticket for that.' },
    { kind: 'follow_up', say: 'And how fast will someone reply on my plan?' },
  ],
];

const STAGES: (keyof StageTimings)[] = ['totalMs', 'analyzeMs', 'agentLlmMs', 'retrievalMs', 'toolsMs', 'verifyMs'];
const LABEL: Record<string, string> = {
  totalMs: 'Total server turn',
  analyzeMs: '  Analyze (LLM)',
  agentLlmMs: '  Agent loop (LLM)',
  retrievalMs: '  Retrieval',
  toolsMs: '  Other tools',
  verifyMs: '  Verify (LLM)',
};

function pct(values: number[], q: number) {
  if (!values.length) return NaN;
  const v = [...values].sort((a, b) => a - b);
  // Nearest-rank percentile.
  return v[Math.min(v.length - 1, Math.max(0, Math.ceil(q * v.length) - 1))];
}
const fmt = (ms: number) => (Number.isNaN(ms) ? '-' : ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const rounds = Number(process.env.EVAL_ROUNDS ?? 3);
  const pause = Number(process.env.EVAL_PAUSE_MS ?? 4000);
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  await app.get(KbService).ensureReady();
  const agent = app.get(AgentService);

  const samples: (StageTimings & { kind: string; say: string; tools: string[] })[] = [];
  let errors = 0;
  for (let r = 1; r <= rounds; r++) {
    console.log(`\nRound ${r}/${rounds}`);
    for (const [i, convo] of ROUND.entries()) {
      const sessionId = `latency-${Date.now()}-${r}-${i}`;
      for (const turn of convo) {
        try {
          const res = await agent.handleTurn(sessionId, turn.say);
          const tools = res.steps.filter((s) => s.kind === 'tool').map((s) => s.title);
          samples.push({ ...res.timings, kind: turn.kind, say: turn.say, tools });
          const t = res.timings;
          console.log(
            `  ${fmt(t.totalMs).padStart(8)}  analyze ${fmt(t.analyzeMs)}, llm ${fmt(t.agentLlmMs)}, retrieval ${fmt(t.retrievalMs)}, tools ${fmt(t.toolsMs)}, verify ${fmt(t.verifyMs)}  [${t.llmCalls} LLM calls]  "${turn.say.slice(0, 50)}"`,
          );
        } catch (err: any) {
          errors++;
          console.log(`  ERROR "${turn.say.slice(0, 50)}": ${err?.message ?? err}`);
        }
        await sleep(pause); // stay under free-tier rate limits
      }
    }
  }

  console.log(`\nModel: ${cfg().llm.model} @ ${cfg().llm.baseUrl}`);
  console.log(`Turns: ${samples.length} measured, ${errors} errors\n`);
  console.log('Stage                     p50        p90        mean     share of mean total');
  console.log('-'.repeat(76));
  const meanTotal = samples.reduce((s, x) => s + x.totalMs, 0) / (samples.length || 1);
  const summary: Record<string, { p50: number; p90: number; mean: number }> = {};
  for (const st of STAGES) {
    const v = samples.map((x) => x[st] as number);
    const mean = v.reduce((a, b) => a + b, 0) / (v.length || 1);
    summary[st] = { p50: pct(v, 0.5), p90: pct(v, 0.9), mean };
    const share = st === 'totalMs' ? '' : `${((mean / meanTotal) * 100).toFixed(0)}%`;
    console.log(`${LABEL[st].padEnd(22)} ${fmt(summary[st].p50).padStart(9)}  ${fmt(summary[st].p90).padStart(9)}  ${fmt(mean).padStart(9)}     ${share}`);
  }
  const calls = samples.map((x) => x.llmCalls);
  console.log(`\nLLM calls per turn: p50 ${pct(calls, 0.5)}, max ${Math.max(...calls)}`);

  console.log('\nTotal by turn type:');
  for (const kind of [...new Set(samples.map((s) => s.kind))]) {
    const v = samples.filter((s) => s.kind === kind).map((s) => s.totalMs);
    console.log(`  ${kind.padEnd(16)} n=${String(v.length).padStart(2)}  p50 ${fmt(pct(v, 0.5)).padStart(8)}  p90 ${fmt(pct(v, 0.9)).padStart(8)}`);
  }

  if (process.env.EVAL_OUT) {
    const out = path.resolve(process.env.EVAL_OUT);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ model: cfg().llm.model, at: new Date().toISOString(), rounds, errors, summary, samples }, null, 2));
    console.log(`\nSaved ${out}`);
  }
  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
