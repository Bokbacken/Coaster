"use client";

import type { RefObject } from "react";
import Link from "next/link";
import ImageImport from "./ImageImport";
import SelectedImageColors from "./SelectedImageColors";
import FilamentManager from "./FilamentManager";
import ProjectControls from "./ProjectControls";
import ParameterPanel from "./ParameterPanel";
import Preview3D from "./Preview3D";
import ExportButton from "./ExportButton";
import type { CanvasHandle, CoasterParams, DesignSnapshot, ImageSelection } from "../utils/types";
import { physicalScale } from "../utils/geometry";

type Props = {
  canvas: RefObject<CanvasHandle | null>;
  selectionCanvas: RefObject<CanvasHandle | null>;
  backCanvas: RefObject<CanvasHandle | null>;
  hasBack: boolean;
  projectName: string;
  sharedProjectName: string | null;
  sharedProjectId: string | null;
  params: CoasterParams;
  nozzleSize: number;
  colorLimit: number;
  amsCount: number;
  disabled: boolean;
  canvasBusy: boolean;
  arrangeDisabled: boolean;
  snapshot: DesignSnapshot | null;
  designColorCount: number;
  palette: readonly { name: string; hex: string; loaded?: boolean }[];
  imageSelection: ImageSelection | null;
  onRecolorImage: (token: number, source: string, target: string) => void;
  onOpen: (params: CoasterParams, colorLimit: number, hasBack: boolean, name: string, sharedId: string | null) => void;
  onProjectIdentityChange: (name: string, sharedId: string | null) => void;
  onParamsChange: (params: CoasterParams) => void;
  onBusyChange: (busy: boolean) => void;
  onImport: (image: HTMLCanvasElement, colors: string[], throughColor?: boolean) => Promise<void>;
  onPaletteChange: (palette: { name: string; hex: string; loaded?: boolean }[]) => void;
  onAmsCountChange: (count: number) => void;
  onNozzleSizeChange: (size: number) => void;
  selectionCount: number;
  positionLocked: boolean;
  rotationStep: number;
  skewStep: number;
  alignmentTarget: "selection" | "plate";
  onRotationStepChange: (step: number) => void;
  onSkewStepChange: (step: number) => void;
  onAlignmentTargetChange: (target: "selection" | "plate") => void;
};

export default function MenuBar({ canvas, selectionCanvas, backCanvas, hasBack, projectName, sharedProjectName, sharedProjectId, params, nozzleSize, colorLimit, amsCount, disabled, canvasBusy, arrangeDisabled, snapshot, designColorCount, palette, imageSelection, onRecolorImage, onOpen, onProjectIdentityChange, onParamsChange, onBusyChange, onImport, onPaletteChange, onAmsCountChange, onNozzleSizeChange, selectionCount, positionLocked, rotationStep, skewStep, alignmentTarget, onRotationStepChange, onSkewStepChange, onAlignmentTargetChange }: Props) {
  return (
    <nav className="app-menu" aria-label="Workspace menu">
      <details name="workspace-menu">
        <summary>File</summary>
        <div className="menu-popover file-menu-popover">
          <details>
            <summary>Projects and shared library</summary>
            <ProjectControls canvas={canvas} backCanvas={backCanvas} hasBack={hasBack} projectName={projectName} sharedProjectName={sharedProjectName} sharedProjectId={sharedProjectId} params={params} colorLimit={colorLimit} disabled={disabled} onOpen={onOpen} onIdentityChange={onProjectIdentityChange} />
          </details>
          <details>
            <summary>Preview and export</summary>
            <div className="filament-limit">
              <p aria-live="polite" className={designColorCount > colorLimit ? "color-warning" : ""}>
                {designColorCount} possible colors, including base{params.doubleSided ? " and core" : ""} / {colorLimit} available {amsCount === 0 ? "from one external spool (no AMS)" : "from AMS"}.
                {designColorCount > colorLimit && " Your design may exceed the limit. Hidden or covered colors may not appear in the export."}
              </p>
              <p>Final printable colors are checked before download.</p>
            </div>
            <Preview3D snapshot={snapshot} params={params} />
            <ExportButton snapshot={snapshot} params={params} projectName={projectName} nozzleSize={nozzleSize} colorLimit={colorLimit} disabled={canvasBusy} onBusyChange={onBusyChange} />
            <p className="export-note">Multi-color 3MF · Bambu Studio<br />Generated on your device. No uploads.</p>
          </details>
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Shape</summary>
        <div className="menu-popover shape-menu-popover">
          <fieldset disabled={disabled}><ParameterPanel params={params} palette={palette} onChange={onParamsChange} /></fieldset>
          <div className="comb-prototype-link"><strong>Experimental prototype</strong><Link href="/musical-comb">Open musical comb test generator ↗</Link></div>
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Image</summary>
        <div className="menu-popover image-menu-popover">
          <p className="image-through-hint">For an image that runs through the coaster, choose “Image colors through entire coaster” below. Shape → Mirror only flips artwork horizontally.</p>
          <SelectedImageColors selection={imageSelection} palette={palette} disabled={disabled} onRecolor={onRecolorImage} />
          <ImageImport disabled={disabled || !canvas.current} maxColors={colorLimit} palette={palette} nozzleSize={nozzleSize} coasterScaleMm={physicalScale(params)} onImport={onImport} />
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Filament</summary>
        <div className="menu-popover filament-menu-popover">
          <FilamentManager disabled={disabled} onPaletteChange={onPaletteChange} onAmsCountChange={onAmsCountChange} onNozzleSizeChange={onNozzleSizeChange} />
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Arrange</summary>
        <div className="menu-popover arrange-menu-popover">
          <div className="arrange-controls" role="group" aria-label="Arrange selected objects">
            <button type="button" className="position-lock-button" disabled={arrangeDisabled || selectionCount === 0} onClick={() => selectionCanvas.current?.togglePositionLock()} aria-pressed={positionLocked} title={positionLocked ? "Unlock selected objects" : "Lock selected objects"}>{positionLocked ? "🔓 Unlock positions" : "🔒 Lock positions"}</button>
            <label>Rotate° <input aria-label="Rotation step in degrees" type="number" min="1" max="90" value={rotationStep} onChange={(event) => onRotationStepChange(Math.max(1, Math.min(90, Number(event.target.value) || 1)))} /></label>
            <div className="arrange-pair">
              <button type="button" disabled={arrangeDisabled || selectionCount === 0} onClick={() => selectionCanvas.current?.transformSelection({ rotation: -rotationStep })} title="Rotate selection counterclockwise">↶ Rotate</button>
              <button type="button" disabled={arrangeDisabled || selectionCount === 0} onClick={() => selectionCanvas.current?.transformSelection({ rotation: rotationStep })} title="Rotate selection clockwise">↷ Rotate</button>
            </div>
            <label>Skew° <input aria-label="Skew step in degrees" type="number" min="1" max="15" value={skewStep} onChange={(event) => onSkewStepChange(Math.max(1, Math.min(15, Number(event.target.value) || 1)))} /></label>
            <div className="arrange-pair">
              <button type="button" disabled={arrangeDisabled || selectionCount === 0} onClick={() => selectionCanvas.current?.transformSelection({ skewX: -skewStep })} title="Skew selection horizontally">Skew X−</button>
              <button type="button" disabled={arrangeDisabled || selectionCount === 0} onClick={() => selectionCanvas.current?.transformSelection({ skewX: skewStep })} title="Skew selection horizontally">Skew X+</button>
              <button type="button" disabled={arrangeDisabled || selectionCount === 0} onClick={() => selectionCanvas.current?.transformSelection({ skewY: -skewStep })} title="Skew selection vertically">Skew Y−</button>
              <button type="button" disabled={arrangeDisabled || selectionCount === 0} onClick={() => selectionCanvas.current?.transformSelection({ skewY: skewStep })} title="Skew selection vertically">Skew Y+</button>
            </div>
            <label>Align to <select aria-label="Alignment target" value={alignmentTarget} onChange={(event) => onAlignmentTargetChange(event.target.value as "selection" | "plate")}><option value="selection">Selection</option><option value="plate">Coaster</option></select></label>
            <div className="arrange-alignment" role="group" aria-label="Horizontal alignment">
              <span>Horizontal:</span>
              <button type="button" disabled={arrangeDisabled || selectionCount < (alignmentTarget === "plate" ? 1 : 2)} onClick={() => selectionCanvas.current?.alignSelection("left", alignmentTarget)}>Left</button>
              <button type="button" aria-label="Center horizontally" disabled={arrangeDisabled || selectionCount < (alignmentTarget === "plate" ? 1 : 2)} onClick={() => selectionCanvas.current?.alignSelection("hcenter", alignmentTarget)}>Center</button>
              <button type="button" disabled={arrangeDisabled || selectionCount < (alignmentTarget === "plate" ? 1 : 2)} onClick={() => selectionCanvas.current?.alignSelection("right", alignmentTarget)}>Right</button>
            </div>
            <div className="arrange-alignment" role="group" aria-label="Vertical alignment">
              <span>Vertical:</span>
              <button type="button" disabled={arrangeDisabled || selectionCount < (alignmentTarget === "plate" ? 1 : 2)} onClick={() => selectionCanvas.current?.alignSelection("top", alignmentTarget)}>Top</button>
              <button type="button" aria-label="Center vertically" disabled={arrangeDisabled || selectionCount < (alignmentTarget === "plate" ? 1 : 2)} onClick={() => selectionCanvas.current?.alignSelection("vcenter", alignmentTarget)}>Center</button>
              <button type="button" disabled={arrangeDisabled || selectionCount < (alignmentTarget === "plate" ? 1 : 2)} onClick={() => selectionCanvas.current?.alignSelection("bottom", alignmentTarget)}>Bottom</button>
            </div>
            <button type="button" disabled={arrangeDisabled || selectionCount < (alignmentTarget === "plate" ? 1 : 2)} onClick={() => selectionCanvas.current?.alignSelection("geometric", alignmentTarget)}>Geometric center</button>
            <div className="arrange-distribute" role="group" aria-label="Distribute objects">
              <span>Distribute:</span>
              <button type="button" disabled={arrangeDisabled || selectionCount < 3} onClick={() => selectionCanvas.current?.distributeSelection("horizontal")} title="Space objects evenly horizontally">Horizontal</button>
              <button type="button" disabled={arrangeDisabled || selectionCount < 3} onClick={() => selectionCanvas.current?.distributeSelection("vertical")} title="Space objects evenly vertically">Vertical</button>
            </div>
          </div>
        </div>
      </details>
      <span className="menu-hint">Projects & export · shape · image · filament · arrange</span>
    </nav>
  );
}
