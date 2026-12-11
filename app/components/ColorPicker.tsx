"use client";

import { useState } from "react";
import { bambuColors, colorName } from "../utils/colors";

export default function ColorPicker({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  const [recent, setRecent] = useState<string[]>(["#DC2626"]);
  const select = (value: string) => {
    const normalized = value.toUpperCase();
    onChange(normalized);
    setRecent((previous) => [normalized, ...previous.filter((item) => item !== normalized)].slice(0, 8));
  };
  return (
    <div className="control-section">
      <h3>Color palette</h3>
      <div className="palette-swatches">{bambuColors.map(({ name, hex }) => (
        <button type="button" key={hex} title={name} aria-label={`Draw in ${name}`} aria-pressed={color.toUpperCase() === hex} className={`swatch ${color.toUpperCase() === hex ? "selected" : ""}`} style={{ backgroundColor: hex }} onClick={() => select(hex)} />
      ))}</div>
      <div className="custom-color"><input id="draw-color" aria-label="Custom drawing color" type="color" value={color} onChange={(event) => select(event.target.value)} /><label htmlFor="draw-color"><strong>{colorName(color)}</strong><small>{color.toUpperCase()}</small></label></div>
      <label className="sr-only" htmlFor="filament-palette">Filament color</label>
      <select id="filament-palette" value={bambuColors.some((item) => item.hex === color.toUpperCase()) ? color.toUpperCase() : ""} onChange={(event) => select(event.target.value)}>
        <option value="" disabled>Custom color</option>
        {bambuColors.map(({ name, hex }) => <option key={hex} value={hex}>Bambu · {name}</option>)}
      </select>
      <div className="recent-colors"><span>Recent</span><div>{recent.map((hex) => <button key={hex} type="button" className="recent-swatch" style={{ backgroundColor: hex }} aria-label={`Recent ${colorName(hex)}`} title={colorName(hex)} onClick={() => select(hex)} />)}</div></div>
    </div>
  );
}
