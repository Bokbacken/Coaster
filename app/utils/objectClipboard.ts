import type { FabricObject } from "fabric";
import type { ObjectClipboard } from "./types.ts";

export function serializeSelection(objects: FabricObject[], selectedObjects: FabricObject[]): ObjectClipboard["objects"] {
  const selected = new Set(selectedObjects);
  return objects.filter((object) => !object.excludeFromExport && selected.has(object)).map((object) => ({
    json: JSON.stringify(object.toObject(["coasterPalette", "throughColor", "importedImage", "editableText", "editableDrawingShape", "editableSpline", "positionLocked", "soundTrack"])),
    matrix: [...object.calcTransformMatrix()] as [number, number, number, number, number, number],
  }));
}

export function nextPasteOffset(clipboard: ObjectClipboard, face: 0 | 1) {
  const previousPastes = clipboard.pastesByFace[face];
  clipboard.pastesByFace[face]++;
  return (previousPastes + (face === clipboard.copiedFace ? 1 : 0)) * 20;
}
