import { useQuery } from '@tanstack/react-query';
import bodyUrl from '@/assets/avatar/body.bin?url';
import { decodeBody, subdivide, unpackBody } from '@/lib/avatar/bodyMesh';
import { createBodyModel, type BodyModel } from '@/lib/avatar/bodyShape';

let loading: Promise<BodyModel> | null = null;

/** Lets the browser paint between the heavier steps. */
const breathe = () => new Promise(resolve => setTimeout(resolve));

async function load(): Promise<BodyModel> {
  const response = await fetch(bodyUrl);
  if (!response.ok) throw new Error(`The body file could not be loaded (${response.status})`);
  const cage = decodeBody(await unpackBody(await response.arrayBuffer()));
  await breathe();
  const surface = subdivide(cage.count, cage.quads);
  await breathe();
  return createBodyModel(cage, surface);
}

function loadOnce() {
  loading ??= load().catch(error => {
    loading = null;
    throw error;
  });
  return loading;
}

/** The body never changes, so it is prepared once per visit and shared by every screen. */
export function useBodyModel() {
  return useQuery({ queryKey: ['avatar-body-model'], queryFn: loadOnce, staleTime: Infinity, gcTime: Infinity });
}
