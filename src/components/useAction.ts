import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

/** Runs an API action, reloads the tree when it works, and keeps the error when it does not. */
export function useAction() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError('');
    setIsRunning(true);
    try {
      await action();
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setIsRunning(false);
      startRefresh(() => router.refresh());
    }
  }

  return { run, error, isBusy: isRunning || isRefreshing };
}
