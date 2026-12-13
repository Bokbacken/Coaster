"use client";

import type { RefObject } from "react";
import ImageImport from "./ImageImport";
import SelectedImageColors from "./SelectedImageColors";
import FilamentManager from "./FilamentManager";
import ProjectControls from "./ProjectControls";
import ParameterPanel from "./ParameterPanel";
import Preview3D from "./Preview3D";
import ExportButton from "./ExportButton";
import type { CanvasHandle, CoasterParams, DesignSnapshot, ImageSelection } from "../utils/types";

type Props = {
  canvas: RefObject<CanvasHandle | null>;
  backCanvas: RefObject<CanvasHandle | null>;
  hasBack: boolean;
  projectName: string;
  sharedProjectId: string | null;
  params: CoasterParams;
  colorLimit: number;
  amsCount: number;
  disabled: boolean;
  canvasBusy: boolean;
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
};

export default function MenuBar({ canvas, backCanvas, hasBack, projectName, sharedProjectId, params, colorLimit, amsCount, disabled, canvasBusy, snapshot, designColorCount, palette, imageSelection, onRecolorImage, onOpen, onProjectIdentityChange, onParamsChange, onBusyChange, onImport, onPaletteChange, onAmsCountChange }: Props) {
  return (
    <nav className="app-menu" aria-label="Workspace menu">
      <details name="workspace-menu">
        <summary>File</summary>
        <div className="menu-popover file-menu-popover">
          <details>
            <summary>Projects and shared library</summary>
            <ProjectControls canvas={canvas} backCanvas={backCanvas} hasBack={hasBack} projectName={projectName} sharedProjectId={sharedProjectId} params={params} colorLimit={colorLimit} disabled={disabled} onOpen={onOpen} onIdentityChange={onProjectIdentityChange} />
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
            <ExportButton snapshot={snapshot} params={params} colorLimit={colorLimit} disabled={canvasBusy} onBusyChange={onBusyChange} />
            <p className="export-note">Multi-color 3MF · Bambu Studio<br />Generated on your device. No uploads.</p>
          </details>
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Shape</summary>
        <div className="menu-popover shape-menu-popover">
          <fieldset disabled={disabled}><ParameterPanel params={params} palette={palette} onChange={onParamsChange} /></fieldset>
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Image</summary>
        <div className="menu-popover image-menu-popover">
          <p className="image-through-hint">For an image that runs through the coaster, choose “Image colors through entire coaster” below. Shape → Mirror only flips artwork horizontally.</p>
          <SelectedImageColors selection={imageSelection} palette={palette} disabled={disabled} onRecolor={onRecolorImage} />
          <ImageImport disabled={disabled || !canvas.current} maxColors={colorLimit} palette={palette} onImport={onImport} />
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Filament</summary>
        <div className="menu-popover filament-menu-popover">
          <FilamentManager disabled={disabled} onPaletteChange={onPaletteChange} onAmsCountChange={onAmsCountChange} />
        </div>
      </details>
      <span className="menu-hint">Projects & export · shape · image · filament</span>
    </nav>
  );
}
