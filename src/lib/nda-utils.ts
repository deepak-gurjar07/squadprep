import type { Subject } from '@/types/exam';

export const GAT_SUBJECT_LABEL = 'General Ability Test';

export function isGatSubject(subject?: Subject | string | null): boolean {
  return subject === 'GAT';
}

export const GAT_PARTS = [
  { value: 'A' as const, label: 'Part A — English' },
  { value: 'B' as const, label: 'Part B — General Knowledge & Science' },
];
