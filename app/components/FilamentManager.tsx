"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  amsSlots,
  DEFAULT_AMS_COUNT,
  FILAMENT_INVENTORY_KEY,
  filamentMaterials,
  filamentPalette,
  isEnabledAmsSlot,
  parseFilamentClipboard,
  parseFilamentRegister,
  serializeFilamentInventory,
  type AmsSlot,
  type FilamentInventoryItem,
  type FilamentMaterial,
} from "../utils/filamentInventory";

type Props = {
  disabled: boolean;
  onPaletteChange: (palette: { name: string; hex: string; loaded?: boolean }[]) => void;
  onAmsCountChange?: (count: number) => void;
  onNozzleSizeChange?: (size: number) => void;
};
type Draft = Omit<FilamentInventoryItem, "id">;
const emptyDraft: Draft = { material: "PLA", name: "", hex: "#E8E8E8", productCode: "", quantity: 1, amsSlot: "" };
const NOZZLE_STORAGE_KEY = "coaster-nozzle-size-v1";
const NOZZLE_SIZES = [0.2, 0.4, 0.6, 0.8] as const;

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `filament-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function FilamentManager({ disabled, onPaletteChange, onAmsCountChange, onNozzleSizeChange }: Props) {
  const [items, setItems] = useState<FilamentInventoryItem[]>([]);
  const [amsCount, setAmsCount] = useState(DEFAULT_AMS_COUNT);
  const [nozzleSize, setNozzleSize] = useState<number>(0.4);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [clipboardText, setClipboardText] = useState("");
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(FILAMENT_INVENTORY_KEY);
        const savedNozzle = Number(window.localStorage.getItem(NOZZLE_STORAGE_KEY));
        if (NOZZLE_SIZES.includes(savedNozzle as typeof NOZZLE_SIZES[number])) setNozzleSize(savedNozzle);
        if (saved) {
          const register = parseFilamentRegister(saved);
          setItems(register.items);
          setAmsCount(register.amsCount);
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not read the saved filament register.");
      } finally {
        setReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (ready) onPaletteChange(filamentPalette(items, amsCount));
  }, [items, amsCount, onPaletteChange, ready]);

  useEffect(() => {
    if (ready) onAmsCountChange?.(amsCount);
  }, [amsCount, onAmsCountChange, ready]);

  useEffect(() => {
    if (ready) onNozzleSizeChange?.(nozzleSize);
  }, [nozzleSize, onNozzleSizeChange, ready]);

  function changeNozzleSize(size: number) {
    if (!NOZZLE_SIZES.includes(size as typeof NOZZLE_SIZES[number])) return;
    try {
      window.localStorage.setItem(NOZZLE_STORAGE_KEY, String(size));
      setNozzleSize(size);
      setError("");
    } catch {
      setError("Could not save nozzle size on this device.");
    }
  }

  function commit(next: FilamentInventoryItem[], success: string, nextAmsCount = amsCount): boolean {
    try {
      const text = serializeFilamentInventory(next, nextAmsCount);
      window.localStorage.setItem(FILAMENT_INVENTORY_KEY, text);
      const register = parseFilamentRegister(text);
      setItems(register.items);
      setAmsCount(register.amsCount);
      setError("");
      setMessage(success);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the filament register on this device.");
      return false;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name || (draft.productCode && !/^\d{5}$/.test(draft.productCode))) {
      setError("Enter a filament name and, if known, a five-digit Bambu product code.");
      return;
    }
    const occupant = draft.amsSlot
      ? items.find((item) => item.amsSlot === draft.amsSlot && item.id !== editingId)
      : undefined;
    const currentItem = editingId ? items.find((item) => item.id === editingId) : undefined;
    if (occupant) {
      if (currentItem?.amsSlot) {
        setError(`AMS slot ${draft.amsSlot} is already assigned.`);
        return;
      }
      if (!window.confirm(`Replace ${occupant.name} in AMS slot ${draft.amsSlot} with ${name}?`)) return;
    }
    const nextItem: FilamentInventoryItem = { ...draft, id: editingId ?? makeId(), name, hex: draft.hex.toUpperCase() };
    const next: FilamentInventoryItem[] = items.map((item) => {
      if (item.id === occupant?.id) return { ...item, amsSlot: "" };
      return item.id === editingId ? nextItem : item;
    });
    if (!editingId) next.push(nextItem);
    if (commit(next, editingId ? "Filament updated." : "Filament added.")) {
      setDraft(emptyDraft);
      setEditingId(null);
    }
  }

  function edit(item: FilamentInventoryItem) {
    setEditingId(item.id);
    setDraft({
      material: item.material, name: item.name, hex: item.hex, productCode: item.productCode,
      quantity: item.quantity, amsSlot: item.amsSlot,
    });
    setError("");
    setMessage("");
  }

  function updateItem(id: string, patch: Partial<Pick<FilamentInventoryItem, "quantity" | "amsSlot">>) {
    const currentItem = items.find((item) => item.id === id);
    const occupant = patch.amsSlot
      ? items.find((item) => item.id !== id && item.amsSlot === patch.amsSlot)
      : undefined;
    if (occupant) {
      if (currentItem?.amsSlot) {
        setError(`AMS slot ${patch.amsSlot} is already assigned.`);
        return;
      }
      if (!window.confirm(`Replace ${occupant.name} in AMS slot ${patch.amsSlot} with ${currentItem?.name ?? "this filament"}?`)) return;
    }
    commit(items.map((item) => {
      if (item.id === occupant?.id) return { ...item, amsSlot: "" };
      return item.id === id ? { ...item, ...patch } : item;
    }), "Filament register saved.");
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 1_000_000) {
      setError("Filament register file is too large (maximum 1 MB).");
      return;
    }
    try {
      const register = parseFilamentRegister(await file.text());
      const imported = register.items;
      const replace = window.confirm("Replace the current filament register with this backup? Choose Cancel to merge its entries.");
      const next = replace ? imported : [...items];
      if (!replace) {
        const ids = new Set(items.map((item) => item.id));
        const slots = new Set(items.flatMap((item) => item.amsSlot ? [item.amsSlot] : []));
        for (const item of imported) {
          const copy = {
            ...item,
            id: ids.has(item.id) ? makeId() : item.id,
            amsSlot: item.amsSlot && slots.has(item.amsSlot) ? "" : item.amsSlot,
          };
          ids.add(copy.id);
          if (copy.amsSlot) slots.add(copy.amsSlot);
          next.push(copy);
        }
        if (next.length > 500) throw new Error("The merged register would exceed 500 entries.");
      }
      commit(next, replace ? "Filament backup restored." : "Filament backup merged.", replace ? register.amsCount : amsCount);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import this filament register.");
    }
  }

  function importPastedList() {
    try {
      const imported = parseFilamentClipboard(clipboardText);
      const next = [...items];
      let slotConflicts = 0;
      for (const entry of imported) {
        const existingIndex = entry.productCode
          ? next.findIndex((item) => item.material === entry.material && item.productCode === entry.productCode)
          : -1;
        const existing = existingIndex >= 0 ? next[existingIndex] : undefined;
        const slotOccupied = Boolean(entry.amsSlot && next.some((item) => item.id !== existing?.id && item.amsSlot === entry.amsSlot));
        if (slotOccupied) slotConflicts += 1;
        const updated: FilamentInventoryItem = {
          ...entry,
          id: existing?.id ?? makeId(),
          quantity: Math.max(existing?.quantity ?? 0, entry.quantity),
          amsSlot: slotOccupied ? "" : entry.amsSlot,
        };
        if (existingIndex >= 0) next[existingIndex] = updated;
        else next.push(updated);
      }
      const importedMessage = `${imported.length} filament${imported.length === 1 ? "" : "s"} imported. Each listed spool counts as one; the gram amount is not used.`;
      const success = slotConflicts
        ? `${importedMessage} ${slotConflicts} occupied AMS slot${slotConflicts === 1 ? " was" : "s were"} left unassigned; review the register.`
        : importedMessage;
      if (commit(next, success)) setClipboardText("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read the copied filament list.");
    }
  }

  function exportFile() {
    try {
      const blob = new Blob([serializeFilamentInventory(items, amsCount)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `coaster-filaments-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage("Filament backup downloaded.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export the filament register.");
    }
  }

  async function saveSharedRegister() {
    if (!window.confirm("Replace the shared filament register with this device's current register?")) return;
    setSyncing(true);
    try {
      const response = await fetch("/api/library/filaments", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: serializeFilamentInventory(items, amsCount),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save the shared filament register.");
      setError("");
      setMessage(`Shared filament register updated (${result.items.length} entries).`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the shared filament register.");
    } finally {
      setSyncing(false);
    }
  }

  async function loadSharedRegister() {
    setSyncing(true);
    try {
      const response = await fetch("/api/library/filaments", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not load the shared filament register.");
      const shared = parseFilamentRegister(JSON.stringify(result));
      if (!window.confirm(`Replace this device's register with the shared register (${shared.items.length} entries)?`)) return;
      commit(shared.items, "Shared filament register loaded on this device.", shared.amsCount);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the shared filament register.");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <section className="filament-manager" aria-labelledby="filament-manager-title">
      <h3 id="filament-manager-title">Filament register</h3>
      <p>Stored in this browser on this device. Use the shared register to sync it with other devices on the Pi-hosted app. Mark loaded AMS slots to put those colors first in both palettes. This does not assign filaments to a print; map them separately in Bambu Studio.</p>
      <label className="number-control">Printer nozzle size<select aria-label="Printer nozzle size" value={nozzleSize} disabled={disabled || !ready} onChange={(event) => changeNozzleSize(Number(event.target.value))}>
        {NOZZLE_SIZES.map((size) => <option key={size} value={size}>{size.toFixed(1)} mm</option>)}
      </select></label>
      <p className="filament-slot-note">Enable up to four AMS units in order. Disabling a unit preserves its slot assignments but excludes them from loaded colors. With no AMS, one external filament is available.</p>
      <fieldset disabled={disabled || !ready}>
        <legend>Enabled AMS units</legend>
        {["A", "B", "C", "D"].map((unit, index) => (
          <label key={unit} className="filament-extra-slots">
            <input type="checkbox" checked={index < amsCount} onChange={(event) => {
              const nextCount = event.target.checked ? index + 1 : index;
              commit(items, "AMS configuration saved.", nextCount);
            }} /> AMS {unit} ({unit}1–{unit}4)
          </label>
        ))}
      </fieldset>
      <div className="filament-shared-sync">
        <button type="button" disabled={!ready || disabled || syncing} onClick={() => void saveSharedRegister()}>Replace shared register</button>
        <button type="button" disabled={!ready || disabled || syncing} onClick={() => void loadSharedRegister()}>Load shared register here</button>
        <span>The shared copy is one register for everyone. Saving replaces it; loading replaces this device’s local register.</span>
      </div>
      <div className="filament-backup">
        <button type="button" disabled={!ready || disabled} onClick={exportFile}>Export backup</button>
        <label className={disabled || !ready ? "disabled" : ""}>Import / merge backup
          <input className="sr-only" type="file" accept=".json,application/json" disabled={!ready || disabled} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void importFile(file);
          }} />
        </label>
      </div>
      <div className="filament-paste">
        <label htmlFor="filament-clipboard">Paste copied Bambu Lab filament list</label>
        <textarea id="filament-clipboard" rows={5} value={clipboardText} disabled={disabled || !ready} placeholder="Paste the copied filament details here…" onChange={(event) => setClipboardText(event.target.value)} />
        <button type="button" disabled={disabled || !ready || !clipboardText.trim()} onClick={importPastedList}>Import pasted list</button>
        <span>Reads color, product code and AMS slot. Each listed entry adds one spool; the displayed gram amount is ignored.</span>
      </div>
      <form className="filament-form" onSubmit={submit}>
        <label>Material
          <select value={draft.material} disabled={disabled} onChange={(event) => setDraft({ ...draft, material: event.target.value as FilamentMaterial })}>
            {filamentMaterials.map((material) => <option key={material}>{material}</option>)}
          </select>
        </label>
        <label>Color / product name
          <input value={draft.name} maxLength={80} required disabled={disabled} placeholder="e.g. PLA Basic Jade White" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <label>Hex color
          <span className="filament-hex"><input type="color" value={draft.hex} disabled={disabled} onChange={(event) => setDraft({ ...draft, hex: event.target.value.toUpperCase() })} /><input value={draft.hex} pattern="#[0-9a-fA-F]{6}" maxLength={7} required disabled={disabled} onChange={(event) => setDraft({ ...draft, hex: event.target.value })} /></span>
        </label>
        <label>Bambu product code (optional)
          <input value={draft.productCode} inputMode="numeric" pattern="[0-9]{5}" maxLength={5} disabled={disabled} placeholder="5 digits" onChange={(event) => setDraft({ ...draft, productCode: event.target.value.replace(/\D/g, "").slice(0, 5) })} />
        </label>
        <label>Spools at home
          <input type="number" min={0} max={999} step={1} value={draft.quantity} required disabled={disabled} onChange={(event) => setDraft({ ...draft, quantity: event.target.valueAsNumber })} />
        </label>
        <label>Loaded AMS slot
          <select value={draft.amsSlot} disabled={disabled} onChange={(event) => setDraft({ ...draft, amsSlot: event.target.value as AmsSlot | "" })}>
            <option value="">Not loaded</option>
            {amsSlots.map((slot) => <option key={slot} value={slot} disabled={!isEnabledAmsSlot(slot, amsCount)}>{slot}{!isEnabledAmsSlot(slot, amsCount) ? " (disabled)" : ""}</option>)}
          </select>
        </label>
        <div className="filament-form-actions">
          <button type="submit" disabled={disabled || !ready}>{editingId ? "Save changes" : "Add filament"}</button>
          {editingId && <button type="button" disabled={disabled} onClick={() => { setEditingId(null); setDraft(emptyDraft); }}>Cancel</button>}
        </div>
      </form>
      <div className="filament-list" aria-label="Registered filaments">
        {items.length === 0 && <p>No filaments registered yet.</p>}
        {items.map((item) => (
          <article className="filament-row" key={item.id}>
            <span className="filament-swatch" style={{ backgroundColor: item.hex }} aria-label={`${item.name} ${item.hex}`} />
            <div className="filament-description">
              <strong>{item.name}</strong>
              <span>{item.material}{item.productCode ? ` · ${item.productCode}` : ""} · {item.hex}</span>
            </div>
            <label>Spools<input aria-label={`${item.name} spools at home`} type="number" min={0} max={999} step={1} value={item.quantity} disabled={disabled} onChange={(event) => {
              const quantity = event.target.valueAsNumber;
              if (Number.isInteger(quantity) && quantity >= 0 && quantity <= 999) updateItem(item.id, { quantity });
            }} /></label>
            <label>AMS<select aria-label={`${item.name} loaded AMS slot`} value={item.amsSlot} disabled={disabled} onChange={(event) => updateItem(item.id, { amsSlot: event.target.value as AmsSlot | "" })}>
              <option value="">—</option>
              {amsSlots.map((slot) => <option key={slot} value={slot} disabled={!isEnabledAmsSlot(slot, amsCount)}>{slot}{!isEnabledAmsSlot(slot, amsCount) ? " (disabled)" : ""}</option>)}
            </select></label>
            <button type="button" disabled={disabled} onClick={() => edit(item)}>Edit</button>
            <button type="button" disabled={disabled} aria-label={`Remove ${item.name}`} onClick={() => commit(items.filter((entry) => entry.id !== item.id), "Filament removed.")}>Remove</button>
          </article>
        ))}
      </div>
      {message && <p className="filament-message" role="status">{message}</p>}
      {error && <p className="filament-error" role="alert">{error}</p>}
    </section>
  );
}
