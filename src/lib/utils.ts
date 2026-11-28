import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Levenshtein distance for fuzzy matching
export function levenshteinDistance(a: string, b: string): number {
  const matrix = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));

  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1].toLowerCase() === b[j - 1].toLowerCase()) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }
  return matrix[a.length][b.length];
}

// Find if any string is similar
export function findSimilarTopic(input: string, topics: string[], threshold: number = 3): string | null {
  if (!input.trim()) return null;
  // If exactly matches (case insensitive), we don't return it as "similar" but "exact" - but let's just find the closest
  let closest = null;
  let minDistance = Infinity;

  const normalizedInput = input.trim().toLowerCase();

  for (const topic of topics) {
    const d = levenshteinDistance(normalizedInput, topic.trim().toLowerCase());
    if (d < minDistance) {
      minDistance = d;
      closest = topic;
    }
  }

  if (closest && minDistance > 0 && minDistance <= threshold) {
    return closest;
  }
  return null;
}

export function formatQuestionPath(topic: string, subtopic?: string | null): string {
  const cleanedTopic = topic.trim();
  const cleanedSubtopic = subtopic?.trim();

  if (!cleanedSubtopic) {
    return cleanedTopic;
  }

  return `${cleanedTopic} / ${cleanedSubtopic}`;
}
