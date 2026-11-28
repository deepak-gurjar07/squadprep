import { useContext, useEffect } from 'react';
import { AttemptHistoryContext } from '@/context/attempt-history-context';

export function useAttemptHistory() {
  const context = useContext(AttemptHistoryContext);
  const load = context?.load;
  useEffect(() => {
    if (load) void load();
  }, [load]);
  if (!context) {
    throw new Error('useAttemptHistory must be used inside <AttemptHistoryProvider>');
  }
  return context;
}
