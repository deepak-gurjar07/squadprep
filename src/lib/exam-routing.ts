import type { ExamType } from '@/types/exam';
import type { QuizConfig } from '@/types/exam';

const EXAM_SLUG_TO_TYPE: Record<string, ExamType> = {
  cds: 'CDS',
  nda: 'NDA',
  afcat: 'AFCAT',
  capf: 'CAPF',
};

const EXAM_TYPE_TO_SLUG: Record<ExamType, string> = {
  CDS: 'cds',
  NDA: 'nda',
  AFCAT: 'afcat',
  CAPF: 'capf',
};

export type ExamSectionSlug =
  | 'full-mocks'
  | 'topic-wise-mocks'
  | 'pyq-year-wise'
  | 'pyq-topic-wise';

const EXAM_SECTION_LABELS: Record<ExamSectionSlug, string> = {
  'full-mocks': 'Full-Length Mocks',
  'topic-wise-mocks': 'Topic-wise Mocks',
  'pyq-year-wise': 'Year-wise PYQs',
  'pyq-topic-wise': 'Topic-wise PYQs',
};

export function examSlugToType(slug?: string): ExamType | null {
  if (!slug) return null;
  return EXAM_SLUG_TO_TYPE[slug.toLowerCase()] ?? null;
}

export function examTypeToSlug(exam: ExamType): string {
  return EXAM_TYPE_TO_SLUG[exam];
}

export function isExamSectionSlug(value?: string): value is ExamSectionSlug {
  return value === 'full-mocks' || value === 'topic-wise-mocks' || value === 'pyq-year-wise' || value === 'pyq-topic-wise';
}

export function getExamSectionLabel(section: ExamSectionSlug): string {
  return EXAM_SECTION_LABELS[section];
}

export function sectionSlugToPracticeParams(section: ExamSectionSlug): { mode: 'full' | 'custom' | 'pyq'; pyqVariant?: 'full' | 'custom' } {
  switch (section) {
    case 'full-mocks':
      return { mode: 'full' };
    case 'topic-wise-mocks':
      return { mode: 'custom' };
    case 'pyq-year-wise':
      return { mode: 'pyq', pyqVariant: 'full' };
    case 'pyq-topic-wise':
      return { mode: 'pyq', pyqVariant: 'custom' };
    default:
      return { mode: 'full' };
  }
}

export function practiceStateToSectionSlug(mode: 'full' | 'custom' | 'pyq', pyqVariant: 'full' | 'custom'): ExamSectionSlug {
  if (mode === 'full') return 'full-mocks';
  if (mode === 'custom') return 'topic-wise-mocks';
  return pyqVariant === 'full' ? 'pyq-year-wise' : 'pyq-topic-wise';
}

export function quizConfigToSectionSlug(config: QuizConfig): ExamSectionSlug {
  if (config.mode === 'pyq') {
    return config.pyqVariant === 'custom' ? 'pyq-topic-wise' : 'pyq-year-wise';
  }
  if (config.mode === 'full-length' || config.mode === 'full-length-dynamic') {
    return 'full-mocks';
  }
  return 'topic-wise-mocks';
}

export function quizConfigToSectionPath(config: QuizConfig): string {
  return `/exams/${examTypeToSlug(config.exam)}/${quizConfigToSectionSlug(config)}`;
}

