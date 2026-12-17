"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { generateMusicalComb3MF } from "../utils/generateMusicalComb3mf";
import {
  DEFAULT_MUSICAL_COMB,
  generateMusicalCombMesh,
  generateMusicalCombPickMesh,
  musicalCombOutline,
  validateMusicalCombSettings,
  type MusicalCombSettings,
} from "../utils/musicalComb";

const controls: { key: keyof MusicalCombSettings; label: string; min: number; max: number; step: number }[] = [
  { key: "toothCount", label: "Tines", min: 2, max: 40, step: 1 },
  { key: "widthMm", label: "Overall width", min: 30, max: 150, step: 1 },
  { key: "toothWidthMm", label: "Tine width", min: 1.2, max: 8, step: 0.2 },
  { key: "shortestToothMm", label: "Shortest free length", min: 10, max: 80, step: 0.5 },
  { key: "longestToothMm", label: "Longest free length", min: 10, max: 80, step: 0.5 },
  { key: "supportDepthMm", label: "Back support depth", min: 4, max: 20, step: 0.5 },
  { key: "thicknessMm", label: "Print thickness", min: 1.2, max: 5, step: 0.2 },
];

export default function MusicalCombPage() {
  const [settings, setSettings] = useState(DEFAULT_MUSICAL_COMB);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const validation = useMemo(() => {
    try {
      validateMusicalCombSettings(settings);
      return "";
    } catch (reason) {
      return reason instanceof Error ? reason.message : "Invalid comb dimensions.";
    }
  }, [settings]);
  const outline = useMemo(() => {
    if (validation) return [];
    try { return musicalCombOutline(settings); } catch { return []; }
  }, [settings, validation]);
  const outlinePath = outline.length ? `${outline.map(([x, y], index) =>
    `${index === 0 ? "M" : "L"}${x} ${y}`).join(" ")} Z` : "";
  const pickY = settings.longestToothMm + settings.supportDepthMm + 6;
  const pickPath = `M-11 0 L-1.2 0 L-0.8 -1.2 L0.8 -1.2 L1.2 0 L11 0 L11 7 L-11 7 Z`;
  const gap = (settings.widthMm - 2 * DEFAULT_MUSICAL_COMB.edgeMarginMm -
    settings.toothCount * settings.toothWidthMm) / Math.max(1, settings.toothCount - 1);
  const width = settings.widthMm;
  const height = settings.longestToothMm + settings.supportDepthMm;

  async function downloadPrototype() {
    if (busy || validation) return;
    setBusy(true);
    setError(false);
    setMessage("Building the printable comb…");
    try {
      const meshes = [generateMusicalCombMesh(settings), generateMusicalCombPickMesh(settings.thicknessMm)];
      const blob = await generateMusicalComb3MF(meshes, `Musical comb test - ${settings.toothCount} tines`, [[0, 0, 0], [0, pickY, 0]]);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `musical-comb-test-${settings.toothCount}-tines.3mf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage("3MF ready. Open it in Bambu Studio and inspect the layer preview before printing.");
    } catch (reason) {
      setError(true);
      setMessage(reason instanceof Error ? reason.message : "Could not generate the comb 3MF.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="comb-page">
      <header className="comb-header">
        <div><p className="comb-eyebrow">EXPERIMENTAL PRINT</p><h1>Musical comb prototype</h1>
          <p>A flat-printable 14-tine comb and a separate pick for manually testing the pitches.</p></div>
        <Link href="/">← Back to Coaster Studio</Link>
      </header>
      <div className="comb-layout">
        <section className="comb-preview-card" aria-label="Comb preview">
          <div className="comb-preview-heading"><h2>Top view</h2><span>{width} × {(height + 13).toFixed(1)} × {settings.thicknessMm} mm plate</span></div>
          {outlinePath
            ? <svg viewBox={`${-width / 2 - 4} -3 ${width + 8} ${height + 16}`} role="img" aria-label={`Musical comb with ${settings.toothCount} tines and a separate pick`}>
              <path d={outlinePath} fill="#7B8E63" stroke="#263b32" strokeWidth="0.35" />
              <path d={pickPath} transform={`translate(0 ${pickY})`} fill="#c9ef9c" stroke="#263b32" strokeWidth="0.35" />
            </svg>
            : <p className="comb-invalid-preview">Fix the dimensions to see the model preview.</p>}
          <p className="comb-preview-caption">{settings.toothCount} tines · {gap >= 0 ? `${gap.toFixed(2)} mm gap` : "tines overlap"} · tips aligned</p>
        </section>
        <section className="comb-settings-card" aria-label="Prototype dimensions">
          <h2>Prototype dimensions</h2>
          <p className="comb-intro">The defaults use the uploaded model’s approximate 80 mm width and 14 tines. The 3MF contains the comb and a small separate pick. Graduated tine lengths are an initial one-octave test range, not calibrated musical notes.</p>
          <div className="comb-fields">
            {controls.map(({ key, label, min, max, step }) => <label key={key}>
              <span>{label}</span>
              <span className="comb-input-wrap"><input type="number" min={min} max={max} step={step} value={Number.isFinite(settings[key]) ? settings[key] : ""}
                onChange={(event) => setSettings((current) => ({ ...current, [key]: event.target.valueAsNumber }))} />{key !== "toothCount" && <span>mm</span>}</span>
            </label>)}
          </div>
          <div className="comb-print-note">
            <strong>Print test, not a tuned instrument</strong>
            <p>Print flat with the tines in the XY plane. Use the same filament and slicer settings for comparisons. Release each tine by pulling the separate pick across it; the final pitch depends on material, layer adhesion, tine width and exact support edge.</p>
          </div>
          {validation && <p className="comb-error" role="alert">{validation}</p>}
          <button type="button" className="comb-download" disabled={busy || Boolean(validation)} onClick={() => void downloadPrototype()}>
            {busy ? "Generating 3MF…" : "Download test 3MF"}
          </button>
          <p className={`comb-status ${error ? "error" : ""}`} role="status">{message}</p>
          <button type="button" className="comb-reset" onClick={() => { setSettings(DEFAULT_MUSICAL_COMB); setMessage(""); }}>Restore suggested dimensions</button>
        </section>
      </div>
    </main>
  );
}
