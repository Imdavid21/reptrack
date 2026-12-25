# Avatar body

`src/assets/avatar/body.bin` is the figure shown in the Dataroom. It is built by `build-body.mjs` from the MakeHuman
base mesh, its morph targets, skin weights and rig, which their authors released under CC0 1.0 (public domain).
No MakeHuman program code is used here.

`src/assets/avatar/rig.bin` is written by the same run. It holds the joints and skin weights that let the figure do
exercises (see `rig.mjs`). The exercises themselves are written in `src/lib/movement`.

## Rebuild

The source assets are not kept in this repository. They ship in the `mpfb2` data folder of the MakeHuman project
(also bundled in the `anny` Python package): `3dobjs/base.obj`, `targets/`, `rigs/standard/` and `mesh_metadata/`.

```sh
node scripts/avatar/build-body.mjs <path to the mpfb2 data folder>
```

The script stops if the finished mesh is not closed and symmetric, because the app measures volume on it.

## What it does

1. Blends every ancestry target equally, closes the eyes, seals the mouth and eye cavities and softens the face, so the
   figure is a neutral mannequin rather than a likeness of anyone.
2. Outlines the 17 muscle regions of `LANDMARKS` (`src/lib/muscleInsights.ts`) as signed distances. See `regions.mjs`.
3. Stands the figure in a relaxed pose, together with every morph target. Joints stay fixed, so morphs remain linear.
4. Traces how open each point is to the light.
5. Stores the left half only. The app mirrors it and smooths it with one Catmull-Clark step.

## File layout

Gzip around: a little-endian `uint32` header length, a JSON header, then the sections it lists as `[offset, length]`.
16-bit values are stored as all low bytes followed by all high bytes, which compresses better.

| Section | Type | Contents |
| --- | --- | --- |
| `positions`, `morph:*` | int16 × 3 | x of every vertex, then y, then z, in `step` units. Midline vertices come first. |
| `quads` | int16 × 4 | Corner indices, each stored as the difference from the same corner of the previous quad. |
| `fields` | int8 | One signed distance per region, then the shorts, in `fieldStep` units. |
| `occlusion` | uint8 | 0 enclosed, 255 fully open. |
| `part` | uint8 | 0 torso and head, 1 arm, 2 leg. |

One mesh unit is about 10 cm: the figure stands 17.3 units tall and is scaled to the owner's height.
