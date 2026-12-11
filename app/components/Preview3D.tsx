"use client";

import { useId, useState } from "react";
import { shapePoints } from "../utils/geometry";
import type { CoasterParams, DesignSnapshot } from "../utils/types";

export default function Preview3D({ snapshot, params }: { snapshot: DesignSnapshot | null; params: CoasterParams }) {
  const mask = useId().replaceAll(":", "");
  const [bottom, setBottom] = useState(false);
  const mirrored = params.mirrorImage !== (bottom && params.doubleSided);
  const points = shapePoints({ ...params, diameter: Number.isFinite(params.diameter) ? params.diameter : 100, height: Number.isFinite(params.height) ? params.height : 80 }).map((point) => point.join(",")).join(" ");
  return (
    <section className="preview-section" aria-label="Live top-down preview">
      <div className="preview-heading"><h3>Print preview</h3><span>TOP-DOWN</span></div>
      <svg viewBox="-35 -35 670 690" className="coaster-preview" role="img" aria-label={`${bottom ? "Bottom" : "Top"} view of your coaster`}>
        <defs>
          <mask id={mask} x="0" y="0" width="600" height="600" maskUnits="userSpaceOnUse" style={{ maskType: "alpha" }}>
            <polygon points={points} fill="white" />
            {params.extendBase && snapshot?.image && <>
              <image href={snapshot.image} width="600" height="600" transform={params.mirrorImage ? "translate(600 0) scale(-1 1)" : undefined} />
              {params.doubleSided && <image href={snapshot.image} width="600" height="600" transform={params.mirrorImage ? undefined : "translate(600 0) scale(-1 1)"} />}
            </>}
          </mask>
        </defs>
        <rect x="0" y="13" width="600" height="600" fill="#a5a29b" mask={`url(#${mask})`} />
        <rect width="600" height="600" fill={params.supportColor} mask={`url(#${mask})`} />
        {snapshot?.image && (!bottom || params.doubleSided) && <image href={snapshot.image} width="600" height="600" transform={mirrored ? "translate(600 0) scale(-1 1)" : undefined} />}
        <polygon points={points} fill="none" stroke="#181813" strokeOpacity=".15" strokeWidth="2" />
      </svg>
      <div className="preview-views" role="group" aria-label="Preview side"><button type="button" className={!bottom ? "active" : ""} aria-pressed={!bottom} onClick={() => setBottom(false)}>Top</button><button type="button" className={bottom ? "active" : ""} aria-pressed={bottom} onClick={() => setBottom(true)}>Underside</button></div>
      <p className="preview-caption">{params.totalThickness || "—"} mm thick · {params.doubleSided ? "Two printed faces" : "One printed face"}</p>
    </section>
  );
}
