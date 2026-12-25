import { useRef, useState } from 'react';
import { needConnection } from '@/lib/connection';
import { toast } from '@/lib/toast';
import { useAdvancedMode, type AdvancedSettings } from './useAdvancedMode';

/** The settings of advanced mode. A change shows at once and is saved after the one before it, so quick taps never undo each other. */
export function useAdvancedSettings() {
  const { settings, isLoading, error, save } = useAdvancedMode();
  const [unsaved, setUnsaved] = useState<Partial<AdvancedSettings>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const change = (patch: Partial<AdvancedSettings>) => {
    const next = { ...unsaved, ...patch };
    const settle = () => setUnsaved(current => (current === next ? {} : current));
    setUnsaved(next);
    queue.current = queue.current.then(() => { needConnection(); return save.mutateAsync(next); }).then(settle, () => {
      settle();
      toast.error('The setting was not saved. Check your connection and try again.');
    });
  };
  return { settings: { ...settings, ...unsaved }, isLoading, error, change };
}
