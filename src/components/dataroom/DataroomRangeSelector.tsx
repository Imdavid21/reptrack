import { DATAROOM_RANGE_OPTIONS, useDataroomRange, type DataroomRangeKey } from '@/contexts/DataroomRangeContext';
import { Segmented } from './Segmented';

const NAMES: Record<DataroomRangeKey, string> = { '7D': '7 days', '30D': '30 days', '3M': '3 months', '6M': '6 months', '1Y': '1 year' };
const OPTIONS = DATAROOM_RANGE_OPTIONS.map(key => ({ value: key, label: key, name: NAMES[key] }));

/** Sets the range for every Dataroom page at once. */
export function DataroomRangeSelector() {
  const { range, setRange } = useDataroomRange();
  return <Segmented label="Range" options={OPTIONS} value={range} onChange={setRange} className="shrink-0 sm:w-72" />;
}
