"use client";

import { useId, useState } from "react";
import { shapePoints } from "../utils/geometry";
import type { CoasterParams, DesignSnapshot } from "../utils/types";
import { WORKSPACE_MARGIN, WORKSPACE_SIZE } from "../utils/canvasSize";
import { previewFaceFlip } from "../utils/canvasTools";
import { physicalScale } from "../utils/geometry";
import { soundTrackRidgeLines } from "../utils/soundTrack";

export default function Preview3D({ snapshot, params }: { snapshot: DesignSnapshot | null; params: CoasterParams }) {
  const mask = useId().replaceAll(":", "");
  const clip = `${mask}-clip`;
  const [bottom, setBottom] = useState(false);
  const mirrored = previewFaceFlip(params.mirrorImage, bottom, bottom && params.doubleSided ? "back" : "front");
  const throughMirrored = previewFaceFlip(params.mirrorImage, bottom, "front");
  const backFlipHorizontal = params.sameDesignBothSides && params.sameDesignFlipHorizontal;
  const backFlipVertical = params.sameDesignBothSides && params.sameDesignFlipVertical;
  const flipTransform = (horizontal: boolean, vertical: boolean) => horizontal || vertical
    ? `translate(${horizontal ? WORKSPACE_SIZE - 2 * WORKSPACE_MARGIN : 0} ${vertical ? WORKSPACE_SIZE - 2 * WORKSPACE_MARGIN : 0}) scale(${horizontal ? -1 : 1} ${vertical ? -1 : 1})`
    : undefined;
  const frontImage = snapshot?.image;
  const backImage = params.sameDesignBothSides
    ? snapshot?.surfaceOnlyImage ?? frontImage
    : snapshot?.back ? snapshot.back.image : snapshot?.surfaceOnlyImage ?? frontImage;
  const surfaceImage = bottom && params.doubleSided ? backImage : frontImage;
  const backThroughImage = params.doubleSided && !params.sameDesignBothSides ? snapshot?.back?.throughColorImage : undefined;
  const undersideView = bottom && params.doubleSided;
  const points = shapePoints({ ...params, diameter: Number.isFinite(params.diameter) ? params.diameter : 100, height: Number.isFinite(params.height) ? params.height : 80 }).map(([x, y]) => [undersideView ? 600 - x : x, y].join(",")).join(" ");
  const frontMaskFlip = params.mirrorImage !== undersideView;
  const backMaskFlip = !frontMaskFlip !== backFlipHorizontal;
  const surfaceTransform = flipTransform(mirrored !== (bottom && backFlipHorizontal), bottom && backFlipVertical);
  const backMaskTransform = flipTransform(backMaskFlip, backFlipVertical);
  const frontMaskTransform = flipTransform(frontMaskFlip, false);
  const soundTracks = !bottom ? snapshot?.soundTracks ?? [] : [];
  const mmPerPixel = physicalScale(params) / 600;
  return (
    <section className="preview-section" aria-label="Live top-down preview">
      <div className="preview-heading"><h3>Print preview</h3><span>TOP-DOWN</span></div>
      <svg viewBox={`${-WORKSPACE_MARGIN - 35} ${-WORKSPACE_MARGIN - 35} ${WORKSPACE_SIZE + 70} ${WORKSPACE_SIZE + 90}`} className="coaster-preview" role="img" aria-label={`${bottom ? "Bottom" : "Top"} view of your coaster`}>
        <defs>
          <clipPath id={clip}><polygon points={points} /></clipPath>
          <mask id={mask} x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} maskUnits="userSpaceOnUse" style={{ maskType: "alpha" }}>
            <polygon points={points} fill="white" />
            {params.extendBase && <>
              {frontImage && <image href={frontImage} x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} transform={frontMaskTransform} />}
              {params.doubleSided && backImage && <image href={backImage} x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} transform={backMaskTransform} />}
              {snapshot?.throughColorImage && <image href={snapshot.throughColorImage} x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} transform={frontMaskTransform} />}
              {backThroughImage && <image href={backThroughImage} x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} transform={flipTransform(backMaskFlip, false)} />}
            </>}
          </mask>
        </defs>
        <rect x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN + 13} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} fill="#a5a29b" mask={`url(#${mask})`} />
        <rect x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} fill={params.supportColor} mask={`url(#${mask})`} />
        <g clipPath={!params.extendBase ? `url(#${clip})` : undefined}>
          {backThroughImage && <image href={backThroughImage} x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} transform={!throughMirrored ? "translate(600 0) scale(-1 1)" : undefined} />}
          {snapshot?.throughColorImage && <image href={snapshot.throughColorImage} x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} transform={throughMirrored ? "translate(600 0) scale(-1 1)" : undefined} />}
          {surfaceImage && (!bottom || params.doubleSided) && <image href={surfaceImage} x={-WORKSPACE_MARGIN} y={-WORKSPACE_MARGIN} width={WORKSPACE_SIZE} height={WORKSPACE_SIZE} transform={surfaceTransform} />}
        </g>
        {!bottom && soundTracks.map(({ settings, matrix }, index) => {
          const [a, b, c, d, e, f] = matrix;
          const totalLengthPx = settings.notes.reduce((sum, note) => sum + note.lengthMm, 0) / mmPerPixel;
          const widthPx = settings.widthMm / mmPerPixel;
          const transform = `matrix(${a} ${b} ${c} ${d} ${e - WORKSPACE_MARGIN} ${f - WORKSPACE_MARGIN})`;
          const ridgeLines = soundTrackRidgeLines(settings, mmPerPixel);
          const strokeWidth = Math.max(1, Math.min(5, 0.3 / mmPerPixel));
          const ridgePath = ridgeLines.map((x) => `M${x} ${-widthPx / 2}V${widthPx / 2}`).join("");
          return <g key={`${index}-${settings.color}`} transform={transform}>
            <rect x={-totalLengthPx / 2} y={-widthPx / 2} width={totalLengthPx} height={widthPx}
              fill={settings.color} fillOpacity=".24" stroke={settings.color} strokeWidth={strokeWidth * 0.7} />
            <path d={ridgePath} fill="none" stroke="#151515" strokeOpacity=".55"
              strokeWidth={strokeWidth * 2.2} />
            <path d={ridgePath} fill="none" stroke={settings.color} strokeWidth={strokeWidth} />
          </g>;
        })}
        <polygon points={points} fill="none" stroke="#181813" strokeOpacity=".15" strokeWidth="2" />
      </svg>
      <div className="preview-views" role="group" aria-label="Preview side"><button type="button" className={!bottom ? "active" : ""} aria-pressed={!bottom} onClick={() => setBottom(false)}>Top</button><button type="button" className={bottom ? "active" : ""} aria-pressed={bottom} onClick={() => setBottom(true)}>Underside</button></div>
      <p className="preview-caption">{params.totalThickness || "—"} mm thick{soundTracks.length
        ? ` · sound track raises top by up to ${Math.max(...soundTracks.map(({ settings }) => settings.ridgeHeightMm))} mm` : ""}
        {" · "}{params.doubleSided ? `Two printed faces · core ${params.coreColor}` : "One printed face"}</p>
    </section>
  );
}
