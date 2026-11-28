import { useCallback, useEffect, useRef, useState } from 'react';

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

// useState replacement that mirrors its value to sessionStorage so the value
// survives a component remount (e.g. navigating to a quiz and back) within
// the same browser tab. A fresh tab starts with `defaultValue`.
//
// `key` should be unique per logical scope — e.g. `practice-filters:CDS:topic-wise-mocks:subject`.
// If two components share the same key, they share the value.
export function usePersistedState<T>(
  key: string,
  defaultValue: T,
): [T, SetState<T>] {
  const [value, setValue] = useState<T>(() => readFromSession(key, defaultValue));

  // If the key changes (e.g. user switched exam/section), reload the value
  // for the new key from storage instead of carrying over the previous one.
  const prevKeyRef = useRef(key);
  useEffect(() => {
    if (prevKeyRef.current !== key) {
      prevKeyRef.current = key;
      setValue(readFromSession(key, defaultValue));
    }
    // defaultValue intentionally excluded — only react to key changes,
    // not to defaultValue identity churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Persist on every change.
  useEffect(() => {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage may be unavailable (private mode, quota). Silently ignore —
      // the in-memory state still works for the current mount.
    }
  }, [key, value]);

  const setPersisted = useCallback<SetState<T>>((next) => {
    setValue(next);
  }, []);

  return [value, setPersisted];
}

function readFromSession<T>(key: string, defaultValue: T): T {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw == null) return defaultValue;
    return JSON.parse(raw) as T;
  } catch {
    return defaultValue;
  }
}
