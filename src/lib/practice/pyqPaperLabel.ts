import type { ExamType } from '@/types/exam';

export type PyqPaperGroup = {
  year: number;
  session: number | null;
  paper: number;
  title?: string | null;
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
 * AFCAT began releasing official question papers from AFCAT 2 2025 onwards.
 * AFCAT 1 2025 and all earlier sittings were computer-based tests without
 * official paper releases, so all questions from those sittings are memory based.
 */
export function isOfficialAfcatSitting(year: number, session: number | null): boolean {
  return year > 2025 || (year === 2025 && (session ?? 0) >= 2);
}

/**
 * Canonical question ID / questionCode prefix for a given paper slot.
 * - Official AFCAT sittings (AFCAT 2 2025+) use `-S<shift>` (e.g. AFCAT-2026-2-S1).
 * - Pre-AFCAT 2 2025 memory-based sittings spanned multiple days with repeated
 *   "Shift 1 / Shift 2" headers, so they use `-P<paper>` (e.g. AFCAT-2022-1-P2)
 *   to keep every paper slot globally unique and avoid shift-number collisions.
 * - All other exams (CDS, NDA, CAPF) use `-P<paper>`.
 */
export function buildQuestionCodePrefix(
  exam: ExamType,
  year: number,
  session: number | null,
  paper: number,
): string {
  if (exam === 'AFCAT') {
    const slotTag = isOfficialAfcatSitting(year, session) ? `S${paper}` : `P${paper}`;
    return `AFCAT-${year}-${session ?? 1}-${slotTag}`;
  }
  return `${exam}-${year}-${session ?? 0}-P${paper}`;
}

/**
 * `shiftsInSitting` lets single-paper sittings omit a redundant paper/shift
 * number when only one paper exists for that sitting. When absent, numbering
 * is shown by default so separate papers/shifts are never confused.
 */
export function formatPyqPaperLabel(
  exam: ExamType,
  paper: PyqPaperGroup,
  shiftsInSitting?: number,
): string {
  const customTitle = paper.title?.trim();
  if (customTitle) {
    return customTitle;
  }

  const sessionLabel = paper.session === null ? '' : ` ${paper.session}`;

  if (exam === 'AFCAT') {
    const single = shiftsInSitting !== undefined && shiftsInSitting <= 1;
    if (isOfficialAfcatSitting(paper.year, paper.session)) {
      return single
        ? `AFCAT${sessionLabel} ${paper.year} Official Paper`
        : `AFCAT${sessionLabel} ${paper.year} Shift ${paper.paper} Official Paper`;
    }

    // Pre-AFCAT 2 2025 sittings ran across multiple days/shifts and are all memory based.
    // Number them as Memory Based Paper 1, 2, 3... so multi-day sittings (up to 9 papers)
    // stay distinct without showing misleading "Shift 3 / Shift 4" labels.
    if (paper.paper === 10 || single) {
      return `AFCAT${sessionLabel} ${paper.year} Memory Based Paper`;
    }
    return `AFCAT${sessionLabel} ${paper.year} Memory Based Paper ${paper.paper}`;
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
 * questions during practice or solution review (e.g. "CDS 2 2026", "NDA 1 2025",
 * "AFCAT 2 2026 (Shift 1)", or "AFCAT 1 2022 (Memory Based · Paper 1)").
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

  // Fallback: parse from questionCode if year is missing (e.g. "CDS-2025-1-ENG-Q001", "AFCAT-2026-2-S1-Q001", or "AFCAT-2022-1-P2-Q001")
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
      if (!paper && parts[3] && /^[SP]\d+$/i.test(parts[3])) {
        paper = parseInt(parts[3].replace(/\D/g, ''), 10);
      }
    }
  }

  if (!year) return null;
  if (!exam) exam = 'CDS';

  const sessionStr = session !== null ? ` ${session}` : '';

  if (exam === 'AFCAT') {
    if (isOfficialAfcatSitting(year, session)) {
      return paper ? `AFCAT${sessionStr} ${year} (Shift ${paper})` : `AFCAT${sessionStr} ${year}`;
    }
    if (paper && paper !== 10) {
      return `AFCAT${sessionStr} ${year} (Memory Based · Paper ${paper})`;
    }
    return `AFCAT${sessionStr} ${year} (Memory Based)`;
  }

  if (exam === 'NDA' && year === 2020) {
    return `NDA 1 & 2 ${year}`;
  }

  return `${exam}${sessionStr} ${year}`;
}
