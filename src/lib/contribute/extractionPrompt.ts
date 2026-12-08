import type { CanonicalManifest } from '@/lib/offline/schema';
import { buildQuestionCodePrefix, isOfficialAfcatSitting } from '@/lib/practice/pyqPaperLabel';
import type { ExamType, Subject } from '@/types/exam';

export interface TopicTaxonomyEntry {
  name: string;
  subtopics: string[];
}

export type ExamTaxonomyMap = Partial<Record<ExamType, Record<string, TopicTaxonomyEntry[]>>>;

const SUBJECTS_BY_EXAM: Record<ExamType, Subject[]> = {
  CDS: ['English', 'General Knowledge', 'Elementary Mathematics'],
  NDA: ['Mathematics', 'GAT'],
  AFCAT: ['English', 'General Knowledge', 'Mathematics', 'Reasoning'],
  CAPF: ['General Ability & Intelligence'],
};

/**
 * Fallback taxonomies used when the manifest hasn't loaded yet (or for CAPF).
 * Whenever manifest.json is available, live manifest topics take precedence so
 * the AI prompt always matches the exact topic/subtopic labels in the bank.
 */
const FALLBACK_TAXONOMY: ExamTaxonomyMap = {
  AFCAT: {
    English: [
      { name: 'Grammar', subtopics: ['Articles & Determiners', 'Cloze Test', 'Fill in the Blanks', 'Narration', 'Prepositions', 'Subject-Verb Agreement', 'Voice'] },
      { name: 'Reading Comprehension', subtopics: ['Direct Detail', 'Inference & Conclusion', 'Main Idea & Theme'] },
      { name: 'Sentence Structure & Ordering', subtopics: ['Ordering of Sentences', 'Sentence Completion'] },
      { name: 'Usage & Error Detection', subtopics: ['Sentence Improvement', 'Spotting Errors'] },
      { name: 'Vocabulary', subtopics: ['Antonyms', 'Confusable Words', 'Fill in the Blanks', 'Homophones & Homonyms', 'Idioms & Phrases', 'One-Word Substitution', 'Synonyms'] },
    ],
    'General Knowledge': [
      { name: 'Biology', subtopics: ['Cell Biology', 'Human Physiology & Anatomy', 'Plant Biology & Physiology'] },
      { name: 'Chemistry', subtopics: ['Everyday & Applied Chemistry', 'Inorganic Chemistry', 'Organic Chemistry & Hydrocarbons'] },
      { name: 'Current Affairs', subtopics: ['Awards & Honours', 'Books & Authors', 'Defence', 'Government Schemes & Programmes', 'Important Days & Events', 'International Affairs', 'National Affairs', 'Organisations & Institutions', 'Persons in News', 'Science & Space', 'Sports', 'Summits & Conferences'] },
      { name: 'Defence', subtopics: ['Aircraft & Air Force', 'Army & Land Forces', 'Awards & Ranks', 'Defence Organisation & Structure', 'Military Exercises', 'Weapons & Missile Systems', 'World Defence'] },
      { name: 'Economics', subtopics: ['External Sector', 'Fiscal Policy & Budget', 'Money, Banking & Finance'] },
      { name: 'Geography', subtopics: ['Climatology', 'Environment & Ecology', 'Geomorphology', 'Indian Agriculture', 'Indian Drainage', 'Indian Economic Geography', 'Indian Physiography', 'Oceanography', 'World Geography'] },
      { name: 'History', subtopics: ['Advent of Europeans & British Expansion', 'Art, Culture & Architecture', 'Bhakti & Sufi Movements', 'Delhi Sultanate & Mughals', 'Freedom Struggle', 'Gupta & Post-Gupta', 'Prehistory & Indus Valley', 'Socio-Religious Reforms', 'Vedic & Mahajanapadas', 'World History'] },
      { name: 'Physics', subtopics: ['Gravitation', 'Heat & Thermodynamics', 'Laws of Motion', 'Light & Optics', 'Modern Physics', 'Units & Measurement'] },
      { name: 'Polity', subtopics: ['Centre-State Relations & Schedules', 'Constitutional & Statutory Bodies', 'Emergency & Special Provisions', 'Fundamental Rights', 'Local Government, Amendments & Schedules', 'Parliament & Legislatures', 'Union & State Executive'] },
    ],
    Mathematics: [
      { name: 'Algebra', subtopics: ['Algebraic Identities', 'Linear Equations', 'Quadratic Equations', 'Surds and Indices'] },
      { name: 'Arithmetic', subtopics: ['Ages', 'Average', 'Mixture & Alligation', 'Partnership', 'Percentage', 'Profit & Loss', 'Ratio & Proportion', 'Simple & Compound Interest', 'Simplification', 'Time & Work', 'Time, Speed & Distance'] },
      { name: 'Geometry', subtopics: ['Lines & Angles', 'Triangles'] },
      { name: 'Mensuration', subtopics: ['2D Mensuration', '3D Mensuration'] },
      { name: 'Number System', subtopics: ['Digits & Place Value', 'Divisibility', 'HCF & LCM', 'Number Properties (General)', 'Powers & Surds', 'Primes & Factors'] },
      { name: 'Statistics & Probability', subtopics: ['Mean Median Mode', 'Probability Basics'] },
      { name: 'Trigonometry', subtopics: ['Heights & Distances'] },
    ],
    Reasoning: [
      { name: 'Non-Verbal Reasoning', subtopics: ['Classification', 'Cube & Dice', 'Embedded Figures', 'Figure Counting', 'Image Series', 'Mirror Image', 'Pattern Completion'] },
      { name: 'Verbal Reasoning', subtopics: ['Alphabet and Number Test', 'Analogy', 'Blood Relations', 'Calendar & Clock', 'Classification', 'Coding-Decoding', 'Direction Sense', 'Logical Venn Diagrams', 'Order & Ranking', 'Series', 'Statement & Conclusion', 'Syllogism'] },
    ],
  },
  CAPF: {
    'General Ability & Intelligence': [
      { name: 'General Mental Ability', subtopics: ['Logical Reasoning', 'Quantitative Aptitude', 'Numerical Ability', 'Data Interpretation'] },
      { name: 'General Science', subtopics: ['Physics', 'Chemistry', 'Biology', 'Science & Technology'] },
      { name: 'Current Events', subtopics: ['National Affairs', 'International Affairs', 'Defence & Security', 'Economy & Schemes', 'Awards & Sports'] },
      { name: 'Indian Polity & Economy', subtopics: ['Constitution & Fundamental Rights', 'Parliament & Executive', 'Judiciary & Federalism', 'Economic Development & Planning'] },
      { name: 'History of India', subtopics: ['Ancient India', 'Medieval India', 'Modern India & Freedom Struggle', 'Art & Culture'] },
      { name: 'Indian & World Geography', subtopics: ['Physical Geography', 'Indian Geography', 'Environment & Ecology', 'World Geography'] },
    ],
  },
};

export function extractTaxonomyFromManifest(manifest: CanonicalManifest | null): ExamTaxonomyMap {
  if (!manifest) return {};
  const map: ExamTaxonomyMap = {};
  for (const s of manifest.subjects) {
    if (!s.topics || s.topics.length === 0) continue;
    if (!map[s.exam]) map[s.exam] = {};
    map[s.exam]![s.subject] = s.topics.map((t) => ({
      name: t.name,
      subtopics: t.subtopics ?? [],
    }));
  }
  return map;
}

function formatTaxonomySection(
  exam: ExamType,
  defaultSubject: Subject,
  manifestTaxonomy?: ExamTaxonomyMap,
): string {
  const examLive = manifestTaxonomy?.[exam];
  const examFallback = FALLBACK_TAXONOMY[exam];

  const subjectsToInclude =
    exam === 'AFCAT' && defaultSubject === 'Full'
      ? SUBJECTS_BY_EXAM.AFCAT
      : [defaultSubject];

  const blocks: string[] = [];

  subjectsToInclude.forEach((subj, idx) => {
    const entries = examLive?.[subj] ?? examFallback?.[subj];
    if (!entries || entries.length === 0) return;

    const lines = entries.map((t) => {
      const subs = t.subtopics.length > 0 ? t.subtopics.join(' | ') : 'General';
      return `- "${t.name}": ${subs}`;
    });

    const header =
      subjectsToInclude.length > 1
        ? `${idx + 1}. "${subj}":`
        : `"${subj}" Topics & Subtopics:`;

    blocks.push(`${header}\n${lines.join('\n')}`);
  });

  if (blocks.length === 0) {
    return 'Use consistent, standard UPSC/Defence topic and subtopic names (e.g., Topic: "History", Subtopic: "Freedom Struggle").';
  }

  return `STRICT ${exam} SUBJECT -> TOPIC -> SUBTOPIC TAXONOMY (USE EXACT SPELLINGS):\n\n${blocks.join('\n\n')}`;
}

export function buildAiExtractionPrompt(params: {
  exam: ExamType;
  year: number;
  session: number | null;
  paper: number;
  defaultSubject: Subject;
  packTitle: string;
  manifestTaxonomy?: ExamTaxonomyMap;
}): string {
  const { exam, year, session, paper, defaultSubject, packTitle, manifestTaxonomy } = params;
  const allowedSubjects = SUBJECTS_BY_EXAM[exam].map((s) => `"${s}"`).join(', ');
  const paperId = `${exam}-${year}-${session ?? 0}-${paper}`;
  const isAfcat = exam === 'AFCAT';
  const isOfficialAfcat = isAfcat && isOfficialAfcatSitting(year, session);
  const codePrefix = buildQuestionCodePrefix(exam, year, session, paper);
  const paperSlotLabel = isOfficialAfcat
    ? 'Shift #'
    : isAfcat
      ? 'Memory Based Paper # (unique slot for this sitting)'
      : 'Paper #';
  const imageFolder = `/question-images/pyq_${exam.toLowerCase()}`;

  const isFullAfcat = isAfcat && defaultSubject === 'Full';
  const subjectSchemaExample = isFullAfcat
    ? `"English" | "General Knowledge" | "Mathematics" | "Reasoning"`
    : `"${defaultSubject}"`;

  const examSpecificNotes: string[] = [];
  if (isFullAfcat) {
    examSpecificNotes.push(
      '- AFCAT Full Paper is a 4-subject mixed paper (100 Qs: English ~30, General Knowledge ~25, Mathematics ~20, Reasoning ~25). Classify EACH question into its exact "subject" ("English", "General Knowledge", "Mathematics", or "Reasoning") — never set "subject" to "Full".',
    );
  } else if (isAfcat) {
    examSpecificNotes.push(
      `- Set "subject": "${defaultSubject}" for every question in this section (if the PDF contains questions from other AFCAT sections, classify them into "English", "General Knowledge", "Mathematics", or "Reasoning").`,
    );
  }
  if (exam === 'NDA') {
    examSpecificNotes.push(
      '- For NDA "GAT" questions, set "part": "A" for English (Q1–50) and "part": "B" for General Knowledge (Q51–150). For "Mathematics", set "part": null.',
    );
  } else {
    examSpecificNotes.push('- Set "part": null for every question.');
  }

  const taxonomyBlock = formatTaxonomySection(exam, defaultSubject, manifestTaxonomy);

  return `You are digitizing an official defence exam Previous Year Question (PYQ) paper into SquadPrep's exact JSON format.

PAPER METADATA:
- Pack: ${packTitle}
- Exam: "${exam}"
- Year: ${year}
- Session: ${session ?? 'N/A'}
- ${paperSlotLabel}: ${paper}
- Paper ID: "${paperId}"
- Code Prefix: "${codePrefix}"

CRITICAL BATCHING RULE (DO NOT SKIP OR TRUNCATE QUESTIONS):
- Do NOT try to output all 100+ questions in one response.
- Extract strictly in batches of 25 questions at a time so no questions are cut off or skipped.
- Start NOW with Questions 1 to 25 ONLY, then stop and wait for me to say "Next batch" (Q26–50, Q51–75, Q76–100, etc.).
- Return ONLY a valid raw JSON array [ ... ] with zero prose before or after.

EXACT QUESTION OBJECT SCHEMA:
  {
    "id": "${codePrefix}-Q001",
    "questionCode": "${codePrefix}-Q001",
    "paperId": "${paperId}",
    "exam": "${exam}",
    "subject": ${subjectSchemaExample},
    "part": null,
    "topic": "<pick ONLY from the allowed Topic list below>",
    "subtopic": "<pick ONLY from the allowed Subtopics for that Topic below>",
    "difficulty": "easy" | "medium" | "hard",
    "passage": "Shared Reading Comprehension / Cloze passage repeated on EVERY question that uses it, else null",
    "image_url": null,
    "passage_image_url": null,
    "explanation_image_url": null,
    "question_image_urls": null,
    "option_image_urls": null,
    "question": "Full clean question text (no Q.1 prefix)",
    "options": ["Option A text", "Option B text", "Option C text", "Option D text"],
    "correctAnswer": 0,
    "explanation": "Clear 2–4 sentence explanation or step-by-step math working",
    "pyqYear": ${year},
    "pyqSession": ${session ?? 'null'},
    "pyqPaper": ${paper}
  }

${taxonomyBlock}

STRICT FIELD RULES:
- "exam" must be exactly "${exam}".
- "subject" must be one of: ${allowedSubjects}.
${examSpecificNotes.join('\n')}
- Never include "(a)", "A.", "1." prefixes inside "options".
- "correctAnswer" MUST be a 0-based integer: 0 = Option A, 1 = Option B, 2 = Option C, 3 = Option D. Verify EVERY answer strictly against the attached Official Answer Key PDF.
- Repeat the full shared passage text in "passage" on EVERY question belonging to a Reading Comprehension or Cloze Test set (do not put it only on the first question).
- "explanation" must be filled in for every question (2–4 helpful sentences or math steps).
- CLEAN STUDENT-FACING COPY ONLY: NEVER include uploader/OCR/watermark placeholders (e.g. "[Word obscured by watermark]", "[Numerical may differ]"), answer-key disclaimers ("as per the official UPSC answer key", "dropped question", "assuming a typo"), blind-diagram excuses ("without the diagram", "diagram is missing"), or AI wrapper headings ("## Correct Answer", "## Explanation", "Here is the explanation"). Always write clean, self-contained exam text.
- STRICT UNIQUE ID RULE (NO DUPLICATES ACROSS MULTI-DAY SHIFTS): ALWAYS use the exact "paperId": "${paperId}", "pyqPaper": ${paper}, and sequential "id" / "questionCode" values with prefix "${codePrefix}" ("${codePrefix}-Q001", "${codePrefix}-Q002", ..., continuing the sequence across batches: Q026–Q050, Q051–Q075, Q076–Q100). NEVER derive "S1"/"S2", "Shift 1", or an exam date from the PDF header into "id", "questionCode", "paperId", or "pyqPaper" — multiple exam days share the same shift label and would collide with other papers from the same sitting.

DIAGRAM & IMAGE-OPTION RULES:
- If a question has a figure/diagram in the stem:
  Keep all stem text in "question" and set "image_url": null, "question_image_urls": null (you can upload the cropped diagram directly inside SquadPrep's Question Editor after pasting!).
- If the 4 options themselves are figures/diagrams (common in Non-Verbal Reasoning / Venn Diagrams):
  Set "options": ["", "", "", ""] and "option_image_urls": null — SquadPrep's checker will automatically highlight that question so you can upload Option A–D images right inside the editor.
- If you already have hosted/repo paths, you may set "image_url": "${imageFolder}/<file>.png" or "option_image_urls": ["${imageFolder}/<file>_a.png", ...].
- For text-only questions, leave all 5 image fields as null.

KATEX MATH, SCIENCE FORMULA, SPECIAL SYMBOL & TABLE RULES (MANDATORY):
- STRICT JSON ESCAPING RULE (CRITICAL — PREVENTS "BAD ESCAPE CHARACTER" ERRORS): Because the output is raw JSON, EVERY LaTeX backslash inside a JSON string MUST be doubled! Write \`"\\\\frac{3}{4}"\`, \`"\\\\sqrt{2}"\`, \`"\\\\text{H}_2\\\\text{O}"\`, \`"\\\\times"\`, \`"\\\\theta"\`, \`"\\\\begin{array}{|l|l|}"\`, \`"\\\\hline"\`, \`"\\\\end{array}"\`, and \`"\\\\\\\\"\` (four backslashes) for LaTeX table row breaks. NEVER emit a single backslash like \`"\\frac"\`, \`"\\sqrt"\`, \`"\\theta"\`, or \`"\\hline"\` inside JSON strings.
- ALWAYS wrap EVERY mathematical term, equation, science formula, special symbol, and table in \`$ ... $\` (inline) or \`$$ ... $$\` (display) — across "question", "options", "passage", AND "explanation". Never leave raw LaTeX or bare superscripts/subscripts outside \`$ ... $\`.
- Maths & Equations (shown as valid JSON string values): \`"$x^2 + y^2 = r^2$"\`, \`"$\\\\frac{3}{4}$"\`, \`"$\\\\sqrt{2}$"\`, \`"$45^\\\\circ$"\`, \`"$\\\\angle ABC$"\`, \`"$\\\\triangle PQR$"\`, \`"$a \\\\le b$"\`, \`"$x \\\\neq 0$"\`, display \`"$$\\\\frac{a+b}{2}$$"\`.
- Science & Chemistry Formulas / Units (shown as valid JSON string values): \`"$\\\\text{H}_2\\\\text{SO}_4$"\`, \`"$\\\\text{CO}_2$"\`, \`"$\\\\text{Fe}^{3+}$"\`, \`"$2\\\\text{H}_2 + \\\\text{O}_2 \\\\rightarrow 2\\\\text{H}_2\\\\text{O}$"\`, \`"$F = ma$"\`, \`"$9.8\\\\text{ m/s}^2$"\`, \`"$3 \\\\times 10^8\\\\text{ m/s}$"\`, \`"$10\\\\,\\\\Omega$"\`.
- Special & Reasoning Symbols (shown as valid JSON string values): \`"$\\\\times$"\`, \`"$\\\\div$"\`, \`"$\\\\pm$"\`, \`"$\\\\theta$"\`, \`"$\\\\pi$"\`, \`"$\\\\alpha$"\`, \`"$\\\\beta$"\`, \`"$\\\\Delta$"\`, \`"$\\\\infty$"\`, \`"$\\\\oplus$"\`, \`"$\\\\star$"\`, \`"$\\\\rightarrow$"\`.
- Tables & Match-the-Following Lists: NEVER use Markdown \`|---|---|\` pipe tables or unwrapped \`\\\\begin{array}\`. Format every table inside \`$ ... $\` using double-escaped \`\\\\begin{array}\` with \`\\\\textbf{...}\` headers, \`\\\\text{...}\` cells, and \`\\\\\\\\\` row breaks:
  \`"$\\\\begin{array}{|l|l|} \\\\hline \\\\textbf{List I} & \\\\textbf{List II} \\\\\\\\ \\\\hline \\\\text{A. Item 1} & \\\\text{1. Match 1} \\\\\\\\ \\\\hline \\\\end{array}$"\`
- Escape any literal double quotes inside question/option text as \`\\"\` (or use single quotes \`'\` instead).

Please extract Questions 1 to 25 now as a valid raw JSON array.`;
}
