import React, { useMemo } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import type { SceneObject } from '../../types';

interface PreviewGrid2x2Props {
  objects: SceneObject[];
  label?: string;
  compact?: boolean;
  fillHeight?: boolean;
  className?: string;
}

interface ViewportBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  maxZ: number;
}

function isFloorBackdrop(obj: SceneObject): boolean {
  return (
    obj.type === 'MESH' &&
    (obj.dimensions[0] >= 5 || obj.dimensions[1] >= 5)
  );
}

function computeViewportBounds(objects: SceneObject[]): ViewportBounds {
  let minX = -2.4;
  let maxX = 2.4;
  let minY = -3.1;
  let maxY = 2.5;
  let maxZ = 3.2;

  for (const obj of objects) {
    if (isFloorBackdrop(obj)) continue;
    const [x, y, z] = obj.location;
    const [dx, dy, dz] = obj.dimensions;
    minX = Math.min(minX, x - dx / 2 - 0.35);
    maxX = Math.max(maxX, x + dx / 2 + 0.35);
    minY = Math.min(minY, y - dy / 2 - 0.35);
    maxY = Math.max(maxY, y + dy / 2 + 0.35);
    maxZ = Math.max(maxZ, z + dz / 2 + 0.35);
  }

  return { minX, maxX, minY, maxY, maxZ };
}

function getMeshColors(obj: SceneObject): {
  topFill: string;
  leftFill: string;
  rightFill: string;
  orthoFill: string;
  stroke: string;
  strokeWidth: number;
} {
  if (obj.selectedInViewport) {
    return {
      topFill: 'rgba(245, 121, 42, 0.24)',
      leftFill: 'rgba(245, 121, 42, 0.16)',
      rightFill: 'rgba(245, 121, 42, 0.11)',
      orthoFill: 'rgba(245, 121, 42, 0.18)',
      stroke: '#F5792A',
      strokeWidth: 1.25,
    };
  }

  if (obj.collectionId === 'col_env') {
    return {
      topFill: 'rgba(51, 65, 85, 0.28)',
      leftFill: 'rgba(30, 41, 59, 0.24)',
      rightFill: 'rgba(15, 23, 42, 0.24)',
      orthoFill: 'rgba(51, 65, 85, 0.22)',
      stroke: '#475569',
      strokeWidth: 0.85,
    };
  }

  if (obj.collectionId === 'col_props') {
    return {
      topFill: 'rgba(56, 189, 248, 0.20)',
      leftFill: 'rgba(56, 189, 248, 0.14)',
      rightFill: 'rgba(56, 189, 248, 0.09)',
      orthoFill: 'rgba(56, 189, 248, 0.16)',
      stroke: '#7DD3FC',
      strokeWidth: 1,
    };
  }

  return {
    topFill: 'rgba(148, 163, 184, 0.28)',
    leftFill: 'rgba(100, 116, 139, 0.22)',
    rightFill: 'rgba(71, 85, 105, 0.22)',
    orthoFill: 'rgba(148, 163, 184, 0.20)',
    stroke: '#94A3B8',
    strokeWidth: 1,
  };
}

export const PreviewGrid2x2: React.FC<PreviewGrid2x2Props> = ({
  objects,
  label,
  compact = false,
  fillHeight = false,
  className = '',
}) => {
  const { t } = useI18n();
  const bounds = useMemo(() => computeViewportBounds(objects), [objects]);
  const hasFloor = useMemo(() => objects.some(isFloorBackdrop), [objects]);

  const W = 220;
  const H = compact ? 104 : 132;
  const pad = 12;

  // Isometric camera projection helper
  const isoAngle = (32 * Math.PI) / 180;
  const cosA = Math.cos(isoAngle);
  const sinA = Math.sin(isoAngle);
  const isoSpan = Math.max(
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY,
    bounds.maxZ * 1.4
  );
  const isoScale = (Math.min(W, H * 1.55) / Math.max(4.5, isoSpan)) * 0.72;
  const isoCx = W * 0.5;
  const isoCy = H * 0.74;

  const projectIso = (x: number, y: number, z: number): [number, number] => {
    const rx = x * cosA - y * sinA;
    const ry = x * sinA + y * cosA;
    const sx = isoCx + rx * isoScale;
    const sy = isoCy - (z * 0.96 + ry * 0.44) * isoScale;
    return [sx, sy];
  };

  // Top-down XY projection helper
  const topSpanX = bounds.maxX - bounds.minX;
  const topSpanY = bounds.maxY - bounds.minY;
  const topScale = Math.min((W - pad * 2) / topSpanX, (H - pad * 2) / topSpanY);
  const topMidX = (bounds.minX + bounds.maxX) / 2;
  const topMidY = (bounds.minY + bounds.maxY) / 2;
  const projectTop = (x: number, y: number): [number, number] => [
    W / 2 + (x - topMidX) * topScale,
    H / 2 - (y - topMidY) * topScale,
  ];

  // Front XZ projection helper
  const frontSpanX = bounds.maxX - bounds.minX;
  const frontScale = Math.min(
    (W - pad * 2) / frontSpanX,
    (H - pad * 2 - 4) / bounds.maxZ
  );
  const frontMidX = (bounds.minX + bounds.maxX) / 2;
  const projectFront = (x: number, z: number): [number, number] => [
    W / 2 + (x - frontMidX) * frontScale,
    H - pad - z * frontScale,
  ];

  // Side YZ projection helper
  const sideSpanY = bounds.maxY - bounds.minY;
  const sideScale = Math.min(
    (W - pad * 2) / sideSpanY,
    (H - pad * 2 - 4) / bounds.maxZ
  );
  const sideMidY = (bounds.minY + bounds.maxY) / 2;
  const projectSide = (y: number, z: number): [number, number] => [
    W / 2 + (y - sideMidY) * sideScale,
    H - pad - z * sideScale,
  ];

  const sortedForIso = useMemo(() => {
    return objects
      .filter((obj) => !isFloorBackdrop(obj))
      .map((obj) => {
        const [x, y, z] = obj.location;
        const depth = x * sinA + y * cosA - z * 0.12;
        return { obj, depth };
      })
      .sort((a, b) => b.depth - a.depth);
  }, [objects, cosA, sinA]);

  const nonFloorObjects = useMemo(
    () => objects.filter((obj) => !isFloorBackdrop(obj)),
    [objects]
  );

  const renderIsoBox = (obj: SceneObject) => {
    const [cx, cy, cz] = obj.location;
    const dx = Math.max(0.08, obj.dimensions[0]);
    const dy = Math.max(0.08, obj.dimensions[1]);
    const dz = Math.max(0.05, obj.dimensions[2]);
    const x0 = cx - dx / 2;
    const x1 = cx + dx / 2;
    const y0 = cy - dy / 2;
    const y1 = cy + dy / 2;
    const z0 = Math.max(0, cz - dz / 2);
    const z1 = Math.max(z0 + 0.04, cz + dz / 2);

    const p000 = projectIso(x0, y0, z0);
    const p100 = projectIso(x1, y0, z0);
    const p110 = projectIso(x1, y1, z0);
    const p010 = projectIso(x0, y1, z0);
    const p001 = projectIso(x0, y0, z1);
    const p101 = projectIso(x1, y0, z1);
    const p111 = projectIso(x1, y1, z1);
    const p011 = projectIso(x0, y1, z1);

    const pts = (coords: [number, number][]) =>
      coords.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ');

    const colors = getMeshColors(obj);

    return (
      <g key={obj.id}>
        {/* Back/left visible side */}
        <polygon
          points={pts([p000, p010, p011, p001])}
          fill={colors.leftFill}
          stroke={colors.stroke}
          strokeWidth={colors.strokeWidth * 0.85}
          strokeLinejoin="round"
        />
        {/* Front visible side */}
        <polygon
          points={pts([p000, p100, p101, p001])}
          fill={colors.rightFill}
          stroke={colors.stroke}
          strokeWidth={colors.strokeWidth * 0.9}
          strokeLinejoin="round"
        />
        {/* Right visible side */}
        <polygon
          points={pts([p100, p110, p111, p101])}
          fill={colors.leftFill}
          stroke={colors.stroke}
          strokeWidth={colors.strokeWidth * 0.85}
          strokeLinejoin="round"
        />
        {/* Top face */}
        <polygon
          points={pts([p001, p101, p111, p011])}
          fill={colors.topFill}
          stroke={colors.stroke}
          strokeWidth={colors.strokeWidth}
          strokeLinejoin="round"
        />
      </g>
    );
  };

  const renderOrthoBox = (
    obj: SceneObject,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ) => {
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const width = Math.max(3, Math.abs(x2 - x1));
    const height = Math.max(3, Math.abs(y2 - y1));
    const colors = getMeshColors(obj);

    return (
      <rect
        key={obj.id}
        x={left}
        y={top}
        width={width}
        height={height}
        fill={colors.orthoFill}
        stroke={colors.stroke}
        strokeWidth={colors.strokeWidth}
        rx={0.75}
      />
    );
  };

  const renderLightMarker = (
    id: string,
    x: number,
    y: number,
    tx: number,
    ty: number,
    selected: boolean,
    energy?: number
  ) => {
    const stroke = selected ? '#F5792A' : '#F59E0B';
    return (
      <g key={id}>
        <line
          x1={x}
          y1={y}
          x2={tx}
          y2={ty}
          stroke={stroke}
          strokeOpacity={0.45}
          strokeWidth={0.9}
          strokeDasharray="3 2"
        />
        <circle cx={x} cy={y} r={5.5} fill="#F59E0B" fillOpacity={0.18} />
        <polygon
          points={`${x},${y - 3.6} ${x + 3.6},${y} ${x},${y + 3.6} ${x - 3.6},${y}`}
          fill="#F59E0B"
          stroke={selected ? '#FFF7ED' : '#FDE68A'}
          strokeWidth={0.8}
        />
        {!compact && typeof energy === 'number' && (
          <text
            x={x + 6}
            y={y + 3}
            fill="#FCD34D"
            fontSize="7.5"
            fontFamily="monospace"
          >
            {Math.round(energy)}W
          </text>
        )}
      </g>
    );
  };

  const renderCameraMarker = (
    id: string,
    x: number,
    y: number,
    tx: number,
    ty: number,
    selected: boolean
  ) => {
    const angle = Math.atan2(ty - y, tx - x);
    const len = 11;
    const spread = 0.45;
    const lx = x + Math.cos(angle - spread) * len;
    const ly = y + Math.sin(angle - spread) * len;
    const rx = x + Math.cos(angle + spread) * len;
    const ry = y + Math.sin(angle + spread) * len;
    const stroke = selected ? '#F5792A' : '#A78BFA';

    return (
      <g key={id}>
        <polygon
          points={`${x},${y} ${lx},${ly} ${rx},${ry}`}
          fill={stroke}
          fillOpacity={0.2}
          stroke={stroke}
          strokeWidth={1}
          strokeLinejoin="round"
        />
        <circle cx={x} cy={y} r={2.2} fill={stroke} />
      </g>
    );
  };

  const renderEmptyMarker = (id: string, x: number, y: number, selected: boolean) => {
    const stroke = selected ? '#F5792A' : '#94A3B8';
    return (
      <g key={id}>
        <line x1={x - 4} y1={y} x2={x + 4} y2={y} stroke={stroke} strokeWidth={1} />
        <line x1={x} y1={y - 4} x2={x} y2={y + 4} stroke={stroke} strokeWidth={1} />
      </g>
    );
  };

  const isoFloorGrid = useMemo(() => {
    const lines: React.ReactNode[] = [];
    for (let i = -2; i <= 2; i += 1) {
      const [ax, ay] = projectIso(i, -2, 0);
      const [bx, by] = projectIso(i, 2, 0);
      lines.push(
        <line
          key={`gx_${i}`}
          x1={ax}
          y1={ay}
          x2={bx}
          y2={by}
          stroke={i === 0 ? '#22C55E' : '#1E2534'}
          strokeOpacity={i === 0 ? 0.38 : 0.9}
          strokeWidth={i === 0 ? 1 : 0.7}
        />
      );
      const [cx, cy] = projectIso(-2, i, 0);
      const [dx, dy] = projectIso(2, i, 0);
      lines.push(
        <line
          key={`gy_${i}`}
          x1={cx}
          y1={cy}
          x2={dx}
          y2={dy}
          stroke={i === 0 ? '#EF4444' : '#1E2534'}
          strokeOpacity={i === 0 ? 0.38 : 0.9}
          strokeWidth={i === 0 ? 1 : 0.7}
        />
      );
    }
    return lines;
  }, [isoScale, isoCx, isoCy]);

  const targetIso = projectIso(0, 0, 0.75);
  const targetTop = projectTop(0, 0);
  const targetFront = projectFront(0, 0.75);
  const targetSide = projectSide(0, 0.75);

  const [topZeroX, topZeroY] = projectTop(0, 0);
  const [frontZeroX, frontZeroY] = projectFront(0, 0);
  const [sideZeroX, sideZeroY] = projectSide(0, 0);

  const svgClassName = fillHeight
    ? 'w-full h-full block'
    : 'w-full h-auto block';

  return (
    <div
      className={`w-full ${fillHeight ? 'h-full flex flex-col min-h-0' : ''} ${className}`}
    >
      {label && (
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#8C96AA] shrink-0">
          <span className="truncate font-medium text-[#CBD3E1]">{label}</span>
          <span className="font-mono tabular-nums text-[#7E899E] shrink-0">
            {objects.length} {t('common.objectsShort')}
          </span>
        </div>
      )}

      <div
        className={`grid grid-cols-2 gap-1.5 ${
          fillHeight ? 'grid-rows-2 flex-1 min-h-0' : ''
        }`}
      >
        {/* Cell 1: CAMERA (Isometric Perspective) */}
        <div className="rounded-md bg-[#0D1016] border border-[#222836] overflow-hidden relative min-h-0">
          <div className="absolute top-1 left-1.5 z-10 pointer-events-none flex items-center gap-1.5 text-[9.5px] font-mono tracking-tight text-[#8C96AA]">
            <span className="font-semibold text-[#CBD3E1]">{t('preview2x2.camLabel')}</span>
            <span className="text-[#5B657A]">PERSP</span>
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="xMidYMid meet"
            className={svgClassName}
            role="img"
            aria-label={t('preview2x2.camAria')}
          >
            {hasFloor && (
              <polygon
                points={[
                  projectIso(-2.2, -2.2, 0),
                  projectIso(2.2, -2.2, 0),
                  projectIso(2.2, 2.2, 0),
                  projectIso(-2.2, 2.2, 0),
                ]
                  .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
                  .join(' ')}
                fill="#131823"
                stroke="#232B3B"
                strokeWidth={0.8}
              />
            )}
            {isoFloorGrid}
            {sortedForIso.map(({ obj }) => {
              if (obj.type === 'MESH') return renderIsoBox(obj);
              const [sx, sy] = projectIso(
                obj.location[0],
                obj.location[1],
                obj.location[2]
              );
              if (obj.type === 'LIGHT') {
                return renderLightMarker(
                  obj.id,
                  sx,
                  sy,
                  targetIso[0],
                  targetIso[1],
                  obj.selectedInViewport,
                  obj.energy
                );
              }
              if (obj.type === 'CAMERA') {
                return renderCameraMarker(
                  obj.id,
                  sx,
                  sy,
                  targetIso[0],
                  targetIso[1],
                  obj.selectedInViewport
                );
              }
              return renderEmptyMarker(obj.id, sx, sy, obj.selectedInViewport);
            })}
          </svg>
        </div>

        {/* Cell 2: TOP (Z) — Top-down XY */}
        <div className="rounded-md bg-[#0D1016] border border-[#222836] overflow-hidden relative min-h-0">
          <div className="absolute top-1 left-1.5 z-10 pointer-events-none flex items-center gap-1.5 text-[9.5px] font-mono tracking-tight text-[#8C96AA]">
            <span className="font-semibold text-[#CBD3E1]">{t('preview2x2.topLabel')}</span>
            <span className="text-[#5B657A]">XY</span>
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="xMidYMid meet"
            className={svgClassName}
            role="img"
            aria-label={t('preview2x2.topAria')}
          >
            {/* Subtle ortho grid */}
            <line
              x1={0}
              y1={topZeroY}
              x2={W}
              y2={topZeroY}
              stroke="#EF4444"
              strokeOpacity={0.35}
              strokeWidth={0.9}
            />
            <line
              x1={topZeroX}
              y1={0}
              x2={topZeroX}
              y2={H}
              stroke="#22C55E"
              strokeOpacity={0.35}
              strokeWidth={0.9}
            />
            {hasFloor && (
              <rect
                x={projectTop(-2.2, 2.2)[0]}
                y={projectTop(-2.2, 2.2)[1]}
                width={Math.abs(projectTop(2.2, 2.2)[0] - projectTop(-2.2, 2.2)[0])}
                height={Math.abs(projectTop(-2.2, -2.2)[1] - projectTop(-2.2, 2.2)[1])}
                fill="#131823"
                fillOpacity={0.55}
                stroke="#222A3A"
                strokeWidth={0.8}
              />
            )}
            {nonFloorObjects.map((obj) => {
              const [cx, cy] = obj.location;
              if (obj.type === 'MESH') {
                const [x1, y1] = projectTop(
                  cx - obj.dimensions[0] / 2,
                  cy + obj.dimensions[1] / 2
                );
                const [x2, y2] = projectTop(
                  cx + obj.dimensions[0] / 2,
                  cy - obj.dimensions[1] / 2
                );
                return renderOrthoBox(obj, x1, y1, x2, y2);
              }
              const [sx, sy] = projectTop(cx, cy);
              if (obj.type === 'LIGHT') {
                return renderLightMarker(
                  obj.id,
                  sx,
                  sy,
                  targetTop[0],
                  targetTop[1],
                  obj.selectedInViewport,
                  obj.energy
                );
              }
              if (obj.type === 'CAMERA') {
                return renderCameraMarker(
                  obj.id,
                  sx,
                  sy,
                  targetTop[0],
                  targetTop[1],
                  obj.selectedInViewport
                );
              }
              return renderEmptyMarker(obj.id, sx, sy, obj.selectedInViewport);
            })}
          </svg>
        </div>

        {/* Cell 3: FRONT (Y) — Front XZ */}
        <div className="rounded-md bg-[#0D1016] border border-[#222836] overflow-hidden relative min-h-0">
          <div className="absolute top-1 left-1.5 z-10 pointer-events-none flex items-center gap-1.5 text-[9.5px] font-mono tracking-tight text-[#8C96AA]">
            <span className="font-semibold text-[#CBD3E1]">{t('preview2x2.frontLabel')}</span>
            <span className="text-[#5B657A]">XZ</span>
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="xMidYMid meet"
            className={svgClassName}
            role="img"
            aria-label={t('preview2x2.frontAria')}
          >
            <line
              x1={0}
              y1={frontZeroY}
              x2={W}
              y2={frontZeroY}
              stroke="#EF4444"
              strokeOpacity={0.42}
              strokeWidth={1}
            />
            <line
              x1={frontZeroX}
              y1={0}
              x2={frontZeroX}
              y2={H}
              stroke="#3B82F6"
              strokeOpacity={0.32}
              strokeWidth={0.9}
            />
            {nonFloorObjects.map((obj) => {
              const [cx, , cz] = obj.location;
              if (obj.type === 'MESH') {
                const zBottom = Math.max(0, cz - obj.dimensions[2] / 2);
                const zTop = Math.max(zBottom + 0.04, cz + obj.dimensions[2] / 2);
                const [x1, y1] = projectFront(cx - obj.dimensions[0] / 2, zTop);
                const [x2, y2] = projectFront(cx + obj.dimensions[0] / 2, zBottom);
                return renderOrthoBox(obj, x1, y1, x2, y2);
              }
              const [sx, sy] = projectFront(cx, cz);
              if (obj.type === 'LIGHT') {
                return renderLightMarker(
                  obj.id,
                  sx,
                  sy,
                  targetFront[0],
                  targetFront[1],
                  obj.selectedInViewport,
                  obj.energy
                );
              }
              if (obj.type === 'CAMERA') {
                return renderCameraMarker(
                  obj.id,
                  sx,
                  sy,
                  targetFront[0],
                  targetFront[1],
                  obj.selectedInViewport
                );
              }
              return renderEmptyMarker(obj.id, sx, sy, obj.selectedInViewport);
            })}
          </svg>
        </div>

        {/* Cell 4: SIDE (X) — Side YZ */}
        <div className="rounded-md bg-[#0D1016] border border-[#222836] overflow-hidden relative min-h-0">
          <div className="absolute top-1 left-1.5 z-10 pointer-events-none flex items-center gap-1.5 text-[9.5px] font-mono tracking-tight text-[#8C96AA]">
            <span className="font-semibold text-[#CBD3E1]">{t('preview2x2.sideLabel')}</span>
            <span className="text-[#5B657A]">YZ</span>
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="xMidYMid meet"
            className={svgClassName}
            role="img"
            aria-label={t('preview2x2.sideAria')}
          >
            <line
              x1={0}
              y1={sideZeroY}
              x2={W}
              y2={sideZeroY}
              stroke="#22C55E"
              strokeOpacity={0.42}
              strokeWidth={1}
            />
            <line
              x1={sideZeroX}
              y1={0}
              x2={sideZeroX}
              y2={H}
              stroke="#3B82F6"
              strokeOpacity={0.32}
              strokeWidth={0.9}
            />
            {nonFloorObjects.map((obj) => {
              const [, cy, cz] = obj.location;
              if (obj.type === 'MESH') {
                const zBottom = Math.max(0, cz - obj.dimensions[2] / 2);
                const zTop = Math.max(zBottom + 0.04, cz + obj.dimensions[2] / 2);
                const [x1, y1] = projectSide(cy - obj.dimensions[1] / 2, zTop);
                const [x2, y2] = projectSide(cy + obj.dimensions[1] / 2, zBottom);
                return renderOrthoBox(obj, x1, y1, x2, y2);
              }
              const [sx, sy] = projectSide(cy, cz);
              if (obj.type === 'LIGHT') {
                return renderLightMarker(
                  obj.id,
                  sx,
                  sy,
                  targetSide[0],
                  targetSide[1],
                  obj.selectedInViewport,
                  obj.energy
                );
              }
              if (obj.type === 'CAMERA') {
                return renderCameraMarker(
                  obj.id,
                  sx,
                  sy,
                  targetSide[0],
                  targetSide[1],
                  obj.selectedInViewport
                );
              }
              return renderEmptyMarker(obj.id, sx, sy, obj.selectedInViewport);
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
