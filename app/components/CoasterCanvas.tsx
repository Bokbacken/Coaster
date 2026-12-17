"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";
import type { Canvas, FabricObject, TPointerEventInfo, TPointerEvent } from "fabric";
import { drawingShapePoints, physicalScale, polygonCentroid, shapePoints } from "../utils/geometry";
import { bambuColors } from "../utils/colors";
import { cropAlphaBounds, floodFill, mergeFillMask, normalizeHex, rasterPalette, splinePath, type XY } from "../utils/canvasTools";
import { createStampObject } from "../utils/stamps";
import type { CanvasHandle, CoasterParams, DesignSnapshot, DrawingShapeSettings, EditableSplineData, FontChoice, ObjectClipboard, SelectionCapabilities, Stamp, Tool, WordArtStyle } from "../utils/types";
import { layoutCircleGlyphs, layoutGlyphs, layoutSplineGlyphs, sampleTextSpline, straightTextPoints, textGraphemes, upperEdgePath, type EditableTextData, type EditableTextSettings, type Point } from "../utils/textGeometry";
import { validateProjectCanvas } from "../utils/project";
import { DESIGN_SIZE, WORKSPACE_MARGIN, WORKSPACE_SIZE, sceneToWorkspace } from "../utils/canvasSize";
import { imagePixelPalette, isImportedImageMetadata, remapImageColors } from "../utils/imageProcessing";
import { drawingShapeSettings, isEditableDrawingShape, type EditableDrawingShape } from "../utils/drawingShape";
import { nextPasteOffset, serializeSelection } from "../utils/objectClipboard";
import type { ImageSelection } from "../utils/types";
import { isSoundTrackSettings, parseSoundTrackNotes, type SoundTrackSettings } from "../utils/soundTrack";
import { createSelectionGesture } from "../utils/selectionGesture";

export interface Props {
  face: 0 | 1;
  params: CoasterParams;
  tool: Tool;
  color: string;
  brushSize: number;
  drawingShape: DrawingShapeSettings;
  oppositeThroughImage?: string;
  oppositeThroughColors?: string[];
  stamp: Stamp;
  stampSize: number;
  textValue: string;
  textSizeMm: number;
  textFont: FontChoice;
  wordArtStyle: WordArtStyle;
  curvedText: boolean;
  textInsetMm: number;
  textPathMode: boolean;
  textCircleMode: boolean;
  textCircleRadiusMm: number;
  textCircleAngle: number;
  textCircleClockwise: boolean;
  textSpacingMm: number;
  textPathPointCount: 3 | 4 | 5;
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowOffsetMm: number;
  soundTrackSettings: { widthMm: number; ridgeHeightMm: number; notesText: string };
  onTextSelectionChange?: (settings: EditableTextSettings | null) => void;
  onSingleSelectionChange?: (selected: boolean) => void;
  onSelectionChange?: (selection: SelectionCapabilities) => void;
  clipboard: RefObject<ObjectClipboard | null>;
  onClipboardChange: () => void;
  onPaste: () => void;
  onImageSelectionChange?: (selection: ImageSelection | null) => void;
  onDrawingShapeSelectionChange?: (selection: { settings: DrawingShapeSettings; color: string } | null) => void;
  onSoundTrackSelectionChange?: (settings: SoundTrackSettings | null) => void;
  onSplineSelectionChange?: (selection: { points: [number, number][]; mmPerPixel: number } | null) => void;
  onObjectStyleSelectionChange?: (selection: { color: string; widthPx: number; opacity: number; type: string } | null) => void;
  disabled?: boolean;
  active?: boolean;
  onChange: (snapshot: DesignSnapshot) => void;
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
}

type Controller = CanvasHandle & { configure(): void; finishSpline(): void };
type ColoredObject = FabricObject & { coasterPalette?: string[]; throughColor?: boolean; importedImage?: boolean; positionLocked?: boolean; editableText?: EditableTextData; editableDrawingShape?: EditableDrawingShape; editableSpline?: EditableSplineData; soundTrack?: SoundTrackSettings; getObjects?: () => FabricObject[] };
type HistoryEntry = { json: string; action: string };
const SIZE = DESIGN_SIZE;
const EXPORT_SCALE = 2;
let nextImageSelectionToken = 0;

const hints: Record<Tool, string> = {
  select: "Select an object to move, resize, or rotate it. Delete removes the selection.",
  pencil: "Drag to draw. Z undoes; Y redoes.",
  line: "Click the start and end of your line. Escape cancels.",
  polygon: "Drag to draw a filled polygon or star using the shape settings.",
  circle: "Drag to draw a filled circle.",
  spline: "Click at least 5 points, then right-click or choose Finish spline. Escape cancels.",
  fill: "Click a connected color region in the workspace. Fill adds a surface layer without changing existing objects.",
  eraser: "Drag to erase to transparency. Erasing flattens the current design; undo restores objects.",
  stamp: "Click to place a stamp. Use Select to move, resize, or rotate it.",
  text: "Click the workspace to place text. Select it afterward to rotate, move, or resize.",
  soundTrack: "Click to place a single-color raised sound track. Select it to move, resize, or rotate it.",
};

const CoasterCanvas = forwardRef<CanvasHandle, Props>(function CoasterCanvas(props, ref) {
  const hostRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  const controllerRef = useRef<Controller | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [pendingPoints, setPendingPoints] = useState(0);
  const outline = shapePoints(props.params).map(([x, y]) => `${x},${y}`).join(" ");

  useImperativeHandle(ref, () => ({
    undo: () => controllerRef.current?.undo(),
    redo: () => controllerRef.current?.redo(),
    clear: () => controllerRef.current?.clear(),
    deleteSelection: () => controllerRef.current?.deleteSelection(),
    copySelection: () => controllerRef.current?.copySelection(),
    pasteSelection: () => controllerRef.current?.pasteSelection(),
    moveSelection: (direction) => controllerRef.current?.moveSelection(direction),
    transformSelection: (transform) => controllerRef.current?.transformSelection(transform),
    alignSelection: (alignment, target) => controllerRef.current?.alignSelection(alignment, target),
    distributeSelection: (axis) => controllerRef.current?.distributeSelection(axis),
    groupSelection: () => controllerRef.current?.groupSelection(),
    ungroupSelection: () => controllerRef.current?.ungroupSelection(),
    togglePositionLock: () => controllerRef.current?.togglePositionLock(),
    updateSelectedStyle: (settings) => controllerRef.current?.updateSelectedStyle(settings),
    updateSelectedSoundTrack: (settings) => controllerRef.current?.updateSelectedSoundTrack(settings),
    updateSelectedSpline: (points) => controllerRef.current?.updateSelectedSpline(points),
    getProjectCanvas: () => {
      if (!controllerRef.current) throw new Error("The drawing editor is not ready.");
      return controllerRef.current.getProjectCanvas();
    },
    loadProjectCanvas: async (canvas) => {
      if (!controllerRef.current) throw new Error("The drawing editor is not ready.");
      await controllerRef.current.loadProjectCanvas(canvas);
    },
    addImportedImage: async (image, colors, throughColor) => {
      if (!controllerRef.current) throw new Error("The drawing editor is not ready.");
      await controllerRef.current.addImportedImage(image, colors, throughColor);
    },
    recolorImportedImage: (selection, source, target) => {
      if (!controllerRef.current) throw new Error("The drawing editor is not ready.");
      controllerRef.current.recolorImportedImage(selection, source, target);
    },
  }), []);

  useEffect(() => {
    propsRef.current = props;
    controllerRef.current?.configure();
  }, [props]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let canvas: Canvas | undefined;
    let cleanup = () => {};
    const abort = new AbortController();

    void import("fabric").then((fabric) => {
      if (disposed) return;
      const element = document.createElement("canvas");
      host.appendChild(element);
      const c = new fabric.Canvas(element, {
        width: WORKSPACE_SIZE,
        height: WORKSPACE_SIZE,
        enableRetinaScaling: true,
        preserveObjectStacking: true,
        stopContextMenu: true,
        fireRightClick: true,
      });
      canvas = c;
      c.setViewportTransform([1, 0, 0, 1, WORKSPACE_MARGIN, WORKSPACE_MARGIN]);
      // The visible 800px workspace is centered on the unchanged 600px project coordinates.
      c.wrapperEl.style.width = "100%";
      c.wrapperEl.style.height = "100%";
      for (const layer of [c.lowerCanvasEl, c.upperCanvasEl]) {
        layer.style.width = "100%";
        layer.style.height = "100%";
        layer.style.touchAction = "none";
      }
      // CSS scales the scene without changing project coordinates; refresh Fabric's
      // pointer offset after resizing, scrolling, or revealing the other side.
      const updateOffset = () => c.calcOffset();
      const resizeObserver = new ResizeObserver(updateOffset);
      resizeObserver.observe(host);
      window.addEventListener("scroll", updateOffset, { capture: true, passive: true });

      let locked = false;
      let drawing = false;
      let configuredTool: Tool | undefined;
      let configuredActive = propsRef.current.active !== false;
      let start: XY | null = null;
      let draft: FabricObject | null = null;
      let previews: FabricObject[] = [];
      let points: XY[] = [];
      let textPoints: Point[] = [];
      let eraserPoints: XY[] = [];
      let gestureColor = "";
      let gestureSize = 1;
      const history: HistoryEntry[] = [{ json: JSON.stringify(c.toObject()), action: "Empty design" }];
      let historyIndex = 0;
      let imageSelectionToken = 0;
      let throughOverlay: ColoredObject | null = null;
      let throughOverlaySource: string | undefined;
      let throughOverlayRequest = 0;
      let emitSnapshot: (action: string) => void = () => {};
      const objects = () => c.getObjects().filter((object) => !object.excludeFromExport);
      const hasThroughColor = (object: FabricObject): boolean => {
        const colored = object as ColoredObject;
        return !!colored.throughColor || !!colored.getObjects?.().some(hasThroughColor);
      };
      const selectedColor = () => normalizeHex(propsRef.current.color) ?? bambuColors[0].hex.toUpperCase();
      const width = () => Math.max(0.1, Math.min(120, propsRef.current.brushSize || 0.1));
      const syncThroughOverlay = () => {
        const source = propsRef.current.params.doubleSided ? propsRef.current.oppositeThroughImage : undefined;
        if (source === throughOverlaySource) return;
        throughOverlaySource = source;
        const request = ++throughOverlayRequest;
        if (!source) {
          const hadOverlay = !!throughOverlay;
          if (throughOverlay) c.remove(throughOverlay);
          throughOverlay = null;
          c.requestRenderAll();
          if (hadOverlay) emitSnapshot("Through-color preview");
          return;
        }
        void fabric.FabricImage.fromURL(source, { signal: abort.signal }).then((image) => {
          if (disposed || request !== throughOverlayRequest) return;
          image.set({
            left: -WORKSPACE_MARGIN,
            top: -WORKSPACE_MARGIN,
            originX: "left",
            originY: "top",
            scaleX: WORKSPACE_SIZE / image.width,
            scaleY: WORKSPACE_SIZE / image.height,
            flipX: true,
            selectable: false,
            evented: false,
          });
          image.excludeFromExport = true;
          (image as ColoredObject).coasterPalette = propsRef.current.oppositeThroughColors ?? [];
          if (throughOverlay) c.remove(throughOverlay);
          throughOverlay = image as ColoredObject;
          c.add(throughOverlay);
          c.moveObjectTo(throughOverlay, 0);
          c.requestRenderAll();
          emitSnapshot("Through-color preview");
        }).catch(() => {
          if (!disposed && request === throughOverlayRequest) {
            throughOverlaySource = undefined;
            setError("The opposite-side through-color image could not be displayed.");
          }
        });
      };
      const notifyHistory = () => propsRef.current.onHistoryChange?.(
        !locked && historyIndex > 0, !locked && historyIndex < history.length - 1,
      );
      const palette = () => {
        const colors = new Set<string>();
        const visit = (object: ColoredObject) => {
          if (!object.visible || object.opacity === 0 || object.soundTrack || (object.excludeFromExport && object !== throughOverlay)) return;
          // FabricImage's inherited default fill is not an actual painted color.
          if (!(object instanceof fabric.FabricImage)) {
            for (const value of [object.fill, object.strokeWidth > 0 ? object.stroke : null]) {
              const hex = typeof value === "string" ? normalizeHex(value) : null;
              if (hex) colors.add(hex);
            }
          }
          object.coasterPalette?.forEach((value) => {
            const hex = normalizeHex(value);
            if (hex) colors.add(hex);
          });
          object.getObjects?.().forEach(visit);
        };
        objects().forEach(visit);
        if (throughOverlay) visit(throughOverlay);
        return [...colors];
      };
      const raster = () => c.toCanvasElement(1, {
        width: WORKSPACE_SIZE, height: WORKSPACE_SIZE, left: 0, top: 0,
        filter: (object) => !object.excludeFromExport && !(object as ColoredObject).soundTrack,
      });
      const exportRaster = (filter: (object: ColoredObject) => boolean = () => true, includeThroughOverlay = false) => c.toCanvasElement(EXPORT_SCALE, {
        width: WORKSPACE_SIZE, height: WORKSPACE_SIZE, left: 0, top: 0,
        filter: (object) => (!object.excludeFromExport || (includeThroughOverlay && object === throughOverlay)) &&
          !(object as ColoredObject).soundTrack &&
          filter(object as ColoredObject),
      });
      const emit = (action: string) => {
        if (disposed) return;
        const through = objects().filter((object) => (object as ColoredObject).throughColor);
        propsRef.current.onChange({
          image: exportRaster(() => true, true).toDataURL("image/png"),
          colors: palette(),
          ...(through.length ? {
            // The face slab uses the composited stack; the full through raster still fills the core.
            surfaceImage: exportRaster(() => true, true).toDataURL("image/png"),
            surfaceOnlyImage: exportRaster((object) => !object.throughColor, true).toDataURL("image/png"),
            throughColorImage: exportRaster((object) => !!object.throughColor).toDataURL("image/png"),
            throughColorColors: [...new Set(through.flatMap((object) => (object as ColoredObject).coasterPalette ?? []))],
          } : {}),
          objectCount: objects().length,
          lastAction: action,
          soundTracks: objects().flatMap((object) => {
            const track = object as ColoredObject;
            return track.soundTrack ? [{ settings: track.soundTrack, matrix: [...object.calcTransformMatrix()] as [number, number, number, number, number, number] }] : [];
          }),
        });
      };
      emitSnapshot = emit;
      const commit = (action: string) => {
        if (locked || disposed) return false;
        try {
          const json = JSON.stringify(c.toObject(["coasterPalette", "throughColor", "importedImage", "editableText", "editableDrawingShape", "editableSpline", "positionLocked", "soundTrack"]));
          emit(action);
          if (json !== history[historyIndex].json) {
            history.splice(historyIndex + 1);
            history.push({ json, action });
            historyIndex = history.length - 1;
          }
          setError("");
          notifyHistory();
          return true;
        } catch {
          setError("The design could not be saved. Please undo and try again.");
          return false;
        }
      };
      const removePreviews = () => {
        if (previews.length) c.remove(...previews);
        previews = [];
      };
      const cancel = () => {
        removePreviews();
        if (draft) c.remove(draft);
        draft = null;
        drawing = false;
        start = null;
        points = [];
        textPoints = [];
        eraserPoints = [];
        setPendingPoints(0);
        c.requestRenderAll();
      };
      const preview = (object: FabricObject) => {
        object.set({ selectable: false, evented: false, excludeFromExport: true });
        previews.push(object);
        c.add(object);
        return object;
      };
      let selectedText: ColoredObject | null = null;
      let handles: FabricObject[] = [];
      let guide: FabricObject | null = null;
      let hydrating: EditableTextSettings | null = null;
      let lastTextProps: EditableTextSettings | null = null;
      let draggingHandle = false;
      let replacingText = false;
      let selectedShape: ColoredObject | null = null;
      let replacingShape = false;
      let selectedSoundTrack: ColoredObject | null = null;
      let selectedSpline: ColoredObject | null = null;
      let splineHandles: FabricObject[] = [];
      let splineGuide: FabricObject | null = null;
      let shapeHydrating: { settings: DrawingShapeSettings; color: string } | null = null;
      let lastShapeProps: { settings: DrawingShapeSettings; color: string } | null = null;
      const readShapeProps = () => ({ settings: propsRef.current.drawingShape, color: selectedColor() });
      const sameShapeProps = (a: ReturnType<typeof readShapeProps>, b: ReturnType<typeof readShapeProps>) =>
        a.color.toUpperCase() === b.color.toUpperCase() &&
        (Object.keys(a.settings) as (keyof DrawingShapeSettings)[]).every((key) => a.settings[key] === b.settings[key]);
      const replaceShape = (data: EditableDrawingShape, color: string) => {
        if (!selectedShape) return;
        const vertices = drawingShapePoints(data, [0, 0], [data.width, data.height], data.mmPerPixel);
        const old = selectedShape;
        const index = c.getObjects().indexOf(old);
        const center = old.getCenterPoint();
        const replacement = new fabric.Path(`M ${vertices.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`, {
          fill: data.filled === false ? null : color,
          stroke: data.filled === false ? color : null,
          strokeWidth: data.filled === false ? width() : 0,
          strokeUniform: data.filled === false,
          originX: old.originX, originY: old.originY,
          scaleX: old.scaleX, scaleY: old.scaleY, angle: old.angle,
          skewX: old.skewX, skewY: old.skewY, flipX: old.flipX, flipY: old.flipY,
          opacity: old.opacity, visible: old.visible,
        }) as ColoredObject;
        replacement.editableDrawingShape = data;
        replacement.setPositionByOrigin(center, "center", "center");
        replacingShape = true;
        c.remove(old);
        c.insertAt(index, replacement);
        selectedShape = replacement;
        c.setActiveObject(replacement);
        replacingShape = false;
        replacement.setCoords();
      };
      const createSoundTrackObject = (settings: SoundTrackSettings): ColoredObject => {
        const mmPerPixel = physicalScale(propsRef.current.params) / SIZE;
        const trackLengthPx = settings.notes.reduce((sum, note) => sum + note.lengthMm, 0) / mmPerPixel;
        const trackWidthPx = settings.widthMm / mmPerPixel;
        const children: FabricObject[] = [new fabric.Rect({
          left: -trackLengthPx / 2, top: -trackWidthPx / 2,
          width: trackLengthPx, height: trackWidthPx,
          fill: settings.color, opacity: 0.16, stroke: settings.color,
          strokeWidth: 1, strokeDashArray: [4, 3], originX: "left", originY: "top",
        })];
        let cursor = -trackLengthPx / 2;
        for (const note of settings.notes) {
          const pitchPx = note.spacingMm / mmPerPixel;
          const sectionPx = note.lengthMm / mmPerPixel;
          for (let x = cursor + pitchPx * 0.75; x < cursor + sectionPx; x += pitchPx) {
            children.push(new fabric.Line([x, -trackWidthPx / 2, x, trackWidthPx / 2], {
              stroke: settings.color, strokeWidth: 1.2,
              selectable: false, evented: false,
            }));
          }
          cursor += sectionPx;
        }
        const group = new fabric.Group(children, { left: 0, top: 0, originX: "center", originY: "center" }) as ColoredObject;
        group.soundTrack = settings;
        return group;
      };
      const splineScenePoints = (object: ColoredObject): [number, number][] => {
        const matrix = object.calcTransformMatrix();
        return (object.editableSpline?.points ?? []).map(([x, y]) => {
          const point = fabric.util.transformPoint(new fabric.Point(x, y), matrix);
          return [point.x, point.y];
        });
      };
      const hideSplineControls = () => {
        if (splineGuide) c.remove(splineGuide);
        if (splineHandles.length) c.remove(...splineHandles);
        splineGuide = null;
        splineHandles = [];
      };
      const showSplineControls = () => {
        hideSplineControls();
        if (!selectedSpline?.editableSpline || positionLocked(selectedSpline) || propsRef.current.tool !== "select" || locked) return;
        const scene = splineScenePoints(selectedSpline);
        splineGuide = new fabric.Path(splinePath(scene.map(([x, y]) => ({ x, y })),), {
          fill: null, stroke: "#2563EB", strokeWidth: 1, strokeDashArray: [4, 4],
          selectable: false, evented: false, excludeFromExport: true,
        });
        c.add(splineGuide);
        splineHandles = scene.map(([x, y]) => new fabric.Circle({
          left: x, top: y, radius: 7, originX: "center", originY: "center",
          fill: "#FFFFFF", stroke: "#2563EB", strokeWidth: 2,
          hasControls: false, hasBorders: false, excludeFromExport: true,
          lockScalingX: true, lockScalingY: true, lockRotation: true,
        }));
        c.add(...splineHandles);
      };
      const replaceSpline = (points: [number, number][], select = false) => {
        if (!selectedSpline?.editableSpline || points.length < 5 || points.length > 128 ||
            points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 10000 || Math.abs(y) > 10000)) return false;
        const old = selectedSpline;
        const splineData = old.editableSpline;
        if (!splineData) return false;
        const matrix = old.calcTransformMatrix();
        const inverse = fabric.util.invertTransform(matrix);
        const local = points.map(([x, y]): [number, number] => {
          const point = fabric.util.transformPoint(new fabric.Point(x, y), inverse);
          return [point.x, point.y];
        });
        const path = new fabric.Path(splinePath(local.map(([x, y]) => ({ x, y }))), {
          fill: null, stroke: old.stroke, strokeWidth: old.strokeWidth,
          strokeLineCap: old.strokeLineCap, strokeLineJoin: old.strokeLineJoin,
          opacity: old.opacity, visible: old.visible,
        }) as ColoredObject;
        path.editableSpline = { points: local, mmPerPixel: splineData.mmPerPixel };
        fabric.util.applyTransformToObject(path, fabric.util.multiplyTransformMatrices(matrix, path.calcTransformMatrix()));
        const index = c.getObjects().indexOf(old);
        replacingShape = true;
        c.remove(old);
        c.insertAt(index, path);
        selectedSpline = path;
        if (select) c.setActiveObject(path);
        replacingShape = false;
        path.setCoords();
        return true;
      };
      const readSettings = (): EditableTextSettings => {
        const p = propsRef.current;
        return {
          textValue: p.textValue, textSizeMm: p.textSizeMm, textFont: p.textFont,
          wordArtStyle: p.wordArtStyle, textSpacingMm: p.textSpacingMm,
          textPathMode: p.textPathMode, textPathPointCount: p.textPathPointCount,
          textCircleMode: p.textCircleMode,
          textCircleRadiusMm: !p.textCircleMode && (!Number.isFinite(p.textCircleRadiusMm) || p.textCircleRadiusMm < 2 || p.textCircleRadiusMm > 200) ? 25 : p.textCircleRadiusMm,
          textCircleAngle: !p.textCircleMode && (!Number.isFinite(p.textCircleAngle) || p.textCircleAngle < -360 || p.textCircleAngle > 360) ? 0 : p.textCircleAngle,
          textCircleClockwise: p.textCircleClockwise,
          textShadowEnabled: p.textShadowEnabled, textShadowColor: p.textShadowColor,
          textShadowOffsetMm: p.textShadowOffsetMm, color: p.color,
        };
      };
      const textSettings = (data: EditableTextData): EditableTextSettings => {
        const { points: _points, mmPerPixel: _mmPerPixel, ...settings } = data;
        void _points; void _mmPerPixel;
        return { ...settings, textCircleMode: settings.textCircleMode ?? false,
          textCircleRadiusMm: settings.textCircleRadiusMm ?? 25, textCircleAngle: settings.textCircleAngle ?? 0,
          textCircleClockwise: settings.textCircleClockwise ?? true };
      };
      const sameTextSettings = (a: EditableTextSettings, b: EditableTextSettings) =>
        (Object.keys(a) as (keyof EditableTextSettings)[]).every((key) => a[key] === b[key]);
      const scenePoints = (object: ColoredObject): Point[] => {
        const matrix = object.calcTransformMatrix();
        return object.editableText!.points.map(([x, y]) => {
          const point = fabric.util.transformPoint(new fabric.Point(x, y), matrix);
          return [point.x, point.y];
        });
      };
      const createEditableText = (data: EditableTextData, scene: Point[]): ColoredObject => {
        const fontSize = data.textSizeMm / data.mmPerPixel;
        const bold = ["bold", "boldOutline", "boldItalic"].includes(data.wordArtStyle);
        const italic = ["italic", "boldItalic"].includes(data.wordArtStyle);
        const outlined = ["outline", "boldOutline"].includes(data.wordArtStyle);
        const characters = textGraphemes(data.textValue);
        const glyphs = characters.map((character) => new fabric.Text(character, {
          fontSize, fontFamily: data.textFont, fontWeight: bold ? "bold" : "normal",
          fontStyle: italic ? "italic" : "normal", fill: outlined ? null : data.color,
          stroke: outlined ? data.color : null, strokeWidth: outlined ? Math.max(1, fontSize * 0.08) : 0,
          strokeLineJoin: "round", originX: "center", originY: "center",
        }));
        const path = data.textPathMode ? scene : [scene[0], scene[scene.length - 1]];
        const widths = glyphs.map((glyph) => glyph.width);
        const placements = data.textCircleMode
          ? layoutCircleGlyphs([(scene[0][0] + scene[scene.length - 1][0]) / 2, (scene[0][1] + scene[scene.length - 1][1]) / 2],
            data.textCircleRadiusMm! / data.mmPerPixel, data.textCircleAngle!, data.textCircleClockwise!, widths, data.textSpacingMm / data.mmPerPixel)
          : layoutSplineGlyphs(path, widths, data.textSpacingMm / data.mmPerPixel);
        const shadows: FabricObject[] = [];
        glyphs.forEach((glyph, i) => {
          const position = placements[i];
          glyph.set({ left: position.x, top: position.y, angle: position.angle });
          if (data.textShadowEnabled) {
            const offset = data.textShadowOffsetMm / data.mmPerPixel;
            shadows.push(new fabric.Text(characters[i], {
              left: position.x + offset, top: position.y + offset, angle: position.angle,
              fontSize, fontFamily: data.textFont, fontWeight: bold ? "bold" : "normal",
              fontStyle: italic ? "italic" : "normal",
              fill: outlined ? null : data.textShadowColor,
              stroke: outlined ? data.textShadowColor : null,
              strokeWidth: outlined ? Math.max(1, fontSize * 0.08) : 0,
              strokeLineJoin: "round", originX: "center", originY: "center",
            }));
          }
        });
        const group = new fabric.Group([...shadows, ...glyphs]) as ColoredObject;
        const inverse = fabric.util.invertTransform(group.calcTransformMatrix());
        group.editableText = { ...data, points: scene.map(([x, y]) => {
          const point = fabric.util.transformPoint(new fabric.Point(x, y), inverse);
          return [point.x, point.y];
        }) };
        return group;
      };
      const removeTextControls = () => {
        if (guide) c.remove(guide);
        if (handles.length) c.remove(...handles);
        guide = null;
        handles = [];
      };
      const showTextControls = () => {
        removeTextControls();
        if (!selectedText?.editableText?.textPathMode || positionLocked(selectedText) || propsRef.current.tool !== "select" || locked) return;
        const scene = scenePoints(selectedText);
        guide = new fabric.Polyline(sampleTextSpline(scene).map(([x, y]) => ({ x, y })), {
          fill: null, stroke: "#2563EB", strokeWidth: 1, strokeDashArray: [4, 4],
          selectable: false, evented: false, excludeFromExport: true,
        });
        c.add(guide);
        handles = scene.map(([x, y]) => new fabric.Circle({
          left: x, top: y, radius: 7, originX: "center", originY: "center",
          fill: "#FFFFFF", stroke: "#2563EB", strokeWidth: 2,
          hasControls: false, hasBorders: false, excludeFromExport: true,
          lockScalingX: true, lockScalingY: true, lockRotation: true,
        }));
        c.add(...handles);
      };
      const replaceText = (data: EditableTextData, scene: Point[], select: boolean) => {
        if (!selectedText) return;
        const index = c.getObjects().indexOf(selectedText);
        const matrix = selectedText.calcTransformMatrix();
        const inverse = fabric.util.invertTransform(matrix);
        const local = scene.map(([x, y]): Point => {
          const point = fabric.util.transformPoint(new fabric.Point(x, y), inverse);
          return [point.x, point.y];
        });
        const replacement = createEditableText(data, local);
        fabric.util.applyTransformToObject(replacement, fabric.util.multiplyTransformMatrices(matrix, replacement.calcTransformMatrix()));
        replacingText = true;
        c.remove(selectedText);
        selectedText = replacement;
        c.insertAt(index, replacement);
        if (select) c.setActiveObject(replacement);
        replacingText = false;
        replacement.setCoords();
      };
      const configure = () => {
        syncThroughOverlay();
        const { tool, disabled } = propsRef.current;
        const active = propsRef.current.active !== false;
        if (configuredTool !== tool || configuredActive !== active) {
          cancel();
          c.discardActiveObject();
          removeTextControls();
          selectedText = null;
          hydrating = null;
          configuredTool = tool;
          configuredActive = active;
        }
        const interactive = !locked && !disabled && propsRef.current.active !== false;
        c.isDrawingMode = interactive && tool === "pencil";
        c.selection = interactive && tool === "select";
        c.skipTargetFind = !interactive || tool !== "select";
        c.defaultCursor = tool === "select" ? "default" : "crosshair";
        c.hoverCursor = tool === "select" ? "move" : "crosshair";
        objects().forEach((object) => {
          const isLocked = positionLocked(object);
          object.set({
            selectable: interactive && tool === "select",
            evented: interactive && tool === "select",
            lockMovementX: isLocked,
            lockMovementY: isLocked,
            lockScalingX: isLocked,
            lockScalingY: isLocked,
            lockRotation: isLocked,
            lockSkewingX: isLocked,
            lockSkewingY: isLocked,
          });
        });
        if (selectedText?.editableText && !positionLocked(selectedText) && interactive && tool === "select") {
          const settings = readSettings();
          if (hydrating) {
            if (sameTextSettings(settings, hydrating)) {
              hydrating = null;
              lastTextProps = settings;
            }
          } else if (lastTextProps && !sameTextSettings(settings, lastTextProps)) {
            const previous = lastTextProps;
            lastTextProps = settings;
            const updated = { ...selectedText.editableText, ...textSettings(selectedText.editableText) };
            for (const key of Object.keys(settings) as (keyof EditableTextSettings)[]) {
              if (settings[key] !== previous[key]) Object.assign(updated, { [key]: settings[key] });
            }
            if (updated.textValue.length <= 200 && updated.textValue.length > 0 &&
                Number.isFinite(updated.textSizeMm) && updated.textSizeMm >= 2 && updated.textSizeMm <= 20 &&
                Number.isFinite(updated.textSpacingMm) && updated.textSpacingMm >= -2 && updated.textSpacingMm <= 10 &&
                Number.isFinite(updated.textShadowOffsetMm) && updated.textShadowOffsetMm >= 0 && updated.textShadowOffsetMm <= 5 &&
                (!updated.textCircleMode || (Number.isFinite(updated.textCircleRadiusMm) && updated.textCircleRadiusMm! >= 2 && updated.textCircleRadiusMm! <= 200 &&
                  Number.isFinite(updated.textCircleAngle) && updated.textCircleAngle! >= -360 && updated.textCircleAngle! <= 360)) &&
                normalizeHex(updated.color) && normalizeHex(updated.textShadowColor)) {
              let scene = scenePoints(selectedText);
              if (scene.length !== updated.textPathPointCount) {
                const old = scene;
                scene = Array.from({ length: updated.textPathPointCount }, (_, i) => {
                  const position = i * (old.length - 1) / (updated.textPathPointCount - 1);
                  const a = old[Math.floor(position)], b = old[Math.ceil(position)];
                  const t = position % 1;
                  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
                });
              }
              replaceText(updated, scene, true);
              showTextControls();
              commit("Edit text settings");
            }
          }
        }
        if (selectedShape?.editableDrawingShape && !positionLocked(selectedShape) && interactive && tool === "select") {
          const current = readShapeProps();
          if (shapeHydrating) {
            if (sameShapeProps(current, shapeHydrating)) {
              shapeHydrating = null;
              lastShapeProps = current;
            }
          } else if (lastShapeProps && !sameShapeProps(current, lastShapeProps)) {
            lastShapeProps = current;
            const data = { ...selectedShape.editableDrawingShape, ...current.settings };
            if (isEditableDrawingShape(data)) {
              replaceShape(data, current.color);
              commit("Edit polygon or star");
            } else {
              setError("Shape settings are invalid for its size.");
            }
          }
        }
        if (!c.freeDrawingBrush) c.freeDrawingBrush = new fabric.PencilBrush(c);
        c.freeDrawingBrush.color = selectedColor();
        c.freeDrawingBrush.width = width();
        c.freeDrawingBrush.limitedToCanvasSize = false;
        c.requestRenderAll();
      };
      const setLocked = (value: boolean) => {
        locked = value;
        setBusy(value);
        propsRef.current.onBusyChange?.(value);
        configure();
        notifyHistory();
      };
      const copySelection = () => {
        if (locked || drawing || propsRef.current.disabled || propsRef.current.active === false) return false;
        try {
          const items = serializeSelection(c.getObjects(), c.getActiveObjects());
          if (!items.length) return false;
          propsRef.current.clipboard.current = {
            objects: items,
            token: `Coaster Studio objects ${Date.now()}-${Math.random().toString(36).slice(2)}`,
            copiedFace: propsRef.current.face,
            pastesByFace: [0, 0],
          };
          propsRef.current.onClipboardChange();
          setError("");
          return true;
        } catch {
          setError("The selection could not be copied.");
          return false;
        }
      };
      let writingClipboard = false;
      const copyFromButton = () => {
        if (!copySelection()) return;
        writingClipboard = true;
        let copied = false;
        try {
          copied = document.execCommand("copy");
        } finally {
          writingClipboard = false;
        }
        if (!copied && navigator.clipboard?.writeText) {
          const token = propsRef.current.clipboard.current?.token;
          if (token) void navigator.clipboard.writeText(token).catch(() => {});
        }
      };
      const pasteSelection = async () => {
        const clipboard = propsRef.current.clipboard.current;
        const isActive = () => propsRef.current.active !== false;
        if (!clipboard || locked || drawing || disposed || propsRef.current.disabled || !isActive()) return;
        propsRef.current.onPaste();
        setLocked(true);
        try {
          const copies = await fabric.util.enlivenObjects<FabricObject>(
            clipboard.objects.map(({ json }) => JSON.parse(json)), { signal: abort.signal },
          );
          if (disposed || !isActive()) return;
          const offset = nextPasteOffset(clipboard, propsRef.current.face);
          copies.forEach((object, index) => {
            const matrix = [...clipboard.objects[index].matrix] as [number, number, number, number, number, number];
            matrix[4] += offset;
            matrix[5] += offset;
            fabric.util.applyTransformToObject(object, matrix);
            object.set({ selectable: true, evented: true });
            object.setCoords();
          });
          c.discardActiveObject();
          c.add(...copies);
          setLocked(false);
          c.setActiveObject(copies.length === 1 ? copies[0] : new fabric.ActiveSelection(copies, { canvas: c }));
          c.requestRenderAll();
          commit("Paste selection");
        } catch {
          if (!disposed) setError("The selection could not be pasted.");
        } finally {
          if (!disposed && locked) setLocked(false);
        }
      };
      const getProjectCanvas = () => {
        if (locked || drawing || disposed || propsRef.current.disabled) throw new Error("The drawing editor is busy.");
        const result: unknown = JSON.parse(JSON.stringify(c.toObject(["coasterPalette", "throughColor", "importedImage", "editableText", "editableDrawingShape", "editableSpline", "positionLocked", "soundTrack"])));
        return validateProjectCanvas(result);
      };
      const loadProjectCanvas = async (input: unknown) => {
        if (locked || drawing || disposed || propsRef.current.disabled) throw new Error("The drawing editor is busy.");
        // Clone before validation so the caller cannot mutate the data during loading.
        const serialized = JSON.stringify(input);
        if (!serialized || serialized.length > 12 * 1024 * 1024) throw new Error("Project canvas is too large.");
        const data: unknown = JSON.parse(serialized);
        validateProjectCanvas(data);
        setLocked(true);
        const staging = new fabric.StaticCanvas(document.createElement("canvas"), { width: WORKSPACE_SIZE, height: WORKSPACE_SIZE });
        try {
          await staging.loadFromJSON(data as Parameters<typeof staging.loadFromJSON>[0], undefined, { signal: abort.signal });
          if (disposed) throw new Error("The drawing editor was closed.");
          const serializedCount = (items: { objects?: unknown[] }[]): number =>
            items.reduce((sum, item) => sum + 1 + (item.objects ? serializedCount(item.objects as { objects?: unknown[] }[]) : 0), 0);
          const loadedCount = (items: ColoredObject[]): number =>
            items.reduce((sum, item) => sum + 1 + (item.getObjects ? loadedCount(item.getObjects() as ColoredObject[]) : 0), 0);
          if (serializedCount((data as { objects: { objects?: unknown[] }[] }).objects) !==
              loadedCount(staging.getObjects() as ColoredObject[])) {
            throw new Error("A project object could not be loaded.");
          }
          const incoming = staging.getObjects();
          staging.remove(...incoming);
          const previous = objects();
          cancel();
          c.discardActiveObject();
          try {
            c.remove(...previous);
            c.add(...incoming);
            configure();
            const json = JSON.stringify(c.toObject(["coasterPalette", "throughColor", "importedImage", "editableText", "editableDrawingShape", "editableSpline", "positionLocked", "soundTrack"]));
            emit("Open project");
            history.splice(0, history.length, { json, action: "Open project" });
            historyIndex = 0;
            setError("");
          } catch (error) {
            c.remove(...incoming);
            c.add(...previous);
            configure();
            throw error;
          }
        } finally {
          try { await staging.dispose(); } finally {
            if (!disposed) setLocked(false);
          }
        }
      };
      const addImportedImage = async (image: HTMLCanvasElement, colors: string[], throughColor = false) => {
        if (locked || drawing || disposed || propsRef.current.disabled) throw new Error("The drawing editor is busy.");
        if (!(image instanceof HTMLCanvasElement) || image.width < 1 || image.height < 1 ||
            image.width > 2048 || image.height > 2048 || !Array.isArray(colors) || colors.length > 32 ||
            colors.some((color) => !/^#[0-9a-f]{6}$/i.test(color)) ||
            typeof throughColor !== "boolean") throw new Error("Invalid imported image.");
        // Copy the pixels so later edits to the source canvas cannot change the design.
        const copy = document.createElement("canvas");
        copy.width = image.width;
        copy.height = image.height;
        const context = copy.getContext("2d");
        if (!context) throw new Error("Canvas is unavailable.");
        context.drawImage(image, 0, 0);
        copy.toDataURL("image/png");
        const object = new fabric.FabricImage(copy, {
          left: SIZE / 2, top: SIZE / 2, originX: "center", originY: "center",
          scaleX: Math.min(500 / image.width, 500 / image.height),
          scaleY: Math.min(500 / image.width, 500 / image.height),
        }) as ColoredObject;
        object.coasterPalette = [...colors];
        object.throughColor = throughColor;
        object.importedImage = true;
        c.discardActiveObject();
        c.add(object);
        try {
          configure();
          if (!commit("Import image")) throw new Error("The image could not be added.");
        } catch (error) {
          c.remove(object);
          configure();
          throw error;
        }
      };
      const readImagePixels = (object: InstanceType<typeof fabric.FabricImage>) => {
        const element = object.getElement();
        const width = element instanceof HTMLImageElement ? element.naturalWidth : element.width;
        const height = element instanceof HTMLImageElement ? element.naturalHeight : element.height;
        if (!width || !height || width > 2048 || height > 2048) throw new Error("This image has invalid dimensions.");
        const copy = document.createElement("canvas");
        copy.width = width;
        copy.height = height;
        const context = copy.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Canvas is unavailable.");
        context.drawImage(element, 0, 0);
        return { width, height, data: context.getImageData(0, 0, width, height).data };
      };
      const recolorImportedImage = (token: number, source: string, target: string) => {
        if (locked || drawing || disposed || propsRef.current.disabled || propsRef.current.active === false ||
            propsRef.current.tool !== "select" || token !== imageSelectionToken) throw new Error("Select the image again before recoloring.");
        const object = c.getActiveObject() as (InstanceType<typeof fabric.FabricImage> & ColoredObject) | undefined;
        if (!(object instanceof fabric.FabricImage) || !isImportedImageMetadata(object) || object.excludeFromExport ||
            c.getActiveObjects().length !== 1) throw new Error("Select an imported image before recoloring.");
        const pixels = readImagePixels(object);
        const colors = imagePixelPalette(pixels);
        const from = normalizeHex(source), to = normalizeHex(target);
        if (!from || !to || !colors.includes(from.toLowerCase())) throw new Error("The selected image color is no longer available.");
        if (from === to) return;
        const result = remapImageColors(pixels, { [from]: to });
        const replacement = document.createElement("canvas");
        replacement.width = result.width;
        replacement.height = result.height;
        const context = replacement.getContext("2d");
        if (!context) throw new Error("Canvas is unavailable.");
        context.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
        validateProjectCanvas({ objects: [{ type: "Image", src: replacement.toDataURL("image/png") }] });
        const previous = object.getElement(), previousPalette = object.coasterPalette;
        const size = { width: object.width, height: object.height };
        try {
          object.setElement(replacement, size);
          (object as ColoredObject).coasterPalette = result.colors;
          object.set("dirty", true);
          object.setCoords();
          c.requestRenderAll();
          if (!commit("Recolor image")) throw new Error("The image could not be recolored.");
        } catch (error) {
          object.setElement(previous, size);
          object.coasterPalette = previousPalette;
          object.set("dirty", true);
          c.requestRenderAll();
          throw error;
        }
        propsRef.current.onImageSelectionChange?.({ token, colors: result.colors });
      };
      const updateSelectedStyle = (settings: { color?: string; widthPx?: number; opacity?: number }) => {
        if (locked || drawing || disposed || propsRef.current.disabled || propsRef.current.active === false ||
            propsRef.current.tool !== "select") return;
        const selected = c.getActiveObjects().filter((object) => !object.excludeFromExport) as ColoredObject[];
        if (!selected.length || selected.some((object) => object.editableText || object.soundTrack || positionLocked(object))) return;
        const color = settings.color === undefined ? undefined : normalizeHex(settings.color);
        if (settings.color !== undefined && !color) throw new Error("Choose a valid six-digit color.");
        if (settings.widthPx !== undefined && (!Number.isFinite(settings.widthPx) || settings.widthPx < 0 || settings.widthPx > 120)) {
          throw new Error("Line width must be between 0 and 120 workspace units.");
        }
        if (settings.opacity !== undefined && (!Number.isFinite(settings.opacity) || settings.opacity < 0 || settings.opacity > 1)) {
          throw new Error("Opacity must be between 0 and 100 percent.");
        }
        const apply = (object: ColoredObject) => {
          if (object instanceof fabric.FabricImage && color) {
            const pixels = readImagePixels(object);
            const palette = imagePixelPalette(pixels);
            const mapping = Object.fromEntries(palette.map((source) => [source, color]));
            const result = remapImageColors(pixels, mapping);
            const replacement = document.createElement("canvas");
            replacement.width = result.width;
            replacement.height = result.height;
            const context = replacement.getContext("2d");
            if (!context) throw new Error("Canvas is unavailable.");
            context.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
            object.setElement(replacement, { width: object.width, height: object.height });
            (object as ColoredObject).coasterPalette = result.colors;
            object.set("dirty", true);
          } else {
            if (color) {
              if (typeof object.fill === "string") object.set("fill", color);
              if (typeof object.stroke === "string" || object.fill == null) object.set("stroke", color);
              object.coasterPalette = [color];
            }
            if (settings.widthPx !== undefined && object.stroke != null) object.set("strokeWidth", settings.widthPx);
          }
          if (settings.opacity !== undefined) object.set("opacity", settings.opacity);
          object.getObjects?.().forEach((child) => apply(child as ColoredObject));
          object.setCoords();
        };
        try {
          selected.forEach(apply);
          c.requestRenderAll();
          commit("Edit object properties");
          const active = selected.length === 1 ? selected[0] : null;
          if (active) {
            const activeColor = normalizeHex(String(active.fill ?? active.stroke ?? color ?? "#202020")) ?? color ?? "#202020";
            propsRef.current.onObjectStyleSelectionChange?.({
              color: activeColor, widthPx: active.strokeWidth ?? 0, opacity: active.opacity ?? 1, type: active.type,
            });
          }
        } catch (error) {
          throw error instanceof Error ? error : new Error("The selected object could not be updated.");
        }
      };
      const updateSelectedSoundTrack = (settings: SoundTrackSettings) => {
        const active = c.getActiveObject() as ColoredObject | undefined;
        if (locked || drawing || propsRef.current.disabled || propsRef.current.active === false ||
            c.getActiveObjects().length !== 1 || !active?.soundTrack || positionLocked(active)) return;
        if (!isSoundTrackSettings(settings)) throw new Error("Check the sound-track settings.");
        const matrix = active.calcTransformMatrix();
        const replacement = createSoundTrackObject(settings);
        fabric.util.applyTransformToObject(replacement, matrix);
        const index = c.getObjects().indexOf(active);
        replacingShape = true;
        c.remove(active);
        c.insertAt(index, replacement);
        selectedSoundTrack = replacement;
        c.setActiveObject(replacement);
        replacingShape = false;
        replacement.setCoords();
        c.requestRenderAll();
        commit("Edit sound track");
        propsRef.current.onSoundTrackSelectionChange?.(settings);
      };
      const updateSelectedSpline = (points: [number, number][]) => {
        if (locked || drawing || propsRef.current.disabled || propsRef.current.active === false ||
            propsRef.current.tool !== "select" || !selectedSpline) return;
        if (replaceSpline(points, true)) {
          showSplineControls();
          c.requestRenderAll();
          commit("Edit spline points");
          propsRef.current.onSplineSelectionChange?.({
            points: splineScenePoints(selectedSpline),
            mmPerPixel: selectedSpline.editableSpline!.mmPerPixel,
          });
        }
      };
      const restore = async (direction: number) => {
        if (locked || disposed || drawing || propsRef.current.disabled) return;
        const next = historyIndex + direction;
        if (next < 0 || next >= history.length) return;
        cancel();
        c.discardActiveObject();
        const action = direction < 0 ? history[historyIndex].action : history[next].action;
        setLocked(true);
        try {
          await c.loadFromJSON(history[next].json, undefined, { signal: abort.signal });
          if (disposed) return;
          historyIndex = next;
          setError("");
          emit(`${direction < 0 ? "Undo" : "Redo"}: ${action}`);
        } catch {
          if (!disposed) setError("History could not be restored. Your current design has been kept.");
        } finally {
          if (!disposed) setLocked(false);
        }
      };
      const deleteSelection = () => {
        if (locked || drawing || propsRef.current.disabled) return;
        const active = c.getActiveObjects();
        if (!active.length) return;
        c.discardActiveObject();
        c.remove(...active);
        commit("Delete selection");
      };
      const positionLocked = (object: FabricObject) => (object as ColoredObject).positionLocked === true;
      const togglePositionLock = () => {
        if (locked || drawing || propsRef.current.disabled) return;
        const selected = c.getActiveObjects().filter((object) => !object.excludeFromExport);
        if (!selected.length) return;
        const next = !selected.every(positionLocked);
        selected.forEach((object) => { (object as ColoredObject).positionLocked = next; });
        configure();
        c.requestRenderAll();
        commit(next ? "Lock selection" : "Unlock selection");
        showTextControls();
        selectionChanged();
      };
      const moveSelection = (direction: -1 | 1) => {
        if (locked || drawing || propsRef.current.disabled) return;
        const active = c.getActiveObjects();
        if (active.length !== 1 || active[0].excludeFromExport || positionLocked(active[0])) return;
        const stack = c.getObjects().filter((object) => !object.excludeFromExport || object === throughOverlay);
        const index = stack.indexOf(active[0]);
        const neighbor = stack[index + direction];
        if (index < 0 || !neighbor) return;
        removeTextControls();
        const target = c.getObjects().indexOf(neighbor);
        c.moveObjectTo(active[0], target);
        showTextControls();
        c.requestRenderAll();
        commit(direction > 0 ? "Move layer forward" : "Move layer backward");
      };
      const transformSelection: CanvasHandle["transformSelection"] = (transform) => {
        if (locked || drawing || propsRef.current.disabled) return;
        const rotation = transform.rotation ?? 0;
        const skewX = transform.skewX ?? 0;
        const skewY = transform.skewY ?? 0;
        if (![rotation, skewX, skewY].every(Number.isFinite) ||
            Math.abs(rotation) > 180 || Math.abs(skewX) > 15 || Math.abs(skewY) > 15) return;
        const selected = c.getActiveObjects().filter((object) => !object.excludeFromExport);
        if (!selected.length || selected.some(positionLocked)) return;
        if (selected.some((object) => Math.abs(object.skewX + skewX) > 60 || Math.abs(object.skewY + skewY) > 60)) {
          setError("Skew is limited to 60° in either direction.");
          return;
        }
        selected.forEach((object) => {
          object.set({
            angle: ((object.angle + rotation) % 360 + 360) % 360,
            skewX: object.skewX + skewX,
            skewY: object.skewY + skewY,
          });
          object.setCoords();
        });
        c.getActiveObject()?.setCoords();
        c.requestRenderAll();
        commit(rotation ? "Rotate selection" : "Skew selection");
      };
      const alignSelection: CanvasHandle["alignSelection"] = (alignment, target) => {
        if (locked || drawing || propsRef.current.disabled) return;
        const selected = c.getActiveObjects().filter((object) => !object.excludeFromExport);
        if (selected.length < (target === "plate" ? 1 : 2) || selected.some(positionLocked)) return;
        c.discardActiveObject();
        const bounds = selected.map((object) => object.getBoundingRect());
        const plate = shapePoints(propsRef.current.params);
        const left = target === "plate" ? Math.min(...plate.map(([x]) => x)) : Math.min(...bounds.map((rect) => rect.left));
        const top = target === "plate" ? Math.min(...plate.map(([, y]) => y)) : Math.min(...bounds.map((rect) => rect.top));
        const right = target === "plate" ? Math.max(...plate.map(([x]) => x)) : Math.max(...bounds.map((rect) => rect.left + rect.width));
        const bottom = target === "plate" ? Math.max(...plate.map(([, y]) => y)) : Math.max(...bounds.map((rect) => rect.top + rect.height));
        const geometricTarget = target === "plate" ? polygonCentroid(plate) ?? [(left + right) / 2, (top + bottom) / 2] : [(left + right) / 2, (top + bottom) / 2];
        const horizontalTarget = alignment === "left" ? left
          : alignment === "right" ? right
            : (left + right) / 2;
        const verticalTarget = alignment === "top" ? top
          : alignment === "bottom" ? bottom
            : (top + bottom) / 2;
        selected.forEach((object, index) => {
          const rect = bounds[index];
          const vertices = object instanceof fabric.Polygon ? object.points
            : object instanceof fabric.Path && (object as ColoredObject).editableDrawingShape
              ? object.path.filter((command) => command[0] === "M" || command[0] === "L").map((command) => ({ x: command[1] as number, y: command[2] as number }))
              : null;
          const center = vertices && (object instanceof fabric.Polygon || object instanceof fabric.Path)
            ? polygonCentroid(vertices.map((point) => {
              const p = fabric.util.transformPoint(new fabric.Point(point.x - object.pathOffset.x, point.y - object.pathOffset.y), object.calcTransformMatrix());
              return [p.x, p.y];
            })) ?? [rect.left + rect.width / 2, rect.top + rect.height / 2]
            : [rect.left + rect.width / 2, rect.top + rect.height / 2];
          const dx = alignment === "left" ? horizontalTarget - rect.left
            : alignment === "right" ? horizontalTarget - (rect.left + rect.width)
              : alignment === "hcenter" ? horizontalTarget - (rect.left + rect.width / 2)
                : alignment === "geometric" ? geometricTarget[0] - center[0] : 0;
          const dy = alignment === "top" ? verticalTarget - rect.top
            : alignment === "bottom" ? verticalTarget - (rect.top + rect.height)
              : alignment === "vcenter" ? verticalTarget - (rect.top + rect.height / 2)
                : alignment === "geometric" ? geometricTarget[1] - center[1] : 0;
          object.set({ left: object.left + dx, top: object.top + dy });
          object.setCoords();
        });
        c.setActiveObject(selected.length === 1 ? selected[0] : new fabric.ActiveSelection(selected, { canvas: c }));
        c.requestRenderAll();
        commit(`Align selection ${alignment}`);
      };
      const distributeSelection: CanvasHandle["distributeSelection"] = (axis) => {
        if (locked || drawing || propsRef.current.disabled) return;
        const selected = c.getActiveObjects().filter((object) => !object.excludeFromExport);
        if (selected.length < 3 || selected.some(positionLocked)) return;
        const horizontal = axis === "horizontal";
        const ordered = selected.map((object) => ({
          object,
          bounds: object.getBoundingRect(),
        })).sort((a, b) => horizontal
          ? a.bounds.left - b.bounds.left
          : a.bounds.top - b.bounds.top);
        const start = horizontal ? ordered[0].bounds.left : ordered[0].bounds.top;
        const endBounds = ordered[ordered.length - 1].bounds;
        const end = horizontal ? endBounds.left + endBounds.width : endBounds.top + endBounds.height;
        const totalSize = ordered.reduce((sum, item) => sum + (horizontal ? item.bounds.width : item.bounds.height), 0);
        const gap = (end - start - totalSize) / (ordered.length - 1);
        if (gap < 0) return;
        c.discardActiveObject();
        let cursor = start;
        ordered.forEach(({ object, bounds }, index) => {
          const position = horizontal ? bounds.left : bounds.top;
          if (index > 0 && index < ordered.length - 1) {
            const delta = cursor - position;
            object.set(horizontal ? { left: object.left + delta } : { top: object.top + delta });
            object.setCoords();
          }
          cursor += (horizontal ? bounds.width : bounds.height) + gap;
        });
        c.setActiveObject(selected.length === 1 ? selected[0] : new fabric.ActiveSelection(selected, { canvas: c }));
        c.requestRenderAll();
        commit(`Distribute selection ${axis}`);
      };
      const groupSelection = () => {
        if (locked || drawing || propsRef.current.disabled) return;
        const selected = c.getActiveObjects().filter((object) => !object.excludeFromExport);
        if (selected.length < 2 || selected.some((object) => hasThroughColor(object) || positionLocked(object) || (object as ColoredObject).soundTrack)) return;
        const stack = c.getObjects();
        const indices = selected.map((object) => stack.indexOf(object));
        const highestIndex = Math.max(...indices);
        const groupIndex = highestIndex - indices.filter((index) => index < highestIndex).length;
        c.discardActiveObject();
        c.remove(...selected);
        const group = new fabric.Group(selected);
        c.insertAt(groupIndex, group);
        configure();
        c.setActiveObject(group);
        c.requestRenderAll();
        commit("Group selection");
      };
      const ungroupSelection = () => {
        if (locked || drawing || propsRef.current.disabled) return;
        const selected = c.getActiveObjects().filter((object) => !object.excludeFromExport);
        const group = selected[0];
        if (selected.length !== 1 || !(group instanceof fabric.Group) || positionLocked(group) ||
            (group as ColoredObject).soundTrack ||
            (group as ColoredObject).editableText || hasThroughColor(group)) return;
        const index = c.getObjects().indexOf(group);
        c.discardActiveObject();
        c.remove(group);
        const children = group.removeAll();
        c.insertAt(index, ...children);
        configure();
        c.setActiveObject(new fabric.ActiveSelection(children, { canvas: c }));
        c.requestRenderAll();
        commit("Ungroup selection");
      };
      const clear = () => {
        if (locked || drawing || propsRef.current.disabled) return;
        cancel();
        c.discardActiveObject();
        const design = objects();
        if (!design.length) return;
        c.remove(...design);
        commit("Clear design");
      };
      const finishSpline = () => {
        if (locked || propsRef.current.disabled || points.length < 5) return;
        const path = new fabric.Path(splinePath(points), {
          fill: null, stroke: gestureColor, strokeWidth: gestureSize,
          strokeLineCap: "round", strokeLineJoin: "round",
        }) as ColoredObject;
        const inverse = fabric.util.invertTransform(path.calcTransformMatrix());
        path.editableSpline = {
          points: points.map(({ x, y }): [number, number] => {
            const point = fabric.util.transformPoint(new fabric.Point(x, y), inverse);
            return [point.x, point.y];
          }),
          mmPerPixel: physicalScale(propsRef.current.params) / SIZE,
        };
        cancel();
        c.add(path);
        configure();
        commit("Draw spline");
      };
      const replaceRaster = (image: HTMLCanvasElement, colors: string[], action: string) => {
        const context = image.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Canvas is unavailable");
        const data = context.getImageData(0, 0, WORKSPACE_SIZE, WORKSPACE_SIZE).data;
        const remaining = rasterPalette(data, colors);
        const object = new fabric.FabricImage(image, {
          left: -WORKSPACE_MARGIN, top: -WORKSPACE_MARGIN, originX: "left", originY: "top",
        }) as ColoredObject;
        object.coasterPalette = remaining;
        c.discardActiveObject();
        c.remove(...objects());
        if (remaining.length) c.add(object);
        configure();
        commit(action);
      };
      const fill = async (position: XY) => {
        const settings = propsRef.current;
        const image = raster();
        const context = image.getContext("2d", { willReadFrequently: true });
        if (!context) return;
        const colors = palette();
        const color = selectedColor();
        if (settings.params.doubleSided && settings.oppositeThroughImage) {
          setLocked(true);
          try {
            const reflected = new Image();
            reflected.src = settings.oppositeThroughImage;
            await reflected.decode();
            if (disposed) return;
            // This matches the non-selectable SVG background in workspace coordinates.
            context.save();
            context.globalCompositeOperation = "destination-over";
            context.translate(WORKSPACE_SIZE, 0);
            context.scale(-1, 1);
            context.drawImage(reflected, 0, 0, WORKSPACE_SIZE, WORKSPACE_SIZE);
            context.restore();
            colors.push(...(settings.oppositeThroughColors ?? []));
          } finally {
            if (!disposed) setLocked(false);
          }
        }
        const mask = document.createElement("canvas");
        mask.width = mask.height = WORKSPACE_SIZE;
        const maskContext = mask.getContext("2d");
        if (!maskContext) return;
        const boundary = shapePoints(settings.params);
        maskContext.beginPath();
        boundary.forEach((point, index) => {
          const rasterPoint = sceneToWorkspace({ x: point[0], y: point[1] });
          if (index === 0) maskContext.moveTo(rasterPoint.x, rasterPoint.y);
          else maskContext.lineTo(rasterPoint.x, rasterPoint.y);
        });
        maskContext.closePath();
        maskContext.fill();
        const data = context.getImageData(0, 0, WORKSPACE_SIZE, WORKSPACE_SIZE);
        const shapeMask = maskContext.getImageData(0, 0, WORKSPACE_SIZE, WORKSPACE_SIZE).data;
        const fillMask = mergeFillMask(shapeMask, data.data);
        const output = maskContext.createImageData(WORKSPACE_SIZE, WORKSPACE_SIZE);
        if (floodFill(data, fillMask,
          sceneToWorkspace(position), color,
          normalizeHex(settings.params.supportColor) ?? "#202020", colors, output.data)) {
          const cropped = cropAlphaBounds(output.data, WORKSPACE_SIZE, WORKSPACE_SIZE);
          if (!cropped) return;
          const croppedCanvas = document.createElement("canvas");
          croppedCanvas.width = cropped.width;
          croppedCanvas.height = cropped.height;
          const croppedContext = croppedCanvas.getContext("2d");
          if (!croppedContext) return;
          const croppedImage = croppedContext.createImageData(cropped.width, cropped.height);
          croppedImage.data.set(cropped.data);
          croppedContext.putImageData(croppedImage, 0, 0);
          const object = new fabric.FabricImage(croppedCanvas, {
            left: cropped.left - WORKSPACE_MARGIN, top: cropped.top - WORKSPACE_MARGIN,
            originX: "left", originY: "top", perPixelTargetFind: true,
          }) as ColoredObject;
          object.coasterPalette = [color];
          c.discardActiveObject();
          c.add(object);
          configure();
          commit("Fill region");
        }
      };
      const erase = () => {
        if (!eraserPoints.length || !objects().length) return;
        const image = raster();
        const context = image.getContext("2d", { willReadFrequently: true });
        if (!context) return;
        const before = context.getImageData(0, 0, WORKSPACE_SIZE, WORKSPACE_SIZE).data;
        context.globalCompositeOperation = "destination-out";
        context.strokeStyle = "#000";
        context.fillStyle = "#000";
        context.lineWidth = gestureSize;
        context.lineCap = context.lineJoin = "round";
        context.beginPath();
        const eraserStart = sceneToWorkspace(eraserPoints[0]);
        context.moveTo(eraserStart.x, eraserStart.y);
        eraserPoints.slice(1).map(sceneToWorkspace).forEach(({ x, y }) => context.lineTo(x, y));
        context.stroke();
        context.beginPath();
        context.arc(eraserStart.x, eraserStart.y, gestureSize / 2, 0, Math.PI * 2);
        context.fill();
        context.globalCompositeOperation = "source-over";
        const after = context.getImageData(0, 0, WORKSPACE_SIZE, WORKSPACE_SIZE).data;
        if (after.some((value, i) => value !== before[i])) {
          replaceRaster(image, palette(), "Erase region");
        }
      };
      const showSpline = (hover?: XY) => {
        removePreviews();
        const visiblePoints = hover ? [...points, hover] : points;
        if (visiblePoints.length > 1) preview(new fabric.Path(splinePath(visiblePoints), {
          fill: null, stroke: gestureColor, strokeWidth: gestureSize,
          strokeLineCap: "round", strokeLineJoin: "round", opacity: 0.75,
        }));
        points.forEach(({ x, y }) => preview(new fabric.Circle({
          left: x, top: y, originX: "center", originY: "center",
          radius: 4, fill: gestureColor, stroke: "#FFFFFF", strokeWidth: 1,
        })));
        c.requestRenderAll();
      };
      const down = ({ e }: TPointerEventInfo<TPointerEvent>) => {
        if (locked || propsRef.current.disabled) return;
        const { tool } = propsRef.current;
        if ("button" in e && e.button !== 0) {
          if (e.button === 2 && tool === "spline") finishSpline();
          return;
        }
        if (tool === "select") return;
        if (tool === "pencil") {
          drawing = true;
          return;
        }
        const point = c.getScenePoint(e);
        if (point.x < -WORKSPACE_MARGIN || point.y < -WORKSPACE_MARGIN ||
            point.x >= SIZE + WORKSPACE_MARGIN || point.y >= SIZE + WORKSPACE_MARGIN) return;
        setError("");
        if (tool === "fill") {
          void fill(point).catch(() => {
            if (!disposed) setError("The region could not be filled. Please try again.");
          });
          return;
        }
        if (tool === "text") {
          const value = propsRef.current.textValue;
          if (!value.trim() || value.length > 200) {
            setError("Enter text of up to 200 characters in the Text settings first.");
            return;
          }
          const settings = propsRef.current;
          if (!Number.isFinite(settings.textSizeMm) || settings.textSizeMm < 2 || settings.textSizeMm > 20) {
            setError("Text size must be between 2 and 20 mm.");
            return;
          }
          if (!Number.isFinite(settings.textSpacingMm) || settings.textSpacingMm < -2 || settings.textSpacingMm > 10 ||
              !Number.isFinite(settings.textShadowOffsetMm) || settings.textShadowOffsetMm < 0 || settings.textShadowOffsetMm > 5 ||
              !normalizeHex(settings.textShadowColor) || ![3, 4, 5].includes(settings.textPathPointCount)) {
            setError("Check the text spacing, shadow, and control point settings.");
            return;
          }
          if (settings.curvedText && !settings.textPathMode &&
              (!Number.isFinite(settings.textInsetMm) || settings.textInsetMm < 0 || settings.textInsetMm > 20)) {
            setError("Text inset must be between 0 and 20 mm.");
            return;
          }
          if (settings.textCircleMode && (!Number.isFinite(settings.textCircleRadiusMm) || settings.textCircleRadiusMm < 2 || settings.textCircleRadiusMm > 200 ||
              !Number.isFinite(settings.textCircleAngle) || settings.textCircleAngle < -360 || settings.textCircleAngle > 360)) {
            setError("Circle radius must be 2–200 mm and center angle must be between -360° and 360°.");
            return;
          }
          const mmPerPixel = physicalScale(settings.params) / SIZE;
          const fontSize = settings.textSizeMm / mmPerPixel;
          const fill = selectedColor();
          const bold = settings.wordArtStyle === "bold" || settings.wordArtStyle === "boldOutline" || settings.wordArtStyle === "boldItalic";
          const italic = settings.wordArtStyle === "italic" || settings.wordArtStyle === "boldItalic";
          const outlined = settings.wordArtStyle === "outline" || settings.wordArtStyle === "boldOutline";
          const textStyle = {
            fontWeight: bold ? "bold" as const : "normal" as const,
            fontStyle: italic ? "italic" as const : "normal" as const,
            fill: outlined ? null : fill,
            stroke: outlined ? fill : null,
            strokeWidth: outlined ? Math.max(1, fontSize * 0.08) : 0,
            strokeLineJoin: "round" as const,
          };
          let object: FabricObject;
          if (settings.textPathMode) {
            textPoints.push([point.x, point.y]);
            setPendingPoints(textPoints.length);
            if (textPoints.length < settings.textPathPointCount) {
              removePreviews();
              if (textPoints.length > 1) preview(new fabric.Polyline(sampleTextSpline(textPoints).map(([x, y]) => ({ x, y })), {
                fill: null, stroke: "#2563EB", strokeWidth: 1, strokeDashArray: [4, 4],
              }));
              textPoints.forEach(([x, y]) => preview(new fabric.Circle({
                left: x, top: y, radius: 5, originX: "center", originY: "center", fill: "#2563EB",
              })));
              c.requestRenderAll();
              return;
            }
            const data = { ...readSettings(), points: textPoints, mmPerPixel };
            object = createEditableText(data, textPoints);
            cancel();
          } else if (settings.curvedText) {
            const characters = textGraphemes(value.replace(/\s+/g, " "));
            const glyphs = characters.map((character) => new fabric.Text(character, {
              fontSize, fontFamily: settings.textFont, ...textStyle,
              originX: "center", originY: "center",
            }));
            const layout = layoutGlyphs(
              upperEdgePath(shapePoints(settings.params)),
              glyphs.map((glyph) => glyph.width),
              [point.x, point.y],
              (settings.textInsetMm + settings.textSizeMm / 2) / mmPerPixel,
              settings.textSpacingMm / mmPerPixel,
            );
            if (!layout) {
              setError("This text is too long to fit along the top edge. Try a smaller size or shorter text.");
              return;
            }
            glyphs.forEach((glyph, index) => glyph.set({
              left: layout[index].x,
              top: layout[index].y,
              angle: layout[index].angle,
            }));
            const shadows = settings.textShadowEnabled ? characters.map((character, index) => new fabric.Text(character, {
              ...textStyle, fontSize, fontFamily: settings.textFont,
              fill: outlined ? null : settings.textShadowColor,
              stroke: outlined ? settings.textShadowColor : null,
              left: layout[index].x + settings.textShadowOffsetMm / mmPerPixel,
              top: layout[index].y + settings.textShadowOffsetMm / mmPerPixel,
              angle: layout[index].angle, originX: "center", originY: "center",
            })) : [];
            object = new fabric.Group([...shadows, ...glyphs]);
          } else {
            const scene = straightTextPoints([point.x, point.y], settings.textPathPointCount);
            object = createEditableText({ ...readSettings(), points: scene, mmPerPixel }, scene);
          }
          c.add(object);
          configure();
          commit(settings.textPathMode || settings.textCircleMode || settings.curvedText ? "Place curved text" : "Place text");
          return;
        }
        if (tool === "soundTrack") {
          if (propsRef.current.face !== 0) {
            setError("Sound tracks are currently supported on the front face only.");
            return;
          }
          const settings = propsRef.current.soundTrackSettings;
          if (!Number.isFinite(settings.widthMm) || settings.widthMm < 1 || settings.widthMm > 30 ||
              !Number.isFinite(settings.ridgeHeightMm) || settings.ridgeHeightMm < 0.2 || settings.ridgeHeightMm > 1) {
            setError("Sound-track width must be 1–30 mm and ridge height 0.2–1 mm.");
            return;
          }
          let notes;
          try {
            notes = parseSoundTrackNotes(settings.notesText);
          } catch (error) {
            setError(error instanceof Error ? error.message : "Check the sound-track note settings.");
            return;
          }
          const soundTrack: SoundTrackSettings = {
            version: 1,
            widthMm: settings.widthMm,
            ridgeHeightMm: settings.ridgeHeightMm,
            color: selectedColor(),
            notes,
          };
          const mmPerPixel = physicalScale(propsRef.current.params) / SIZE;
          const trackLengthPx = notes.reduce((sum, note) => sum + note.lengthMm, 0) / mmPerPixel;
          const trackWidthPx = soundTrack.widthMm / mmPerPixel;
          const children: FabricObject[] = [new fabric.Rect({
            left: -trackLengthPx / 2, top: -trackWidthPx / 2,
            width: trackLengthPx, height: trackWidthPx,
            fill: soundTrack.color, opacity: 0.16, stroke: soundTrack.color,
            strokeWidth: 1, strokeDashArray: [4, 3], originX: "left", originY: "top",
          })];
          let cursor = -trackLengthPx / 2;
          for (const note of notes) {
            const pitchPx = note.spacingMm / mmPerPixel;
            const sectionPx = note.lengthMm / mmPerPixel;
            for (let x = cursor + pitchPx * 0.75; x < cursor + sectionPx; x += pitchPx) {
              children.push(new fabric.Line([x, -trackWidthPx / 2, x, trackWidthPx / 2], {
                stroke: soundTrack.color, strokeWidth: 1.2,
                selectable: false, evented: false,
              }));
            }
            cursor += sectionPx;
          }
          const object = new fabric.Group(children, {
            left: point.x, top: point.y, originX: "center", originY: "center",
          }) as ColoredObject;
          object.set("soundTrack", soundTrack);
          object.setCoords();
          c.add(object);
          c.setActiveObject(object);
          configure();
          commit("Place sound track");
          return;
        }
        if (tool === "stamp") {
          const object = createStampObject(
            fabric,
            propsRef.current.stamp,
            selectedColor(),
            propsRef.current.stampSize,
            physicalScale(propsRef.current.params),
          );
          object.set({ left: point.x, top: point.y, originX: "center", originY: "center" });
          object.setCoords();
          c.add(object);
          configure();
          commit("Place stamp");
          return;
        }
        if (tool === "spline") {
          if (!points.length) {
            gestureColor = selectedColor();
            gestureSize = width();
          }
          points.push({ x: point.x, y: point.y });
          setPendingPoints(points.length);
          showSpline();
          return;
        }
        if (tool === "line" && start) {
          const first = start;
          cancel();
          c.add(new fabric.Line([first.x, first.y, point.x, point.y], {
            stroke: gestureColor, strokeWidth: gestureSize, strokeLineCap: "round",
          }));
          configure();
          commit("Draw line");
          return;
        }
        gestureColor = selectedColor();
        gestureSize = width();
        start = { x: point.x, y: point.y };
        if (tool === "eraser") {
          drawing = true;
          eraserPoints = [start];
        } else if (tool === "line") {
          preview(new fabric.Line([point.x, point.y, point.x, point.y], {
            stroke: gestureColor, strokeWidth: gestureSize, strokeLineCap: "round",
          }));
          setPendingPoints(1);
        } else {
          drawing = true;
          draft = tool === "polygon"
            ? new fabric.Path("M 0 0", { fill: propsRef.current.drawingShape.filled !== false ? gestureColor : null,
              stroke: propsRef.current.drawingShape.filled === false ? gestureColor : null,
              strokeWidth: propsRef.current.drawingShape.filled === false ? gestureSize : 0,
              strokeUniform: propsRef.current.drawingShape.filled === false })
            : new fabric.Circle({ left: point.x, top: point.y, originX: "left", originY: "top",
              radius: 0, fill: propsRef.current.drawingShape.filled !== false ? gestureColor : null,
              stroke: propsRef.current.drawingShape.filled === false ? gestureColor : null,
              strokeWidth: propsRef.current.drawingShape.filled === false ? gestureSize : 0,
              strokeUniform: propsRef.current.drawingShape.filled === false });
          draft.set({ selectable: false, evented: false, excludeFromExport: true });
          c.add(draft);
        }
      };
      const move = ({ e }: TPointerEventInfo<TPointerEvent>) => {
        if (locked || propsRef.current.disabled) return;
        const { tool } = propsRef.current;
        const raw = c.getScenePoint(e);
        const point = {
          x: Math.max(-WORKSPACE_MARGIN, Math.min(SIZE + WORKSPACE_MARGIN, raw.x)),
          y: Math.max(-WORKSPACE_MARGIN, Math.min(SIZE + WORKSPACE_MARGIN, raw.y)),
        };
        if (tool === "spline" && points.length) showSpline(point);
        if (!start) return;
        if (tool === "line") {
          const line = previews[0] as InstanceType<typeof fabric.Line> | undefined;
          line?.set({ x2: point.x, y2: point.y });
        } else if (tool === "eraser" && drawing) {
          eraserPoints.push(point);
          removePreviews();
          preview(new fabric.Path(
            `M ${eraserPoints.map(({ x, y }) => `${x} ${y}`).join(" L ")}`,
            { fill: null, stroke: "#FFFFFF", strokeWidth: gestureSize, opacity: 0.55,
              strokeLineCap: "round", strokeLineJoin: "round" },
          ));
        } else if (draft && drawing) {
          const dx = point.x - start.x;
          const dy = point.y - start.y;
          if (tool === "polygon") {
            const data = { ...propsRef.current.drawingShape, width: Math.abs(dx), height: Math.abs(dy), mmPerPixel: physicalScale(propsRef.current.params) / SIZE };
            const vertices = isEditableDrawingShape(data)
              ? drawingShapePoints(data, [start.x, start.y], [point.x, point.y], data.mmPerPixel) : [];
            c.remove(draft);
            draft = vertices.length ? new fabric.Path(`M ${vertices.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`, {
              fill: data.filled !== false ? gestureColor : null, stroke: data.filled === false ? gestureColor : null,
              strokeWidth: data.filled === false ? gestureSize : 0,
              strokeUniform: data.filled === false,
              selectable: false, evented: false, excludeFromExport: true,
            }) : new fabric.Path("M 0 0", { fill: gestureColor, selectable: false, evented: false, excludeFromExport: true });
            if (vertices.length && isEditableDrawingShape(data)) (draft as ColoredObject).editableDrawingShape = data;
            c.add(draft);
          } else if (draft instanceof fabric.Circle) {
            const diameter = Math.max(Math.abs(dx), Math.abs(dy));
            draft.set({
              left: dx < 0 ? start.x - diameter : start.x,
              top: dy < 0 ? start.y - diameter : start.y,
              radius: diameter / 2,
            });
          }
        }
        c.requestRenderAll();
      };
      const up = () => {
        if (locked || propsRef.current.disabled || !drawing) return;
        drawing = false;
        if (propsRef.current.tool === "eraser") {
          removePreviews();
          try { erase(); } catch { setError("The region could not be erased. Please try again."); }
        } else if (draft) {
          if (draft.width > 0.5 && draft.height > 0.5) {
            draft.excludeFromExport = false;
            draft.setCoords();
            draft = null;
            configure();
            commit(propsRef.current.tool === "polygon" ? "Draw polygon or star" : "Draw circle");
          } else {
            c.remove(draft);
            if (propsRef.current.tool === "polygon") setError("Shape is too small for the selected point depth, or its settings are invalid.");
          }
        }
        draft = null;
        start = null;
        eraserPoints = [];
        c.requestRenderAll();
      };
      const pathCreated = () => {
        configure();
        commit("Draw pencil stroke");
      };
      const modified = ({ target }: { target: FabricObject }) => {
        if (!handles.includes(target) && !splineHandles.includes(target)) commit("Transform selection");
      };
      const selectionChanged = () => {
        if (replacingText || replacingShape) return;
        const selected = c.getActiveObjects();
        const visibleSelected = selected.filter((object) => !object.excludeFromExport);
        const active = c.getActiveObject() as ColoredObject | undefined;
        if (active && (handles.includes(active) || splineHandles.includes(active))) {
          draggingHandle = true;
          return;
        }
        if (selectionGesture.defer()) return;
        propsRef.current.onSelectionChange?.({
          count: visibleSelected.length,
          canGroup: visibleSelected.length > 1 && !visibleSelected.some((object) =>
            hasThroughColor(object) || positionLocked(object) || (object as ColoredObject).soundTrack),
          canUngroup: visibleSelected.length === 1 && active instanceof fabric.Group &&
            !(active as ColoredObject).editableText && !(active as ColoredObject).soundTrack && !hasThroughColor(active) && !positionLocked(active),
          positionLocked: visibleSelected.length > 0 && visibleSelected.every(positionLocked),
        });
        imageSelectionToken = ++nextImageSelectionToken;
        const image = selected.length === 1 ? selected[0] as ColoredObject : undefined;
        if (image instanceof fabric.FabricImage && !image.excludeFromExport && isImportedImageMetadata(image as ColoredObject)) {
          try {
            propsRef.current.onImageSelectionChange?.({ token: imageSelectionToken, colors: imagePixelPalette(readImagePixels(image)) });
          } catch (error) {
            propsRef.current.onImageSelectionChange?.(null);
            setError(error instanceof Error ? error.message : "The image cannot be recolored.");
          }
        } else propsRef.current.onImageSelectionChange?.(null);
        propsRef.current.onSingleSelectionChange?.(selected.length === 1 && !selected[0].excludeFromExport);
        if (active && handles.includes(active)) {
          draggingHandle = true;
          return;
        }
        draggingHandle = false;
        if (selected.length === 1 && active?.editableDrawingShape &&
            (typeof active.fill === "string" || typeof active.stroke === "string")) {
          if (selectedShape !== active) {
            selectedShape = active;
            const settings = drawingShapeSettings(active.editableDrawingShape);
            shapeHydrating = { settings, color: settings.filled ? String(active.fill) : String(active.stroke) };
            lastShapeProps = null;
            propsRef.current.onDrawingShapeSelectionChange?.(shapeHydrating);
            if (!propsRef.current.onDrawingShapeSelectionChange || sameShapeProps(readShapeProps(), shapeHydrating)) {
              shapeHydrating = null;
              lastShapeProps = readShapeProps();
            }
          }
        } else {
          const hadShape = !!selectedShape;
          selectedShape = null;
          shapeHydrating = null;
          lastShapeProps = null;
          if (hadShape) propsRef.current.onDrawingShapeSelectionChange?.(null);
        }
        if (active?.editableText) {
          if (selectedText === active) return;
          selectedText = active;
          hydrating = textSettings(active.editableText);
          lastTextProps = null;
          showTextControls();
          propsRef.current.onTextSelectionChange?.(hydrating);
          if (!propsRef.current.onTextSelectionChange || sameTextSettings(readSettings(), hydrating)) {
            hydrating = null;
            lastTextProps = readSettings();
          }
        } else {
          const hadText = !!selectedText;
          selectedText = null;
          hydrating = null;
          lastTextProps = null;
          removeTextControls();
          if (hadText) propsRef.current.onTextSelectionChange?.(null);
        }
        if (selected.length === 1 && active?.soundTrack) {
          selectedSoundTrack = active;
          propsRef.current.onSoundTrackSelectionChange?.(active.soundTrack);
        } else {
          if (selectedSoundTrack) propsRef.current.onSoundTrackSelectionChange?.(null);
          selectedSoundTrack = null;
        }
        if (selected.length === 1 && active?.editableSpline && !active.editableText && !active.editableDrawingShape) {
          selectedSpline = active;
          propsRef.current.onSplineSelectionChange?.({
            points: splineScenePoints(active),
            mmPerPixel: active.editableSpline.mmPerPixel,
          });
          showSplineControls();
        } else {
          if (selectedSpline) propsRef.current.onSplineSelectionChange?.(null);
          selectedSpline = null;
          hideSplineControls();
        }
        if (selected.length === 1 && active && !active.editableText && !active.soundTrack) {
          const value = active.fill ?? active.stroke;
          propsRef.current.onObjectStyleSelectionChange?.({
            color: normalizeHex(typeof value === "string" ? value : selectedColor()) ?? selectedColor(),
            widthPx: active.strokeWidth ?? 0,
            opacity: active.opacity ?? 1,
            type: active.type,
          });
        } else propsRef.current.onObjectStyleSelectionChange?.(null);
      };
      const moving = ({ target }: { target: FabricObject }) => {
        if (selectedSpline?.editableSpline) {
          const splineIndex = splineHandles.indexOf(target);
          if (splineIndex >= 0) {
            const scene = splineScenePoints(selectedSpline);
            scene[splineIndex] = [target.left, target.top];
            replaceSpline(scene);
            if (splineGuide) c.remove(splineGuide);
            splineGuide = new fabric.Path(splinePath(scene.map(([x, y]) => ({ x, y }))), {
              fill: null, stroke: "#2563EB", strokeWidth: 1, strokeDashArray: [4, 4],
              selectable: false, evented: false, excludeFromExport: true,
            });
            c.add(splineGuide);
            return;
          }
          if (target === selectedSpline) {
            showSplineControls();
            return;
          }
        }
        if (!selectedText?.editableText) return;
        const index = handles.indexOf(target);
        if (index >= 0) {
          const scene = scenePoints(selectedText);
          scene[index] = [target.left, target.top];
          replaceText(selectedText.editableText, scene, false);
          if (guide) c.remove(guide);
          guide = new fabric.Polyline(sampleTextSpline(scene).map(([x, y]) => ({ x, y })), {
            fill: null, stroke: "#2563EB", strokeWidth: 1, strokeDashArray: [4, 4],
            selectable: false, evented: false, excludeFromExport: true,
          });
          c.add(guide);
        } else if (target === selectedText) {
          const scene = scenePoints(selectedText);
          handles.forEach((handle, i) => { handle.set({ left: scene[i][0], top: scene[i][1] }); handle.setCoords(); });
          if (guide) c.remove(guide);
          guide = new fabric.Polyline(sampleTextSpline(scene).map(([x, y]) => ({ x, y })), {
            fill: null, stroke: "#2563EB", strokeWidth: 1, strokeDashArray: [4, 4],
            selectable: false, evented: false, excludeFromExport: true,
          });
          c.add(guide);
        }
      };
      const handleUp = () => {
        if (draggingHandle && selectedSpline && splineHandles.some((handle) => c.getActiveObject() === handle)) {
          draggingHandle = false;
          replacingShape = true;
          c.setActiveObject(selectedSpline);
          replacingShape = false;
          propsRef.current.onSplineSelectionChange?.({
            points: splineScenePoints(selectedSpline),
            mmPerPixel: selectedSpline.editableSpline!.mmPerPixel,
          });
          commit("Move spline control point");
          return;
        }
        if (!draggingHandle || !selectedText) return;
        draggingHandle = false;
        replacingText = true;
        c.setActiveObject(selectedText);
        replacingText = false;
        propsRef.current.onSingleSelectionChange?.(true);
        propsRef.current.onSelectionChange?.({ count: 1, canGroup: false, canUngroup: false, positionLocked: false });
        showTextControls();
        commit("Move text control point");
      };
      const textChanged = () => commit("Edit text");
      const selectionGesture = createSelectionGesture(selectionChanged);
      const selectionPointerDown = ({ e }: TPointerEventInfo<TPointerEvent>) => {
        if (propsRef.current.tool === "select" && (!("button" in e) || e.button === 0)) selectionGesture.begin();
      };
      const selectionPointerUp = () => selectionGesture.end();
      const contextMenu = (event: Event) => event.preventDefault();
      const editableTarget = (target: EventTarget | null) => target instanceof Element &&
        !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]');
      const copy = (event: ClipboardEvent) => {
        if (event.defaultPrevented || (!writingClipboard && editableTarget(event.target)) || !event.clipboardData ||
            propsRef.current.disabled || propsRef.current.active === false || locked || drawing ||
            (!writingClipboard && window.getSelection()?.toString())) return;
        if (!writingClipboard && !copySelection()) return;
        const clipboard = propsRef.current.clipboard.current;
        if (!clipboard) return;
        event.clipboardData.setData("text/plain", clipboard.token);
        event.preventDefault();
      };
      const paste = (event: ClipboardEvent) => {
        if (event.defaultPrevented || editableTarget(event.target) || !event.clipboardData ||
            propsRef.current.disabled || propsRef.current.active === false || locked || drawing) return;
        const clipboard = propsRef.current.clipboard.current;
        if (!clipboard) return;
        if (Array.from(event.clipboardData.items).some((item) => item.kind === "file" && item.type.startsWith("image/")) ||
            Array.from(event.clipboardData.files).some((file) => file.type.startsWith("image/"))) return;
        if (event.clipboardData.getData("text/plain") !== clipboard.token &&
            (event.clipboardData.types.length || event.clipboardData.files.length)) return;
        event.preventDefault();
        void pasteSelection();
      };
      const keyDown = (event: KeyboardEvent) => {
        if (propsRef.current.disabled || propsRef.current.active === false) return;
        const target = event.target;
        if (editableTarget(target)) return;
        if (event.altKey) return;
        const key = event.key.toLowerCase();
        if (key === "escape") {
          event.preventDefault();
          if (!locked) cancel();
        } else if (key === "z" || key === "y") {
          event.preventDefault();
          void restore(key === "y" || event.shiftKey ? 1 : -1);
        } else if (key === "delete" || key === "backspace") {
          event.preventDefault();
          deleteSelection();
        } else if (key === "c" && event.shiftKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          clear();
        }
      };
      c.on("mouse:down:before", selectionPointerDown);
      c.on("mouse:down", down);
      c.on("mouse:move", move);
      c.on("mouse:up", up);
      c.on("path:created", pathCreated);
      c.on("object:modified", modified);
      c.on("object:moving", moving);
      c.on("object:scaling", moving);
      c.on("object:rotating", moving);
      c.on("selection:created", selectionChanged);
      c.on("selection:updated", selectionChanged);
      c.on("selection:cleared", selectionChanged);
      c.on("mouse:up", handleUp);
      c.on("mouse:up", selectionPointerUp);
      c.on("text:changed", textChanged);
      c.upperCanvasEl.addEventListener("contextmenu", contextMenu);
      window.addEventListener("keydown", keyDown);
      window.addEventListener("copy", copy);
      window.addEventListener("paste", paste);
      controllerRef.current = {
        undo: () => { void restore(-1); },
        redo: () => { void restore(1); },
        clear, deleteSelection, copySelection: copyFromButton, pasteSelection, moveSelection, togglePositionLock,
        alignSelection, distributeSelection, groupSelection, ungroupSelection, transformSelection, configure, finishSpline,
        updateSelectedStyle, updateSelectedSoundTrack, updateSelectedSpline,
        getProjectCanvas, loadProjectCanvas, addImportedImage, recolorImportedImage,
      };
      configure();
      setReady(true);
      emit("Empty design");
      notifyHistory();
      cleanup = () => {
        resizeObserver.disconnect();
        window.removeEventListener("scroll", updateOffset, true);
        if (locked) propsRef.current.onBusyChange?.(false);
        window.removeEventListener("keydown", keyDown);
        window.removeEventListener("copy", copy);
        window.removeEventListener("paste", paste);
        c.upperCanvasEl.removeEventListener("contextmenu", contextMenu);
        c.off("mouse:down:before", selectionPointerDown);
        c.off("mouse:down", down);
        c.off("mouse:move", move);
        c.off("mouse:up", up);
        c.off("path:created", pathCreated);
        c.off("object:modified", modified);
        c.off("object:moving", moving);
        c.off("object:scaling", moving);
        c.off("object:rotating", moving);
        c.off("selection:created", selectionChanged);
        c.off("selection:updated", selectionChanged);
        c.off("selection:cleared", selectionChanged);
        c.off("mouse:up", handleUp);
        c.off("mouse:up", selectionPointerUp);
        c.off("text:changed", textChanged);
      };
    }).catch(() => {
      if (!disposed) setError("The drawing editor could not be loaded. Please reload the page.");
    });

    return () => {
      disposed = true;
      abort.abort();
      cleanup();
      controllerRef.current = null;
      if (canvas) void canvas.dispose().catch(() => {});
      host.replaceChildren();
    };
  }, []);

  return (
    <div className="coaster-editor w-full min-w-0 space-y-3">
      <div
        className="coaster-canvas relative mx-auto overflow-hidden rounded-xl border border-slate-300"
        style={{ backgroundColor: "#e5e7eb", backgroundImage: "conic-gradient(#cbd5e1 25%, transparent 0 50%, #cbd5e1 0 75%, transparent 0)", backgroundSize: "20px 20px" }}
        aria-label="Coaster design canvas"
        aria-busy={busy || !ready}
      >
        <svg viewBox={`${-WORKSPACE_MARGIN} ${-WORKSPACE_MARGIN} ${WORKSPACE_SIZE} ${WORKSPACE_SIZE}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
          <polygon points={outline} fill={props.params.supportColor} />
        </svg>
        <div ref={hostRef} className="absolute inset-0" style={{ pointerEvents: busy || props.disabled ? "none" : "auto" }} />
        <svg viewBox={`${-WORKSPACE_MARGIN} ${-WORKSPACE_MARGIN} ${WORKSPACE_SIZE} ${WORKSPACE_SIZE}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
          <polygon points={outline} fill="none" stroke="#FFFFFF" strokeWidth="2" strokeDasharray="7 5" />
          <polygon points={outline} fill="none" stroke="#334155" strokeWidth="1" strokeDasharray="7 5" strokeDashoffset="7" />
        </svg>
        {(!ready || busy) && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-slate-900/30 text-sm font-medium text-white">
            {busy ? "Restoring design…" : "Loading editor…"}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <p aria-live="polite">{hints[props.tool]} {pendingPoints > 0 ? `(${pendingPoints} point${pendingPoints === 1 ? "" : "s"})` : ""}</p>
        {props.tool === "spline" && (
          <button type="button" disabled={busy || props.disabled || pendingPoints < 5}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            onClick={() => controllerRef.current?.finishSpline()}>
            Finish spline
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
});

export default CoasterCanvas;
