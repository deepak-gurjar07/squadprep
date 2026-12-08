import type { QuizConfig } from '@/types/exam';
import { formatPyqPaperLabel } from '@/lib/practice/pyqPaperLabel';

export function getQuizDisplayTitle(config: QuizConfig, currentTopic?: string): string {
  if (
    config.mode === 'pyq' &&
    config.pyqVariant !== 'custom' &&
    config.pyqYear !== undefined &&
    config.pyqPaper !== undefined
  ) {
    return formatPyqPaperLabel(config.exam, {
      year: config.pyqYear,
      session: config.pyqSession ?? null,
      paper: config.pyqPaper,
      title: config.pyqTitle ?? null,
      subjects: config.subject ? [config.subject] : [],
      totalQuestions: config.count,
    });
  }

  if (config.mode === 'full-length' && config.mockId) {
    return config.mockId;
  }

  if (config.mode === 'full-length-dynamic') {
    return `${config.exam} Random Mock Test`;
  }

  const isTopicWise =
    config.mode === 'topic' ||
    (config.mode === 'pyq' && config.pyqVariant === 'custom');

  if (isTopicWise) {
    const selectedTopicCount = config.topics?.length ?? (config.topic ? 1 : 0);
    if (selectedTopicCount > 1) {
      const subjectLabel = config.subject && config.subject !== 'Full' ? config.subject : config.exam;
      return `${subjectLabel} · ${selectedTopicCount} Topics`;
    }

    return currentTopic || config.topic || config.topics?.[0] || `${config.exam} Topic-wise Test`;
  }

  return `${config.exam} ${config.mode === 'pyq' ? 'PYQ' : 'Mock'} Test`;
}
