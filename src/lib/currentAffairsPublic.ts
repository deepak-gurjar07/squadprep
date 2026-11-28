export const CA_CATEGORIES = [
  'national',
  'international',
  'defence',
  'sci_tech',
  'awards_sports',
  'obituaries',
] as const;

export type CACategory = (typeof CA_CATEGORIES)[number];
export type CADifficulty = 'easy' | 'medium' | 'hard';
export type CAExamTag = 'CDS' | 'NDA' | 'AFCAT' | 'CAPF';

export const CA_CATEGORY_LABEL: Record<CACategory, string> = {
  national: 'National',
  international: 'International',
  defence: 'Defence & Security',
  sci_tech: 'Science & Tech',
  awards_sports: 'Awards & Sports',
  obituaries: 'Obituaries & Notable',
};

export type PublicWeek = {
  id: string;
  slug: string;
  week_start: string;
  week_end: string;
  title: string;
  published_at: string | null;
};

export type PublicItem = {
  id: string;
  week_id: string;
  category: CACategory;
  headline: string;
  context: string;
  static_hook: string | null;
  exam_tags: CAExamTag[];
  why_it_matters: string | null;
  source_url: string | null;
  display_order: number;
};

export type PublicQuestion = {
  id: string;
  week_id: string;
  linked_item_id: string | null;
  question: string;
  options: string[];
  correct_answer: number;
  explanation: string;
  difficulty: CADifficulty | null;
  display_order: number;
};

export async function listPublishedWeeks(): Promise<PublicWeek[]> {
  return [];
}

export async function getWeekBySlug(_slug: string): Promise<PublicWeek | null> {
  return null;
}

export async function getItemsForWeek(_weekId: string): Promise<PublicItem[]> {
  return [];
}

export async function getQuestionsForWeek(_weekId: string): Promise<PublicQuestion[]> {
  return [];
}

export function formatWeekRangeDisplay(startIso: string, endIso: string): string {
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'long' });
  const yearFmt = new Intl.DateTimeFormat('en-US', { year: 'numeric' });
  if (sameMonth) {
    return `${monthFmt.format(start)} ${start.getDate()}–${end.getDate()}, ${yearFmt.format(start)}`;
  }
  const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short' });
  return `${shortMonth.format(start)} ${start.getDate()} – ${shortMonth.format(end)} ${end.getDate()}, ${yearFmt.format(end)}`;
}
