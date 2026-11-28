import type { ExamType } from '@/types/exam';

export interface ExamLink {
  label: string;
  href: string;
}

export interface ExamPaper {
  name: string;
  questions: number | string;
  marks: number | string;
  duration: string;
  notes?: string;
}

export interface ExamInfo {
  fullName: string;
  conductedBy: string;
  conductingBodyUrl: string;
  frequencyPerYear: string;
  overview: string;
  eligibility: {
    nationality: string;
    age: string;
    education: string;
    physical?: string;
    other?: string;
  };
  examPattern: {
    summary: string;
    papers: ExamPaper[];
    negativeMarking: string;
  };
  syllabus: { paper: string; topics: string }[];
  selectionStages: string[];
  officialLinks: ExamLink[];
  /** Optional per-exam override for the training-phase line in the benefits section. */
  trainingNote?: string;
}

const ATTEMPT_CALCULATOR_URL = 'https://defence-attempt-calculator.vercel.app/';

const AGE_NOTE_WITH_CALCULATOR = (text: string) =>
  `${text} For an exact, calendar-aware check of your eligibility window and attempts left, use the [Defence Attempt Calculator](${ATTEMPT_CALCULATOR_URL}).`;

export const EXAM_INFO: Record<ExamType, ExamInfo> = {
  CDS: {
    fullName: 'Combined Defence Services Examination',
    conductedBy: 'Union Public Service Commission (UPSC)',
    conductingBodyUrl: 'https://upsc.gov.in/',
    frequencyPerYear: 'Twice a year (typically April and September)',
    overview:
      'CDS is the gateway to four officer-training academies — IMA (Army), INA (Navy), AFA (Air Force) and OTA (Officers Training Academy). Conducted by UPSC, it has a written stage followed by SSB interview, medicals and final merit.',
    eligibility: {
      nationality:
        'Indian citizen, or subject of Bhutan/Nepal, or Tibetan refugee who came to India before 1 Jan 1962, or person of Indian origin migrating from listed countries with the intention of permanently settling in India.',
      age: AGE_NOTE_WITH_CALCULATOR(
        'The age window varies by academy (IMA, INA, AFA, OTA) and the cut-off date is set in each notification.',
      ),
      education:
        'IMA & OTA: Graduate from a recognised university. INA: Engineering degree. AFA: Graduate with Physics & Mathematics at 10+2, or an Engineering degree. Final-year students can apply, subject to producing the degree by the cut-off in the notification.',
      physical:
        'Candidates must meet the physical and medical standards laid down by the Services. Standards vary by academy and gender.',
      other:
        'IMA, INA, AFA: unmarried candidates only. OTA: open to both men and women — marital-status rules per the latest notification.',
    },
    examPattern: {
      summary:
        'For IMA / INA / AFA the written stage has three papers; for OTA, two papers. Each paper is objective-type with multiple choice questions.',
      papers: [
        {
          name: 'English',
          questions: 120,
          marks: 100,
          duration: '2 hours',
          notes: 'All academies',
        },
        {
          name: 'General Knowledge',
          questions: 120,
          marks: 100,
          duration: '2 hours',
          notes: 'All academies',
        },
        {
          name: 'Elementary Mathematics',
          questions: 100,
          marks: 100,
          duration: '2 hours',
          notes: 'IMA, INA, AFA only (not for OTA)',
        },
      ],
      negativeMarking:
        'One-third of the marks for each wrong answer are deducted. Unattempted questions carry no penalty.',
    },
    syllabus: [
      {
        paper: 'English',
        topics:
          'Reading comprehension, sentence improvement, error spotting, fill in the blanks, synonyms & antonyms, ordering of sentences, cloze test, idioms and phrases.',
      },
      {
        paper: 'General Knowledge',
        topics:
          'Indian history, geography, polity, economy, general science, current affairs, defence-related awareness, environment, sports.',
      },
      {
        paper: 'Elementary Mathematics',
        topics:
          'Arithmetic, algebra, trigonometry, geometry, mensuration, statistics — broadly at Class 10 (Matric) level.',
      },
    ],
    selectionStages: [
      'Written examination (objective type, conducted by UPSC)',
      'SSB Interview — 5-day Services Selection Board process: screening, psychology tests, group testing, personal interview, conference',
      'Medical examination by service medical board',
      'Final merit list and academy allotment based on combined performance',
    ],
    trainingNote:
      'Cadets at IMA, INA, AFA or OTA receive a fixed monthly stipend of ₹56,100 during training. Training duration is typically about a year for OTA and around 18 months for IMA, INA and AFA, varying by entry.',
    officialLinks: [
      { label: 'UPSC online portal (apply / login)', href: 'https://upsconline.nic.in/' },
      { label: 'UPSC official website', href: 'https://upsc.gov.in/' },
      { label: 'UPSC active examinations', href: 'https://upsc.gov.in/examinations/active-exams' },
      {
        label: 'CDS previous question papers (UPSC)',
        href: 'https://upsc.gov.in/examinations/previous-question-papers?field_exam_name_value=Combined+Defence+Services',
      },
      { label: 'Defence Attempt Calculator (eligibility & attempts left)', href: ATTEMPT_CALCULATOR_URL },
      { label: 'Join Indian Army (IMA)', href: 'https://joinindianarmy.nic.in/' },
      { label: 'Join Indian Navy (INA)', href: 'https://www.joinindiannavy.gov.in/' },
    ],
  },

  NDA: {
    fullName: 'National Defence Academy & Naval Academy Examination',
    conductedBy: 'Union Public Service Commission (UPSC)',
    conductingBodyUrl: 'https://upsc.gov.in/',
    frequencyPerYear: 'Twice a year (typically April and September)',
    overview:
      'NDA is the entry route after Class 12 into the National Defence Academy (Khadakwasla) and the Indian Naval Academy. Cadets train together at NDA before splitting into their respective service academies. Conducted by UPSC, it has a written stage followed by SSB interview and medical.',
    eligibility: {
      nationality:
        'Indian citizen, or subject of Bhutan/Nepal, or Tibetan refugee who came to India before 1 Jan 1962, or person of Indian origin migrating from listed countries with the intention of permanently settling in India.',
      age: AGE_NOTE_WITH_CALCULATOR(
        'NDA has a narrow age window set against the cut-off date in each notification — typically a 3-year band starting in late teens.',
      ),
      education:
        'Army wing: Class 12 / equivalent in any stream. Air Force, Navy and Naval Academy: Class 12 / equivalent with Physics, Chemistry and Mathematics. Candidates appearing in Class 12 may also apply, subject to producing the certificate by the cut-off.',
      physical:
        'Candidates must meet the physical and medical standards laid down by the Services. Standards differ by service.',
      other:
        'Open to both men and women. Candidates must be unmarried.',
    },
    examPattern: {
      summary:
        'Two objective-type papers held on the same day. Total written marks 900, with the SSB interview carrying another 900 marks.',
      papers: [
        {
          name: 'Mathematics',
          questions: 120,
          marks: 300,
          duration: '2.5 hours',
        },
        {
          name: 'General Ability Test (GAT)',
          questions: 150,
          marks: 600,
          duration: '2.5 hours',
          notes: 'English (50 questions / 200 marks) + General Knowledge (100 questions / 400 marks)',
        },
      ],
      negativeMarking:
        'One-third of the marks for each wrong answer are deducted in both papers. Unattempted questions carry no penalty.',
    },
    syllabus: [
      {
        paper: 'Mathematics',
        topics:
          'Algebra, matrices and determinants, trigonometry, analytical geometry (2D & 3D), differential calculus, integral calculus and differential equations, vector algebra, statistics and probability — broadly Class 11–12 level.',
      },
      {
        paper: 'GAT — English',
        topics:
          'Grammar and usage, vocabulary, comprehension, cohesion in extended text.',
      },
      {
        paper: 'GAT — General Knowledge',
        topics:
          'Physics, chemistry, general science, history & freedom movement, geography, current events. Physics typically carries the largest weight in this section.',
      },
    ],
    selectionStages: [
      'Written examination (Mathematics + GAT, conducted by UPSC)',
      'SSB Interview — 5-day Services Selection Board process',
      'Medical examination',
      'Final merit list and academy / service allotment',
    ],
    trainingNote:
      'NDA cadets train for three years at Khadakwasla, after which they move to their respective service academy (IMA, INA or AFA) for further training before commissioning. A fixed monthly stipend of ₹56,100 is paid during the service-academy phase that follows NDA.',
    officialLinks: [
      { label: 'UPSC online portal (apply / login)', href: 'https://upsconline.nic.in/' },
      { label: 'UPSC official website', href: 'https://upsc.gov.in/' },
      { label: 'UPSC active examinations', href: 'https://upsc.gov.in/examinations/active-exams' },
      {
        label: 'NDA & NA previous question papers (UPSC)',
        href: 'https://upsc.gov.in/examinations/previous-question-papers?field_exam_name_value=National+Defence+Academy',
      },
      { label: 'Defence Attempt Calculator (eligibility & attempts left)', href: ATTEMPT_CALCULATOR_URL },
      { label: 'National Defence Academy', href: 'https://nda.nic.in/' },
      { label: 'Join Indian Army', href: 'https://joinindianarmy.nic.in/' },
    ],
  },

  AFCAT: {
    fullName: 'Air Force Common Admission Test',
    conductedBy: 'Indian Air Force (IAF), via EdCIL',
    conductingBodyUrl: 'https://afcat.edcil.co.in/',
    frequencyPerYear: 'Twice a year (typically February and August)',
    overview:
      'AFCAT is the entry route into the Indian Air Force as an officer in the Flying Branch and Ground Duty (Technical and Non-Technical) branches. Unlike CDS / NDA, AFCAT is conducted directly by the Air Force and it is open to both men and women.',
    eligibility: {
      nationality: 'Indian citizen as per the conditions in the latest notification.',
      age: AGE_NOTE_WITH_CALCULATOR(
        'Age windows differ between Flying Branch and Ground Duty (Technical / Non-Technical) branches, and the cut-off date is set in each notification.',
      ),
      education:
        'Flying Branch: graduation in any discipline with at least 60% marks, having Maths & Physics at 10+2, OR BE/B.Tech. Ground Duty (Technical): BE/B.Tech in specified streams. Ground Duty (Non-Technical): graduation / post-graduation in specified subjects with required marks.',
      physical:
        'Candidates must meet IAF physical and medical standards. Flying Branch has stricter vision and physical requirements than Ground Duty branches.',
      other:
        'Open to both men and women. Candidates applying for Flying Branch through NCC Special Entry must hold an NCC Air Wing Senior Division "C" certificate.',
    },
    examPattern: {
      summary:
        'AFCAT is a single online (computer-based) objective-type paper that covers all branches — Flying, Ground Duty Technical and Ground Duty Non-Technical. There is no separate EKT paper.',
      papers: [
        {
          name: 'AFCAT',
          questions: 100,
          marks: 300,
          duration: '2 hours',
          notes:
            'Common paper for all branches — General Awareness, Verbal Ability in English, Numerical Ability, and Reasoning & Military Aptitude.',
        },
      ],
      negativeMarking:
        '+3 marks for each correct answer and −1 mark for each wrong answer. Unattempted questions carry no penalty.',
    },
    syllabus: [
      {
        paper: 'General Awareness',
        topics:
          'History, geography, civics, polity, current affairs, environment, basic science, sports, defence.',
      },
      {
        paper: 'Verbal Ability in English',
        topics:
          'Reading comprehension, error detection, sentence completion, synonyms & antonyms, vocabulary in context.',
      },
      {
        paper: 'Numerical Ability',
        topics:
          'Decimals, fractions, simplification, average, ratio & proportion, percentage, profit & loss, simple interest, time-distance-work — broadly Matric level.',
      },
      {
        paper: 'Reasoning & Military Aptitude',
        topics:
          'Verbal reasoning, non-verbal reasoning, spatial ability, pattern recognition.',
      },
    ],
    selectionStages: [
      'AFCAT written examination (online, computer-based)',
      'AFSB Interview — Air Force Selection Board, 5-day process for shortlisted candidates',
      'Medical examination at the appropriate medical establishment',
      'Final merit list — combined AFCAT + AFSB scores',
    ],
    trainingNote:
      'AFCAT-selected officers train at the Air Force Academy (AFA), Dundigal. Training duration depends on the branch — Flying Branch trainees go through ground training and flying phases, while Ground Duty branches have a shorter course. Trainees receive a fixed monthly stipend of ₹56,100 during training.',
    officialLinks: [
      { label: 'AFCAT official portal (EdCIL)', href: 'https://afcat.edcil.co.in/' },
      { label: 'Indian Air Force careers', href: 'https://indianairforce.nic.in/' },
      { label: 'Defence Attempt Calculator (eligibility & attempts left)', href: ATTEMPT_CALCULATOR_URL },
    ],
  },

  CAPF: {
    fullName: 'Central Armed Police Forces (AC) Examination',
    conductedBy: 'Union Public Service Commission (UPSC)',
    conductingBodyUrl: 'https://upsc.gov.in/',
    frequencyPerYear: 'Once a year (typically June)',
    overview:
      'CAPF AC is the route to becoming an Assistant Commandant in the five Central Armed Police Forces — BSF, CRPF, CISF, ITBP, and SSB. Conducted by UPSC, the examination has two written papers followed by a Physical Standards Test, Physical Efficiency Test, and a Medical Standards Test.',
    eligibility: {
      nationality:
        'Indian citizen, or subject of Bhutan/Nepal, or Tibetan refugee who came to India before 1 Jan 1962, or person of Indian origin migrating from listed countries with the intention of permanently settling in India.',
      age: AGE_NOTE_WITH_CALCULATOR(
        'Candidates must be between 20 and 25 years of age on the 1st August of the year the notification is published. Relaxations apply for SC/ST, OBC, and certain other categories as per the notification.',
      ),
      education:
        'A degree from a recognised university or equivalent. Candidates who are appearing in the final year of their degree examination may also apply provisionally.',
      physical:
        'Candidates must pass a Physical Standards Test (height, chest, weight) and a Physical Efficiency Test (race, long jump, high jump) prescribed separately for men and women. Medical standards must also be met.',
      other:
        'Open to both men and women. Candidates must be unmarried for ITBP (as per the notification). Always verify the latest notification for marital-status rules per force.',
    },
    examPattern: {
      summary:
        'The written examination has two papers. Paper I is an objective-type General Ability & Intelligence paper; Paper II is a descriptive General Studies, Essay & Comprehension paper. This platform covers Paper I only.',
      papers: [
        {
          name: 'Paper I — General Ability & Intelligence',
          questions: 125,
          marks: 250,
          duration: '2 hours',
          notes: 'Objective type (MCQ). Covered in practice sessions on this platform.',
        },
        {
          name: 'Paper II — General Studies, Essay & Comprehension',
          questions: '—',
          marks: 200,
          duration: '3 hours',
          notes: 'Descriptive (written) paper — not covered in practice sessions.',
        },
      ],
      negativeMarking:
        'Paper I: one-third of the marks for each wrong answer are deducted. Unattempted questions carry no penalty. Paper II has no negative marking.',
    },
    syllabus: [
      {
        paper: 'Paper I — General Mental Ability',
        topics:
          'Verbal and non-verbal reasoning, logical reasoning, basic numeracy, data interpretation.',
      },
      {
        paper: 'Paper I — General Science',
        topics:
          'Physics, chemistry, life sciences, environmental science — at Class 10 level.',
      },
      {
        paper: 'Paper I — Current Affairs',
        topics:
          'Events of national and international importance, sports, science & technology, defence, persons in the news.',
      },
      {
        paper: 'Paper I — Indian History & Freedom Movement',
        topics:
          'Ancient, medieval and modern Indian history, the freedom struggle and its leaders.',
      },
      {
        paper: 'Paper I — Indian Polity, Economy & Geography',
        topics:
          'Indian Constitution, governance, economic planning and policy, physical and human geography of India and the world.',
      },
      {
        paper: 'Paper II — General Studies, Essay & Comprehension (not covered)',
        topics:
          'Essay writing on contemporary topics, précis writing, comprehension passages, and general studies questions. This paper is descriptive and is not covered in practice sessions on this platform.',
      },
    ],
    selectionStages: [
      'Paper I — General Ability & Intelligence (objective, 250 marks)',
      'Paper II — General Studies, Essay & Comprehension (descriptive, 200 marks)',
      'Physical Standards Test (PST) — height, chest, weight',
      'Physical Efficiency Test (PET) — race, long jump, high jump',
      'Medical Standards Test',
      'Personality Test / Interview (150 marks)',
      'Final merit list based on Paper I + Paper II + Interview scores',
    ],
    trainingNote:
      'Selected candidates undergo training at the respective force academy before being commissioned as Assistant Commandants at Pay Matrix Level 10 (basic pay ₹56,100/month), along with applicable allowances.',
    officialLinks: [
      { label: 'UPSC online portal (apply / login)', href: 'https://upsconline.nic.in/' },
      { label: 'UPSC official website', href: 'https://upsc.gov.in/' },
      { label: 'UPSC active examinations', href: 'https://upsc.gov.in/examinations/active-exams' },
      {
        label: 'CAPF previous question papers (UPSC)',
        href: 'https://upsc.gov.in/examinations/previous-question-papers?field_exam_name_value=Central+Armed+Police+Forces',
      },
      { label: 'Defence Attempt Calculator (eligibility & attempts left)', href: ATTEMPT_CALCULATOR_URL },
      { label: 'BSF recruitment', href: 'https://rectt.bsf.gov.in/' },
      { label: 'CRPF recruitment', href: 'https://crpf.gov.in/recruitment.htm' },
    ],
  },
};
