import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useSuggestions } from '@/hooks/useSuggestions';
import { useLogDate } from '@/contexts/LogDateContext';

/** One-line Today entry into the Plan screen. Hidden when there is nothing useful to say. */
export function PlanEntryLink() {
  const { isBackDated } = useLogDate();
  const { suggestions } = useSuggestions();
  if (isBackDated || !suggestions || suggestions.status === 'unavailable') return null;
  return <Link to="/app/plan" className="mt-3 flex min-h-12 items-center justify-between rounded-[20px] border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted/30">
    <span className="min-w-0"><span className="block type-caption">Plan</span><span className="block truncate text-sm font-semibold">{suggestions.headline}</span></span>
    <span className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground">See ideas<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
  </Link>;
}
