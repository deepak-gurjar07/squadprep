// Correct question counts for full mocks per exam/subject. Used by the full-
// mocks section for the dynamic-full-length card and by the subject-list
// fallback when the mock_<exam> table is empty.
export const FULL_MOCK_COUNTS: Record<string, Record<string, number>> = {
  CDS: {
    'English': 120,
    'General Knowledge': 120,
    'Elementary Mathematics': 100,
  },
  NDA: {
    'GAT': 150,
    'Mathematics': 120,
  },
  AFCAT: {
    'Full': 100,
  },
};
