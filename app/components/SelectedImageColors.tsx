"use client";

import { useState } from "react";
import type { ImageSelection } from "../utils/types";
import styles from "./imageImport.module.css";

export default function SelectedImageColors({ selection, palette, disabled, onRecolor }: {
  selection: ImageSelection | null;
  palette: readonly { name: string; hex: string; loaded?: boolean }[];
  disabled: boolean;
  onRecolor: (token: number, source: string, target: string) => void;
}) {
  const [choice, setChoice] = useState<{ token: number; color: string } | null>(null);
  const [error, setError] = useState("");
  const selected = choice && selection && choice.token === selection.token && selection.colors.includes(choice.color) ? choice.color : null;
  const seen = new Set<string>();
  const choices = palette.filter(({ hex }) => {
    const color = hex.toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(color) || seen.has(color)) return false;
    seen.add(color);
    return true;
  });
  return <section className={styles.root} aria-label="Selected image colors">
    <h3>Selected image colors</h3>
    <p>Select an imported image with the Select tool. Recoloring changes its current pixels; colors already merged cannot be separated. Undo restores the previous image.</p>
    {!selection ? <p>No editable imported image selected. Older images without import metadata cannot be identified safely.</p> : <fieldset disabled={disabled}>
      <div className={styles.palette} role="group" aria-label="Selected image source colors">
        {selection.colors.map((color) => <button type="button" className={styles.detected} key={color} aria-pressed={selected === color} aria-label={`Image color ${color}`} onClick={() => { setChoice({ token: selection.token, color }); setError(""); }}>
          <span className={styles.swatch} style={{ backgroundColor: color }} aria-hidden="true" />{color}
        </button>)}
      </div>
      {selected && <>
        <label htmlFor="selected-image-filament">Replace {selected} with filament</label>
        <select id="selected-image-filament" value="" onChange={(event) => {
          if (!event.target.value) return;
          try { onRecolor(selection.token, selected, event.target.value); setError(""); }
          catch (cause) { setError(cause instanceof Error ? cause.message : "The image could not be recolored."); }
        }}>
          <option value="" disabled>Choose filament</option>
          {choices.map(({ name, hex, loaded }) => <option key={hex.toLowerCase()} value={hex}>{name} ({hex.toUpperCase()}){loaded ? " (loaded in AMS)" : ""}</option>)}
        </select>
      </>}
    </fieldset>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </section>;
}
