# 3D Puzzle data

Generates `public/models/3d-puzzle/`, which the 3D Puzzle page plays back.

```
pip install numpy scipy trimesh manifold3d rtree
python segment.py && python assemble.py && python export.py
```

To add an animal: put a closed mesh of about 2,000 faces in `animals/`, facing -x
with +z up, add its name to `NAMES` and its body parts to `label()` in `segment.py`,
and add it to `ANIMALS` in `components/puzzle/puzzleData.ts` and `NAMES` in
`PuzzleViewer.tsx`.

This is a reimplementation from the project slides, not the original project code.

Meshes: bunny from the Stanford 3D Scanning Repository, dachshund from the original
project, cow ("Spot") by Keenan Crane (public domain), fox by PixelMannen (CC0).
