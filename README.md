# Coaster Studio

A client-side coaster designer for Bambu Lab printers. Built with Next.js, TypeScript, Tailwind CSS, Fabric.js and Manifold WASM. No account, backend, environment variables or external services are needed.

## Run locally

Use Node.js 22.18+ (Node.js 24 LTS recommended).

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Production: `npm run build && npm start`.

## Design and print

- Choose a circle, equilateral triangle, rounded rectangle or cloud. Width/diameter is 50–200 mm; rounded rectangles have an independent height.
- Draw with a pencil, two-click line, drag rectangle/circle or smooth spline. A spline needs at least five clicks; right-click or use **Finish spline** to complete it.
- Fill a connected region, erase an area, or place a heart, star, diamond or 2×2 grid from the stamp library. Select objects to move, scale and rotate.
- Pick a filament palette color or any custom color. Recent colors are kept for the current session.
- Use **Z** / **Y** to undo/redo, **Delete** to remove a selection, and **Shift+C** to clear. Shortcuts do not interfere with typing in controls.
- Set thickness, color depth and layer height. Color depth must be a whole number of print layers and leave a base; two-sided designs must retain at least two core layers. The volume limit is 100 cm³, calculated from the same footprint used for meshing.
- The live top-down preview shows clipping, base color and mirrored/two-sided artwork. **Export as 3MF** downloads a multi-part model; an empty design exports just the base.
- Open the file in Bambu Studio as a **single object with multiple parts**, not as independent objects. Check filament assignments, select your printer/nozzle/process profile, slice, and inspect the layer preview before printing.

All work stays in browser memory. Reloading the page discards the design. Saving editable projects and importing custom stamps are not included in v1.

## Export details and v1 limits

The Fabric artwork is rasterized at **200 × 200 pixels** before meshing (0.5 mm per pixel on a 100 mm coaster). Very fine details below a pixel may disappear; the preview shows the original artwork, not a sliced mesh. Anti-aliasing is mapped back to the chosen palette, so export does not create hundreds of incidental filament colors. Fill and eraser operations become raster objects; the rest of the design remains editable vectors. Mesh generation runs in a Web Worker so the interface remains responsive.

Manifold WASM clips each color region to the footprint, extrudes the inlays, and subtracts them from the base. Colors have no overlapping printable volumes. Equal colors share one filament/mesh, including the base color. The total thickness includes the inlays. Mirroring flips artwork horizontally; double-sided mode repeats it on the bottom with an X reflection.

The ZIP contains a standard `3D/3dmodel.model`, package relationships/content types, base materials, and Bambu filament/extruder metadata. All parts belong to one assembly to retain their relative positions. It is an unsliced model, **not** printer-ready G-code or a machine-specific Bambu project. There is deliberately no nonstandard `.rnvr.model` file.

Bambu application/version compatibility markers keep the slicer from replacing per-part filament assignments through its generic color-import flow. Separate designer metadata identifies Coaster Studio. The requested layer height is included, but you should still verify the selected process settings before slicing.

The WASM binary is served locally from `public/manifold.wasm`; its source is the installed `manifold-3d` package (Apache-2.0). If updating that dependency, copy its matching binary to this location.

Fabric 7 is used instead of the proposed 5.x because Fabric 5 and its dependency tree have known security vulnerabilities. The application does not accept or export arbitrary SVG.

## Verification

```sh
npm test
npm run lint
npm run build
```

Tests use Node's built-in test runner; no separate testing framework is needed. Before a physical print, also verify an empty canvas, a colored circle, overlapping colors, double-sided/mirrored artwork, and a large design in Bambu Studio 2.5+. Bambu Studio GUI/printer compatibility must be checked on the actual target installation.

## Deploy on Vercel

Import this repository in Vercel and use the automatically detected **Next.js** preset. Install with `npm ci`, build with `npm run build`, and leave the output directory at its default. Select Node.js 24 (or a supported Node version ≥22.18). No environment variables or server API routes are required. The initial app and WASM are served by Vercel; drawing and export run entirely on the client.