import { useQuery } from '@tanstack/react-query';
import rigUrl from '@/assets/avatar/rig.bin?url';
import { useBodyModel } from '@/components/avatar/useBodyModel';
import { unpackBody } from '@/lib/avatar/bodyMesh';
import type { BodyModel } from '@/lib/avatar/bodyShape';
import { decodeRig } from '@/lib/movement/rig';
import { Skeleton } from '@/lib/movement/skeleton';

async function load(model: BodyModel): Promise<Skeleton> {
  const response = await fetch(rigUrl);
  if (!response.ok) throw new Error(`The skeleton file could not be loaded (${response.status})`);
  return new Skeleton(decodeRig(await unpackBody(await response.arrayBuffer()), model.cage, model.floor));
}

/** The body and the skeleton that moves it. Both never change, so they are loaded once per visit. */
export function useSkeleton() {
  const model = useBodyModel();
  const skeleton = useQuery({
    queryKey: ['avatar-skeleton'], queryFn: () => load(model.data as BodyModel), enabled: !!model.data, staleTime: Infinity, gcTime: Infinity,
  });
  return {
    model: model.data, skeleton: skeleton.data, failed: model.isError || skeleton.isError,
    retry: () => { void (model.isError ? model.refetch() : skeleton.refetch()); },
  };
}
