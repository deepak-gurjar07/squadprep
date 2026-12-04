import { calculateNetScore } from '@/lib/quiz-utils';
import { examTypeToSlug } from '@/lib/exam-routing';
import type { ExamType, QuizResult, Subject } from '@/types/exam';

export type CutoffStatus = 'below' | 'borderline' | 'safe';

export interface PaperDefinition {
  key: string;
  label: string;
  shortLabel: string;
  maxMarks: number;
  standardQuestions: number;
  markingRule: string;
  sectionalPct: number | null; // e.g., 20 for CDS, 25/20 for NDA, null for AFCAT/CAPF Paper 1
  minMarks: number; // floor for negative marking clamp
  placeholder: string;
}

export interface HistoricalCycleEntry {
  cycle: string; // e.g. "CDS II 2024"
  cutoff: number;
  note?: string; // e.g. "25% sectional"
}

export interface TargetOption {
  key: string;
  label: string;
}

export interface ExamCutoffSpec {
  exam: ExamType;
  targetGroupLabel: string | null;
  targetOptions: TargetOption[];
  activeTargetKey: string;
  maxTotalMarks: number;
  papers: PaperDefinition[];
  cycles: HistoricalCycleEntry[];
  minCutoff: number;
  avgCutoff: number;
  maxCutoff: number;
  latestCycle: HistoricalCycleEntry;
  markingSummary: string;
  footnote: string;
}

export interface PaperCheckDetail {
  paper: PaperDefinition;
  score: number | null;
  sectionalRequiredMarks: number | null;
  sectionalCleared: boolean;
  sectionalGap: number; // positive means marks needed to reach floor
}

export interface CutoffEvaluation {
  enteredPaperCount: number;
  totalPaperCount: number;
  isComplete: boolean;
  totalScore: number;
  maxTotalMarks: number;
  paperDetails: PaperCheckDetail[];
  failedSectionals: PaperCheckDetail[];
  status: CutoffStatus | null;
  gapVsAverage: number;
  gapVsLatest: number;
  gapVsHigh: number;
  headline: string;
  subline: string;
}

export interface AutoFilledPaperScore {
  paperKey: string;
  score: number;
  date: string;
  questionCount: number;
  attemptTitle: string;
}

export interface ResultCutoffSummary {
  status: CutoffStatus;
  headline: string;
  detail: string;
  examSlug: string;
  prefillPaperKey: string;
  prefillScore: number;
  prefillTargetKey?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Verified Official Written Cutoff Data (Last 5–6 Exam Cycles)
// ─────────────────────────────────────────────────────────────────────────────

type CdsAcademy = 'IMA' | 'INA' | 'AFA' | 'OTA';
type NdaSectionalKey = '25' | '20';
type CapfCategory = 'General' | 'OBC' | 'EWS' | 'SC' | 'ST';

const CDS_CYCLES: Record<CdsAcademy, HistoricalCycleEntry[]> = {
  IMA: [
    { cycle: 'CDS II 2024', cutoff: 117 },
    { cycle: 'CDS I 2024', cutoff: 120 },
    { cycle: 'CDS II 2023', cutoff: 127 },
    { cycle: 'CDS I 2023', cutoff: 132 },
    { cycle: 'CDS II 2022', cutoff: 126 },
    { cycle: 'CDS I 2022', cutoff: 136 },
  ],
  INA: [
    { cycle: 'CDS II 2024', cutoff: 90 },
    { cycle: 'CDS I 2024', cutoff: 100 },
    { cycle: 'CDS II 2023', cutoff: 110 },
    { cycle: 'CDS I 2023', cutoff: 122 },
    { cycle: 'CDS II 2022', cutoff: 118 },
    { cycle: 'CDS I 2022', cutoff: 128 },
  ],
  AFA: [
    { cycle: 'CDS II 2024', cutoff: 126 },
    { cycle: 'CDS I 2024', cutoff: 128 },
    { cycle: 'CDS II 2023', cutoff: 136 },
    { cycle: 'CDS I 2023', cutoff: 142 },
    { cycle: 'CDS II 2022', cutoff: 136 },
    { cycle: 'CDS I 2022', cutoff: 147 },
  ],
  OTA: [
    { cycle: 'CDS II 2024', cutoff: 81 },
    { cycle: 'CDS I 2024', cutoff: 87 },
    { cycle: 'CDS II 2023', cutoff: 104 },
    { cycle: 'CDS I 2023', cutoff: 101 },
    { cycle: 'CDS II 2022', cutoff: 98 },
    { cycle: 'CDS I 2022', cutoff: 100 },
  ],
};

const NDA_CYCLES: HistoricalCycleEntry[] = [
  { cycle: 'NDA II 2024', cutoff: 305, note: '25% sectional' },
  { cycle: 'NDA I 2024', cutoff: 291, note: '20% sectional' },
  { cycle: 'NDA II 2023', cutoff: 292, note: '20% sectional' },
  { cycle: 'NDA I 2023', cutoff: 301, note: '25% sectional' },
  { cycle: 'NDA II 2022', cutoff: 316, note: '20% sectional' },
  { cycle: 'NDA I 2022', cutoff: 360, note: '25% sectional' },
];

const AFCAT_CYCLES: HistoricalCycleEntry[] = [
  { cycle: 'AFCAT 2 2024', cutoff: 139 },
  { cycle: 'AFCAT 1 2024', cutoff: 137 },
  { cycle: 'AFCAT 2 2023', cutoff: 151 },
  { cycle: 'AFCAT 1 2023', cutoff: 155 },
  { cycle: 'AFCAT 2 2022', cutoff: 157 },
  { cycle: 'AFCAT 1 2022', cutoff: 157 },
];

const CAPF_CYCLES: Record<CapfCategory, HistoricalCycleEntry[]> = {
  General: [
    { cycle: 'CAPF 2024', cutoff: 97.44 },
    { cycle: 'CAPF 2023', cutoff: 118.85 },
    { cycle: 'CAPF 2022', cutoff: 135.08 },
    { cycle: 'CAPF 2021', cutoff: 138.0 },
    { cycle: 'CAPF 2020', cutoff: 117.34 },
  ],
  OBC: [
    { cycle: 'CAPF 2024', cutoff: 97.44 },
    { cycle: 'CAPF 2023', cutoff: 118.85 },
    { cycle: 'CAPF 2022', cutoff: 135.08 },
    { cycle: 'CAPF 2021', cutoff: 138.0 },
    { cycle: 'CAPF 2020', cutoff: 117.34 },
  ],
  EWS: [
    { cycle: 'CAPF 2024', cutoff: 85.34 },
    { cycle: 'CAPF 2023', cutoff: 109.28 },
    { cycle: 'CAPF 2022', cutoff: 135.08 },
    { cycle: 'CAPF 2021', cutoff: 138.0 },
    { cycle: 'CAPF 2020', cutoff: 110.0 },
  ],
  SC: [
    { cycle: 'CAPF 2024', cutoff: 84.68 },
    { cycle: 'CAPF 2023', cutoff: 109.28 },
    { cycle: 'CAPF 2022', cutoff: 120.3 },
    { cycle: 'CAPF 2021', cutoff: 124.0 },
    { cycle: 'CAPF 2020', cutoff: 101.34 },
  ],
  ST: [
    { cycle: 'CAPF 2024', cutoff: 86.03 },
    { cycle: 'CAPF 2023', cutoff: 103.83 },
    { cycle: 'CAPF 2022', cutoff: 112.9 },
    { cycle: 'CAPF 2021', cutoff: 124.66 },
    { cycle: 'CAPF 2020', cutoff: 99.34 },
  ],
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatMarks(n: number): string {
  const r = round2(n);
  return Number.isInteger(r) ? `${r}` : r.toFixed(1).replace(/\.0$/, '');
}

export function getDefaultTargetKey(exam: ExamType): string {
  switch (exam) {
    case 'CDS':
      return 'IMA';
    case 'NDA':
      return '25';
    case 'CAPF':
      return 'General';
    case 'AFCAT':
    default:
      return 'written';
  }
}

export function getCutoffSpec(exam: ExamType, targetKey?: string): ExamCutoffSpec {
  if (exam === 'CDS') {
    const academy: CdsAcademy =
      targetKey === 'INA' || targetKey === 'AFA' || targetKey === 'OTA' ? targetKey : 'IMA';
    const cycles = CDS_CYCLES[academy];
    const isOta = academy === 'OTA';
    const papers: PaperDefinition[] = [
      {
        key: 'english',
        label: 'English',
        shortLabel: 'English',
        maxMarks: 100,
        standardQuestions: 120,
        markingRule: '+0.83 / −0.28',
        sectionalPct: 20,
        minMarks: -34,
        placeholder: 'e.g. 58',
      },
      {
        key: 'gk',
        label: 'General Knowledge',
        shortLabel: 'GK',
        maxMarks: 100,
        standardQuestions: 120,
        markingRule: '+0.83 / −0.28',
        sectionalPct: 20,
        minMarks: -34,
        placeholder: 'e.g. 34',
      },
      ...(isOta
        ? []
        : [
            {
              key: 'maths',
              label: 'Elementary Mathematics',
              shortLabel: 'Maths',
              maxMarks: 100,
              standardQuestions: 100,
              markingRule: '+1.00 / −0.33',
              sectionalPct: 20,
              minMarks: -34,
              placeholder: 'e.g. 42',
            },
          ]),
    ];
    return buildSpec({
      exam,
      targetGroupLabel: 'Academy',
      targetOptions: [
        { key: 'IMA', label: 'IMA' },
        { key: 'INA', label: 'INA' },
        { key: 'AFA', label: 'AFA' },
        { key: 'OTA', label: 'OTA' },
      ],
      activeTargetKey: academy,
      maxTotalMarks: isOta ? 200 : 300,
      papers,
      cycles,
      markingSummary: isOta
        ? '2 papers × 100 marks (200 total) · 20% minimum (20 marks) in each paper'
        : '3 papers × 100 marks (300 total) · 20% minimum (20 marks) in each paper',
      footnote:
        'Official UPSC CDS written cutoffs (2022–2024). OTA Men & Women share identical written cutoffs; final SSB merit cutoffs are separate.',
    });
  }

  if (exam === 'NDA') {
    const secKey: NdaSectionalKey = targetKey === '20' ? '20' : '25';
    const secPct = secKey === '20' ? 20 : 25;
    const papers: PaperDefinition[] = [
      {
        key: 'maths',
        label: 'Mathematics',
        shortLabel: 'Maths',
        maxMarks: 300,
        standardQuestions: 120,
        markingRule: '+2.50 / −0.83',
        sectionalPct: secPct,
        minMarks: -100,
        placeholder: 'e.g. 110',
      },
      {
        key: 'gat',
        label: 'General Ability Test (GAT)',
        shortLabel: 'GAT',
        maxMarks: 600,
        standardQuestions: 150,
        markingRule: '+4.00 / −1.33',
        sectionalPct: secPct,
        minMarks: -200,
        placeholder: 'e.g. 240',
      },
    ];
    return buildSpec({
      exam,
      targetGroupLabel: 'Sectional floor',
      targetOptions: [
        { key: '25', label: '25% (Safe standard)' },
        { key: '20', label: '20% (Relaxed cycles)' },
      ],
      activeTargetKey: secKey,
      maxTotalMarks: 900,
      papers,
      cycles: NDA_CYCLES,
      markingSummary: `Maths (300) + GAT (600) = 900 marks · ${secPct}% minimum in both papers (${(300 * secPct) / 100} Maths / ${(600 * secPct) / 100} GAT)`,
      footnote:
        'Official UPSC NDA written cutoffs (2022–2024). UPSC has set the sectional qualifying bar at either 20% or 25% depending on the cycle—preparing for 25% keeps you safe.',
    });
  }

  if (exam === 'CAPF') {
    const category: CapfCategory =
      targetKey === 'OBC' || targetKey === 'EWS' || targetKey === 'SC' || targetKey === 'ST'
        ? targetKey
        : 'General';
    const cycles = CAPF_CYCLES[category];
    const papers: PaperDefinition[] = [
      {
        key: 'paper1',
        label: 'Paper I (General Ability & Intelligence)',
        shortLabel: 'Paper I',
        maxMarks: 250,
        standardQuestions: 125,
        markingRule: '+2.00 / −0.67',
        sectionalPct: null,
        minMarks: -84,
        placeholder: 'e.g. 124',
      },
    ];
    return buildSpec({
      exam,
      targetGroupLabel: 'Category',
      targetOptions: [
        { key: 'General', label: 'General' },
        { key: 'OBC', label: 'OBC' },
        { key: 'EWS', label: 'EWS' },
        { key: 'SC', label: 'SC' },
        { key: 'ST', label: 'ST' },
      ],
      activeTargetKey: category,
      maxTotalMarks: 250,
      papers,
      cycles,
      markingSummary: 'Paper I Objective: 125 Qs × 2 marks (250 total) · −0.67 negative marking',
      footnote:
        'Official UPSC CAPF (AC) Paper I objective cutoffs (2020–2024). Paper II (200 marks, descriptive, min 25%) is evaluated only for candidates who clear Paper I.',
    });
  }

  // AFCAT
  const papers: PaperDefinition[] = [
    {
      key: 'written',
      label: 'AFCAT Written Score',
      shortLabel: 'Written',
      maxMarks: 300,
      standardQuestions: 100,
      markingRule: '+3.00 / −1.00',
      sectionalPct: null,
      minMarks: -100,
      placeholder: 'e.g. 158',
    },
  ];
  return buildSpec({
    exam: 'AFCAT',
    targetGroupLabel: null,
    targetOptions: [],
    activeTargetKey: 'written',
    maxTotalMarks: 300,
    papers,
    cycles: AFCAT_CYCLES,
    markingSummary: '100 Qs × 3 marks (300 total) · −1 negative marking · No sectional cutoff',
    footnote:
      'Official IAF AFCAT normalized written cutoffs (2022–2024). Actual cutoffs vary across shifts after normalization and vacancy count.',
  });
}

function buildSpec(input: {
  exam: ExamType;
  targetGroupLabel: string | null;
  targetOptions: TargetOption[];
  activeTargetKey: string;
  maxTotalMarks: number;
  papers: PaperDefinition[];
  cycles: HistoricalCycleEntry[];
  markingSummary: string;
  footnote: string;
}): ExamCutoffSpec {
  const vals = input.cycles.map((c) => c.cutoff);
  const minCutoff = Math.min(...vals);
  const maxCutoff = Math.max(...vals);
  const avgCutoff = round2(vals.reduce((a, b) => a + b, 0) / vals.length);
  return {
    ...input,
    minCutoff,
    avgCutoff,
    maxCutoff,
    latestCycle: input.cycles[0],
  };
}

/**
 * Evaluates user-entered or auto-filled paper scores against official historical cutoffs
 * and mandatory sectional floors.
 */
export function evaluateCutoffScore(
  spec: ExamCutoffSpec,
  paperScores: Record<string, number | null>,
): CutoffEvaluation {
  const paperDetails: PaperCheckDetail[] = spec.papers.map((paper) => {
    const raw = paperScores[paper.key];
    const score = typeof raw === 'number' && Number.isFinite(raw) ? round2(raw) : null;
    const sectionalRequiredMarks =
      paper.sectionalPct !== null ? round2((paper.maxMarks * paper.sectionalPct) / 100) : null;
    const sectionalCleared =
      score === null || sectionalRequiredMarks === null ? true : score >= sectionalRequiredMarks;
    const sectionalGap =
      score !== null && sectionalRequiredMarks !== null && score < sectionalRequiredMarks
        ? round2(sectionalRequiredMarks - score)
        : 0;
    return {
      paper,
      score,
      sectionalRequiredMarks,
      sectionalCleared,
      sectionalGap,
    };
  });

  const entered = paperDetails.filter((d) => d.score !== null);
  const enteredPaperCount = entered.length;
  const totalPaperCount = spec.papers.length;
  const isComplete = enteredPaperCount === totalPaperCount && totalPaperCount > 0;
  const totalScore = round2(entered.reduce((sum, d) => sum + (d.score ?? 0), 0));
  const failedSectionals = paperDetails.filter((d) => d.score !== null && !d.sectionalCleared);

  const gapVsAverage = round2(totalScore - spec.avgCutoff);
  const gapVsLatest = round2(totalScore - spec.latestCycle.cutoff);
  const gapVsHigh = round2(totalScore - spec.maxCutoff);

  if (enteredPaperCount === 0) {
    return {
      enteredPaperCount,
      totalPaperCount,
      isComplete: false,
      totalScore: 0,
      maxTotalMarks: spec.maxTotalMarks,
      paperDetails,
      failedSectionals: [],
      status: null,
      gapVsAverage: 0,
      gapVsLatest: 0,
      gapVsHigh: 0,
      headline: 'Enter your paper scores to check against past cutoffs',
      subline: `Recent ${spec.cycles.length}-cycle range: ${formatMarks(spec.minCutoff)} – ${formatMarks(spec.maxCutoff)} / ${spec.maxTotalMarks}`,
    };
  }

  // If any entered paper already fails a mandatory sectional floor, surface immediately
  if (failedSectionals.length > 0) {
    const firstFail = failedSectionals[0];
    return {
      enteredPaperCount,
      totalPaperCount,
      isComplete,
      totalScore,
      maxTotalMarks: spec.maxTotalMarks,
      paperDetails,
      failedSectionals,
      status: 'below',
      gapVsAverage,
      gapVsLatest,
      gapVsHigh,
      headline: 'Below Sectional Cutoff',
      subline: `Needs +${formatMarks(firstFail.sectionalGap)} marks in ${firstFail.paper.shortLabel} to clear the ${firstFail.paper.sectionalPct}% minimum (${formatMarks(firstFail.sectionalRequiredMarks ?? 0)}/${firstFail.paper.maxMarks}).`,
    };
  }

  // Partial multi-paper entry (e.g. only 1 or 2 of 3 CDS papers filled so far)
  if (!isComplete) {
    const remainingNeededForAvg = round2(Math.max(0, spec.avgCutoff - totalScore));
    const missingNames = paperDetails
      .filter((d) => d.score === null)
      .map((d) => d.paper.shortLabel)
      .join(' & ');
    return {
      enteredPaperCount,
      totalPaperCount,
      isComplete: false,
      totalScore,
      maxTotalMarks: spec.maxTotalMarks,
      paperDetails,
      failedSectionals: [],
      status: null,
      gapVsAverage,
      gapVsLatest,
      gapVsHigh,
      headline: `${formatMarks(totalScore)} / ${spec.maxTotalMarks} entered so far`,
      subline:
        remainingNeededForAvg > 0
          ? `Add ${missingNames} — need ~${formatMarks(remainingNeededForAvg)} more marks to match the ${spec.cycles.length}-cycle average (${formatMarks(spec.avgCutoff)}).`
          : `Already above the ${spec.cycles.length}-cycle average (${formatMarks(spec.avgCutoff)}) — add ${missingNames} to check sectionals.`,
    };
  }

  // Complete entry with all sectionals cleared
  // Safe Zone: clears the highest cutoff of recent cycles OR at least +5 marks above average and >= latest
  const isSafe =
    totalScore >= spec.maxCutoff || (gapVsAverage >= 5 && totalScore >= spec.latestCycle.cutoff);
  const isBelow = totalScore < spec.minCutoff;
  const status: CutoffStatus = isSafe ? 'safe' : isBelow ? 'below' : 'borderline';

  const avgSign = gapVsAverage >= 0 ? '+' : '−';
  const absAvgGap = formatMarks(Math.abs(gapVsAverage));

  let headline = '';
  let subline = '';

  if (status === 'safe') {
    headline = 'Safe Zone';
    subline =
      gapVsHigh >= 0
        ? `${avgSign}${absAvgGap} marks vs recent average (${formatMarks(spec.avgCutoff)}) · Clears every cycle since ${spec.cycles[spec.cycles.length - 1].cycle}.`
        : `${avgSign}${absAvgGap} marks above recent average (${formatMarks(spec.avgCutoff)}) · All sectionals cleared.`;
  } else if (status === 'borderline') {
    headline = 'Borderline Zone';
    subline =
      gapVsAverage >= 0
        ? `+${absAvgGap} above average (${formatMarks(spec.avgCutoff)}), within the ${formatMarks(spec.minCutoff)}–${formatMarks(spec.maxCutoff)} band · Aim for ${formatMarks(spec.maxCutoff)}+ to stay safe.`
        : `−${absAvgGap} below average (${formatMarks(spec.avgCutoff)}), inside the ${formatMarks(spec.minCutoff)}–${formatMarks(spec.maxCutoff)} band · Add +${formatMarks(Math.max(1, round2(spec.maxCutoff - totalScore)))} for Safe Zone.`;
  } else {
    headline = 'Below Cutoff';
    subline = `−${formatMarks(round2(spec.minCutoff - totalScore))} marks below the lowest recent cutoff (${formatMarks(spec.minCutoff)}) and −${absAvgGap} below average (${formatMarks(spec.avgCutoff)}).`;
  }

  return {
    enteredPaperCount,
    totalPaperCount,
    isComplete: true,
    totalScore,
    maxTotalMarks: spec.maxTotalMarks,
    paperDetails,
    failedSectionals: [],
    status,
    gapVsAverage,
    gapVsLatest,
    gapVsHigh,
    headline,
    subline,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Local Attempt History Auto-Fill & Single-Attempt Result Evaluation
// ─────────────────────────────────────────────────────────────────────────────

function mapSubjectToPaperKey(exam: ExamType, subject?: string): string | null {
  const s = (subject || '').toLowerCase();
  if (exam === 'CDS') {
    if (s.includes('english')) return 'english';
    if (s.includes('math')) return 'maths';
    if (s.includes('general knowledge') || s === 'gk' || s.includes('knowledge')) return 'gk';
    return null;
  }
  if (exam === 'NDA') {
    if (s.includes('math')) return 'maths';
    if (s.includes('gat') || s.includes('general') || s.includes('english')) return 'gat';
    return null;
  }
  if (exam === 'AFCAT') return 'written';
  if (exam === 'CAPF') return 'paper1';
  return null;
}

function getStandardQuestionsForPaper(exam: ExamType, paperKey: string): number {
  if (exam === 'CDS') return paperKey === 'maths' ? 100 : 120;
  if (exam === 'NDA') return paperKey === 'maths' ? 120 : 150;
  if (exam === 'AFCAT') return 100;
  if (exam === 'CAPF') return 125;
  return 100;
}

/**
 * Computes official net score(s) per paper from a completed timed attempt.
 * Handles both single-paper attempts and combined multi-paper attempts (e.g. full NDA).
 */
function computePaperScoresFromAttempt(result: QuizResult): Record<string, { score: number; count: number }> {
  const exam = result.config?.exam;
  if (!exam || result.config?.isTimed === false) return {};

  const questions = Array.isArray(result.questions) ? result.questions : [];
  const answers = Array.isArray(result.answers) ? result.answers : [];
  if (questions.length === 0) return {};

  const buckets: Record<string, { subject: Subject; correct: number; incorrect: number; total: number }> = {};

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q) continue;
    const subj = (q.subject || result.config.subject || 'General Knowledge') as Subject;
    const key = mapSubjectToPaperKey(exam, subj);
    if (!key) continue;

    if (!buckets[key]) {
      buckets[key] = { subject: subj, correct: 0, incorrect: 0, total: 0 };
    }
    buckets[key].total += 1;

    const ans = answers[i];
    if (ans && ans.selectedAnswer !== null) {
      if (ans.selectedAnswer === q.correctAnswer) {
        buckets[key].correct += 1;
      } else {
        buckets[key].incorrect += 1;
      }
    }
  }

  const out: Record<string, { score: number; count: number }> = {};
  for (const [paperKey, b] of Object.entries(buckets)) {
    const minThreshold = Math.floor(getStandardQuestionsForPaper(exam, paperKey) * 0.6);
    if (b.total < minThreshold) continue;
    const net = calculateNetScore(exam, b.subject, b.correct, b.incorrect);
    out[paperKey] = { score: net, count: b.total };
  }
  return out;
}

/**
 * Finds the most recent substantial full-length / PYQ timed score per paper
 * from the student's local attempt history.
 */
export function extractLatestPaperScores(
  exam: ExamType,
  results: QuizResult[],
): Record<string, AutoFilledPaperScore> {
  const sorted = [...results]
    .filter((r) => r.config?.exam === exam && r.config?.isTimed !== false)
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));

  const latest: Record<string, AutoFilledPaperScore> = {};

  for (const r of sorted) {
    const mode = r.config?.mode;
    // Skip short topic drills; focus on full PYQs, full mocks, or full-sized subject papers
    if (mode === 'topic') continue;

    const perPaper = computePaperScoresFromAttempt(r);
    for (const [paperKey, info] of Object.entries(perPaper)) {
      if (latest[paperKey]) continue;
      const labelParts: string[] = [];
      if (r.config?.pyqYear) {
        labelParts.push(`${exam} ${r.config.pyqYear}${r.config.pyqSession ? `-${r.config.pyqSession}` : ''} PYQ`);
      } else if (r.config?.mode === 'full-length' || r.config?.mode === 'full-length-dynamic') {
        labelParts.push(`${exam} Full Mock`);
      } else {
        labelParts.push(r.config?.subject || exam);
      }
      latest[paperKey] = {
        paperKey,
        score: info.score,
        date: r.date,
        questionCount: info.count,
        attemptTitle: labelParts.join(' '),
      };
    }
  }

  return latest;
}

/**
 * Produces a quiet, honest one-line historical cutoff summary for a completed
 * full-length or full PYQ test Result page. Returns null for Learn sessions or short drills.
 */
export function evaluateSingleAttemptForResult(result: QuizResult): ResultCutoffSummary | null {
  const exam = result.config?.exam;
  if (!exam || result.config?.isTimed === false) return null;
  if (result.config?.mode === 'topic') return null;

  const perPaper = computePaperScoresFromAttempt(result);
  const paperKeys = Object.keys(perPaper);
  if (paperKeys.length === 0) return null;

  const examSlug = examTypeToSlug(exam);
  const spec = getCutoffSpec(exam, getDefaultTargetKey(exam));

  // Single-paper complete exams (AFCAT, CAPF Paper I) or combined NDA attempt covering both papers
  const coversAllPapers = spec.papers.every((p) => perPaper[p.key] !== undefined);

  if (coversAllPapers) {
    const scoresMap: Record<string, number | null> = {};
    for (const p of spec.papers) {
      scoresMap[p.key] = perPaper[p.key].score;
    }
    const evalRes = evaluateCutoffScore(spec, scoresMap);
    const status: CutoffStatus = evalRes.status ?? 'borderline';
    const gapSign = evalRes.gapVsAverage >= 0 ? '+' : '−';
    const gapText = `${gapSign}${formatMarks(Math.abs(evalRes.gapVsAverage))} vs recent avg (${formatMarks(spec.avgCutoff)})`;

    const primaryKey = spec.papers[0].key;
    const examLabel = exam === 'CAPF' ? 'CAPF Paper I (General)' : `${exam} written`;

    return {
      status,
      headline: `${evalRes.headline} · ${gapText}`,
      detail: `Past ${spec.cycles.length}-cycle ${examLabel} range: ${formatMarks(spec.minCutoff)}–${formatMarks(spec.maxCutoff)} / ${spec.maxTotalMarks}`,
      examSlug,
      prefillPaperKey: primaryKey,
      prefillScore: perPaper[primaryKey].score,
      prefillTargetKey: spec.activeTargetKey,
    };
  }

  // Individual paper of a multi-paper exam (CDS English / GK / Maths, or NDA Maths / GAT)
  const paperKey = paperKeys[0];
  const paperDef = spec.papers.find((p) => p.key === paperKey);
  if (!paperDef) return null;

  const score = perPaper[paperKey].score;
  const reqPct = paperDef.sectionalPct ?? 20;
  const reqMarks = round2((paperDef.maxMarks * reqPct) / 100);
  const cleared = score >= reqMarks;

  if (!cleared) {
    const gap = round2(reqMarks - score);
    return {
      status: 'below',
      headline: `${exam} ${paperDef.shortLabel}: Below ${reqPct}% sectional (${formatMarks(score)}/${paperDef.maxMarks})`,
      detail: `Needs +${formatMarks(gap)} more marks to clear the ${formatMarks(reqMarks)}-mark sectional minimum`,
      examSlug,
      prefillPaperKey: paperKey,
      prefillScore: score,
      prefillTargetKey: spec.activeTargetKey,
    };
  }

  // Cleared sectional floor — evaluate pace against ideal per-paper share of recent average
  const shareTarget = round2((spec.avgCutoff / spec.maxTotalMarks) * paperDef.maxMarks);
  const status: CutoffStatus = score >= shareTarget + 5 ? 'safe' : 'borderline';

  return {
    status,
    headline: `${exam} ${paperDef.shortLabel}: Clears ${reqPct}% sectional (${formatMarks(score)}/${paperDef.maxMarks})`,
    detail: `Combine with your other ${exam} ${exam === 'CDS' ? 'papers' : 'paper'} to check full written cutoff`,
    examSlug,
    prefillPaperKey: paperKey,
    prefillScore: score,
    prefillTargetKey: spec.activeTargetKey,
  };
}
