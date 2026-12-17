"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import { parseProject } from "../utils/project";
import { validateParams } from "../utils/validators";
import type { CanvasHandle, CoasterParams } from "../utils/types";

type Props = {
  canvas: RefObject<CanvasHandle | null>;
  backCanvas: RefObject<CanvasHandle | null>;
  hasBack: boolean;
  projectName: string;
  sharedProjectName: string | null;
  sharedProjectId: string | null;
  params: CoasterParams;
  colorLimit: number;
  disabled: boolean;
  onOpen: (params: CoasterParams, colorLimit: number, hasBack: boolean, name: string, sharedId: string | null) => void;
  onIdentityChange: (name: string, sharedId: string | null) => void;
};

export default function ProjectControls({ canvas, backCanvas, hasBack, projectName, sharedProjectName, sharedProjectId, params, colorLimit, disabled, onOpen, onIdentityChange }: Props) {
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const [library, setLibrary] = useState<{ id: string; name: string; kind: "project" | "3mf"; size: number }[]>([]);
  const refreshLibrary = useCallback(async () => {
    try {
      const response = await fetch("/api/library", { cache: "no-store" });
      if (!response.ok) throw new Error("Shared library is unavailable.");
      setLibrary(await response.json());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Shared library is unavailable.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/library", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Shared library is unavailable.");
        return response.json();
      })
      .then((files) => { if (active) setLibrary(files); })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Shared library is unavailable.");
      });
    window.addEventListener("coaster-library-updated", refreshLibrary);
    return () => {
      active = false;
      window.removeEventListener("coaster-library-updated", refreshLibrary);
    };
  }, [refreshLibrary]);

  function projectText() {
    if (!canvas.current) throw new Error("The editor is not ready yet.");
    const { errors } = validateParams(params);
    if (errors.length) throw new Error(`Correct the coaster settings before saving: ${errors.join(" ")}`);
    if (hasBack && !backCanvas.current) throw new Error("The back editor is not ready yet.");
    const text = JSON.stringify({ version: 1, params, colorLimit, canvas: canvas.current.getProjectCanvas(),
      ...(hasBack ? { backCanvas: backCanvas.current!.getProjectCanvas() } : {}) });
    parseProject(text);
    return text;
  }

  function save() {
    try {
      const text = projectText();
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${safeFilename(projectName)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage("Project saved to your downloads. Keep this file to edit the design later.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save this project.");
    }
  }

  async function saveToLibrary() {
    try {
      const text = projectText();
      const name = window.prompt("Name this shared project:", projectName);
      if (!name?.trim()) return;
      const updateExisting = !!sharedProjectId && name.trim() === (sharedProjectName ?? projectName);
      setWorking(true);
      const response = await fetch(updateExisting
        ? `/api/library/${encodeURIComponent(sharedProjectId)}?kind=project&name=${encodeURIComponent(name)}`
        : `/api/library?kind=project&name=${encodeURIComponent(name)}`, {
        method: updateExisting ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save this project.");
      onIdentityChange(result.name, result.id);
      setMessage(`Saved “${result.name}” to the shared library.`);
      await refreshLibrary();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save this project.");
    } finally {
      setWorking(false);
    }
  }

  async function open(file: File | undefined) {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setMessage("Project file is too large (maximum 12 MB).");
      return;
    }
    if (!canvas.current) {
      setMessage("The editor is not ready yet.");
      return;
    }
    setWorking(true);
    try {
      const project = parseProject(await file.text());
      if (!window.confirm("Open this project and replace the current design? Save it first if you want to keep it.")) return;
      if (!backCanvas.current) throw new Error("The back editor is not ready yet.");
      const previousBack = backCanvas.current.getProjectCanvas();
      await backCanvas.current.loadProjectCanvas(project.backCanvas ?? { objects: [] });
      try { await canvas.current.loadProjectCanvas(project.canvas); }
      catch (error) { await backCanvas.current.loadProjectCanvas(previousBack); throw error; }
      onOpen(project.params, project.colorLimit, project.backCanvas !== undefined, file.name.replace(/\.json$/i, ""), null);
      setMessage("Project opened.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open this project.");
    } finally {
      setWorking(false);
    }
  }

  async function openShared(id: string) {
    if (!canvas.current) return;
    setWorking(true);
    try {
      const response = await fetch(`/api/library/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not open this shared project.");
      const project = parseProject(await response.text());
      if (!window.confirm("Open this project and replace the current design? Save it first if you want to keep it.")) return;
      if (!backCanvas.current) throw new Error("The back editor is not ready yet.");
      const previousBack = backCanvas.current.getProjectCanvas();
      await backCanvas.current.loadProjectCanvas(project.backCanvas ?? { objects: [] });
      try { await canvas.current.loadProjectCanvas(project.canvas); }
      catch (error) { await backCanvas.current.loadProjectCanvas(previousBack); throw error; }
      const entry = library.find((item) => item.id === id);
      onOpen(project.params, project.colorLimit, project.backCanvas !== undefined, entry?.name ?? "coaster", id);
      setMessage("Shared project opened.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open this shared project.");
    } finally {
      setWorking(false);
    }
  }

  async function deleteShared(id: string, name: string) {
    if (!window.confirm(`Delete “${name}” from the shared library? This cannot be undone.`)) return;
    setWorking(true);
    try {
      const response = await fetch(`/api/library/${encodeURIComponent(id)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not delete this file.");
      if (sharedProjectId === id) onIdentityChange(projectName, null);
      setMessage(`Deleted “${name}” from the shared library.`);
      await refreshLibrary();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete this file.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="control-section project-controls" aria-label="Project files">
      <h3>Project</h3>
      <p>Save an editable project locally or in the shared library. Saving with the current name updates it; another name creates a separate copy.</p>
      <div>
        <button type="button" disabled={disabled || working} onClick={save}>Save project</button>
        <button type="button" disabled={disabled || working} onClick={() => void saveToLibrary()}>Save to shared library as…</button>
        <label className={disabled || working ? "disabled" : ""}>Open project
          <input className="sr-only" type="file" accept=".json,application/json" disabled={disabled || working} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void open(file);
          }} />
        </label>
      </div>
      <h4>Shared library</h4>
      <button type="button" disabled={working} onClick={() => void refreshLibrary()}>Refresh list</button>
      {library.length === 0 ? <p>No shared files yet.</p> : <ul className="library-list">
        {library.map((entry) => (
          <li key={entry.id}>
            <span>{entry.name}.{entry.kind === "project" ? "json" : "3mf"} <small>{(entry.size / 1024).toFixed(0)} KB</small></span>
            <div className="library-actions">
              {entry.kind === "project"
                ? <button type="button" disabled={disabled || working} onClick={() => void openShared(entry.id)}>Open</button>
                : <a href={`/api/library/${encodeURIComponent(entry.id)}`}>Download</a>}
              <button type="button" disabled={working} onClick={() => void deleteShared(entry.id, `${entry.name}.${entry.kind === "project" ? "json" : "3mf"}`)}>Delete</button>
            </div>
          </li>
        ))}
      </ul>}
      <p role="status">{message}</p>
    </section>
  );
}

function safeFilename(name: string) {
  const safe = name.normalize("NFKC").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim().replace(/[. ]+$/g, "");
  return (safe || "coaster").slice(0, 100);
}
