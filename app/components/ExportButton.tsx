"use client";

import { useState } from "react";
import type { CoasterParams, DesignSnapshot } from "../utils/types";
import { validateParams } from "../utils/validators";

export default function ExportButton({ snapshot, params, projectName, nozzleSize, colorLimit, disabled = false, onBusyChange }: { snapshot: DesignSnapshot | null; params: CoasterParams; projectName: string; nozzleSize: number; colorLimit: number; disabled?: boolean; onBusyChange: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const invalid = validateParams(params).errors.length > 0;

  async function exportFile(toLibrary = false) {
    if (busy || disabled || invalid || !snapshot) return;
    const name = toLibrary
      ? window.prompt("Name this shared 3MF:", projectName)
      : null;
    if (toLibrary && !name?.trim()) return;
    setBusy(true);
    onBusyChange(true);
    setFailed(false);
    setMessage(toLibrary ? "Building 3MF for the shared library…" : "Building color solids on your device…");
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
      const exportName = toLibrary ? name!.trim() : projectName;
      const blob = await generateCoaster3MF(meshes, params, { nozzleSize, projectName: exportName });
      if (toLibrary) {
        const response = await fetch(`/api/library?kind=3mf&name=${encodeURIComponent(name!)}`, {
          method: "POST",
          headers: { "Content-Type": "application/vnd.ms-package.3dmanufacturing-3dmodel+xml" },
          body: blob,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not save this 3MF.");
        window.dispatchEvent(new Event("coaster-library-updated"));
        setMessage(`✓ Saved “${result.name}” to the shared library.`);
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        const safeName = projectName.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/g, "").slice(0, 100) || "coaster";
        link.download = `${safeName}.3mf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        setMessage("✓ Ready to print! Open in Bambu Studio.");
      }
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
      <button type="button" className="export-button" disabled={busy || disabled || invalid || !snapshot} onClick={() => void exportFile()}>{busy ? <><span className="spinner" /> Generating…</> : <><span aria-hidden="true">↧</span> Export as 3MF <span aria-hidden="true">↗</span></>}</button>
      <button type="button" className="export-library-button" disabled={busy || disabled || invalid || !snapshot} onClick={() => void exportFile(true)}>Save 3MF to shared library</button>
      <p className={`export-status ${failed ? "error" : ""}`} role="status">{message}</p>
    </div>
  );
}
