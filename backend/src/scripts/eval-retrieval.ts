/**
 * Retrieval evaluation: paraphrased questions (wording deliberately different
 * from the documents) vs. the document section that should answer them.
 *
 * Compares semantic search against a plain keyword-overlap baseline at the
 * document level (hit@1, hit@3, MRR), reports section-level accuracy for
 * semantic search, lists the worst cases, and prints the scores of
 * out-of-scope questions (which should fall below SEARCH_SUFFICIENT_SCORE).
 *
 *   npm run eval:retrieval
 *   EVAL_OUT=../docs/eval/retrieval.json npm run eval:retrieval   (also save raw results)
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import * as fs from 'fs';
import * as path from 'path';
import { AppModule } from '../app.module';
import { cfg } from '../config';
import { KbService } from '../kb/kb.service';

const D = {
  plans: '01-plans-and-pricing',
  billing: '02-billing-and-payments',
  refund: '03-refund-and-cancellation-policy',
  security: '04-account-security',
  sync: '05-sync-troubleshooting',
  sharing: '06-sharing-and-permissions',
  deleted: '07-deleted-files-and-data-retention',
  storage: '08-storage-limits-and-quotas',
  support: '09-support-and-service-levels',
  privacy: '10-privacy-and-data-location',
} as const;
type Doc = keyof typeof D;

/** A question and every section that would correctly answer it (first = primary). */
interface Case {
  q: string;
  gold: [Doc, string][];
}

const CASES: Case[] = [
  // 01 Plans and pricing
  { q: 'How much is the team plan?', gold: [['plans', 'Prices']] },
  { q: 'Do charities get a cheaper price?', gold: [['plans', 'Discounts and special pricing']] },
  { q: 'Can I test the paid tier before putting in my card?', gold: [['plans', 'Free trial']] },
  { q: 'Is there a pay-once, own-it-forever option?', gold: [['plans', 'Discounts and special pricing']] },
  { q: 'If I move to a bigger plan halfway through the month, what do I pay?', gold: [['plans', 'Upgrading and downgrading']] },
  { q: 'What do I get without paying anything?', gold: [['plans', 'Available plans']] },
  { q: 'How many people do we need at minimum for the company tier?', gold: [['plans', 'Available plans']] },

  // 02 Billing and payments
  { q: 'I was billed two times this month', gold: [['billing', 'Duplicate or unexpected charges'], ['refund', 'Duplicate charges']] },
  { q: 'My card got declined, will I lose my files?', gold: [['billing', 'Failed payments']] },
  { q: 'Can I pay with Bitcoin?', gold: [['billing', 'Accepted payment methods']] },
  { q: 'On what date will you take money from me again?', gold: [['billing', 'Billing cycle']] },
  { q: 'How do I swap the card you charge?', gold: [['billing', 'Updating payment details']] },
  { q: 'Where can I download a receipt for my accountant?', gold: [['billing', 'Invoices and receipts']] },
  { q: "There's a charge on my statement I don't recognize", gold: [['billing', 'Duplicate or unexpected charges']] },
  { q: 'Can my company pay by wire instead of card?', gold: [['billing', 'Accepted payment methods']] },

  // 03 Refunds and cancellation
  { q: 'Can I get my money back if I am not happy with the service?', gold: [['refund', 'Cooling-off period']] },
  { q: 'I paid for a whole year three weeks ago, can I get part of it back?', gold: [['refund', 'Annual subscriptions after 14 days']] },
  { q: 'I signed up month-to-month two months ago, can I be reimbursed?', gold: [['refund', 'Monthly subscriptions after 14 days']] },
  { q: 'You were down all day yesterday, do I get compensated?', gold: [['refund', 'Service outages'], ['support', 'Uptime commitment']] },
  { q: 'How long until the money shows up in my bank?', gold: [['refund', 'How refunds are paid']] },
  { q: 'How do I stop being charged going forward?', gold: [['refund', 'Cancelling a subscription']] },
  { q: 'Can you send my reimbursement to a different card?', gold: [['refund', 'How refunds are paid']] },

  // 04 Account security
  { q: 'How do I stop strangers from getting into my account?', gold: [['security', 'Two-step verification'], ['security', 'Suspicious activity'], ['security', 'Passwords']] },
  { q: 'I lost my phone with the authenticator app', gold: [['security', 'Lost access to two-step verification']] },
  { q: 'Can I get login codes by text message?', gold: [['security', 'Two-step verification']] },
  { q: "I can't remember how to sign in", gold: [['security', 'Forgotten password']] },
  { q: 'Someone in another country logged into my account', gold: [['security', 'Suspicious activity']] },
  { q: 'Can your employees read my documents?', gold: [['security', 'Encryption'], ['privacy', 'Who can access customer data']] },
  { q: 'How long does my new password need to be?', gold: [['security', 'Passwords']] },

  // 05 Sync troubleshooting
  { q: 'My laptop changes are not appearing on my phone', gold: [['sync', 'Changes not showing on another device']] },
  { q: 'Two versions of the same document showed up', gold: [['sync', 'Conflicted copies']] },
  { q: 'An upload has been stuck at zero percent for an hour', gold: [['sync', 'Files stuck uploading']] },
  { q: 'Where do I find the debug file support asked for?', gold: [['sync', 'Collecting logs for support']] },
  { q: "The phone app won't send my videos when I'm out of the house", gold: [['sync', 'First checks']] },

  // 06 Sharing and permissions
  { q: 'Can my friend see my folder without paying?', gold: [['sharing', 'Inviting people']] },
  { q: 'Can I make a link that stops working after a week?', gold: [['sharing', 'Share links']] },
  { q: 'I gave someone access by mistake, how do I take it back?', gold: [['sharing', 'Revoking access']] },
  { q: 'An employee is leaving, how do we keep their files?', gold: [['sharing', 'Transferring ownership']] },
  { q: 'Can admins stop staff from sending files to outsiders?', gold: [['sharing', 'Business sharing controls']] },
  { q: 'Whose space do the files in a folder I gave someone use up?', gold: [['sharing', 'Inviting people'], ['storage', 'What counts toward storage']] },

  // 07 Deleted files and retention
  { q: 'What happens to stuff I throw away?', gold: [['deleted', 'Recycle Bin']] },
  { q: 'Can I undo changes to a spreadsheet from last month?', gold: [['deleted', 'Version history']] },
  { q: 'If I shut down my account, can I change my mind later?', gold: [['deleted', 'Closing an account']] },
  { q: "I haven't logged in for years, is my free account still there?", gold: [['deleted', 'Inactive Free accounts']] },
  { q: 'How do I get a copy of everything I have stored?', gold: [['deleted', 'Exporting data']] },

  // 08 Storage limits
  { q: 'How big a video can I upload?', gold: [['storage', 'Maximum file size']] },
  { q: 'What happens when I run out of space?', gold: [['storage', 'When the account is full'], ['sync', 'Account over quota']] },
  { q: 'Can I just buy an extra 500 gigs?', gold: [['storage', 'Adding more space']] },
  { q: 'Do old versions eat into my space?', gold: [['storage', 'What counts toward storage']] },
  { q: 'Does our team share one big bucket of space?', gold: [['storage', 'Business pooled storage']] },

  // 09 Support and service levels
  { q: 'How fast will someone get back to me if I write in?', gold: [['support', 'Response time targets']] },
  { q: 'Can I talk to a human on the phone?', gold: [['support', 'Support channels']] },
  { q: 'How much downtime do you promise not to exceed?', gold: [['support', 'Uptime commitment']] },
  { q: 'When do you take the service down for upgrades?', gold: [['support', 'Status page']] },
  { q: 'Nobody on my team can open anything, how urgent is that for you?', gold: [['support', 'Ticket priorities'], ['support', 'Response time targets']] },

  // 10 Privacy and data location
  { q: 'Is my stuff kept in Europe?', gold: [['privacy', 'Data centers']] },
  { q: 'Can I move my data over to America?', gold: [['privacy', 'Data centers']] },
  { q: 'Do you feed my files into AI training?', gold: [['privacy', 'Who can access customer data']] },
  { q: 'How do I ask you to erase what you know about me?', gold: [['privacy', 'Privacy requests']] },
  { q: 'Do you follow the EU data protection rules?', gold: [['privacy', 'Compliance']] },
];

// Not answerable from the docs. Note the student question still lands on the
// discounts section with a moderate score: a similarity threshold alone cannot
// separate it, which is why the agent also verifies answers against passages.
const OUT_OF_SCOPE = [
  'Do you have a student discount?',
  'What is the weather in Lahore today?',
  'Is there an Android home-screen widget?',
  'Is there a desktop app for Linux?',
  'Can I connect my account to Slack?',
  'What is your stock price?',
];

function tokens(s: string) {
  return s.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) ?? [];
}
const STOP = new Set(['the', 'and', 'for', 'are', 'can', 'how', 'what', 'my', 'this', 'that', 'with', 'from', 'you', 'your', 'not', 'will', 'does', 'get', 'any', 'all', 'has', 'have', 'into', 'out', 'too']);

function keywordRank(q: string, docs: { id: string; text: string }[]) {
  const qt = new Set(tokens(q));
  return docs
    .map((d) => {
      const dt = tokens(d.text);
      const hits = dt.filter((w) => qt.has(w)).length;
      return { id: d.id, score: hits / Math.sqrt(dt.length || 1) };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.id);
}

/** 1-based rank of the first item that satisfies `ok`, or null. */
function rankOf<T>(list: T[], ok: (x: T) => boolean): number | null {
  const i = list.findIndex(ok);
  return i < 0 ? null : i + 1;
}

function metrics(ranks: (number | null)[]) {
  const n = ranks.length;
  return {
    hit1: ranks.filter((r) => r === 1).length / n,
    hit3: ranks.filter((r) => r !== null && r <= 3).length / n,
    mrr: ranks.reduce<number>((s, r) => s + (r ? 1 / r : 0), 0) / n,
  };
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  const kb = app.get(KbService);
  await kb.ensureReady();

  const dir = cfg().kb.dir;
  const docs = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => ({ id: f.replace(/\.md$/, ''), text: fs.readFileSync(path.join(dir, f), 'utf8') }));

  const rows: {
    q: string;
    gold: string[];
    top: string;
    topScore: number;
    goldScore: number | null;
    docRank: number | null;
    sectionRank: number | null;
    kwRank: number | null;
  }[] = [];

  console.log(`\n${CASES.length} paraphrased questions over ${docs.length} documents\n`);
  console.log('QUESTION                                                 SEMANTIC top section (score)                 KW doc  SEM doc  SEM sec');
  console.log('-'.repeat(132));
  for (const c of CASES) {
    const goldDocs = new Set<string>(c.gold.map(([d]) => D[d]));
    const goldKeys = new Set(c.gold.map(([d, s]) => `${D[d]}#${s}`));
    const hits = await kb.search(c.q, 200, 0);
    const docOrder = [...new Set(hits.map((h) => h.docId))];
    const secOrder = [...new Set(hits.map((h) => `${h.docId}#${h.section}`))];
    const docRank = rankOf(docOrder, (d) => goldDocs.has(d));
    const sectionRank = rankOf(secOrder, (k) => goldKeys.has(k));
    const kwRank = rankOf(keywordRank(c.q, docs), (d) => goldDocs.has(d));
    const goldHit = hits.find((h) => goldKeys.has(`${h.docId}#${h.section}`));
    const top = hits[0];
    rows.push({
      q: c.q,
      gold: [...goldKeys],
      top: `${top.docId} > ${top.section}`,
      topScore: top.score,
      goldScore: goldHit?.score ?? null,
      docRank,
      sectionRank,
      kwRank,
    });
    console.log(
      `${c.q.padEnd(56).slice(0, 56)} ${`${top.docId.slice(3, 22)} > ${top.section}`.slice(0, 42).padEnd(42)} (${top.score.toFixed(2)})  ${String(kwRank ?? '-').padStart(6)}  ${String(docRank ?? '-').padStart(7)}  ${String(sectionRank ?? '-').padStart(7)}`,
    );
  }

  const s = metrics(rows.map((r) => r.docRank));
  const k = metrics(rows.map((r) => r.kwRank));
  const sec = metrics(rows.map((r) => r.sectionRank));
  console.log(`\nn = ${rows.length}                     hit@1   hit@3   MRR`);
  console.log(`Semantic, document        ${s.hit1.toFixed(2)}    ${s.hit3.toFixed(2)}    ${s.mrr.toFixed(2)}`);
  console.log(`Keyword,  document        ${k.hit1.toFixed(2)}    ${k.hit3.toFixed(2)}    ${k.mrr.toFixed(2)}`);
  console.log(`Semantic, section         ${sec.hit1.toFixed(2)}    ${sec.hit3.toFixed(2)}    ${sec.mrr.toFixed(2)}`);
  // What the agent actually sees: SEARCH_TOP_K passages above SEARCH_MIN_SCORE.
  const { topK, minScore } = cfg().kb;
  const seen = rows.filter((r) => r.sectionRank !== null && r.sectionRank <= topK && (r.goldScore ?? 0) >= minScore).length;
  console.log(`Right section in what the agent sees (top ${topK}, score >= ${minScore}): ${seen}/${rows.length} (${(seen / rows.length).toFixed(2)})`);

  // Worst cases: lowest reciprocal section rank, then smallest gap between the
  // right section's score and the top score (how far it lost by).
  const worst = [...rows]
    .sort((a, b) => (a.sectionRank ? 1 / a.sectionRank : 0) - (b.sectionRank ? 1 / b.sectionRank : 0) || (a.goldScore ?? 0) - a.topScore - ((b.goldScore ?? 0) - b.topScore))
    .slice(0, 8);
  console.log('\nWorst cases (by section rank):');
  for (const w of worst) {
    console.log(`  [sec rank ${w.sectionRank ?? '-'}] "${w.q}"\n      got:      ${w.top} (${w.topScore.toFixed(2)})\n      expected: ${w.gold.join(' | ')} (${w.goldScore?.toFixed(2) ?? 'not retrieved'})`);
  }

  const oos: { q: string; top: string; score: number }[] = [];
  console.log(`\nOut-of-scope questions (should score below sufficient threshold ${cfg().kb.sufficientScore}):`);
  for (const q of OUT_OF_SCOPE) {
    const [top] = await kb.search(q, 1, 0);
    oos.push({ q, top: `${top.docId} > ${top.section}`, score: top.score });
    const verdict = top.score >= cfg().kb.sufficientScore ? 'above threshold -> verifier must catch it' : 'weak -> agent re-queries or declines';
    console.log(`  ${q.padEnd(40)} top=${top.score.toFixed(2)} ${top.docId} > ${top.section}  => ${verdict}`);
  }

  if (process.env.EVAL_OUT) {
    const out = path.resolve(process.env.EVAL_OUT);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ n: rows.length, semanticDoc: s, keywordDoc: k, semanticSection: sec, sectionVisibleToAgent: seen / rows.length, rows, outOfScope: oos }, null, 2));
    console.log(`\nSaved ${out}`);
  }
  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
