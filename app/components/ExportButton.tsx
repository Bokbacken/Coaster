"use client";

import { useEffect, useRef, useState } from "react";
import type { CoasterParams, DesignSnapshot } from "../utils/types";
import { validateParams } from "../utils/validators";
import {
  parseThreeMfProfileSet,
  selectedThreeMfProfile,
  type ThreeMfProfileSet,
} from "../utils/threeMfProfiles";

export default function ExportButton({ snapshot, params, projectName, nozzleSize, colorLimit, disabled = false, onBusyChange }: { snapshot: DesignSnapshot | null; params: CoasterParams; projectName: string; nozzleSize: number; colorLimit: number; disabled?: boolean; onBusyChange: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [profiles, setProfiles] = useState<ThreeMfProfileSet | null>(null);
  const [profileId, setProfileId] = useState("");
  const [includePrinterProfile, setIncludePrinterProfile] = useState(true);
  const [profilesReady, setProfilesReady] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const profileFile = useRef<HTMLInputElement>(null);
  const invalid = validateParams(params).errors.length > 0;
  const profile = profiles ? selectedThreeMfProfile(profiles, profileId) : null;

  useEffect(() => {
    let active = true;
    void fetch("/api/library/3mf-profiles", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load 3MF profiles.");
        return parseThreeMfProfileSet(result);
      })
      .then((loaded) => {
        if (!active) return;
        const savedId = window.localStorage.getItem("coaster-3mf-profile-id-v1") ?? "";
        const selection = loaded.profiles.some((item) => item.id === savedId) ? savedId : loaded.defaultProfileId;
        setProfiles(loaded);
        setProfileId(selection);
        setProfilesReady(true);
      })
      .catch(() => {
        if (!active) return;
        void fetch("/3mf-profiles.json", { cache: "no-store" })
          .then(async (response) => {
            if (!response.ok) throw new Error("Could not load starter profiles.");
            return parseThreeMfProfileSet(await response.json());
          })
          .then((starter) => {
            if (!active) return;
            setProfiles(starter);
            setProfileId(starter.defaultProfileId);
            setProfileMessage("Using the built-in profile; shared profile storage is unavailable.");
            setProfilesReady(true);
          })
          .catch(() => {
            if (!active) return;
            setProfileMessage("3MF profiles could not be loaded.");
            setProfilesReady(true);
          });
      });
    return () => { active = false; };
  }, []);

  async function saveProfiles(next: ThreeMfProfileSet) {
    const response = await fetch("/api/library/3mf-profiles", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Could not save shared 3MF profiles.");
    const validated = parseThreeMfProfileSet(result);
    setProfiles(validated);
    return validated;
  }

  function downloadProfiles() {
    if (!profiles) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(profiles, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "coaster-3mf-profiles.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setProfileMessage("3MF profile JSON downloaded. Edit it and import it to add or change profiles.");
  }

  async function importProfiles(file?: File) {
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error("The 3MF profiles file is too large (maximum 1 MB).");
      const imported = parseThreeMfProfileSet(await file.text());
      const saved = await saveProfiles(imported);
      setProfileId(saved.defaultProfileId);
      window.localStorage.setItem("coaster-3mf-profile-id-v1", saved.defaultProfileId);
      setProfileMessage(`Saved ${saved.profiles.length} profiles to the shared library; default profile selected.`);
    } catch (error) {
      setProfileMessage(error instanceof Error ? error.message : "Could not import 3MF profiles.");
    } finally {
      if (profileFile.current) profileFile.current.value = "";
    }
  }

  async function setDefaultProfile() {
    if (!profiles || !profileId || profiles.defaultProfileId === profileId) return;
    try {
      const saved = await saveProfiles({ ...profiles, defaultProfileId: profileId });
      setProfileMessage(`“${selectedThreeMfProfile(saved, profileId).name}” is now the shared default profile.`);
    } catch (error) {
      setProfileMessage(error instanceof Error ? error.message : "Could not update the default profile.");
    }
  }

  async function exportFile(toLibrary = false) {
    if (busy || disabled || invalid || !snapshot || (includePrinterProfile && !profile)) return;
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
      const blob = await generateCoaster3MF(meshes, params, {
        nozzleSize, projectName: exportName, profile: includePrinterProfile ? profile ?? undefined : undefined,
        includePrinterProfile,
      });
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
      <section className="three-mf-profiles" aria-label="3MF printer profiles">
        <h3>3MF printer profile</h3>
        <label className="profile-toggle"><input type="checkbox" checked={includePrinterProfile} disabled={busy} onChange={(event) => setIncludePrinterProfile(event.target.checked)} />
          Include printer, process and filament profile metadata</label>
        <label>Profile<select aria-label="3MF profile" disabled={!includePrinterProfile || !profilesReady || !profiles || busy} value={profile?.id ?? ""} onChange={(event) => {
          setProfileId(event.target.value);
          window.localStorage.setItem("coaster-3mf-profile-id-v1", event.target.value);
        }}>
          {profiles?.profiles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {includePrinterProfile && profile && <p>{profile.machine.model} · {profile.machine.bedType} · {profile.process.settingsId} · {profile.filament.settingsId}</p>}
        <div className="three-mf-profile-actions">
          <button type="button" disabled={!includePrinterProfile || !profiles || !profile || profile.id === profiles.defaultProfileId || busy} onClick={() => void setDefaultProfile()}>Set as shared default</button>
          <button type="button" disabled={!includePrinterProfile || !profiles || busy} onClick={downloadProfiles}>Download JSON</button>
          <button type="button" disabled={!includePrinterProfile || !profilesReady || busy} onClick={() => profileFile.current?.click()}>Import JSON</button>
          <input ref={profileFile} type="file" accept=".json,application/json" hidden onChange={(event) => void importProfiles(event.target.files?.[0])} />
        </div>
        <p className="export-status" role="status">{profileMessage}</p>
        <small>{includePrinterProfile
          ? "JSON profiles live in the shared library. Edit a downloaded file to add profiles or change slicer settings. Auxiliary cooling fan speed is always exported as 0 for every filament color."
          : "The 3MF will omit printer, process, filament and cooling settings. Choose a printer profile in your slicer."}</small>
      </section>
      <button type="button" className="export-button" disabled={busy || disabled || invalid || !snapshot || (includePrinterProfile && !profile)} onClick={() => void exportFile()}>{busy ? <><span className="spinner" /> Generating…</> : <><span aria-hidden="true">↧</span> Export as 3MF <span aria-hidden="true">↗</span></>}</button>
      <button type="button" className="export-library-button" disabled={busy || disabled || invalid || !snapshot || (includePrinterProfile && !profile)} onClick={() => void exportFile(true)}>Save 3MF to shared library</button>
      <p className={`export-status ${failed ? "error" : ""}`} role="status">{message}</p>
    </div>
  );
}
