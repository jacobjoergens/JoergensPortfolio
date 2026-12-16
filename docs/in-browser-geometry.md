# Plan: run the computational design models in the browser

Goal: stop depending on the EC2 Rhino.Compute server (and the Lambda for the
partitioning algorithm) so the three interactive pages cost nothing to host and
load without a cold start.

## What runs where today

| Page | Server work | Browser work |
| --- | --- | --- |
| Protein Earrings | `stringPDB.gh` on Rhino.Compute: atoms → metaball field → marching cubes → Laplacian smoothing → trim → scale. PDB search/download through `/api/*` routes. | `rhino3dm` decodes the returned meshes, three.js renders. |
| Mass Timber Typology | `clt-typology-refactored.gh` on Rhino.Compute: grid of CLT cassettes/units from width, length, story height, grid size, stories. | `rhino3dm` decode, three.js render, cassette selection/editing. |
| Minimum Rectangular Partitioning | Python on AWS Lambda (`networkx` bipartite matching, chord selection, partition enumeration) + `clt-typology-refactored.gh` for the building on top. | Drawing the polygon, stepping through partitions. |

`rhino3dm` is already in the browser. It reads and writes Rhino geometry but has
no Grasshopper solver and no meshing/boolean operations, so it cannot replace
Compute on its own.

## Approach per page

1. **Mass Timber Typology: port the definition to TypeScript.**
   The geometry is boxes and planar panels laid out on a grid. Rewriting the
   definition as a pure function `(params) => THREE.Group` is the smallest job
   and removes the `rhino3dm` decode step entirely. Do this first, it is also the
   building generator for the partitioning page.

2. **Protein Earrings: TypeScript + a Web Worker.**
   - Metaball field and marching cubes: three.js ships `MarchingCubes`
     (`three/examples/jsm/objects/MarchingCubes.js`), or a small standalone
     marching-cubes over a `Float32Array` grid gives more control over
     resolution and the trim step.
   - Laplacian smoothing is a few lines over an indexed mesh.
   - Run it in a Worker so sliders stay responsive; post back position/index
     buffers as transferables.
   - PDB search/download can call RCSB directly from the browser (CORS is
     open), so the two `/api` routes can go too.
   - Check the output against a few Compute results (same PDB, same params)
     before switching over.

3. **Minimum Rectangular Partitioning: Pyodide first, port later if needed.**
   The algorithm is pure Python plus `networkx`, both available in Pyodide.
   Loading Pyodide in a Worker and running the existing modules unchanged is
   the fastest way off Lambda (~10 MB first load, cached after). Drop the
   `matplotlib` figure generation and draw the bipartite graphs with SVG
   instead. A TypeScript port (Hopcroft–Karp for the maximum matching) can
   replace Pyodide later if the load time bothers you.

## Fallback

If a definition turns out to be too much to port, bake it: precompute outputs
for a coarse grid of parameter values to `.glb` and interpolate/snaps sliders to
the grid. Cheap to host, but less interactive.

## Before starting

- The `.gh` files live in the `rhino.compute` S3 bucket, not in this repo.
  Add them (or screenshots of the definitions) so the ports can be checked
  against the originals.
- Worth aligning with whatever the jewelry site (`joergens-design`) ended up
  using, so both sites share one geometry module.

## Clean-up once all three are in the browser

Remove `compute-rhino3d`, `aws-sdk`, `ws`, `websocket`, `mock-fs`, `/api/loadGrasshopper`,
`/api/startServer`, `/api/stagePartition`, `/api/getPartition`, the Python files
under `min-rect-partition/`, and the `RHINO_COMPUTE_*` / `AWS_*` env vars on Vercel.
