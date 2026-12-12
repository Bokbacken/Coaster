"use client";

import { useState } from "react";
import { bambuColors, colorName } from "../utils/colors";

type PaletteColor = { name: string; hex: string; loaded?: boolean };

export default function ColorPicker({ color, onChange, id = "draw", title = "Color palette", palette = bambuColors, compact = false }: {
  color: string; onChange: (color: string) => void; id?: string; title?: string; palette?: readonly PaletteColor[]; compact?: boolean;
}) {
  const [recent, setRecent] = useState<string[]>([]);
  const colorLabel = id === "draw" ? "drawing" : id === "core" ? "core filament" : "base filament";
  const select = (value: string) => {
    const normalized = value.toUpperCase();
    onChange(normalized);
    setRecent((previous) => [normalized, ...previous.filter((item) => item !== normalized)].slice(0, 8));
  };
  const choices = (
    <>
      <div className="palette-swatches">{palette.map(({ name, hex, loaded }) => (
        <button type="button" key={hex} title={`${name}${loaded ? " (loaded in AMS)" : ""}`} aria-label={`${id === "draw" ? "Draw in" : `${colorLabel} color`} ${name}${loaded ? ", loaded in AMS" : ""}`} aria-pressed={color.toUpperCase() === hex.toUpperCase()} className={`swatch ${color.toUpperCase() === hex.toUpperCase() ? "selected" : ""} ${loaded ? "loaded" : ""}`} style={{ backgroundColor: hex }} onClick={() => select(hex)} />
      ))}</div>
      <div className="custom-color"><input id={`${id}-color`} aria-label={`Custom ${colorLabel} color`} type="color" value={color} onChange={(event) => select(event.target.value)} /><label htmlFor={`${id}-color`}><strong>{colorName(color)}</strong><small>{color.toUpperCase()}</small></label></div>
      <label className="sr-only" htmlFor={`${id}-filament-palette`}>{id === "draw" ? "Filament color" : `${colorLabel} color`}</label>
      <select id={`${id}-filament-palette`} value={palette.find((item) => item.hex.toUpperCase() === color.toUpperCase())?.hex ?? ""} onChange={(event) => select(event.target.value)}>
        <option value="" disabled>Custom color</option>
        {palette.map(({ name, hex, loaded }) => <option key={hex} value={hex}>{name}{loaded ? " (loaded in AMS)" : ""}</option>)}
      </select>
      {recent.length > 0 && <div className="recent-colors"><span>Recent</span><div>{recent.map((hex) => <button key={hex} type="button" className="recent-swatch" style={{ backgroundColor: hex }} aria-label={`Recent ${id} ${colorName(hex)}`} title={colorName(hex)} onClick={() => select(hex)} />)}</div></div>}
    </>
  );
  return (
    <div className={`control-section ${compact ? "compact-color" : ""}`}>
      {compact ? <details>
        <summary><span>{title}</span><span className="color-summary"><span className="summary-swatch" style={{ backgroundColor: color }} aria-hidden="true" />{palette.find((item) => item.hex.toUpperCase() === color.toUpperCase())?.name ?? colorName(color)} ({color.toUpperCase()})</span></summary>
        <div className="compact-color-choices">{choices}</div>
      </details> : <><h3>{title}</h3>{choices}</>}
    </div>
  );
}
