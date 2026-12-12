export type AskAiLanguageId =
  | 'en'
  | 'hinglish'
  | 'hi'
  | 'mr'
  | 'ta'
  | 'te'
  | 'bn'
  | 'gu'
  | 'kn'
  | 'ml'
  | 'pa'
  | 'or';

export interface AskAiLanguageOption {
  id: AskAiLanguageId;
  label: string;
  shortLabel: string;
  englishName: string;
  nativeName?: string;
}

export const ASK_AI_LANGUAGES: AskAiLanguageOption[] = [
  { id: 'en', label: 'English', shortLabel: 'English', englishName: 'English' },
  { id: 'hinglish', label: 'Hinglish', shortLabel: 'Hinglish', englishName: 'Hinglish' },
  { id: 'hi', label: 'Hindi (हिंदी)', shortLabel: 'हिंदी', englishName: 'Hindi', nativeName: 'हिंदी' },
  { id: 'mr', label: 'Marathi (मराठी)', shortLabel: 'मराठी', englishName: 'Marathi', nativeName: 'मराठी' },
  { id: 'ta', label: 'Tamil (தமிழ்)', shortLabel: 'தமிழ்', englishName: 'Tamil', nativeName: 'தமிழ்' },
  { id: 'te', label: 'Telugu (తెలుగు)', shortLabel: 'తెలుగు', englishName: 'Telugu', nativeName: 'తెలుగు' },
  { id: 'bn', label: 'Bengali (বাংলা)', shortLabel: 'বাংলা', englishName: 'Bengali', nativeName: 'বাংলা' },
  { id: 'gu', label: 'Gujarati (ગુજરાતી)', shortLabel: 'ગુજરાતી', englishName: 'Gujarati', nativeName: 'ગુજરાતી' },
  { id: 'kn', label: 'Kannada (ಕನ್ನಡ)', shortLabel: 'ಕನ್ನಡ', englishName: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { id: 'ml', label: 'Malayalam (മലയാളം)', shortLabel: 'മലയാളം', englishName: 'Malayalam', nativeName: 'മലയാളം' },
  { id: 'pa', label: 'Punjabi (ਪੰਜਾਬੀ)', shortLabel: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ' },
  { id: 'or', label: 'Odia (ଓଡ଼ିଆ)', shortLabel: 'ଓଡ଼ିଆ', englishName: 'Odia', nativeName: 'ଓଡ଼ିଆ' },
];

const STORAGE_KEY = 'squadprep_ask_ai_lang_v1';
export const ASK_AI_LANG_EVENT = 'squadprep:ask-ai-lang-updated';

const VALID_IDS = new Set<string>(ASK_AI_LANGUAGES.map((l) => l.id));

export function getAskAiLanguage(): AskAiLanguageId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && VALID_IDS.has(raw)) {
      return raw as AskAiLanguageId;
    }
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveAskAiLanguage(lang: AskAiLanguageId): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ASK_AI_LANG_EVENT));
    }
  } catch {
    // ignore
  }
}

export function getLanguageMeta(lang: AskAiLanguageId): AskAiLanguageOption {
  return ASK_AI_LANGUAGES.find((item) => item.id === lang) ?? ASK_AI_LANGUAGES[0];
}

/**
 * Produces a clear language directive for the Ask AI system prompt so the tutor
 * explains concepts in the student's chosen language while keeping exam terms,
 * math formulas, and option labels accurate to the English exam paper.
 */
export function buildLanguageDirective(lang: AskAiLanguageId): string {
  if (lang === 'en') {
    return 'Reply in clear, simple English (even if earlier messages used another language).';
  }
  if (lang === 'hinglish') {
    return (
      'IMPORTANT: Always reply in natural, conversational Hinglish (everyday Hindi written in Latin/English letters, like an Indian classroom teacher explaining clearly), even if earlier messages in this chat were in English. ' +
      'Keep official exam terms, formulas, LaTeX math, English grammar/vocabulary words being tested, and option labels (A/B/C/D) in English so the student can match them directly to the exam paper.'
    );
  }
  const meta = getLanguageMeta(lang);
  const label = meta.nativeName ? `${meta.englishName} (${meta.nativeName})` : meta.englishName;
  return (
    `IMPORTANT: Always reply in clear, natural ${label}, even if earlier messages in this chat were in English or another language. ` +
    'Keep official defence-exam technical terms, formulas, LaTeX math, English grammar/vocabulary words being tested, and option labels (A/B/C/D) in English (with brief translation where helpful) so the student can easily map them to the exam paper.'
  );
}

/**
 * Appends a concise language reminder to the outgoing latest user turn sent to
 * the model API (never shown in the UI or stored in chat history). Free and
 * smaller models strongly anchor on earlier assistant turns and English
 * follow-up prompts; reinforcing the language on the latest turn ensures
 * follow-ups reliably respond in the selected language.
 */
export function appendTurnLanguageHint(
  userMessage: string,
  lang: AskAiLanguageId,
  hasPriorAssistantTurn: boolean,
): string {
  if (lang === 'en') {
    if (!hasPriorAssistantTurn) return userMessage;
    return `${userMessage}\n\n[Reply in clear English, even if earlier messages used another language.]`;
  }
  if (lang === 'hinglish') {
    return `${userMessage}\n\n[Reply in natural conversational Hinglish (Hindi written in English/Latin letters), even if earlier messages or this prompt are in English. Keep official exam terms, formulas, LaTeX math, tested English words, and A/B/C/D labels in English.]`;
  }
  const meta = getLanguageMeta(lang);
  const label = meta.nativeName ? `${meta.englishName} (${meta.nativeName})` : meta.englishName;
  return `${userMessage}\n\n[Reply in natural ${label} script, even if earlier messages or this prompt are in English. Keep official exam terms, formulas, LaTeX math, tested English words, and A/B/C/D labels in English.]`;
}

