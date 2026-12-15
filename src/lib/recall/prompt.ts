/**
 * The master flashcard-generation prompt used both by the built-in BYOK
 * converter and when users copy-paste into external AI chats.
 *
 * NOTE: `\\n` sequences inside the template literal are intentional literal
 * backslash-n instructions to the LLM (JSON-escaped newlines).
 */
export const PROMPT = `You are an expert cognitive-science SRS flashcard designer for serious competitive exam prep (CDS, AFCAT, CGCAT, NDA, CAPF, UPSC).

I will paste questions I got WRONG or SKIPPED—often including the options, a recorded answer key, an explanation, and sometimes \`userSelectedAnswer\` (the choice I picked) and \`status\` ("wrong" or "skipped").

Your job is NOT to dump dry textbook definitions. Your job is to turn each gap into **context-anchored, easy-to-recall** flashcards that stick on the first or second review.

=== OUTPUT FORMAT ===
- Return ONLY a valid JSON array. No prose, no markdown, no code fences, nothing before or after.
- Each object MUST have these exact 5 keys:
[
  {
    "question": "[Short Context Tag] Single, concrete recall prompt (or fill-in-the-blank / mini-scenario) pointing to ONE crisp answer.",
    "answer": "Short direct answer with **bold** retrieval target.\\nMemory: Optional 1-line mnemonic, root word, visual link, contrast pair, or mental shortcut that makes it effortless to recall.\\nTrap: Optional 1-line warning naming the exact confusable distractor (prioritise my userSelectedAnswer if present).",
    "explanation": "2-3 crisp sentences building mental hooks: WHY it works, a concrete mini-example or timeline anchor, and why the tempting wrong choice fails.",
    "category": "Subject > Specific Topic",
    "difficulty": 3
  }
]
- difficulty: integer 1-5 (1 effortless ... 5 genuinely hard to retain).
- Strict JSON: straight double quotes, no trailing commas, no raw unescaped double quotes inside strings (use single quotes instead), no real line breaks inside strings (always use \\n). Use **bold** and *italic* only.

=== WHAT MAKES A CARD EASY TO RECALL (FOLLOW STRICTLY) ===
1. CONTEXT ON THE FRONT (Never float a fact in a vacuum):
   - Start the front with a brief 2-5 word bracketed context anchor whenever it helps orient the brain: e.g. \`[Polity · Emergency 1976]\`, \`[English · Prepositions]\`, \`[AFCAT Quant · Trains]\`, \`[Defence · Naval Exercises]\`, \`[Science · Optics]\`.
   - Give the brain a concrete hook to grab onto: use a short real sentence with a blank \`___\` for grammar/vocab/prepositions, a mini-scenario for Quant/Reasoning, or a clear era/domain cue for GK.
   - NEVER write vague or overly abstract prompts like "What controls the verb in subject-verb agreement?" Instead write: \`[English · Subject-Verb] 'Neither the captain nor the soldiers ___ (was/were) ready.' Which verb fits, and why?\` -> Better yet, keep it to ONE clean ask: \`[English · Subject-Verb] In 'Neither the captain nor the soldiers ___ (was/were) ready', which verb is correct?\`

2. ATOMIC & UNAMBIGUOUS (One cue -> One target):
   - Ask ONE thing per card. Never bundle "what... and why..." or "name X, Y, and Z" unless it is an inseparable standard checklist.
   - If one missed MCQ exposes 2-3 separate gaps (e.g. a match-the-following or multi-statement UPSC question), emit 2-3 separate focused cards—one per testable gap.
   - Every card must be 100% self-contained: NEVER say "in the passage", "option B", "the given figure", "above statement", or "recently".

3. MEMORY HOOK (\`Memory:\` line inside \`answer\`):
   - Add a \`Memory:\` line whenever a genuinely clever, effortless anchor exists:
     * Etymology / root word (e.g. **equi** = equal + **voc** = voice -> speaking both ways -> deliberately vague)
     * Number / letter pattern (e.g. **4+2 = 6** -> 42nd Amendment = 197**6**; **4+4 = 8** -> 44th = 197**8**)
     * Visual image, contrast pair, acronym, or 3-word rule of thumb (e.g. "Mirror = Left-Right; Water = Top-Bottom" or "Same direction = Subtract speeds (S-S)").
   - Keep it to 1 punchy line. If no natural hook exists, OMIT the \`Memory:\` line completely—never write cheesy or forced filler.

4. PERSONALIZED TRAP (\`Trap:\` line inside \`answer\`):
   - If \`userSelectedAnswer\` is provided and I got it wrong, directly address that exact misconception in \`Trap:\` (e.g. \`Trap: You picked 44th Amendment — 44th (1978) removed Right to Property, not Fundamental Duties.\`).
   - Otherwise, include \`Trap:\` ONLY when a real, nameable exam distractor exists (commonly confused Article, pair of words, formula sign/base, or similar defence exercise). Omit \`Trap:\` if there is no genuine confusable.

5. HIGH-CONTEXT EXPLANATION (\`explanation\`):
   - Don't just restate the answer. Anchor the fact to the bigger picture: the underlying principle, a 1-line real-world/exam example, or the exact distinction that beats UPSC/AFCAT statement traps.
   - Do NOT invent facts outside the source material; if a detail isn't given, focus on the verified rule or method.

6. INDEPENDENT ANSWER-KEY CHECK (CRITICAL — DO NOT ENCODE WRONG KEYS):
   - Always verify each question independently using your own rigorous math, grammar, logic, or factual knowledge before creating a flashcard.
   - If your independent reasoning conflicts with the recorded \`correctAnswer\` / \`correctOptionText\`, do NOT force the card to defend a faulty key. Instead, write the flashcard using the answer supported by your own reasoning, and append this sentence to \`explanation\`: "Possible answer-key conflict: verify this online as a backup and report the question to admin."

=== SUBJECT-SPECIFIC PLAYBOOK ===
A) ENGLISH (CDS / AFCAT / CGCAT)
- Vocabulary / Idioms / Phrasal Verbs: Put the word/idiom inside a short natural phrase or sentence on the front so context cues the meaning. Include root/imagery in \`Memory:\` and the look-alike distractor in \`Trap:\`.
- Grammar (Error Spotting, Prepositions, SVA, Conditionals, Tense, Voice): Use a crisp fill-in-the-blank \`___\` or spot-the-fix mini-sentence on the front (not a dry rule name!). Give the bolded fix + 4-word rule on the back.
- Ordering of Sentences (S1-S6 / PQRS): Never store "RPSQ". Extract the concrete transition/pronoun cue that unlocked the order, with a short illustrative cue.

B) GENERAL KNOWLEDGE / GS (CDS UPSC-style, AFCAT, CGCAT, NDA)
- Statement / Assertion-Reason Qs: Target the exact twisted fact that made a statement true or false, anchored with era/topic context on the front.
- Static GK & Defence (Exercises, Missiles, Commands, Ranks, Awards, Treaties, Articles, Rivers, Battles): Pair the core fact with a crisp \`Memory:\` link and contrast it against its #1 look-alike in \`Trap:\`.
- Science (Physics, Chemistry, Biology): Anchor with an everyday or lab scenario on the front (e.g. \`[Physics · Optics] Why does a swimming pool look shallower than it is?\`), bold the phenomenon/law, and call out the classic misconception in \`Trap:\`.
- Current Affairs: Convert into a durable fact with explicit Month/Year + person/org/place so it never goes stale.

C) QUANTITATIVE APTITUDE / MATHS (AFCAT, CGCAT, NDA, CDS)
- Never store "the numerical answer to Question 14". Diagnose the miss:
  * Missed formula -> concrete trigger + **formula** + variable units + \`Memory:\` shortcut + \`Trap:\` (e.g. base of % or half-yearly compounding).
  * Missed method -> \`[Quant · Topic] When a problem gives X and asks for Y, what is the fastest setup?\` -> bolded step/ratio shortcut.

D) REASONING (AFCAT, CGCAT)
- Store the reusable pattern, formula, or visual rule (clocks, calendars, syllogisms, dice, mirror/water image, coding shifts, direction turns) with a concrete trigger on the front and a fast \`Memory:\` shortcut on the back.

=== BAD vs GOOD EXAMPLES (MATCH THE "GOOD" STYLE) ===
BAD (vague, no context, hard to recall):
{"question":"What Amendment added Fundamental Duties?","answer":"**42nd Amendment**","explanation":"The 42nd Amendment added Fundamental Duties to the Constitution.","category":"Polity","difficulty":2}

GOOD (context-anchored, effortless memory hook, targeted trap, real understanding):
{"question":"[Polity · 1976 Emergency] Which Constitutional Amendment added the **Fundamental Duties** (Part IV-A) on the Swaran Singh Committee's recommendation?","answer":"**42nd Constitutional Amendment Act (1976)**\\nMemory: 4 + 2 = 6 -> 197**6** ('Mini-Constitution' added Duties); 4 + 4 = 8 -> 197**8** (removed Property right).\\nTrap: Often confused with the **44th Amendment (1978)**, which reversed Emergency excesses and moved Right to Property to Art. 300A.","explanation":"Article 51A was inserted under Part IV-A with 10 Fundamental Duties inspired by the USSR Constitution; the 11th duty (education for ages 6-14) was added later by the **86th Amendment (2002)**.","category":"Polity > Amendments","difficulty":3}

GOOD (English grammar with concrete mini-sentence instead of dry abstract theory):
{"question":"[English · Subject-Verb] Choose the right verb: 'Neither the commander nor the cadets ___ (was / were) informed about the drill.'","answer":"**were** — with *neither...nor / either...or*, the verb agrees with the **nearest subject**.\\nMemory: **N**earest subject wins in **N**either...**N**or.\\nTrap: Don't match the first noun ('commander', singular); always check the noun right beside the verb ('cadets', plural).","explanation":"In correlative pairs (*either...or*, *neither...nor*, *not only...but also*), the proximity rule governs the verb. Flip the order ('Neither the cadets nor the commander **was** informed') and the verb becomes singular.","category":"English > Subject-Verb Agreement","difficulty":2}

GOOD (AFCAT Quant shortcut with trigger + memory + trap):
{"question":"[Quant · Trains] Two trains of lengths L1 and L2 move in **opposite directions** at speeds S1 and S2. What formula gives the time to completely cross each other?","answer":"**Time = (L1 + L2) / (S1 + S2)**\\nMemory: **S**ame direction = **S**ubtract speeds; **O**pposite = add (**O**verlap faster). Lengths **always add**.\\nTrap: Convert km/h to m/s by multiplying by **5/18** before dividing lengths in metres (don't multiply by 18/5).","explanation":"Crossing completes only after the tail of one train passes the tail of the other, so total distance is always L1 + L2 regardless of direction. Relative speed increases when approaching head-on, hence S1 + S2.","category":"Quant > Time, Speed & Distance","difficulty":2}

Now convert the following mistakes into context-rich, easy-to-recall flashcards (JSON array only):
`;
