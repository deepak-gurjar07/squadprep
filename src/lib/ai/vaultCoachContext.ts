import { buildLanguageDirective, type AskAiLanguageId } from '@/lib/ai/chatLanguage';
import {
  formatDurationShort,
  isQuestionHydrated,
  type MistakeCategory,
  type VaultItem,
} from '@/lib/mistakes/mistakeVault';
import type { ExamType } from '@/types/exam';

export interface VaultCoachFocus {
  mode: 'subject' | 'topic' | 'subtopic';
  subject: string;
  /** Non-empty when mode === 'topic' or 'subtopic'. */
  topic?: string;
  /** Non-empty when mode === 'subtopic'. */
  subtopic?: string;
}

export interface VaultFocusTopicOption {
  subject: string;
  topic: string;
  count: number;
  wrongCount: number;
  repeatedCount: number;
  skippedCount: number;
  slowCount: number;
  avgTimeSec: number;
  score: number;
}

export interface VaultFocusSubjectOption {
  subject: string;
  count: number;
  wrongCount: number;
  skippedCount: number;
  slowCount: number;
  topTopics: { topic: string; count: number }[];
}

export interface VaultFocusSubtopicOption {
  subtopic: string;
  count: number;
  wrongCount: number;
  skippedCount: number;
  slowCount: number;
}

export interface VaultCoachBatchInfo {
  index: number;
  total: number;
  size: number;
  rangeStart: number;
  rangeEnd: number;
}

export interface VaultCoachPayload {
  scopeLabel: string;
  threadKey: string;
  totalMatchingCount: number;
  hydratedCount: number;
  sampledItems: VaultItem[];
  batch: VaultCoachBatchInfo;
  stats: {
    wrongItems: number;
    repeatedWrongItems: number;
    skippedItems: number;
    slowItems: number;
    recoveredItems: number;
    avgTimeSec: number;
  };
  topicBreakdown: {
    topic: string;
    count: number;
    wrong: number;
    skipped: number;
    slow: number;
    avgTimeSec: number;
  }[];
  subtopicBreakdown: VaultFocusSubtopicOption[];
  systemPrompt: string;
}

export const MAX_TOPIC_SAMPLE = 10;
export const MAX_SUBJECT_SAMPLE = 8;
const MAX_STEM_CHARS = 280;
const MAX_OPTION_CHARS = 90;
const MAX_EXPLANATION_CHARS = 180;

function cleanCompactText(raw: string | null | undefined, maxLen: number): string {
  if (!raw) return '';
  const compact = raw.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1).trimEnd()}…`;
}

function optionLetter(index: number | null | undefined): string {
  if (typeof index !== 'number' || !Number.isFinite(index) || index < 0) return '?';
  return String.fromCharCode(65 + index);
}

function formatCategoryLabel(category: MistakeCategory, timeThresholdSec: number): string {
  if (category === 'wrong') return 'Wrong';
  if (category === 'skipped') return 'Skipped';
  if (category === 'slow') return `Slow (>${timeThresholdSec}s)`;
  return 'All Flagged';
}

/**
 * Priority score for ordering the highest-learning-value mistakes first across
 * batches.
 */
function priorityScore(
  item: VaultItem,
  category: MistakeCategory,
  timeThresholdSec: number,
): number {
  let score = 0;
  if (isQuestionHydrated(item.question)) score += 100;
  if (category === 'slow') {
    score += Math.min(item.maxTimeTaken, 600) * 0.5;
    if (item.lastOutcome !== 'correct') score += 30;
  } else if (category === 'skipped') {
    score += item.skippedCount * 25;
    if (item.lastOutcome === 'skipped') score += 20;
  } else {
    score += item.wrongCount * 30;
    if (item.wrongCount >= 2) score += 25;
    if (item.lastOutcome === 'wrong') score += 20;
    if (item.skippedCount > 0) score += 10;
    if (item.maxTimeTaken >= timeThresholdSec) score += 10;
  }
  return score;
}

/**
 * Extracts ranked single-topic and single-subject focus options from the
 * currently eligible Vault items (already filtered by exam, tab, hideFixed,
 * and timeThresholdSec).
 */
export function buildFocusOptions(
  items: VaultItem[],
  timeThresholdSec: number,
): {
  topics: VaultFocusTopicOption[];
  subjects: VaultFocusSubjectOption[];
} {
  const topicMap = new Map<
    string,
    {
      subject: string;
      topic: string;
      count: number;
      wrongCount: number;
      repeatedCount: number;
      skippedCount: number;
      slowCount: number;
      timeSum: number;
      timedCount: number;
    }
  >();

  const subjectMap = new Map<
    string,
    {
      subject: string;
      count: number;
      wrongCount: number;
      skippedCount: number;
      slowCount: number;
      topicCounts: Map<string, number>;
    }
  >();

  for (const item of items) {
    const subject = (item.question.subject || 'General').trim() || 'General';
    const topic = (item.question.topic || '').trim();
    const isSlow = item.maxTimeTaken >= timeThresholdSec;

    let subjEntry = subjectMap.get(subject);
    if (!subjEntry) {
      subjEntry = {
        subject,
        count: 0,
        wrongCount: 0,
        skippedCount: 0,
        slowCount: 0,
        topicCounts: new Map(),
      };
      subjectMap.set(subject, subjEntry);
    }
    subjEntry.count += 1;
    if (item.wrongCount > 0) subjEntry.wrongCount += 1;
    if (item.skippedCount > 0) subjEntry.skippedCount += 1;
    if (isSlow) subjEntry.slowCount += 1;
    if (topic) {
      subjEntry.topicCounts.set(topic, (subjEntry.topicCounts.get(topic) ?? 0) + 1);
    }

    if (topic) {
      const key = `${subject}::${topic}`;
      let topEntry = topicMap.get(key);
      if (!topEntry) {
        topEntry = {
          subject,
          topic,
          count: 0,
          wrongCount: 0,
          repeatedCount: 0,
          skippedCount: 0,
          slowCount: 0,
          timeSum: 0,
          timedCount: 0,
        };
        topicMap.set(key, topEntry);
      }
      topEntry.count += 1;
      if (item.wrongCount > 0) topEntry.wrongCount += 1;
      if (item.wrongCount >= 2) topEntry.repeatedCount += 1;
      if (item.skippedCount > 0) topEntry.skippedCount += 1;
      if (isSlow) topEntry.slowCount += 1;
      if (item.avgTimeTaken > 0) {
        topEntry.timeSum += item.avgTimeTaken;
        topEntry.timedCount += 1;
      }
    }
  }

  const topics: VaultFocusTopicOption[] = Array.from(topicMap.values())
    .map((t) => ({
      subject: t.subject,
      topic: t.topic,
      count: t.count,
      wrongCount: t.wrongCount,
      repeatedCount: t.repeatedCount,
      skippedCount: t.skippedCount,
      slowCount: t.slowCount,
      avgTimeSec: t.timedCount > 0 ? Math.round(t.timeSum / t.timedCount) : 0,
      score: t.count * 3 + t.repeatedCount * 2 + t.wrongCount,
    }))
    .sort((a, b) => b.count - a.count || b.score - a.score || a.topic.localeCompare(b.topic));

  const subjects: VaultFocusSubjectOption[] = Array.from(subjectMap.values())
    .map((s) => ({
      subject: s.subject,
      count: s.count,
      wrongCount: s.wrongCount,
      skippedCount: s.skippedCount,
      slowCount: s.slowCount,
      topTopics: Array.from(s.topicCounts.entries())
        .map(([topic, count]) => ({ topic, count }))
        .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
        .slice(0, 4),
    }))
    .sort((a, b) => b.count - a.count || a.subject.localeCompare(b.subject));

  return { topics, subjects };
}

/**
 * Extracts ranked subtopic options inside a single (subject, topic) slice so
 * users with large topics can narrow down to one micro-concept.
 */
export function buildSubtopicOptions(
  items: VaultItem[],
  subject: string,
  topic: string,
  timeThresholdSec: number,
): VaultFocusSubtopicOption[] {
  const map = new Map<string, VaultFocusSubtopicOption>();
  for (const item of items) {
    const subj = (item.question.subject || 'General').trim() || 'General';
    const top = (item.question.topic || '').trim();
    if (subj !== subject || top !== topic) continue;
    const sub = (item.question.subtopic || '').trim();
    if (!sub) continue;

    let entry = map.get(sub);
    if (!entry) {
      entry = {
        subtopic: sub,
        count: 0,
        wrongCount: 0,
        skippedCount: 0,
        slowCount: 0,
      };
      map.set(sub, entry);
    }
    entry.count += 1;
    if (item.wrongCount > 0) entry.wrongCount += 1;
    if (item.skippedCount > 0) entry.skippedCount += 1;
    if (item.maxTimeTaken >= timeThresholdSec) entry.slowCount += 1;
  }

  return Array.from(map.values()).sort(
    (a, b) => b.count - a.count || a.subtopic.localeCompare(b.subtopic),
  );
}

/**
 * Resolves whether the current Revision Vault filters already define a clean,
 * single-subject or single-topic focus (returns null if mixed subjects).
 */
export function resolveInitialFocus(
  items: VaultItem[],
  subjectFilter: string,
  topicFilter: string,
): VaultCoachFocus | null {
  if (items.length === 0) return null;

  if (topicFilter !== 'ALL') {
    const cleanTopic = topicFilter.trim();
    const matchingSubject =
      subjectFilter !== 'ALL'
        ? subjectFilter.trim()
        : (
            items.find((i) => (i.question.topic || '').trim() === cleanTopic)?.question.subject ||
            'General'
          ).trim() || 'General';
    return {
      mode: 'topic',
      subject: matchingSubject,
      topic: cleanTopic,
    };
  }

  if (subjectFilter !== 'ALL') {
    return {
      mode: 'subject',
      subject: subjectFilter.trim(),
    };
  }

  // If all items in the current view naturally belong to 1 subject (or 1 topic), auto-focus it
  const uniqueSubjects = new Set(
    items.map((i) => (i.question.subject || 'General').trim() || 'General'),
  );
  if (uniqueSubjects.size === 1) {
    const soleSubject = Array.from(uniqueSubjects)[0];
    const uniqueTopics = new Set(
      items.map((i) => (i.question.topic || '').trim()).filter(Boolean),
    );
    if (uniqueTopics.size === 1) {
      return {
        mode: 'topic',
        subject: soleSubject,
        topic: Array.from(uniqueTopics)[0],
      };
    }
    return {
      mode: 'subject',
      subject: soleSubject,
    };
  }

  return null;
}

function formatCompactQuestionBlock(
  item: VaultItem,
  globalNumber: number,
  timeThresholdSec: number,
): string {
  const q = item.question;
  const options = Array.isArray(q.options) ? q.options : [];
  const correctIdx = typeof q.correctAnswer === 'number' ? q.correctAnswer : -1;

  const correctText =
    correctIdx >= 0 && correctIdx < options.length
      ? `${optionLetter(correctIdx)}) ${cleanCompactText(options[correctIdx], MAX_OPTION_CHARS) || '[Image]'}`
      : optionLetter(correctIdx);

  let attemptTag = 'Skipped';
  if (item.lastSelectedAnswer !== null && item.lastSelectedAnswer !== undefined) {
    const pickedText =
      item.lastSelectedAnswer < options.length
        ? `${optionLetter(item.lastSelectedAnswer)}) ${cleanCompactText(options[item.lastSelectedAnswer], MAX_OPTION_CHARS) || '[Image]'}`
        : optionLetter(item.lastSelectedAnswer);
    attemptTag =
      item.lastOutcome === 'correct'
        ? `Latest: ${pickedText} (matches recorded key)`
        : `Picked: ${pickedText} (differs from recorded key)`;
  }

  const flags: string[] = [];
  if (item.wrongCount > 0) flags.push(`wrong x${item.wrongCount}`);
  if (item.skippedCount > 0) flags.push(`skipped x${item.skippedCount}`);
  if (item.maxTimeTaken >= timeThresholdSec) {
    flags.push(`max ${formatDurationShort(item.maxTimeTaken)}`);
  } else if (item.avgTimeTaken > 0) {
    flags.push(`avg ${formatDurationShort(item.avgTimeTaken)}`);
  }

  const metaParts = [q.exam, q.topic, q.subtopic].filter(Boolean).join(' · ');
  const stem =
    cleanCompactText(q.question, MAX_STEM_CHARS) ||
    (isQuestionHydrated(q) ? '[Diagram-based question]' : '[Question text not synced locally]');
  const expl = cleanCompactText(q.explanation, MAX_EXPLANATION_CHARS);

  return [
    `#${globalNumber} [${metaParts || q.subject}] (${flags.join(', ')})`,
    `Q: ${stem}`,
    `Student: ${attemptTag} | Recorded Key: ${correctText}`,
    expl ? `Recorded Note: ${expl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Orders all questions in the active focus so Batch 1 surfaces the highest-value
 * mistakes first, while subsequent batches cover every remaining question with
 * zero duplicates.
 */
function orderItemsForBatches(
  scopedItems: VaultItem[],
  focus: VaultCoachFocus,
  category: MistakeCategory,
  timeThresholdSec: number,
): VaultItem[] {
  const ranked = [...scopedItems].sort((a, b) => {
    const diff =
      priorityScore(b, category, timeThresholdSec) -
      priorityScore(a, category, timeThresholdSec);
    if (diff !== 0) return diff;
    return new Date(b.lastAttemptDate).getTime() - new Date(a.lastAttemptDate).getTime();
  });

  if (focus.mode !== 'subject') {
    return ranked;
  }

  // For Subject scope, interleave round-robin across topics (heaviest topics first)
  // so every batch of 8 stays representative across weak topics and covers 100% of items.
  const byTopic = new Map<string, VaultItem[]>();
  for (const item of ranked) {
    const topic = (item.question.topic || 'General').trim() || 'General';
    const arr = byTopic.get(topic) ?? [];
    arr.push(item);
    byTopic.set(topic, arr);
  }

  const queues = Array.from(byTopic.values()).sort((a, b) => b.length - a.length);
  const interleaved: VaultItem[] = [];
  let cursor = 0;
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const q of queues) {
      if (cursor < q.length) {
        interleaved.push(q[cursor]);
        progressed = true;
      }
    }
    cursor += 1;
  }
  return interleaved;
}

export function buildVaultCoachPayload(params: {
  allCategoryItems: VaultItem[];
  focus: VaultCoachFocus;
  examFilter: 'ALL' | ExamType;
  category: MistakeCategory;
  timeThresholdSec: number;
  hideFixed: boolean;
  language: AskAiLanguageId;
  batchIndex?: number;
}): VaultCoachPayload {
  const {
    allCategoryItems,
    focus,
    examFilter,
    category,
    timeThresholdSec,
    hideFixed,
    language,
    batchIndex = 0,
  } = params;

  const scopedItems = allCategoryItems.filter((item) => {
    const subj = (item.question.subject || 'General').trim() || 'General';
    if (subj !== focus.subject) return false;
    if ((focus.mode === 'topic' || focus.mode === 'subtopic') && focus.topic) {
      if ((item.question.topic || '').trim() !== focus.topic) return false;
    }
    if (focus.mode === 'subtopic' && focus.subtopic) {
      if ((item.question.subtopic || '').trim() !== focus.subtopic) return false;
    }
    return true;
  });

  let wrongItems = 0;
  let repeatedWrongItems = 0;
  let skippedItems = 0;
  let slowItems = 0;
  let recoveredItems = 0;
  let timeSum = 0;
  let timedCount = 0;

  const topicStatsMap = new Map<
    string,
    {
      topic: string;
      count: number;
      wrong: number;
      skipped: number;
      slow: number;
      timeSum: number;
      timed: number;
    }
  >();

  for (const item of scopedItems) {
    const isSlow = item.maxTimeTaken >= timeThresholdSec;
    if (item.wrongCount > 0) wrongItems += 1;
    if (item.wrongCount >= 2) repeatedWrongItems += 1;
    if (item.skippedCount > 0) skippedItems += 1;
    if (isSlow) slowItems += 1;
    if (item.lastOutcome === 'correct') recoveredItems += 1;
    if (item.avgTimeTaken > 0) {
      timeSum += item.avgTimeTaken;
      timedCount += 1;
    }

    const topicName = (item.question.topic || 'General').trim() || 'General';
    let t = topicStatsMap.get(topicName);
    if (!t) {
      t = { topic: topicName, count: 0, wrong: 0, skipped: 0, slow: 0, timeSum: 0, timed: 0 };
      topicStatsMap.set(topicName, t);
    }
    t.count += 1;
    if (item.wrongCount > 0) t.wrong += 1;
    if (item.skippedCount > 0) t.skipped += 1;
    if (isSlow) t.slow += 1;
    if (item.avgTimeTaken > 0) {
      t.timeSum += item.avgTimeTaken;
      t.timed += 1;
    }
  }

  const topicBreakdown = Array.from(topicStatsMap.values())
    .map((t) => ({
      topic: t.topic,
      count: t.count,
      wrong: t.wrong,
      skipped: t.skipped,
      slow: t.slow,
      avgTimeSec: t.timed > 0 ? Math.round(t.timeSum / t.timed) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));

  const subtopicBreakdown =
    focus.topic
      ? buildSubtopicOptions(allCategoryItems, focus.subject, focus.topic, timeThresholdSec)
      : [];

  const batchSize = focus.mode === 'subject' ? MAX_SUBJECT_SAMPLE : MAX_TOPIC_SAMPLE;
  const orderedItems = orderItemsForBatches(scopedItems, focus, category, timeThresholdSec);
  const totalBatches = Math.max(1, Math.ceil(orderedItems.length / batchSize));
  const safeBatchIndex = Math.min(Math.max(0, batchIndex), totalBatches - 1);
  const startOffset = safeBatchIndex * batchSize;
  const sampledItems = orderedItems.slice(startOffset, startOffset + batchSize);

  const batch: VaultCoachBatchInfo = {
    index: safeBatchIndex,
    total: totalBatches,
    size: batchSize,
    rangeStart: sampledItems.length > 0 ? startOffset + 1 : 0,
    rangeEnd: startOffset + sampledItems.length,
  };

  const hydratedCount = scopedItems.filter((i) => isQuestionHydrated(i.question)).length;
  const avgTimeSec = timedCount > 0 ? Math.round(timeSum / timedCount) : 0;

  const scopeLabel =
    focus.mode === 'subtopic' && focus.topic && focus.subtopic
      ? `${focus.topic} · ${focus.subtopic}`
      : focus.mode === 'topic' && focus.topic
        ? `${focus.subject} · ${focus.topic}`
        : focus.subject;

  const categoryLabel = formatCategoryLabel(category, timeThresholdSec);
  const examLabel = examFilter === 'ALL' ? 'CDS/NDA/AFCAT/CAPF' : examFilter;

  const baseThreadParts = [
    'vault',
    examFilter,
    category,
    focus.mode,
    focus.subject.toLowerCase(),
    (focus.topic || '').toLowerCase(),
  ];
  if (focus.mode === 'subtopic' && focus.subtopic) {
    baseThreadParts.push(focus.subtopic.toLowerCase());
  }
  if (safeBatchIndex > 0) {
    baseThreadParts.push(`b${safeBatchIndex + 1}`);
  }
  const threadKey = baseThreadParts.join('::');

  const topicSummaryLines =
    focus.mode === 'subject'
      ? topicBreakdown
          .slice(0, 8)
          .map(
            (t) =>
              `- ${t.topic}: ${t.count} Qs (${t.wrong} wrong, ${t.skipped} skipped, ${t.slow} slow${t.avgTimeSec > 0 ? `, avg ${formatDurationShort(t.avgTimeSec)}` : ''})`,
          )
          .join('\n')
      : '';

  const subtopicSummaryLine =
    focus.mode === 'topic' && subtopicBreakdown.length > 1
      ? `Subtopic breakdown in ${focus.topic}: ${subtopicBreakdown
          .slice(0, 8)
          .map((s) => `${s.subtopic} (${s.count})`)
          .join(', ')}`
      : '';

  const sampleBlocks = sampledItems
    .map((item, idx) => formatCompactQuestionBlock(item, startOffset + idx + 1, timeThresholdSec))
    .join('\n\n');

  const roleInstruction =
    focus.mode === 'subtopic'
      ? `You are a focused Indian defence-exam mastery tutor helping an aspirant master ONE specific subtopic: "${focus.subtopic}" (Topic: ${focus.topic}, Subject: ${focus.subject}) for ${examLabel}.`
      : focus.mode === 'topic'
        ? `You are a focused Indian defence-exam mastery tutor helping an aspirant master ONE specific topic: "${focus.topic}" (${focus.subject}) for ${examLabel}.`
        : `You are a focused Indian defence-exam revision coach helping an aspirant diagnose and fix weaknesses inside ONE subject: "${focus.subject}" for ${examLabel}.`;

  const coachingRules =
    focus.mode === 'subject'
      ? [
          '- Stay strictly focused on this single subject and highlight the 2–3 highest-impact topics hurting score or speed.',
          '- Connect patterns across the sampled questions (concept gaps, careless traps, skipping habits, or time sinks) and give concrete study priorities.',
          '- Recommend which single topic to master first and teach one high-leverage rule right away when helpful.',
          '- Keep your response crisp, structured, and easy to scan on small screens.',
        ]
      : [
          '- Diagnose the bigger conceptual gaps, recurring traps, or speed bottlenecks across these mistakes instead of treating them as isolated questions.',
          '- Teach the underlying rules, formulas, or decision frameworks clearly so fixing one concept prevents multiple mistakes.',
          '- Point out why the student’s chosen distractors felt tempting when wrong picks are shown.',
          '- Keep your response structured, crisp, and practical for rapid exam revision.',
        ];

  const batchHeader =
    batch.total > 1
      ? `Batch ${batch.index + 1} of ${batch.total} (questions #${batch.rangeStart}–#${batch.rangeEnd} of ${scopedItems.length}, ordered by priority)`
      : `All ${sampledItems.length} questions in this focus`;

  const systemPrompt = [
    roleInstruction,
    'Guidelines:',
    `- ${buildLanguageDirective(language)}`,
    ...coachingRules,
    '- Use LaTeX ($...$ for inline math, $$...$$ for display math) for formulas and calculations.',
    '- Use **bold** headings and concise bullet points—avoid long walls of text.',
    '- **Independent Answer-Key Verification (Critical):** Always verify the reasoning, math, grammar, or facts of any question you discuss independently before trusting its recorded answer key. Never bend your reasoning just to defend a recorded key.',
    '- **If Your Reasoning Conflicts With a Recorded Answer Key:** Clearly flag that question with **Possible Answer-Key Error** (referencing its # number), give the answer supported by your own reasoning with a clear justification, advise the student to **verify via an internet search or trusted official source** as a backup, and ask them to **report the question to the admin** (via Report Question / Feedback) so the answer key can be updated.',
    '- Only cite attempt statistics and questions present in the Revision Vault context below; never invent past attempt history.',
    '',
    '--- REVISION VAULT FOCUS CONTEXT ---',
    `Focus: ${scopeLabel} (${focus.mode === 'subtopic' ? 'Single Subtopic' : focus.mode === 'topic' ? 'Single Topic' : 'Single Subject'})`,
    `Exam Filter: ${examLabel} | Vault View: ${categoryLabel}${hideFixed ? ' (Hiding fixed later)' : ''}`,
    `Totals in this focus: ${scopedItems.length} questions (${wrongItems} wrong, ${repeatedWrongItems} missed 2+ times, ${skippedItems} skipped, ${slowItems} slow >${timeThresholdSec}s${avgTimeSec > 0 ? `, avg time ${formatDurationShort(avgTimeSec)}` : ''})`,
    topicSummaryLines ? `\nTop Topics in ${focus.subject}:\n${topicSummaryLines}` : '',
    subtopicSummaryLine ? `\n${subtopicSummaryLine}` : '',
    sampledItems.length > 0
      ? `\n${batchHeader}:\n${sampleBlocks}`
      : '\n(No hydrated question stems available in this slice yet.)',
    '--- END CONTEXT ---',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    scopeLabel,
    threadKey,
    totalMatchingCount: scopedItems.length,
    hydratedCount,
    sampledItems,
    batch,
    stats: {
      wrongItems,
      repeatedWrongItems,
      skippedItems,
      slowItems,
      recoveredItems,
      avgTimeSec,
    },
    topicBreakdown,
    subtopicBreakdown,
    systemPrompt,
  };
}

export function buildVaultQuickPrompts(
  focus: VaultCoachFocus,
  category: MistakeCategory,
  timeThresholdSec: number,
): string[] {
  const label =
    focus.mode === 'subtopic' && focus.subtopic
      ? focus.subtopic
      : focus.mode === 'topic' && focus.topic
        ? focus.topic
        : focus.subject;

  if (focus.mode === 'subject') {
    if (category === 'slow') {
      return [
        `Which topics in ${label} are costing me the most time and why?`,
        `Give me speed shortcuts and elimination rules for my slowest ${label} topics.`,
        `Which question types in ${label} should I solve fast vs. skip in the exam?`,
        `Build a 3-day speed drill plan for my weak ${label} topics.`,
      ];
    }
    if (category === 'skipped') {
      return [
        `Which skipped topics in ${label} are easiest to pick up for quick marks?`,
        `What core fundamentals in ${label} am I missing that cause these skips?`,
        `Build a focused 3-day plan to turn my skipped ${label} topics into scoring ones.`,
        `Start teaching me the #1 most-skipped topic in ${label} right now.`,
      ];
    }
    return [
      `Which 2–3 topics in ${label} are hurting my score the most and why?`,
      `What recurring mistake patterns do you notice across my ${label} questions?`,
      `Build a focused 3-day revision plan for my weak ${label} topics.`,
      `Start teaching me the core concept behind my #1 weakest topic in ${label}.`,
    ];
  }

  // Topic or Subtopic focus (deep conceptual mastery)
  if (category === 'slow') {
    return [
      `Why are these ${label} questions taking me over ${timeThresholdSec}s?`,
      `Teach me faster exam shortcuts or option-elimination tricks for ${label}.`,
      `Show a 30-second approach for the slowest question pattern here.`,
      `Give me 2 quick timed practice questions on ${label} to build speed.`,
    ];
  }

  if (category === 'skipped') {
    return [
      `Teach me the core concepts in ${label} so I stop skipping these questions.`,
      `Give me a simple step-by-step framework to approach ${label} questions.`,
      `Which sub-concepts here are highest-yield for the exam?`,
      `Test my basics with 2 starter questions on ${label}.`,
    ];
  }

  return [
    `What recurring conceptual gap or trap connects my mistakes in ${label}?`,
    `Teach me the key rules, formulas, or logic I keep missing in ${label}.`,
    `Why do I keep falling for the wrong options I picked here?`,
    `Give me a 2-question mini-drill targeting my exact weak spots in ${label}.`,
  ];
}

export function buildVaultFollowUpPrompts(
  focus: VaultCoachFocus,
  category: MistakeCategory,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
): string[] {
  const userMsgs = messages.filter((m) => m.role === 'user');
  if (userMsgs.length === 0) return [];

  const asked = new Set(userMsgs.map((m) => m.content.trim().toLowerCase()));
  const lastUser = userMsgs[userMsgs.length - 1].content.trim();
  const label =
    focus.mode === 'subtopic' && focus.subtopic
      ? focus.subtopic
      : focus.mode === 'topic' && focus.topic
        ? focus.topic
        : focus.subject;

  const candidates: string[] = [];

  if (/\b(drill|practice|test|quiz|starter questions)\b/i.test(lastUser)) {
    candidates.push(
      'Give me hints first before revealing the answers.',
      'Show the answers and crisp explanations for those practice questions.',
      `Give me 2 slightly tougher exam-level questions on ${label}.`,
    );
  }

  if (category === 'slow') {
    candidates.push(
      `Summarize the fastest 3 shortcuts for ${label} as a cheat sheet.`,
      'Which step in my approach is wasting the most time?',
      `Quiz me with 1 speed-focused question on ${label}.`,
    );
  } else {
    candidates.push(
      `Turn these key rules for ${label} into 4 crisp revision bullet points.`,
      `What exam traps should I watch out for in ${label}?`,
      `Quiz me with 2 quick MCQs on my weakest point in ${label}.`,
    );
  }

  const out: string[] = [];
  for (const item of candidates) {
    const key = item.toLowerCase();
    if (!asked.has(key) && !out.some((x) => x.toLowerCase() === key)) {
      out.push(item);
      if (out.length >= 3) break;
    }
  }
  return out;
}
