import React, { useMemo, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { SampledTrack } from '../sim/trackSystem';
import type { RecentSectorAlert, SectorSplitSnapshot } from '../types/sim';

export interface RemoteMapBlip {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
}

interface TrackMapOverlayProps {
  sampledTrack: SampledTrack;
  trackName: string;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  progress: number;
  surface: 'asphalt' | 'curb' | 'offtrack';
  sectors: [SectorSplitSnapshot, SectorSplitSnapshot, SectorSplitSnapshot];
  currentSector: 1 | 2 | 3;
  recentSector: RecentSectorAlert | null;
  ghostPos: { x: number; z: number } | null;
  remoteBlips: RemoteMapBlip[];
  compact?: boolean;
}

function formatSectorDelta(deltaMs: number | null, lastTimeMs: number | null): string {
  if (deltaMs !== null) {
    const sign = deltaMs <= 0 ? '-' : '+';
    return `${sign}${(Math.abs(deltaMs) / 1000).toFixed(2)}s`;
  }
  if (lastTimeMs !== null) {
    return `${(lastTimeMs / 1000).toFixed(2)}s`;
  }
  return '--';
}

function formatCheckpointTag(sector: 1 | 2 | 3, split: SectorSplitSnapshot): string {
  if (split.deltaMs !== null) {
    const sign = split.deltaMs <= 0 ? '-' : '+';
    return `S${sector} ${sign}${(Math.abs(split.deltaMs) / 1000).toFixed(2)}`;
  }
  if (split.lastTimeMs !== null) {
    return `S${sector} ${(split.lastTimeMs / 1000).toFixed(1)}s`;
  }
  return `S${sector}`;
}

function getSectorColor(
  split: SectorSplitSnapshot,
  isCurrent: boolean,
): { stroke: string; badgeBorder: string; text: string; dot: string } {
  if (split.deltaMs !== null && split.deltaMs <= 0) {
    return {
      stroke: '#10b981',
      badgeBorder: '#34d399',
      text: '#6ee7b7',
      dot: '#10b981',
    };
  }
  if (split.deltaMs !== null && split.deltaMs > 0) {
    return {
      stroke: '#f43f5e',
      badgeBorder: '#fb7185',
      text: '#fda4af',
      dot: '#f43f5e',
    };
  }
  if (split.lastTimeMs !== null) {
    return {
      stroke: '#38bdf8',
      badgeBorder: '#38bdf8',
      text: '#7dd3fc',
      dot: '#38bdf8',
    };
  }
  if (isCurrent) {
    return {
      stroke: '#f59e0b',
      badgeBorder: '#fbbf24',
      text: '#fde68a',
      dot: '#f59e0b',
    };
  }
  return {
    stroke: '#64748b',
    badgeBorder: '#475569',
    text: '#94a3b8',
    dot: '#94a3b8',
  };
}

export const TrackMapOverlay: React.FC<TrackMapOverlayProps> = ({
  sampledTrack,
  trackName,
  playerX,
  playerZ,
  playerYaw,
  progress,
  surface,
  sectors,
  currentSector,
  recentSector,
  ghostPos,
  remoteBlips,
  compact = false,
}) => {
  const [expanded, setExpanded] = useState(false);

  const viewSize = 180;
  const mapGeom = useMemo(() => {
    const samples = sampledTrack.samples;
    const n = samples.length;
    if (n < 3) {
      return {
        path: '',
        sectorPaths: ['', '', ''] as [string, string, string],
        startLine: null as { x1: number; y1: number; x2: number; y2: number } | null,
        checkpoints: [] as Array<{
          sector: 1 | 2 | 3;
          cx: number;
          cy: number;
          tick: { x1: number; y1: number; x2: number; y2: number };
          bx: number;
          by: number;
        }>,
        dirArrow: null as { x: number; y: number; deg: number } | null,
        toSvg: (_x: number, _z: number) => ({ x: viewSize * 0.5, y: viewSize * 0.5 }),
      };
    }

    const pts = samples.filter((_, idx) => idx % 2 === 0).map((s) => s.point);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    const span = Math.max(maxX - minX, maxZ - minZ, 24);
    const pad = 26;
    const drawSpan = viewSize - pad * 2;
    const scale = drawSpan / span;
    const offX = pad + (drawSpan - (maxX - minX) * scale) * 0.5;
    const offZ = pad + (drawSpan - (maxZ - minZ) * scale) * 0.5;

    const toSvg = (wx: number, wz: number) => ({
      x: offX + (wx - minX) * scale,
      y: offZ + (wz - minZ) * scale,
    });

    const path =
      pts
        .map((p, i) => {
          const pt = toSvg(p.x, p.z);
          return `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
        })
        .join(' ') + ' Z';

    const idx1 = Math.floor(n / 3);
    const idx2 = Math.floor((n * 2) / 3);

    const buildSegmentPath = (startIdx: number, endIdx: number, closeToZero = false) => {
      const indices: number[] = [];
      for (let i = startIdx; i <= endIdx; i += 2) {
        indices.push(i);
      }
      if (indices[indices.length - 1] !== endIdx) {
        indices.push(endIdx);
      }
      if (closeToZero) {
        indices.push(0);
      }
      return indices
        .map((idx, pos) => {
          const s = samples[idx % n];
          const pt = toSvg(s.point.x, s.point.z);
          return `${pos === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
        })
        .join(' ');
    };

    const sectorPaths: [string, string, string] = [
      buildSegmentPath(0, idx1, false),
      buildSegmentPath(idx1, idx2, false),
      buildSegmentPath(idx2, n - 1, true),
    ];

    // Track centroid in SVG coordinates to orient checkpoint badges outward
    let sumX = 0;
    let sumY = 0;
    for (const p of pts) {
      const sp = toSvg(p.x, p.z);
      sumX += sp.x;
      sumY += sp.y;
    }
    const centX = sumX / pts.length;
    const centY = sumY / pts.length;

    const makeTick = (sampleIdx: number, halfLen: number) => {
      const s = samples[sampleIdx % n];
      const c = toSvg(s.point.x, s.point.z);
      const rx = s.right.x;
      const rz = s.right.z;
      const len = Math.hypot(rx, rz) || 1;
      const nx = (rx / len) * halfLen;
      const nz = (rz / len) * halfLen;
      return { x1: c.x - nx, y1: c.y - nz, x2: c.x + nx, y2: c.y + nz };
    };

    const makeCheckpoint = (sector: 1 | 2 | 3, sampleIdx: number) => {
      const s = samples[sampleIdx % n];
      const c = toSvg(s.point.x, s.point.z);
      const rx = s.right.x;
      const rz = s.right.z;
      const len = Math.hypot(rx, rz) || 1;
      const ux = rx / len;
      const uz = rz / len;

      // Pick side pointing away from track centroid
      const outDot = (c.x - centX) * ux + (c.y - centY) * uz;
      const sign = outDot >= 0 ? 1 : -1;
      const offsetDist = 17;
      const bx = Math.max(25, Math.min(viewSize - 25, c.x + ux * sign * offsetDist));
      const by = Math.max(12, Math.min(viewSize - 12, c.y + uz * sign * offsetDist));

      return {
        sector,
        cx: c.x,
        cy: c.y,
        tick: makeTick(sampleIdx, sector === 3 ? 7.5 : 5.2),
        bx,
        by,
      };
    };

    const startLine = makeTick(0, 7.5);
    const checkpoints = [
      makeCheckpoint(1, idx1),
      makeCheckpoint(2, idx2),
      makeCheckpoint(3, 0),
    ];

    // Direction arrow slightly past start/finish
    const dirSample = samples[Math.min(n - 1, 8)];
    const dirPt = toSvg(dirSample.point.x, dirSample.point.z);
    const dirDeg = (Math.atan2(dirSample.tangent.x, -dirSample.tangent.z) * 180) / Math.PI;

    return {
      path,
      sectorPaths,
      startLine,
      checkpoints,
      dirArrow: { x: dirPt.x, y: dirPt.y, deg: dirDeg },
      toSvg,
    };
  }, [sampledTrack]);

  const playerPt = mapGeom.toSvg(playerX, playerZ);
  const playerDeg = (-playerYaw * 180) / Math.PI;
  const ghostPt = ghostPos ? mapGeom.toSvg(ghostPos.x, ghostPos.z) : null;
  const lengthKm = (sampledTrack.totalLength / 1000).toFixed(2);

  return (
    <div
      className={`bg-[#0E1117]/94 border border-white/14 rounded-xl shadow-xl transition-all ${
        compact ? 'p-1.5' : 'p-2'
      } ${
        expanded
          ? compact
            ? 'w-[186px]'
            : 'w-[242px]'
          : compact
            ? 'w-[118px]'
            : 'w-[168px] sm:w-[192px]'
      }`}
    >
      <div className="flex items-center justify-between gap-1 px-0.5 pb-1 border-b border-white/10">
        <div className="min-w-0">
          <div className={`${compact ? 'text-[9px]' : 'text-[10px]'} font-bold uppercase tracking-wider text-zinc-200 truncate`}>
            Track Map
          </div>
          {!compact && <div className="text-[9px] text-zinc-400 truncate">{trackName}</div>}
        </div>
        <button
          onClick={() => setExpanded((v) => !v)}
          title={expanded ? 'Compact Track Map' : 'Expand Track Map'}
          className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
      </div>

      <svg
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        className="w-full h-auto block mt-0.5"
        aria-label={`Track Map for ${trackName}`}
      >
        {/* Outer circuit shoulder */}
        <path
          d={mapGeom.path}
          fill="none"
          stroke="#1e293b"
          strokeWidth="12"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Base asphalt surface */}
        <path
          d={mapGeom.path}
          fill="none"
          stroke="#334155"
          strokeWidth="7.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Color-coded Sector 1, 2, 3 ribbons */}
        {mapGeom.sectorPaths.map((segPath, idx) => {
          const split = sectors[idx];
          const secNum = (idx + 1) as 1 | 2 | 3;
          const colors = getSectorColor(split, currentSector === secNum);
          return (
            <path
              key={secNum}
              d={segPath}
              fill="none"
              stroke={colors.stroke}
              strokeWidth={currentSector === secNum ? '4.2' : '3.0'}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={split.lastTimeMs !== null || currentSector === secNum ? 0.92 : 0.55}
            />
          );
        })}

        {/* Crisp racing centerline */}
        <path
          d={mapGeom.path}
          fill="none"
          stroke="#cbd5e1"
          strokeWidth="1.1"
          strokeLinejoin="round"
          opacity="0.45"
        />

        {/* Start / Finish gate line */}
        {mapGeom.startLine && (
          <line
            x1={mapGeom.startLine.x1}
            y1={mapGeom.startLine.y1}
            x2={mapGeom.startLine.x2}
            y2={mapGeom.startLine.y2}
            stroke="#f8fafc"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        )}

        {/* Checkpoint ticks, dots & delta tags around the track */}
        {mapGeom.checkpoints.map((cp) => {
          const split = sectors[cp.sector - 1];
          const colors = getSectorColor(split, currentSector === cp.sector);
          const isRecent = recentSector?.sector === cp.sector;
          const tagText = formatCheckpointTag(cp.sector, split);
          const tagWidth = Math.max(24, tagText.length * 4.8 + 8);

          return (
            <g key={cp.sector}>
              {cp.sector !== 3 && (
                <line
                  x1={cp.tick.x1}
                  y1={cp.tick.y1}
                  x2={cp.tick.x2}
                  y2={cp.tick.y2}
                  stroke={colors.badgeBorder}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              )}
              <line
                x1={cp.cx}
                y1={cp.cy}
                x2={cp.bx}
                y2={cp.by}
                stroke={colors.badgeBorder}
                strokeWidth="0.9"
                opacity="0.7"
              />
              {isRecent && (
                <circle
                  cx={cp.cx}
                  cy={cp.cy}
                  r="6.2"
                  fill="none"
                  stroke={colors.badgeBorder}
                  strokeWidth="1.4"
                  opacity="0.9"
                />
              )}
              <circle
                cx={cp.cx}
                cy={cp.cy}
                r={isRecent ? '3.4' : '2.7'}
                fill={cp.sector === 3 ? '#f8fafc' : colors.dot}
                stroke="#0b0d10"
                strokeWidth="1"
              />
              <g transform={`translate(${cp.bx.toFixed(1)}, ${cp.by.toFixed(1)})`}>
                <rect
                  x={(-tagWidth / 2).toFixed(1)}
                  y="-7"
                  width={tagWidth.toFixed(1)}
                  height="13.5"
                  rx="3.5"
                  fill="#0b0e14"
                  fillOpacity="0.92"
                  stroke={isRecent ? '#f8fafc' : colors.badgeBorder}
                  strokeWidth={isRecent ? '1.3' : '0.9'}
                />
                <text
                  x="0"
                  y="2.3"
                  textAnchor="middle"
                  fill={colors.text}
                  fontSize="7.4"
                  fontWeight="700"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                >
                  {tagText}
                </text>
              </g>
            </g>
          );
        })}

        {/* Circuit forward direction chevron */}
        {mapGeom.dirArrow && (
          <polygon
            points="0,-4 3.2,2.5 -3.2,2.5"
            fill="#cbd5e1"
            opacity="0.75"
            transform={`translate(${mapGeom.dirArrow.x.toFixed(1)}, ${mapGeom.dirArrow.y.toFixed(1)}) rotate(${mapGeom.dirArrow.deg.toFixed(1)})`}
          />
        )}

        {/* Remote multiplayer blips */}
        {remoteBlips.map((rb) => {
          const pt = mapGeom.toSvg(rb.x, rb.z);
          return (
            <circle
              key={rb.id}
              cx={pt.x}
              cy={pt.y}
              r="4.2"
              fill={rb.color}
              stroke="#0b0d10"
              strokeWidth="1.4"
            />
          );
        })}

        {/* Best-lap Ghost blip (single-player) */}
        {ghostPt && (
          <circle
            cx={ghostPt.x}
            cy={ghostPt.y}
            r="4.4"
            fill="#38bdf8"
            stroke="#0b0d10"
            strokeWidth="1.4"
            opacity="0.92"
          />
        )}

        {/* Player Car Blip: directional heading chevron + high-visibility core */}
        <g
          transform={`translate(${playerPt.x.toFixed(1)}, ${playerPt.y.toFixed(1)}) rotate(${playerDeg.toFixed(1)})`}
        >
          <circle
            cx="0"
            cy="0"
            r="7.8"
            fill={surface === 'offtrack' ? '#f43f5e' : '#f59e0b'}
            opacity="0.22"
          />
          <polygon
            points="0,-8.2 5.6,5.2 0,2.5 -5.6,5.2"
            fill={surface === 'offtrack' ? '#fb7185' : '#f59e0b'}
            stroke="#0b0d10"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </g>
      </svg>

      {/* Live 3-Sector Split & Delta Readout */}
      <div className={`grid grid-cols-3 gap-0.5 pt-1 mt-0.5 border-t border-white/10`}>
        {sectors.map((split) => {
          const isCurrent = currentSector === split.sector;
          const isRecent = recentSector?.sector === split.sector;
          const deltaText = formatSectorDelta(split.deltaMs, split.lastTimeMs);
          const colorCls =
            split.deltaMs !== null && split.deltaMs <= 0
              ? 'text-emerald-400'
              : split.deltaMs !== null && split.deltaMs > 0
                ? 'text-rose-400'
                : split.lastTimeMs !== null
                  ? 'text-sky-300'
                  : isCurrent
                    ? 'text-amber-300'
                    : 'text-zinc-500';
          return (
            <div
              key={split.sector}
              className={`rounded px-0.5 py-0.5 text-center border ${
                isRecent
                  ? 'bg-white/10 border-white/30'
                  : isCurrent
                    ? 'bg-amber-500/10 border-amber-500/35'
                    : 'bg-white/[0.03] border-white/8'
              }`}
            >
              <div className="text-[7.5px] font-bold uppercase tracking-wider text-zinc-400">
                S{split.sector}
              </div>
              <div
                className={`${compact && !expanded ? 'text-[8px]' : 'text-[9.5px]'} font-mono-num font-bold leading-tight truncate ${colorCls}`}
              >
                {deltaText}
              </div>
            </div>
          );
        })}
      </div>

      <div
        className={`flex items-center justify-between px-0.5 pt-0.5 mt-0.5 border-t border-white/10 font-mono-num text-zinc-400 ${
          compact ? 'text-[9px]' : 'text-[10px]'
        }`}
      >
        <span>{lengthKm} km</span>
        <span className="text-zinc-200 font-semibold">{Math.round(progress * 100)}% Lap</span>
      </div>
    </div>
  );
};
