import { createContext, useContext, useState, ReactNode } from 'react';
import { ExamType } from '@/types/exam';

interface ExamContextValue {
  selectedExam: ExamType;
  setSelectedExam: (exam: ExamType) => void;
}

const ExamContext = createContext<ExamContextValue>({
  selectedExam: 'CDS',
  setSelectedExam: () => {},
});

export function ExamProvider({ children }: { children: ReactNode }) {
  const [selectedExam, setSelectedExamState] = useState<ExamType>(() => {
    const stored = localStorage.getItem('selectedExam');
    return (stored === 'CDS' || stored === 'NDA' || stored === 'AFCAT' || stored === 'CAPF') ? stored : 'CDS';
  });

  const setSelectedExam = (exam: ExamType) => {
    localStorage.setItem('selectedExam', exam);
    setSelectedExamState(exam);
  };

  return (
    <ExamContext.Provider value={{ selectedExam, setSelectedExam }}>
      {children}
    </ExamContext.Provider>
  );
}

export const useExam = () => useContext(ExamContext);
