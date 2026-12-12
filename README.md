# Coaster Studio

A coaster designer for Bambu Lab printers. Built with Next.js, TypeScript, Tailwind CSS, Fabric.js and Manifold WASM. Design and 3MF generation run in the browser. The optional shared library uses the local Next.js server to store files on its host.

## Run locally

Use Node.js 22.18+ (Node.js 24 LTS recommended).

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Production: `npm run build && npm start`.

### Run on a Raspberry Pi for local-network access

Build and run the production server on the Pi with `npm run build && npm start -- --hostname 0.0.0.0`, then open `http://<pi-hostname>:3000` from devices on the same trusted network. For development, use `npm run dev -- --hostname 0.0.0.0`; the configured development origins include the current Pi hostname and address. Do not expose either server to the public internet.

## Design and print

- Use **File → Projects and shared library** to save/open an editable project, **File → Preview and export** to preview or export it, **Shape** for coaster settings, and **Image** to import and simplify a raster image. The horizontal toolbar below the menus contains the drawing tools and undo/redo.
- Drawing color, brush and stamp options are in **Tool settings**. Text content, typeface, size and curved-placement settings are grouped in the toolbar's second row.
- The editor has an **800 × 800** bounded workspace around the original centered **600 × 600** design area. Drawing, fill, eraser, imported images and export all use that same margin without changing existing project coordinates. Artwork beyond the outer workspace remains clipped. At a 200 mm coaster size, the available margin is 33.3 mm per side; the physical margin scales with coaster size.
- Choose a circle, cloud, polygon or star. Width/diameter is 50–200 mm. Polygons have 3–12 sides and default to **Equal-length sides**, with the finished height derived from their geometry (a sharp 100 mm triangle is approximately 86.603 mm high; four sides make a square). Unlock to edit the finished height independently (20–250 mm); unlocking preserves the current outline. The corner radius is in mm.
- **Compensate rounding for width** optionally enlarges the underlying polygon so its finished rounded width matches the entered width, without scaling the radius. Without compensation, rounding can reduce the finished width. For stars, the input always denotes the nominal tip-circle diameter of the uncompensated sharp star: compensation preserves that star's actual width, which can differ from the diameter, and the enlarged underlying tips can extend beyond the nominal circle. It does not change a star with zero corner radii. Stars have 3–12 tips and independent tip and midpoint radii; point depth is measured in mm from the chord between neighboring tips (zero makes a polygon, positive moves inward and negative outward). Compensation preserves point depth and radii in mm where feasible. Radii are reduced, with a warning, if neighboring corners would overlap. The displayed depth limits keep the midpoint away from the center and inside the tips' circumcircle. Earlier polygon projects retain their independent dimensions and uncompensated rounding; older triangle and rounded-rectangle projects remain loadable. Base extension can make the final exported footprint larger than the selected outline.
- **Extend base to artwork** adds support wherever opaque artwork overhangs the selected outline. It includes imported images and base-color artwork, and export rejects detached overhanging islands. Turn extension off to retain the original shape and crop artwork at its edge.
- Draw with a pencil, two-click line, drag rectangle/circle or smooth spline. A spline needs at least five clicks; right-click or use **Finish spline** to complete it.
- Fill a connected region, erase an area, or place a heart, star, diamond or 2×2 grid from the stamp library. Select objects to move, scale and rotate.
- Pick a filament palette color or any custom color. Base and core colors use compact palette dropdowns. Loaded AMS colors have a thin border and are identified in their labels; recent colors are kept for the current session.
- Use the **Filament** menu to keep a register of material, color name, hex value, optional five-digit Bambu product code, and spool count. The local register stays in this browser on this device; sync it to the shared Pi library or export a JSON backup to move it or keep it safe. Paste copied Bambu Lab filament-manager details to import colors and AMS slots; each listed entry is counted as one spool, and its displayed gram amount is ignored. The slots are ordered A1–A4, B1–B4, C1–C4, with D1–D4 available when enabling an additional AMS. Loaded colors appear first in both palettes, then stocked colors, followed by suggested colors.
- In **Filament → Filament register**, **Replace shared register** publishes this device's complete filament list to the Pi, and **Load shared register here** replaces this browser's local list with the shared copy. This shared register lives in `coaster-library/filament-inventory.json`, separate from the project/3MF file list. Saving replaces the shared copy; use the existing backup export/import if you need to preserve or merge different local lists. It is shared without a password under the same trusted-LAN access rules as the project library.
- Filament selection is only a design color choice. It does not map a model color to a physical AMS slot; verify or set that mapping separately in Bambu Studio.
- Choose the base filament from the same preset palette or use a custom hex color. The preset colors are convenient approximations, not guaranteed matches to specific filament spools.
- For double-sided prints, choose a separate middle/core filament. The core fills the coaster between the two color layers (default total thickness is 1.6 mm); it is counted as a filament color when it differs from the base color.
- Use **Front** and **Back** above the canvas to edit each face independently. Opening Back creates an independent, initially empty underside, with its own undo/redo history. Until then, double-sided designs retain the original reflected-front behavior. Turning double-sided off preserves the back for later.
- Set the number of AMS units in **Filament** (default three); each unit provides four available colors. With no AMS, one external spool is available. The base counts as one color; equal hex colors count once. The live count in **File → Preview and export** may include covered objects. Export checks the actual color meshes and asks for confirmation if the limit is exceeded. Verify the AMS slot mapping in Bambu Studio.
- Use **Import image** for PNG, JPEG or WebP (up to 10 MB). Reduce the number of colors, optionally remove near-white pixels, and strengthen dark contours before placing the preview. Strengthening may merge details; removing white affects all near-white pixels, not just the background. Imported images are raster objects that can be moved, rotated and scaled.
- Paste raster clipboard images with **Ctrl+V** (**⌘V** on Mac) while the **Image** menu is open or focused; typing controls retain normal paste. Only PNG, JPEG and WebP image clipboard files are supported, using the same decoding, size limits and preview as file import. No external network image fetches: pasted text, HTML and image URLs are ignored.
- **Classify a color as transparent** lets you select RGB, alpha (0–255), and an inclusive per-channel RGBA tolerance (0 means exact). Matching pixels anywhere in the image are removed before color reduction. The separate opacity threshold defaults to 128; lower-alpha pixels are always removed. These options combine with near-white removal. Strengthening can expand retained colors into transparent pixels.
- **Image → Image colors through entire coaster** is off by default and applies only to the image being placed, not text, stamps or other artwork. It is different from **Shape → Mirror design**, which flips all artwork horizontally without making colors full-thickness. Through-color images on either enabled face form a full-thickness layer aligned with that face; surface artwork on either face overrides it within that face's color-depth slab. Where through-color images from both faces overlap, the front image wins. Fill and eraser flatten only the current face, converting its through-color images to regular surface relief.
- Imported images can use up to 16 solid colors. A 256-color mixing mode is not currently supported: the 3MF contains separate solid parts and does not configure Bambu Studio's mixing feature.
- Use **Save project** to download an editable JSON project; use **Open project** to restore the artwork and coaster parameters. The `canvas` field holds the front and the optional `backCanvas` holds the independent back, including an explicitly empty back. Projects without `backCanvas` retain reflected-front double-sided behavior until Back is opened. Opening a project replaces the current design and starts new undo histories. Older projects' saved color limits remain readable, but do not override the current hardware AMS count; newly saved projects retain a color limit for compatibility. Use **Export as 3MF** separately for printing.
- When hosted by the Pi, use **Save to shared library** for editable projects and **Save 3MF to shared library** for print files. Files are stored in the `coaster-library` folder under the app's working directory. The File menu lists shared files so guests can open projects or download 3MFs from Apple, Android, and Windows browsers. The folder is created on first save and is git-ignored.
- The shared library has no login or per-user separation by design. Anyone who can reach the Pi-hosted app can view and download its files and save new ones; keep it on a trusted LAN and do not forward its port or expose it publicly. Uploads are limited to validated project JSON (12 MB) and 3MF ZIP files (100 MB), names are sanitized, and writes require a same-origin request. Files are not automatically deleted, so manage old files in the server's `coaster-library` folder. Vercel/serverless deployments do not provide durable local file storage; use the Pi host for a persistent shared library.
- Add text in the toolbar's second row, choose a typeface, physical size, letter spacing and Classic, Bold, Italic or Bold italic style, then click the coaster to place it. Select editable text to change its settings, or move, rotate and resize it. Scaling also scales the size, spacing and shadow offset; the controls show values before scaling. Outline styles from older projects remain supported but are not offered for new text.
- Optionally add a solid-color offset shadow, choosing its filament color and diagonal offset in millimetres. Use **Curve with control points** and click three, four or five points to shape text along a custom path. After placement or reopening a project, choose the **Select** tool and click the curved text, then drag its control points to reshape it. The blue helper line and handles are editing guides and never print. Alternatively, **Follow coaster top edge** curves letters along the outline; its gap is measured from the outside of the letters to the edge. Top-edge text is placed as grouped letters and is no longer editable as a single text string.
- Fine strokes and disconnected details, including small letters and shadows, may not print reliably. Slice the exported model and inspect the layer preview before printing.
- Use **Z** / **Y** to undo/redo, **Delete** to remove a selection, and **Shift+C** to clear. Shortcuts do not interfere with typing in controls.
- Set thickness, color depth and layer height. Color depth must be a whole number of print layers and leave a base; two-sided designs must retain at least two core layers. The volume limit is 100 cm³ and export checks the actual extended footprint. Two-sided artwork is mirrored independently of the base outline; non-circular bases show a warning.
- The live top-down preview shows clipping, base color and mirrored/two-sided artwork. **Export as 3MF** downloads a multi-part model; an empty design exports just the base.
- Open the file in Bambu Studio as a **single object with multiple parts**, not as independent objects. Check filament assignments, select your printer/nozzle/process profile, slice, and inspect the layer preview before printing.

Without using the shared library, work stays on your device. Reloading the page discards unsaved work; save a project file to continue editing later. Project files are restricted to the editor's supported objects and embedded PNG images. Importing custom stamps is not included.

## Export details and v1 limits

3MF is a **triangle mesh format**, not a vector-drawing format. Coaster Studio renders the bounded **800 × 800** workspace to a **1600 × 1600** transparent image before meshing (about 0.083 mm per pixel on a 100 mm coaster), six times finer per direction than the previous export. This reduces visible stair-stepping; especially tiny details can still disappear, and meshes are still approximations rather than infinitely scalable vectors. Fill and eraser operations are raster objects; the other drawing objects stay editable in the canvas. Mesh generation runs in a Web Worker to keep the interface responsive.

Manifold WASM clips each color region to the footprint (or extends the base beneath connected overhanging artwork), extrudes the inlays, and subtracts them from the base. In double-sided mode, a selectable core material fills the middle slab between the two surface layers; equal colors share one filament/mesh, including the base and core. Colors have no overlapping printable volumes. The total thickness includes the inlays. Mirroring flips each face's artwork horizontally; the back artwork is reflected into physical coordinates as viewed from the underside. Without an independent back, the front is repeated with the original X reflection.

The ZIP contains a standard `3D/3dmodel.model`, package relationships/content types, base materials, and Bambu filament/extruder metadata. All parts belong to one assembly to retain their relative positions. It is an unsliced model, **not** printer-ready G-code or a machine-specific Bambu project. There is deliberately no nonstandard `.rnvr.model` file.

Bambu application/version compatibility markers keep the slicer from replacing per-part filament assignments through its generic color-import flow. Separate designer metadata identifies Coaster Studio. The requested layer height is included, but you should still verify the selected process settings before slicing.

The app exports separate solid filament colors; it does not configure Bambu Studio's Color Mixing. Mixing is a separate slicer feature with material, printer and version requirements. Inspect the slicer preview and your hardware's actual filament availability before printing; frequent color changes can increase waste and printing time.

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

Import this repository in Vercel and use the automatically detected **Next.js** preset. Install with `npm ci`, build with `npm run build`, and leave the output directory at its default. Select Node.js 24 (or a supported Node version ≥22.18). Drawing and 3MF generation run in the browser. The shared-library API exists in the Next.js server, but Vercel's server filesystem is not persistent; use the Pi-hosted app for a durable shared folder.