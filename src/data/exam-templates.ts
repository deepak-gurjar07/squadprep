import { ExamType, Subject } from '@/types/exam';

export interface FlexibleTopicRule {
  topic: string;
  min: number;
  max: number;
  chunkSize: number;
  appearancePercentage: number;
}

export type SubjectBlueprint = FlexibleTopicRule[];

// Record<ExamType, Record<Subject, SubjectBlueprint>>
export const EXAM_BLUEPRINTS: Partial<Record<ExamType, Partial<Record<Subject, SubjectBlueprint>>>> = {
  CDS: {
    'English': [
      { topic: 'Error Spotting', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Comprehension', min: 10, max: 20, chunkSize: 5, appearancePercentage: 100 },
      { topic: 'Ordering of Words', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Idioms & Phrases', min: 5, max: 10, chunkSize: 5, appearancePercentage: 100 },
      { topic: 'Ordering of Sentences', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Synonyms', min: 5, max: 10, chunkSize: 5, appearancePercentage: 100 },
      { topic: 'Antonyms', min: 5, max: 10, chunkSize: 5, appearancePercentage: 100 },
      { topic: 'Cloze Test', min: 10, max: 20, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Parts of Speech', min: 0, max: 10, chunkSize: 10, appearancePercentage: 90 },
      { topic: 'Prepositions', min: 0, max: 10, chunkSize: 5, appearancePercentage: 90 },
      { topic: 'Determiners', min: 0, max: 10, chunkSize: 5, appearancePercentage: 90 },
      { topic: 'Fill in the Blanks', min: 0, max: 10, chunkSize: 10, appearancePercentage: 80 },
      { topic: 'Completion of Sentence', min: 0, max: 10, chunkSize: 10, appearancePercentage: 50 },
      { topic: 'Spelling Mistakes', min: 0, max: 10, chunkSize: 10, appearancePercentage: 50 },
      { topic: 'Sentence Improvement', min: 0, max: 10, chunkSize: 10, appearancePercentage: 30 },
      { topic: 'Word Usage', min: 0, max: 5, chunkSize: 5, appearancePercentage: 10 }
    ],
    'General Knowledge': [
      { topic: 'History', min: 20, max: 20, chunkSize: 20, appearancePercentage: 100 },
      { topic: 'Geography', min: 20, max: 20, chunkSize: 20, appearancePercentage: 100 },
      { topic: 'Polity', min: 20, max: 20, chunkSize: 20, appearancePercentage: 100 },
      { topic: 'Current Affairs', min: 20, max: 20, chunkSize: 20, appearancePercentage: 100 },
      { topic: 'Physics', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Chemistry', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Biology', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Economics', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
    ],
    'Elementary Mathematics': [
      { topic: 'Algebra', min: 20, max: 20, chunkSize: 20, appearancePercentage: 100 },
      { topic: 'Number System', min: 15, max: 15, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Trigonometry', min: 15, max: 15, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Geometry', min: 15, max: 15, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Mensuration', min: 15, max: 15, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Arithmetic', min: 15, max: 15, chunkSize: 15, appearancePercentage: 100 }, // Increased
      { topic: 'Statistics', min: 5, max: 5, chunkSize: 5, appearancePercentage: 100 },   // Decreased
    ],
  },
  NDA: {
    'GAT': [
      { topic: 'English', min: 50, max: 50, chunkSize: 50, appearancePercentage: 100 },
      { topic: 'Physics', min: 25, max: 25, chunkSize: 25, appearancePercentage: 100 },
      { topic: 'History & Freedom Movement', min: 20, max: 20, chunkSize: 20, appearancePercentage: 100 },
      { topic: 'Geography', min: 20, max: 20, chunkSize: 20, appearancePercentage: 100 },
      { topic: 'Chemistry', min: 15, max: 15, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'General Science', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Current Affairs', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
    ],
    'Mathematics': [
      { topic: 'Algebra', min: 25, max: 25, chunkSize: 25, appearancePercentage: 100 },
      { topic: 'Trigonometry', min: 15, max: 15, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Analytical Geometry 2D & 3D', min: 15, max: 15, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Differential Calculus', min: 12, max: 12, chunkSize: 12, appearancePercentage: 100 },
      { topic: 'Integral Calculus and Differential Equations', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Matrices and Determinants', min: 10, max: 10, chunkSize: 10, appearancePercentage: 100 },
      { topic: 'Vector Algebra', min: 8, max: 8, chunkSize: 8, appearancePercentage: 100 },
      { topic: 'Statistics and Probability', min: 25, max: 25, chunkSize: 25, appearancePercentage: 100 }, // Significant Increase
    ],
  },
  AFCAT: {
    'Full': [
      { topic: 'General Knowledge', min: 25, max: 25, chunkSize: 25, appearancePercentage: 100 },
      { topic: 'English', min: 25, max: 25, chunkSize: 25, appearancePercentage: 100 },
      { topic: 'Mathematics', min: 25, max: 25, chunkSize: 25, appearancePercentage: 100 },
      { topic: 'Reasoning', min: 25, max: 25, chunkSize: 25, appearancePercentage: 100 },
    ]
  },
  // CAPF Paper I — General Ability & Intelligence
  // Modelled like NDA GAT: one named subject, multiple weighted topics.
  // Paper II (descriptive) is not covered here.
  CAPF: {
    'General Ability & Intelligence': [
      { topic: 'General Mental Ability',              min: 25, max: 30, chunkSize: 25, appearancePercentage: 100 },
      { topic: 'General Science',                    min: 20, max: 25, chunkSize: 20, appearancePercentage: 100 },
      { topic: 'Current Affairs',                    min: 15, max: 20, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Indian History & Freedom Movement',  min: 15, max: 20, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Indian Polity & Economy',            min: 15, max: 20, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'Geography',                          min: 15, max: 20, chunkSize: 15, appearancePercentage: 100 },
      { topic: 'English',                            min: 10, max: 15, chunkSize: 10, appearancePercentage: 100 },
    ],
  },
};

/**
 * Official UPSC/AFCAT time-per-question constants (in minutes)
 * CDS English: 120min / 120Q = 1.0
 * CDS GK: 120min / 120Q = 1.0
 * CDS Math: 120min / 100Q = 1.2
 * NDA GAT: 150min / 150Q = 1.0
 * NDA Math: 150min / 120Q = 1.25
 * AFCAT: 120min / 100Q = 1.2
 */
export const EXAM_TIMING: Record<ExamType, Record<string, number>> = {
  CDS: {
    'English': 1.0,
    'General Knowledge': 1.0,
    'Elementary Mathematics': 1.2,
    'default': 1.0
  },
  NDA: {
    'GAT': 1.0,
    'Mathematics': 1.25,
    'default': 1.0
  },
  AFCAT: {
    'Full': 1.2,
    'default': 1.2
  },
  // CAPF Paper I: 2 hours / 125 questions = 0.96 min/question ≈ 1.0
  CAPF: {
    'General Ability & Intelligence': 1.0,
    'default': 1.0
  },
};
