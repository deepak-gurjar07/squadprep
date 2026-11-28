import type { PYQQuestion, Question } from '@/types/exam';

export const STATIC_PYQ_SNAPSHOT_VERSION = '2026-08-17';
export const STATIC_PYQ_MANIFEST_URL = `/pyq-static/${STATIC_PYQ_SNAPSHOT_VERSION}/manifest.json`;

export interface StaticPyqPaper {
  id: string;
  exam: 'CDS' | 'NDA' | 'AFCAT';
  year: number;
  session: number;
  paper: number;
  subjects: string[];
  subjectCounts: Record<string, number>;
  count: number;
  file: string;
  sha256: string;
}

export interface StaticPyqManifest {
  schemaVersion: 1;
  snapshotVersion: string;
  fetchedAt: string;
  generatedAt: string;
  totalQuestions: number;
  papers: StaticPyqPaper[];
  subjects: StaticPyqSubject[];
}

export interface StaticPyqTopic {
  name: string;
  count: number;
  subtopics: string[];
}

export interface StaticPyqSubject {
  id: string;
  exam: 'CDS' | 'NDA' | 'AFCAT';
  subject: string;
  count: number;
  years: number[];
  topics: StaticPyqTopic[];
  file: string;
  sha256: string;
}

function isManifest(value: unknown): value is StaticPyqManifest {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<StaticPyqManifest>;
  return candidate.schemaVersion === 1
    && candidate.snapshotVersion === STATIC_PYQ_SNAPSHOT_VERSION
    && typeof candidate.totalQuestions === 'number'
    && Array.isArray(candidate.papers)
    && Array.isArray(candidate.subjects);
}

function isPyqQuestion(value: unknown): value is PYQQuestion {
  if (!isQuestion(value)) return false;
  const candidate = value as Partial<PYQQuestion>;
  return Number.isInteger(candidate.pyqYear)
    && Number.isInteger(candidate.pyqPaper);
}

function isQuestion(value: unknown): value is Question {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Question>;
  return typeof candidate.id === 'string'
    && typeof candidate.question === 'string'
    && Array.isArray(candidate.options)
    && candidate.options.length >= 2
    && Number.isInteger(candidate.correctAnswer)
    && candidate.correctAnswer! >= 0
    && candidate.correctAnswer! < candidate.options.length;
}

async function fetchStaticJson(url: string, cache: RequestCache = 'force-cache'): Promise<unknown> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Static practice data is temporarily unavailable.');
  return response.json();
}

export async function loadStaticPyqManifest(): Promise<StaticPyqManifest> {
  // The manifest is intentionally mutable while its referenced data files are
  // content-hashed. Always revalidate it so an older PWA/browser cache cannot
  // pair a previous manifest shape with a newer application bundle.
  const data = await fetchStaticJson(STATIC_PYQ_MANIFEST_URL, 'no-store');
  if (!isManifest(data)) throw new Error('Static practice data could not be verified.');
  return data;
}

export async function loadStaticPyqPaper(paper: StaticPyqPaper): Promise<Question[]> {
  const allowedPrefix = `/pyq-static/${STATIC_PYQ_SNAPSHOT_VERSION}/papers/`;
  if (!paper.file.startsWith(allowedPrefix) || paper.file.includes('..')) {
    throw new Error('Invalid static paper path.');
  }
  const data = await fetchStaticJson(paper.file);
  const questions = (data as { questions?: unknown })?.questions;
  if (!Array.isArray(questions) || !questions.every(isQuestion)) {
    throw new Error('Static paper data could not be verified.');
  }
  return questions;
}

export async function loadStaticPyqSubject(subject: StaticPyqSubject): Promise<PYQQuestion[]> {
  const allowedPrefix = `/pyq-static/${STATIC_PYQ_SNAPSHOT_VERSION}/subjects/`;
  if (!subject.file.startsWith(allowedPrefix) || subject.file.includes('..')) {
    throw new Error('Invalid static subject path.');
  }
  const data = await fetchStaticJson(subject.file);
  const questions = (data as { questions?: unknown })?.questions;
  if (!Array.isArray(questions) || !questions.every(isPyqQuestion)) {
    throw new Error('Static subject data could not be verified.');
  }
  return questions;
}

function secureRandomIndex(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const range = 0x1_0000_0000;
  const limit = range - (range % maxExclusive);
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value); while (value[0] >= limit);
  return value[0] % maxExclusive;
}

export function chooseStaticQuestions(questions: Question[], requested: number): Question[] {
  const shuffled = [...questions];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const replacement = secureRandomIndex(index + 1);
    [shuffled[index], shuffled[replacement]] = [shuffled[replacement], shuffled[index]];
  }
  return shuffled.slice(0, Math.min(Math.max(1, requested), shuffled.length));
}
