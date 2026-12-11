"use client";

import { useState, type RefObject } from "react";
import { parseProject } from "../utils/project";
import { validateParams } from "../utils/validators";
import type { CanvasHandle, CoasterParams } from "../utils/types";

type Props = {
  canvas: RefObject<CanvasHandle | null>;
  params: CoasterParams;
  colorLimit: number;
  disabled: boolean;
  onOpen: (params: CoasterParams, colorLimit: number) => void;
};

export default function ProjectControls({ canvas, params, colorLimit, disabled, onOpen }: Props) {
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);

  function save() {
    try {
      if (!canvas.current) throw new Error("The editor is not ready yet.");
      const { errors } = validateParams(params);
      if (errors.length) throw new Error(`Correct the coaster settings before saving: ${errors.join(" ")}`);
      const text = JSON.stringify({ version: 1, params, colorLimit, canvas: canvas.current.getProjectCanvas() });
      parseProject(text);
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `coaster-project-${Date.now()}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage("Project saved to your downloads. Keep this file to edit the design later.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save this project.");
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
      await canvas.current.loadProjectCanvas(project.canvas);
      onOpen(project.params, project.colorLimit);
      setMessage("Project opened.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open this project.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="control-section project-controls" aria-label="Project files">
      <h3>Project</h3>
      <p>Save an editable project separately from your printable 3MF.</p>
      <div>
        <button type="button" disabled={disabled || working} onClick={save}>Save project</button>
        <label className={disabled || working ? "disabled" : ""}>Open project
          <input className="sr-only" type="file" accept=".json,application/json" disabled={disabled || working} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void open(file);
          }} />
        </label>
      </div>
      <p role="status">{message}</p>
    </section>
  );
}
