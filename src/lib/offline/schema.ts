import { z } from 'zod';

export const ExamTypeSchema = z.enum(['CDS', 'NDA', 'AFCAT', 'CAPF']);

export const SubjectSchema = z.enum([
  'English',
  'General Knowledge',
  'Elementary Mathematics',
  'GAT',
  'Mathematics',
  'Reasoning',
  'Full',
  'General Ability & Intelligence',
]);

export const DifficultySchema = z.enum(['easy', 'medium', 'hard', 'exam-level']);

export const GatPartSchema = z.enum(['A', 'B']).nullable().optional();

export const QuestionItemSchema = z
  .object({
    id: z.string().min(1, 'Question ID is required'),
    questionCode: z.string().min(1).nullable().optional(),
    paperId: z.string().min(1).nullable().optional(),
    exam: ExamTypeSchema,
    subject: SubjectSchema,
    part: GatPartSchema,
    topic: z.string().min(1, 'Topic is required'),
    subtopic: z.string().nullable().optional(),
    difficulty: DifficultySchema.default('medium'),
    passage: z.string().nullable().optional(),
    image_url: z.string().nullable().optional(),
    passage_image_url: z.string().nullable().optional(),
    explanation_image_url: z.string().nullable().optional(),
    question_image_urls: z.array(z.string()).nullable().optional(),
    option_image_urls: z.array(z.string().nullable()).nullable().optional(),
    question: z.string(),
    options: z
      .array(z.string())
      .min(2, 'At least 2 options are required')
      .max(6, 'At most 6 options allowed'),
    correctAnswer: z.number().int().min(0),
    explanation: z.string().default(''),
    pyqYear: z.number().int().min(1990).max(2100).optional(),
    pyqSession: z.number().int().min(1).max(4).nullable().optional(),
    pyqPaper: z.number().int().min(1).max(10).optional(),
    mockId: z.string().min(1).nullable().optional(),
  })
  .superRefine((q, ctx) => {
    const hasStemImage = Boolean(
      q.image_url?.trim() ||
        (Array.isArray(q.question_image_urls) && q.question_image_urls.some((u) => u.trim().length > 0)),
    );
    if (q.question.trim().length < 3 && !hasStemImage) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['question'],
        message: 'Question text must be at least 3 characters (or include a diagram image)',
      });
    }

    if (q.correctAnswer >= q.options.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctAnswer'],
        message: `correctAnswer (${q.correctAnswer}) must be less than options.length (${q.options.length})`,
      });
    }
  });

export const PackFileSchema = z.object({
  version: z.union([z.number(), z.string()]).optional(),
  packId: z.string().min(1).optional(),
  paperId: z.string().min(1).optional(),
  pool: z.enum(['pyq', 'mock', 'practice']).optional(),
  title: z.string().min(1).optional(),
  questions: z.array(QuestionItemSchema).min(1, 'Pack must contain at least one question'),
});

export const ManifestPaperSchema = z.object({
  id: z.string().min(1),
  exam: ExamTypeSchema,
  pool: z.enum(['pyq', 'mock', 'practice']).optional(),
  year: z.number().int().optional(),
  session: z.number().int().nullable().optional(),
  paper: z.number().int().optional(),
  mockId: z.string().optional(),
  title: z.string().optional(),
  subjects: z.array(z.string()),
  subjectCounts: z.record(z.string(), z.number().int().nonnegative()).default({}),
  count: z.number().int().nonnegative(),
  file: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i, 'Expected 64-char SHA-256 hex digest'),
});

export const ManifestSubjectSchema = z.object({
  id: z.string().min(1),
  exam: ExamTypeSchema,
  pool: z.enum(['pyq', 'mock', 'practice']).optional(),
  subject: z.string().min(1),
  count: z.number().int().nonnegative(),
  years: z.array(z.number().int()).optional(),
  paperIds: z.array(z.string()).optional(),
  topics: z
    .array(
      z.object({
        name: z.string(),
        count: z.number().int().nonnegative(),
        subtopics: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  file: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i, 'Expected 64-char SHA-256 hex digest'),
});

export const ManifestSchema = z.object({
  schemaVersion: z.union([z.number(), z.string()]),
  snapshotVersion: z.string().min(1),
  fetchedAt: z.string().optional(),
  generatedAt: z.string().optional(),
  sourceCounts: z.record(z.string(), z.number().int().nonnegative()).optional(),
  totalQuestions: z.number().int().nonnegative(),
  papers: z.array(ManifestPaperSchema).default([]),
  subjects: z.array(ManifestSubjectSchema).default([]),
});

export type CanonicalManifest = z.infer<typeof ManifestSchema>;
export type CanonicalManifestPaper = z.infer<typeof ManifestPaperSchema>;
export type CanonicalManifestSubject = z.infer<typeof ManifestSubjectSchema>;
export type CanonicalPackFile = z.infer<typeof PackFileSchema>;

export async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export function validateQuestionPayload(candidate: unknown): {
  valid: boolean;
  issues: ValidationIssue[];
} {
  const res = QuestionItemSchema.safeParse(candidate);
  if (!res.success) {
    return {
      valid: false,
      issues: res.error.issues.map((i) => ({
        path: i.path.join('.') || 'root',
        message: i.message,
      })),
    };
  }
  const issues: ValidationIssue[] = [];
  res.data.options.forEach((opt, idx) => {
    const optImg = res.data.option_image_urls?.[idx];
    const hasOptImage = typeof optImg === 'string' && optImg.trim().length > 0;
    if (opt.trim().length === 0 && !hasOptImage) {
      issues.push({
        path: `options.${idx}`,
        message: 'Option cannot be empty (add text or an option image)',
      });
    }
  });
  return { valid: issues.length === 0, issues };
}

export function validatePackPayload(candidate: unknown): {
  valid: boolean;
  issues: ValidationIssue[];
} {
  const res = PackFileSchema.safeParse(candidate);
  if (!res.success) {
    return {
      valid: false,
      issues: res.error.issues.map((i) => ({
        path: i.path.join('.') || 'root',
        message: i.message,
      })),
    };
  }
  const seenIds = new Set<string>();
  const issues: ValidationIssue[] = [];
  res.data.questions.forEach((q, idx) => {
    if (seenIds.has(q.id)) {
      issues.push({ path: `questions.${idx}.id`, message: `Duplicate question ID: ${q.id}` });
    }
    seenIds.add(q.id);
  });
  return { valid: issues.length === 0, issues };
}
