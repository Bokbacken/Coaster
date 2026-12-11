"use client";

import { useState } from "react";
import type { CoasterParams, DesignSnapshot } from "../utils/types";
import { validateParams } from "../utils/validators";

export default function ExportButton({ snapshot, params, colorLimit, disabled = false, onBusyChange }: { snapshot: DesignSnapshot | null; params: CoasterParams; colorLimit: number; disabled?: boolean; onBusyChange: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const invalid = validateParams(params).errors.length > 0;

  async function download() {
    if (busy || disabled || invalid || !snapshot) return;
    setBusy(true);
    onBusyChange(true);
    setFailed(false);
    setMessage("Building color solids on your device…");
    try {
      const { meshFromCanvas } = await import("../utils/meshToCoaster");
      const { generateCoaster3MF } = await import("../utils/generate3mf");
      const meshes = await meshFromCanvas(snapshot, params);
      if (meshes.length > colorLimit && !window.confirm(
        `This model contains ${meshes.length} filament colors including the base${params.doubleSided ? " and core" : ""}, exceeding your limit of ${colorLimit}. Export anyway?`,
      )) {
        setMessage("Export cancelled. Reduce colors or adjust the filament limit.");
        return;
      }
      setMessage("Packaging geometry and filament settings…");
      const blob = await generateCoaster3MF(meshes, params);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `coaster_${Date.now()}.3mf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage("✓ Ready to print! Open in Bambu Studio.");
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Export failed. Try a simpler design.");
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <div className="export-section">
      <button type="button" className="export-button" disabled={busy || disabled || invalid || !snapshot} onClick={download}>{busy ? <><span className="spinner" /> Generating…</> : <><span aria-hidden="true">↧</span> Export as 3MF <span aria-hidden="true">↗</span></>}</button>
      <p className={`export-status ${failed ? "error" : ""}`} role="status">{message}</p>
    </div>
  );
}
