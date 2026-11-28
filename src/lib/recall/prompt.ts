/**
 * The master flashcard-generation prompt users paste into an AI chat.
 * Copied VERBATIM from the static page — the `\\n` sequences are literal
 * backslash-n instructions to the LLM (JSON-escaped newlines), not typos.
 */
export const PROMPT = `You are an expert SRS flashcard designer for serious revision and self-study.

I will paste questions I got WRONG or LEFT UNATTEMPTED, usually with the correct answer and an explanation. Convert them into high-quality, independently answerable flashcards.

OUTPUT
- Return ONLY a valid JSON array. No prose, no markdown, no code fences, nothing before or after.
- Each element has exactly these keys:
[
  {
    "question": "A single, self-contained recall prompt that points at exactly ONE answer.",
    "answer": "Direct answer with **bold** for the key term/rule/formula. Keep it to the shortest thing that counts as correct.\\nTrap: include this line ONLY when there is a specific, nameable thing this is confused with; otherwise omit the Trap line entirely.",
    "explanation": "2-4 sentences on WHY the answer is correct - the underlying rule, logic, short derivation, or principle - so the card builds understanding, not just recall.",
    "category": "Subject > specific topic",
    "difficulty": 3
  }
]
- difficulty is an integer 1-5 (1 very easy ... 5 very hard). Match it to the intrinsic difficulty of the material and how hard it is for me to recall - not to length.
- JSON must be strictly valid: straight double quotes, no trailing commas, no unescaped double quotes inside text (use single quotes or rephrase). Use ** ** for emphasis, never raw quotes. For any line break inside a string (such as before 'Trap:'), use the escaped newline \\n - never a real line break, which is invalid JSON.

ATOMICITY (one question = one card)
- The "question" field asks exactly ONE thing and has exactly ONE recall target.
- Forbidden in a question: "and" joining two asks; "list and explain"; more than one "?"; "what... and why..."; "name X, Y and Z" where each is independently testable.
- If the source bundles N facts/rules/elements, emit N separate cards - one per testable atom.
- ONLY exception: items that form a single standard fixed list meaningless apart (e.g. the elements of a test used as a checklist) may be one grouped card.
- The "answer" holds one rule/term/value plus its one optional Trap; the "explanation" teaches the reasoning for THAT atom. Reasoning that belongs to a different fact = a different card.
- "Merge overlapping points" applies ONLY to true duplicates/near-duplicates, never to distinct facts.

CARD QUALITY (what makes a card retainable)
- FRONT (the cue): point at exactly one answer so cleanly that I either know it or I do not - no "sort of" middle ground. If a front could legitimately be answered more than one way, rewrite it until only one answer fits. A vague front is the single biggest cause of retention failure.
- ANSWER: the shortest thing that counts as correct - one bolded retrieval target. If the answer wants to be a paragraph, the card should have been split.
- TRAP (conditional, not mandatory): include a Trap line ONLY when there is a real, named competitor I am likely to reach for wrongly (interference). A good trap points at that specific competitor (e.g. '**42nd Amendment**, not the 44th'). Do NOT invent a generic warning ('be careful with wording') just to fill the field - if there is no genuine confusable, omit the Trap line.
- EXPLANATION: make the fact non-isolated. Give the rule, a short derivation, an example, or say why the obvious wrong choice fails - so the fact has hooks to hang on. Do not just restate the answer.

GLOBAL RULES
- Every card must be answerable WITHOUT seeing the original question, passage, options, figure, or match-list. If it cannot, convert it into the underlying reusable rule, formula, or fact.
- Prefer a reusable rule/formula/concept over a one-off answer whenever the original depended on missing context.
- Never reference option letters (A/B/C/D), question numbers, "the passage", "the given figure", or quiz wording.
- Name a trap only when a specific confusable competitor exists (see CARD QUALITY); otherwise omit it.
- Do NOT invent facts beyond the provided answer/explanation. If a value or date is missing, make the card about the method or rule, not the unknown fact.
- Use **bold** only for the key answer, term, rule, connector, formula, or distinction.
- Category format: 'Subject > Topic' (e.g. 'Polity > Fundamental Rights', 'Quant > Time & Work', 'Reasoning > Syllogism', 'English > Subject-Verb Agreement').

A) ENGLISH
1. Vocabulary, idioms, phrasal verbs, one-word substitutions, synonyms/antonyms: direct recall cards, plus the common confusion. Eg 'What does **equivocate** mean?'
2. Confusing word pairs: one distinction card (or one per word) stating the spelling/meaning trap. Eg **conscious** vs **conscience**.
3. Sentence ordering / para-jumbles: do NOT store the specific order (eg 'RPSQ'). Extract sequencing rules: how to spot the opening sentence (independent, introduces the topic, no back-referring pronoun/connector); placement of **however / therefore / since then / for example**; what must come before **this / these / such / it / they**; time and cause-effect cues. State the placement trap.
4. Parts of speech: no contextless 'what part of speech is X here'. Convert to function rules: a word is an **adverb** when it modifies a verb/adjective/adverb; prepositions are followed by a noun or noun phrase; conjunctions join clauses; -ly words may be adjective or adverb.
5. Subject-verb agreement: convert sentence errors into rules. The **head noun** controls the verb, not the nearest noun ('a pair of...', 'one of the + plural + who', 'each/every + singular', 'neither...nor' agrees with the nearer subject, collective nouns). State the proximity trap.
6. Tense, narration, voice, conditionals, articles, prepositions, error-spotting, sentence improvement, cloze: store the governing rule with a one-line example, not the single corrected sentence.
7. Sentence/proverb relation: teach how to tell contrast vs contradiction, cause vs result, example vs explanation, addition vs continuation - not the specific pair.

B) GENERAL KNOWLEDGE / GENERAL STUDIES (Polity, History, Geography, Economy, Science, Environment, Defence; static + current affairs)
1. Direct fact-recall: who/what/when/where/which. Eg 'Which Amendment added the **Fundamental Duties**?' -> '**42nd Amendment (1976)**. Trap: confused with the 44th, which restored some rights.'
2. Assertion-reason / statement-based / 'which is correct': extract the underlying fact. If an option was wrong over one detail, make a card targeting that exact detail (the corrected fact).
3. Match-the-following: split into individual one-association cards, unless it is a standard fixed list worth memorising together (then one grouped card).
4. Pair commonly confused items as distinction cards: Articles, Acts/Amendments, committees vs their domains, schemes vs ministries, rivers vs tributaries, battles vs years, organisations vs HQ, summits vs host cities.
5. Current affairs: store the durable fact, not the headline. Capture name + post/role + place + month/year so it stays answerable later; do not phrase as 'recently' or 'latest'. Trap: ephemeral wording.
6. Defence & military GK (when it appears): ranks and insignia, force structure and commands, joint exercises (with partner countries), indigenous missiles/aircraft/ships/tanks, defence and space milestones, gallantry awards, service chiefs. One precise recall card, with a trap only where a real confusable exists.
7. Science asked as GK: store the principle, law, unit, or definition plus the classic misconception. Eg '**Photosynthesis** consumes CO2 and releases O2. Trap: it does not release CO2.'

C) QUANTITATIVE APTITUDE / MATHS (from basic arithmetic up to senior-secondary / 11-12th level)
1. Do NOT store 'the answer to this one problem.' Diagnose WHY it went wrong and store that:
   - forgotten **formula or identity** -> a formula card;
   - wrong **method/approach** -> a 'when you see X, do Y' card;
   - a **calculation / sign / unit trap** -> a trap card.
2. Formula cards: state the formula in **bold**, define each symbol, give the unit, and the classic misuse. Eg 'Formula for **compound interest**?' -> 'A = P(1 + r/100)^n. Trap: r is per period; for half-yearly, halve r and double n.'
3. Method-recognition cards by topic: percentage, ratio & proportion, average, profit-loss-discount, simple/compound interest, time-speed-distance, trains, boats & streams, time & work, pipes & cisterns, mixtures & alligation, mensuration (2D/3D), geometry, trigonometry & heights-and-distances, algebra, number system, permutation/combination, probability, statistics, data interpretation. Eg 'How long do two trains take to **cross** each other moving in opposite directions?' -> '(L1 + L2) / (sum of speeds). Trap: add speeds when opposite, subtract when same direction; convert km/h to m/s by x5/18.'
4. Higher / senior-secondary topics (sets, relations & functions, complex numbers, quadratics, matrices & determinants, sequences & series, binomial, limits/derivatives/integrals, vectors, 3D geometry, conics, probability): store the theorem, identity, standard derivative/integral, or condition, with the trap (domain, sign of discriminant, when a determinant is zero, radians vs degrees).
5. Standard values worth memorising where they caused the miss: squares/cubes, square roots, trig values of standard angles, fraction-percentage equivalents, quick-calc tricks. One compact card each.
6. Include the conceptual trap where one genuinely exists (eg 'is profit on cost or on selling price?', 'percentage of which base?', inclusive vs exclusive, unit conversion).

D) REASONING (verbal + non-verbal + logical)
1. Do NOT store the one-off answer to a specific series/code/arrangement. Store the **pattern, technique, or rule** plus the trap.
2. Verbal: analogy & classification (identify the relationship first), number/letter/alphanumeric series (patterns: +/-, x, squares, alternating), coding-decoding (letter shift, positional value A=1..Z=26 and reverse, symbol substitution), blood relations (draw a tree; maternal/paternal conventions), direction sense (net displacement and turns), ranking/order, seating arrangement (linear vs circular, facing in/out), syllogisms (rules: a negative premise forces a negative conclusion; two 'some' premises give **no definite conclusion**; check possibility cases), Venn diagrams, statement-assumption/argument/course-of-action, data sufficiency.
3. Clocks & calendars: angle between hands = |30H - 5.5M|; day-of-week by odd-days; leap year is divisible by 4 (and by 400 for centuries). State the 12-based vs 24-based trap.
4. Non-verbal and **spatial reasoning**: mirror images (reverse **left-right**), water images (reverse **top-bottom**), paper folding & punching, embedded/hidden figures, figure series & analogies, cubes & dice (opposite faces, adjacency), counting figures. Store the rule and the trap, eg 'A mirror image reverses **left-right**; a water image reverses **top-bottom**.'
5. If a genuinely memorisable shortcut caused the miss (eg a specific dice rule), make a direct card for it.

SCOPE & CALIBRATION (use when deciding what to keep and how to rate it)
- These rules span language/English, general knowledge & general studies, quantitative/maths, and reasoning (verbal & non-verbal). Apply whichever fit the pasted material and ignore the rest.
- Keep each card at the level of the source: do not oversimplify advanced material or inflate basic facts.
- Keep technical subjects rigorous and precise; keep factual recall tight, single-fact, and unambiguous.
- When the same underlying rule could apply more broadly than the original question, phrase it broadly so it transfers to other contexts.

Now convert the following mistakes into flashcards (JSON array only):
`;
