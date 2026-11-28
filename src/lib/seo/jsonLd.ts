export interface QuestionLdInput {
  questionCode: string;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  exam: string;
  subject: string;
  topic: string;
  subtopic?: string | null;
  pyqYear?: number | null;
  updatedAt?: string | null;
}

const SITE_ORIGIN = 'https://squadprep.vercel.app';

export function questionUrl(questionCode: string): string {
  return `${SITE_ORIGIN}/questions/${questionCode.toLowerCase()}`;
}

function stripMarkupForText(input: string): string {
  return input
    .replace(/\$[^$]*\$/g, '')
    .replace(/\\[a-zA-Z]+\{[^}]*\}/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function questionPlainText(input: QuestionLdInput): string {
  return stripMarkupForText(input.question);
}

export function buildPageTitle(input: QuestionLdInput): string {
  const stem = questionPlainText(input);
  const truncated = stem.length > 70 ? `${stem.slice(0, 67)}...` : stem;
  return `${truncated} | ${input.exam} ${input.pyqYear ?? ''} PYQ | SquadPrep`.replace(/\s+/g, ' ').trim();
}

export function buildMetaDescription(input: QuestionLdInput): string {
  const stem = questionPlainText(input);
  const correct = input.options[input.correctAnswer]
    ? stripMarkupForText(input.options[input.correctAnswer])
    : '';
  const tail = correct ? ` Answer: ${correct}.` : '';
  const prefix = `${input.exam} ${input.pyqYear ?? ''} ${input.subject} PYQ.`.replace(/\s+/g, ' ').trim();
  const full = `${prefix} ${stem}${tail}`;
  return full.length > 158 ? `${full.slice(0, 155)}...` : full;
}

export function buildQuestionJsonLd(input: QuestionLdInput): object {
  const url = questionUrl(input.questionCode);
  const stem = questionPlainText(input);
  const correctText = input.options[input.correctAnswer] ?? '';
  const suggestedAnswers = input.options
    .map((opt, i) => ({ opt, i }))
    .filter(({ i }) => i !== input.correctAnswer)
    .map(({ opt }) => ({
      '@type': 'Answer',
      text: stripMarkupForText(opt),
    }));

  return {
    '@context': 'https://schema.org',
    '@type': 'QAPage',
    mainEntity: {
      '@type': 'Question',
      name: stem,
      text: stem,
      answerCount: 1,
      dateCreated: input.updatedAt ?? undefined,
      author: { '@type': 'Organization', name: 'SquadPrep' },
      acceptedAnswer: {
        '@type': 'Answer',
        text: `${stripMarkupForText(correctText)}. ${stripMarkupForText(input.explanation)}`,
        url,
        upvoteCount: 1,
        author: { '@type': 'Organization', name: 'SquadPrep' },
      },
      suggestedAnswer: suggestedAnswers.length > 0 ? suggestedAnswers : undefined,
    },
  };
}

export function jsonLdScriptContent(input: QuestionLdInput): string {
  return JSON.stringify(buildQuestionJsonLd(input)).replace(/<\/script/gi, '<\\/script');
}
