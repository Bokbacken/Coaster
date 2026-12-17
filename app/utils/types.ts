import type { SoundTrackPlacement, SoundTrackSettings } from "./soundTrack.ts";

export type CoasterShape = "circle" | "triangle" | "roundedRect" | "cloud" | "polygon" | "star";

export interface CoasterParams {
  shape: CoasterShape;
  diameter: number;
  height: number;
  cornerRadius: number;
  polygonSides: number;
  polygonEqualSides: boolean;
  compensateRounding: boolean;
  starPoints: number;
  starDepth: number;
  innerCornerRadius: number;
  outerCornerRadius: number;
  extendBase: boolean;
  totalThickness: number;
  colorDepth: number;
  layerHeight: number;
  doubleSided: boolean;
  sameDesignBothSides: boolean;
  sameDesignFlipHorizontal: boolean;
  sameDesignFlipVertical: boolean;
  mirrorImage: boolean;
  supportColor: string;
  coreColor: string;
}

export const defaults: CoasterParams = {
  shape: "circle",
  diameter: 100,
  height: 100,
  cornerRadius: 12,
  polygonSides: 6,
  polygonEqualSides: true,
  compensateRounding: false,
  starPoints: 5,
  starDepth: 30,
  innerCornerRadius: 0,
  outerCornerRadius: 0,
  extendBase: true,
  totalThickness: 1.6,
  colorDepth: 0.6,
  layerHeight: 0.2,
  doubleSided: false,
  sameDesignBothSides: false,
  sameDesignFlipHorizontal: false,
  sameDesignFlipVertical: false,
  mirrorImage: false,
  supportColor: "#202020",
  coreColor: "#202020",
};

export type Tool = "select" | "pencil" | "line" | "polygon" | "circle" | "spline" | "fill" | "eraser" | "stamp" | "text" | "soundTrack";
export type DrawingShapeSettings = Pick<CoasterParams, "polygonSides" | "polygonEqualSides" | "compensateRounding" | "starPoints" | "starDepth" | "innerCornerRadius" | "outerCornerRadius"> & { shape: "polygon" | "star"; filled?: boolean };
export type Stamp =
  | "heart" | "star" | "diamond" | "grid2x2" | "flower" | "club" | "spade"
  | "dogPaw" | "catPaw" | "chickenPaw" | "moosePaw";
export type FontChoice = "Arial" | "Georgia" | "monospace";
export type WordArtStyle = "classic" | "bold" | "italic" | "boldItalic" | "outline" | "boldOutline";

export interface TextSelectionSettings {
  textValue: string;
  textSizeMm: number;
  textFont: FontChoice;
  wordArtStyle: WordArtStyle;
  textSpacingMm: number;
  textPathMode: boolean;
  textPathPointCount: 3 | 4 | 5;
  textCircleMode?: boolean;
  textCircleRadiusMm?: number;
  textCircleAngle?: number;
  textCircleClockwise?: boolean;
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowOffsetMm: number;
  color: string;
}

/** Transparent 800 × 800 workspace capture; the original 600 × 600 design stays centered. */
export interface DesignSnapshot {
  image: string;
  colors: string[];
  surfaceImage?: string;
  surfaceOnlyImage?: string;
  throughColorImage?: string;
  throughColorColors?: string[];
  objectCount: number;
  lastAction: string;
  soundTracks?: SoundTrackPlacement[];
  back?: DesignSnapshot;
}

export interface CanvasHandle {
  undo(): void;
  redo(): void;
  clear(): void;
  deleteSelection(): void;
  copySelection(): void;
  pasteSelection(): void;
  moveSelection(direction: -1 | 1): void;
  transformSelection(transform: { rotation?: number; skewX?: number; skewY?: number }): void;
  alignSelection(alignment: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "geometric", target: "selection" | "plate"): void;
  distributeSelection(axis: "horizontal" | "vertical"): void;
  groupSelection(): void;
  ungroupSelection(): void;
  togglePositionLock(): void;
  updateSelectedStyle(settings: { color?: string; widthPx?: number; opacity?: number }): void;
  updateSelectedSoundTrack(settings: SoundTrackSettings): void;
  updateSelectedSpline(points: [number, number][]): void;
  getProjectCanvas(): unknown;
  loadProjectCanvas(canvas: unknown): Promise<void>;
  addImportedImage(image: HTMLCanvasElement, colors: string[], throughColor?: boolean): Promise<void>;
  recolorImportedImage(selection: number, source: string, target: string): void;
}

export interface ObjectClipboard {
  objects: { json: string; matrix: [number, number, number, number, number, number] }[];
  token: string;
  copiedFace: 0 | 1;
  pastesByFace: [number, number];
}

export interface EditableSplineData {
  points: [number, number][];
  mmPerPixel: number;
}

export interface SelectionCapabilities {
  count: number;
  canGroup: boolean;
  canUngroup: boolean;
  positionLocked: boolean;
}

export interface ImageSelection {
  token: number;
  colors: string[];
}

/** One non-overlapping solid per filament; coordinates are in millimetres. */
export interface ColorMesh {
  color: string;
  vertices: number[];
  triangles: number[];
}
