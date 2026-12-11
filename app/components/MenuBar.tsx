"use client";

import type { RefObject } from "react";
import ImageImport from "./ImageImport";
import FilamentManager from "./FilamentManager";
import ProjectControls from "./ProjectControls";
import type { CanvasHandle, CoasterParams } from "../utils/types";

type Props = {
  canvas: RefObject<CanvasHandle | null>;
  params: CoasterParams;
  colorLimit: number;
  disabled: boolean;
  onOpen: (params: CoasterParams, colorLimit: number) => void;
  onImport: (image: HTMLCanvasElement, colors: string[], throughColor?: boolean) => Promise<void>;
  onPaletteChange: (palette: { name: string; hex: string }[]) => void;
};

export default function MenuBar({ canvas, params, colorLimit, disabled, onOpen, onImport, onPaletteChange }: Props) {
  return (
    <nav className="app-menu" aria-label="Workspace menu">
      <details name="workspace-menu">
        <summary>File</summary>
        <div className="menu-popover">
          <ProjectControls canvas={canvas} params={params} colorLimit={colorLimit} disabled={disabled} onOpen={onOpen} />
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Image</summary>
        <div className="menu-popover image-menu-popover">
          <ImageImport disabled={disabled || !canvas.current} maxColors={colorLimit} onImport={onImport} />
        </div>
      </details>
      <details name="workspace-menu">
        <summary>Filament</summary>
        <div className="menu-popover filament-menu-popover">
          <FilamentManager disabled={disabled} onPaletteChange={onPaletteChange} />
        </div>
      </details>
      <span className="menu-hint">Editable projects · image simplification · local filament inventory</span>
    </nav>
  );
}
