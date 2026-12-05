import type { Question, QuizConfig } from '@/types/exam';
import { getSessionKey } from './quiz-session';
import { getTransformedImageUrl } from './question-images';

export interface OfflineQuiz {
  key: string;
  config: QuizConfig;
  questions: Question[];
  downloadedAt: string;
  title: string;
  totalQuestions: number;
}

const DB_NAME = 'SquadPrepOfflineDB';
const DB_VERSION = 1;
const STORE_NAME = 'offline_quizzes';

function getDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveOfflineQuiz(config: QuizConfig, questions: Question[], title: string): Promise<void> {
  const key = getSessionKey(config);
  const db = await getDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  
  const offlineQuiz: OfflineQuiz = {
    key,
    config,
    questions,
    downloadedAt: new Date().toISOString(),
    title,
    totalQuestions: questions.length
  };
  
  return new Promise((resolve, reject) => {
    const request = store.put(offlineQuiz);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function getOfflineQuiz(config: QuizConfig): Promise<OfflineQuiz | null> {
  const key = getSessionKey(config);
  const db = await getDB();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);
  
  return new Promise((resolve, reject) => {
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteOfflineQuiz(config: QuizConfig): Promise<void> {
  const key = getSessionKey(config);
  const db = await getDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  
  return new Promise((resolve, reject) => {
    const request = store.delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function isQuizDownloaded(config: QuizConfig): Promise<boolean> {
  const quiz = await getOfflineQuiz(config);
  return !!quiz;
}

export async function listOfflineQuizzes(): Promise<OfflineQuiz[]> {
  const db = await getDB();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);
  
  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

export async function preCacheQuizImages(questions: Question[]): Promise<void> {
  const urls = new Set<string>();
  
  questions.forEach(q => {
    if (q.image_url) urls.add(getTransformedImageUrl(q.image_url, 800));
    if (q.passage_image_url) urls.add(getTransformedImageUrl(q.passage_image_url, 800));
    if (q.explanation_image_url) urls.add(getTransformedImageUrl(q.explanation_image_url, 800));
    
    if (q.question_image_urls) {
      q.question_image_urls.forEach(url => {
        if (url) urls.add(getTransformedImageUrl(url, 800));
      });
    }
    
    if (q.option_image_urls) {
      q.option_image_urls.forEach(url => {
        if (url) urls.add(getTransformedImageUrl(url, 600));
      });
    }
  });
  
  if (urls.size === 0) return;
  
  // Fire background fetches to trigger PWA service worker runtime caching
  const promises = Array.from(urls).map(async url => {
    try {
      const isLocal = url.startsWith('/');
      await fetch(url, {
        mode: isLocal ? 'same-origin' : 'no-cors',
        credentials: isLocal ? 'same-origin' : 'omit',
      });
    } catch (err) {
      console.warn('Failed to pre-cache image:', url, err);
    }
  });
  
  // Concurrently run image precaching
  Promise.all(promises).catch(err => console.error('Error pre-caching quiz images:', err));
}
