export type ExamType = 'CDS' | 'NDA' | 'AFCAT' | 'CAPF';
export type Subject = 'English' | 'General Knowledge' | 'Elementary Mathematics' | 'GAT' | 'Mathematics' | 'Reasoning' | 'Full' | 'General Ability & Intelligence';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'exam-level';
export type GatPart = 'A' | 'B';

export interface Question {
  id: string;
  questionCode?: string | null;
  exam: ExamType;
  subject: Subject;
  part?: GatPart | null;
  topic: string;
  subtopic?: string | null;
  difficulty: Difficulty;
  passage?: string | null;
  image_url?: string | null;
  passage_image_url?: string | null;
  explanation_image_url?: string | null;
  question_image_urls?: string[] | null;
  option_image_urls?: (string | null)[] | null;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  pyqYear?: number;
  pyqSession?: number | null;
  pyqPaper?: number;
}

export interface PYQQuestion {
  id: string;
  questionCode: string;
  exam: ExamType;
  subject: Subject;
  part?: GatPart | null;
  topic: string;
  subtopic?: string | null;
  difficulty: Difficulty;
  passage?: string | null;
  image_url?: string | null;
  passage_image_url?: string | null;
  explanation_image_url?: string | null;
  question_image_urls?: string[] | null;
  option_image_urls?: (string | null)[] | null;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  pyqYear: number;
  pyqSession?: number | null;
  pyqPaper: number;
}

export interface MockQuestion {
  id: string;
  questionCode: string;
  mockId: string;
  exam: ExamType;
  subject: Subject;
  part?: GatPart | null;
  topic: string;
  subtopic?: string | null;
  difficulty: Difficulty;
  passage?: string | null;
  image_url?: string | null;
  passage_image_url?: string | null;
  explanation_image_url?: string | null;
  question_image_urls?: string[] | null;
  option_image_urls?: (string | null)[] | null;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

export interface QuizConfig {
  exam: ExamType;
  count: number;
  subject?: Subject;
  part?: GatPart;
  topic?: string;
  subtopic?: string;
  topics?: string[];
  subtopics?: string[];
  pyqYear?: number;
  pyqYears?: number[];
  pyqSession?: number | null;
  pyqPaper?: number;
  pyqTitle?: string | null;
  difficulty?: Difficulty;
  mode?: 'topic' | 'subject' | 'mixed' | 'full-length' | 'full-length-dynamic' | 'pyq';
  pyqVariant?: 'full' | 'custom';
  mockId?: string;
  timeLimit?: number; // in seconds
  isTimed?: boolean;
  // 'sequential' = preserve question_code order. 'shuffled' = random.
  // Defaults to 'shuffled' when undefined to preserve historical behaviour.
  order?: 'sequential' | 'shuffled';
}

export interface QuizAnswer {
  questionId: string;
  selectedAnswer: number | null;
  markedForReview: boolean;
  timeTaken: number;
}

export interface QuizResult {
  id: string;
  date: string;
  config: QuizConfig;
  questions: Question[];
  answers: QuizAnswer[];
  totalTime: number;
  score: number;
  accuracy: number;
  v2?: boolean;
  // How many times the candidate left the exam screen (tab-switch,
  // fullscreen-exit, or reload attempt) during a timed attempt. Recorded for
  // transparency; absent on older results and untimed practice.
  proctorViolations?: number;
}

export const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
  { value: 'exam-level', label: 'Exam Level' },
];
