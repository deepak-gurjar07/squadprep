export interface QuickPromptQuestionInput {
  subject?: string;
  topic?: string;
  subtopic?: string | null;
  passage?: string | null;
  correctAnswer?: number | null;
}

function optionLetter(index: number | null | undefined): string {
  if (typeof index !== 'number' || !Number.isFinite(index) || index < 0) return '?';
  return String.fromCharCode(65 + index);
}

const MATH_TOPIC_RE =
  /\b(math|algebra|arithmetic|geometry|mensuration|number system|statistics|probability|trigonometry|calculus|matric|determinant|vector|quantitative|numerical)\b/i;

const REASONING_RE = /\b(reasoning|aptitude|logical|syllogism|coding|blood relation|direction sense|analogy|series)\b/i;
const NON_VERBAL_RE = /\b(non-verbal|non verbal|mirror|embedded|figure|cube|dice|image series|pattern completion)\b/i;

const ENGLISH_TOPIC_RE =
  /\b(english|grammar|vocabulary|reading comprehension|comprehension|sentence structure|ordering|error detection|spotting error|cloze|idiom|synonym|antonym)\b/i;
const VOCAB_RE = /\b(vocab|synonym|antonym|idiom|phrase|homophone|homonym|confusable|one word)\b/i;
const GRAMMAR_RE = /\b(grammar|usage|error|spotting|preposition|voice|narration|article|determiner|parts of speech|cloze|fill in the blank|sentence improvement|tense)\b/i;
const ORDERING_RE = /\b(ordering|sentence structure|connector|para-jumble|parajumble|rearrangement|sentence completion)\b/i;
const RC_RE = /\b(comprehension|passage|main idea|inference|author.?s tone)\b/i;

const PHYSICS_CHEM_RE = /\b(physics|chemistry)\b/i;
const FORMULA_SCIENCE_RE =
  /\b(physics|motion|kinematics|heat|thermodynamics|optics|light|electricity|magnetism|waves|sound|modern physics|atomic|chemical reaction|stoichiometry|mole|solution)\b/i;
const BIO_TECH_RE = /\b(biology|science\s*&\s*tech|computer science|biotechnology|ecology|physiology|genetics|cell)\b/i;
const POLITY_ECON_RE = /\b(polity|constitution|economics|economy|fiscal|monetary|banking|parliament|judiciary|fundamental rights)\b/i;
const GK_FACTUAL_RE = /\b(history|geography|defence|defense|current affairs|general knowledge|general studies|\bgat\b|\bgk\b|art|culture|sports)\b/i;

/**
 * Generates 4 context-aware quick prompts tailored to the question's subject,
 * topic, subtopic, passage presence, and whether the user got it wrong.
 */
export function buildContextAwareQuickPrompts(
  question: QuickPromptQuestionInput,
  selectedAnswer?: number | null,
): string[] {
  const subject = (question.subject || '').trim();
  const topic = (question.topic || '').trim();
  const subtopic = (question.subtopic || '').trim();
  const topicAndSub = `${topic} ${subtopic}`.trim();
  const combined = `${subject} ${topic} ${subtopic}`.trim();

  const answeredWrong =
    selectedAnswer !== undefined &&
    selectedAnswer !== null &&
    selectedAnswer >= 0 &&
    selectedAnswer !== question.correctAnswer;

  const wrongLetter = optionLetter(selectedAnswer);
  const correctLetter = optionLetter(question.correctAnswer);

  // 1. Mathematics (step-by-step + exam shortcuts make high sense here)
  if (MATH_TOPIC_RE.test(topicAndSub) || /\bmath/i.test(subject)) {
    return [
      'Solve this step-by-step in a simple way.',
      'Is there a faster exam shortcut or option-elimination trick?',
      answeredWrong
        ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is actually right and why?`
        : 'What key formula or concept should I remember for this?',
      'Give me 1 similar practice problem to test myself.',
    ];
  }

  // 2. Reasoning (logic/pattern breakdown + speed tricks)
  if (REASONING_RE.test(combined)) {
    if (NON_VERBAL_RE.test(topicAndSub)) {
      return [
        'Break down the visual pattern or rule clearly.',
        'What quick elimination trick helps spot the right figure faster?',
        answeredWrong
          ? `Compare option ${wrongLetter} vs. ${correctLetter} — which actually fits the pattern?`
          : 'Why do the other options break the pattern?',
        'What common traps should I watch out for in this type?',
      ];
    }
    return [
      'Explain the logic and steps to crack this pattern.',
      'Is there a quick exam shortcut or trick for this type?',
      answeredWrong
        ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is actually right and why?`
        : 'Why are the other options ruled out?',
      'Give me 1 similar reasoning question to practice.',
    ];
  }

  // 3. English (check topic/subtopic first so NDA GAT English questions match cleanly)
  if (ENGLISH_TOPIC_RE.test(topicAndSub) || /\benglish\b/i.test(subject)) {
    // 3a. Reading Comprehension / Passage-based
    if (RC_RE.test(topicAndSub) || Boolean(question.passage && question.passage.trim())) {
      return [
        'Point out the exact clue in the passage that proves the answer.',
        answeredWrong
          ? `Compare option ${wrongLetter} vs. ${correctLetter} against the passage — which fits best?`
          : 'Why are the other options distractors or out of scope?',
        'Summarize the main idea and tone of this passage in 3 lines.',
        'How can I spot this type of RC question faster in the exam?',
      ];
    }

    // 3b. Vocabulary (Synonyms, Antonyms, Idioms, Confusable Words)
    if (VOCAB_RE.test(topicAndSub)) {
      return [
        'Explain the exact meaning with a simple example sentence.',
        'Give me a quick memory trick (mnemonic) or root word for this.',
        answeredWrong
          ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is the better match and why?`
          : 'Explain the meanings of all 4 options so I learn them too.',
        'Share 2–3 closely related high-frequency exam words.',
      ];
    }

    // 3c. Sentence Ordering / Connectors / Completion
    if (ORDERING_RE.test(topicAndSub)) {
      return [
        'Explain the logical flow and linking clues between the parts.',
        'What quick connector or pronoun trick helps solve ordering faster?',
        answeredWrong
          ? `Compare option ${wrongLetter} vs. ${correctLetter} for sentence flow — which works better?`
          : 'Why do the other options break the sentence flow?',
        'Give me 1 similar ordering question to practice.',
      ];
    }

    // 3d. Grammar / Usage & Error Detection
    if (GRAMMAR_RE.test(topicAndSub)) {
      return [
        'Explain the exact grammar rule behind the correct answer.',
        answeredWrong
          ? `Compare option ${wrongLetter} vs. ${correctLetter} grammatically — which is actually right?`
          : 'Why are the other options grammatically incorrect?',
        'What common exam exceptions or traps apply to this rule?',
        'Give me 1 quick practice sentence on the same grammar rule.',
      ];
    }

    // 3e. Generic English
    return [
      'Explain the language rule or meaning behind the correct answer.',
      answeredWrong
        ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is actually right and why?`
        : 'Why are the other options incorrect?',
      'Give a simple example so this sticks in memory.',
      'Give me 1 similar English practice question.',
    ];
  }

  // 4. Physics & Chemistry (conceptual explanation + formula/shortcut only where relevant)
  if (PHYSICS_CHEM_RE.test(topicAndSub)) {
    return [
      'Explain the scientific concept behind this in simple words.',
      FORMULA_SCIENCE_RE.test(topicAndSub)
        ? 'Is there a quick formula, law, or shortcut to recall for this?'
        : 'Give a quick memory trick or everyday example for this concept.',
      answeredWrong
        ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is scientifically right and why?`
        : 'Why are the other options scientifically incorrect?',
      'What other exam facts are commonly asked from this topic?',
    ];
  }

  // 5. Biology, Science & Tech, Computer Science
  if (BIO_TECH_RE.test(topicAndSub)) {
    return [
      'Explain this concept simply without heavy jargon.',
      'Give me a quick mnemonic or memory trick to remember this.',
      answeredWrong
        ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is actually right and why?`
        : 'Briefly clarify what the other options actually refer to.',
      'List 3 high-yield exam facts closely related to this topic.',
    ];
  }

  // 6. Polity & Economics
  if (POLITY_ECON_RE.test(topicAndSub)) {
    return [
      'Explain this provision or concept in plain language.',
      answeredWrong
        ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is actually right and why?`
        : 'Compare the other options—students often confuse these.',
      'Give a quick way to remember the key Articles, terms, or differences.',
      'What related follow-up question could appear in the exam?',
    ];
  }

  // 7. History, Geography, Defence, Current Affairs, General Knowledge
  if (GK_FACTUAL_RE.test(combined)) {
    return [
      'Give the key background story and facts behind this answer.',
      'Give me a quick memory hook or timeline trick to remember this.',
      answeredWrong
        ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is factually right and why?`
        : 'Briefly explain what the other options are known for.',
      'Share 3 closely related high-yield facts asked in defence exams.',
    ];
  }

  // 8. Generic fallback (when subject/topic metadata is absent)
  return [
    'Explain this clearly in simpler terms.',
    answeredWrong
      ? `Compare option ${wrongLetter} vs. ${correctLetter} — which is actually right and why?`
      : 'Why are the other options incorrect?',
    'What is the key takeaway I should remember for the exam?',
    'Give me 1 similar practice question to test myself.',
  ];
}

const PRACTICE_REQUEST_RE =
  /\b(practice|test myself|quiz me|similar.*(?:question|problem|ordering)|follow-up question|tougher question)\b/i;

/**
 * Builds up to 3 smart follow-up prompts shown after an AI reply.
 * Adapts to whether the student just asked for a practice question, keeps
 * unused subject-aware prompts handy, and filters out anything already asked.
 */
export function buildFollowUpQuickPrompts(
  question: QuickPromptQuestionInput,
  selectedAnswer: number | null | undefined,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
): string[] {
  const userMessages = messages.filter((m) => m.role === 'user');
  if (userMessages.length === 0) return [];

  const askedSet = new Set(userMessages.map((m) => m.content.trim().toLowerCase()));
  const lastUserPrompt = userMessages[userMessages.length - 1].content.trim();

  const subject = (question.subject || '').trim();
  const topic = (question.topic || '').trim();
  const subtopic = (question.subtopic || '').trim();
  const topicAndSub = `${topic} ${subtopic}`.trim();
  const combined = `${subject} ${topic} ${subtopic}`.trim();

  const candidates: string[] = [];

  // If the user just asked for a practice question, offer natural next steps first
  if (PRACTICE_REQUEST_RE.test(lastUserPrompt)) {
    candidates.push(
      'Give me a hint first before revealing the answer.',
      'Show the answer and short explanation for that practice question.',
      'Give me 1 more slightly tougher question like this.',
    );
  }

  // Include unused initial context-aware prompts (skip the very first generic explain if already discussed)
  const initialPrompts = buildContextAwareQuickPrompts(question, selectedAnswer);
  for (const prompt of initialPrompts) {
    if (!askedSet.has(prompt.trim().toLowerCase())) {
      candidates.push(prompt);
    }
  }

  // Add natural second-turn follow-ups matched to the subject/topic
  if (MATH_TOPIC_RE.test(topicAndSub) || /\bmath/i.test(subject) || REASONING_RE.test(combined)) {
    candidates.push(
      'Explain that again in even simpler steps.',
      'What common exam mistake should I avoid here?',
      'Summarize the key formula or trick in 2 lines for my notes.',
    );
  } else if (ENGLISH_TOPIC_RE.test(topicAndSub) || /\benglish\b/i.test(subject)) {
    candidates.push(
      'Summarize the key rule or meaning in 1 line for revision.',
      'Give me 2 quick examples so this sticks in memory.',
      'Quiz me with 1 quick practice question on this.',
    );
  } else {
    candidates.push(
      'Summarize this into 3 crisp bullet points for quick revision.',
      'What tricky follow-up question could appear on this topic?',
      'Quiz me with 1 quick MCQ to test my recall.',
    );
  }

  const unique: string[] = [];
  const seen = new Set(askedSet);
  for (const item of candidates) {
    const key = item.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= 3) break;
  }

  return unique;
}

