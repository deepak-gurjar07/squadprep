import type { ExamType } from '@/types/exam';

export type PyqPaperGroup = {
  year: number;
  session: number | null;
  paper: number;
  subjects: string[];
  totalQuestions: number;
};

// Convention used by paper authorities: paper number is positional and maps
// to a fixed subject for each exam. Centralised here so user UI, admin
// listings and coverage panels all agree.
const PAPER_SUBJECT: Record<ExamType, Record<number, string>> = {
  CDS:   { 1: 'English', 2: 'General Knowledge', 3: 'Elementary Mathematics' },
  NDA:   { 1: 'Mathematics', 2: 'GAT' },
  AFCAT: {},
  CAPF:  { 1: 'General Ability & Intelligence' },
};

export function getPyqPaperSubject(exam: ExamType, paper: number): string | null {
  return PAPER_SUBJECT[exam]?.[paper] ?? null;
}

/**
 * Count the papers sharing a sitting (same exam year + session). AFCAT labels
 * need this to tell a single-shift sitting from a multi-shift one — a lone
 * paper is just "Official Paper", where three shifts each get numbered.
 */
export function countShiftsInSitting(papers: PyqPaperGroup[], paper: PyqPaperGroup): number {
  return papers.filter(p => p.year === paper.year && p.session === paper.session).length;
}

/**
 * `shiftsInSitting` lets AFCAT 2026+ omit a meaningless "Shift 1" when the
 * sitting had only one paper. Optional so existing callers keep working: when
 * it is absent the shift number is always shown, which is the safe default —
 * it can look redundant, but it never hides that other shifts exist.
 */
export function formatPyqPaperLabel(
  exam: ExamType,
  paper: PyqPaperGroup,
  shiftsInSitting?: number,
): string {
  const sessionLabel = paper.session === null ? '' : ` ${paper.session}`;

  if (exam === 'AFCAT') {
    if (paper.year >= 2026) {
      // 2026 onwards are official releases. A sitting known to have exactly one
      // paper drops the shift number; otherwise every shift is numbered, so
      // shift 1 is not mistaken for the whole sitting.
      const single = shiftsInSitting !== undefined && shiftsInSitting <= 1;
      return single
        ? `AFCAT${sessionLabel} ${paper.year} Official Paper`
        : `AFCAT${sessionLabel} ${paper.year} Shift ${paper.paper} Official Paper`;
    } else {
      // Pre-2026 are memory based
      if (paper.paper === 10) {
        return `AFCAT${sessionLabel} ${paper.year} Memory Based Paper`;
      }
      return `AFCAT${sessionLabel} ${paper.year} Shift ${paper.paper} (Memory Based)`;
    }
  }

  const subject = getPyqPaperSubject(exam, paper.paper);
  const tail = subject ?? `Paper ${paper.paper}`;

  // NDA 2020: only one combined paper was held that year (no separate Session 1 & 2).
  // Show "NDA 1 & 2 2020 …" so users understand it covers both sessions.
  if (exam === 'NDA' && paper.year === 2020) {
    return `NDA 1 & 2 ${paper.year} ${tail}`.replace(/\s+/g, ' ').trim();
  }

  return `${exam}${sessionLabel} ${paper.year} ${tail}`.replace(/\s+/g, ' ').trim();
}

/**
 * Formats a short PYQ source badge for displaying alongside individual
 * questions during practice or solution review (e.g. "CDS 2 2026", "NDA 1 2025", "AFCAT 2 2026 (Shift 1)").
 */
export function formatPyqQuestionSource(q?: {
  exam?: ExamType;
  pyqYear?: number | null;
  pyqSession?: number | null;
  pyqPaper?: number | null;
  questionCode?: string | null;
}): string | null {
  if (!q) return null;

  let exam = q.exam;
  let year = q.pyqYear ?? null;
  let session = q.pyqSession ?? null;
  let paper = q.pyqPaper ?? null;

  // Fallback: parse from questionCode if year is missing (e.g. "CDS-2025-1-ENG-Q001" or "AFCAT-2026-2-S1-Q001")
  if (!year && q.questionCode) {
    const parts = q.questionCode.trim().split('-');
    if (parts.length >= 3) {
      const parsedExam = parts[0].toUpperCase() as ExamType;
      const parsedYear = parseInt(parts[1], 10);
      const parsedSession = parseInt(parts[2], 10);
      if (['CDS', 'NDA', 'AFCAT', 'CAPF'].includes(parsedExam) && !isNaN(parsedYear)) {
        if (!exam) exam = parsedExam;
        year = parsedYear;
        if (!isNaN(parsedSession)) session = parsedSession;
      }
      if (!paper && parts[3] && /^S\d+$/i.test(parts[3])) {
        paper = parseInt(parts[3].replace(/\D/g, ''), 10);
      }
    }
  }

  if (!year) return null;
  if (!exam) exam = 'CDS';

  const sessionStr = session !== null ? ` ${session}` : '';

  if (exam === 'AFCAT') {
    if (paper) {
      return `AFCAT${sessionStr} ${year} (Shift ${paper})`;
    }
    return `AFCAT${sessionStr} ${year}`;
  }

  if (exam === 'NDA' && year === 2020) {
    return `NDA 1 & 2 ${year}`;
  }

  return `${exam}${sessionStr} ${year}`;
}
