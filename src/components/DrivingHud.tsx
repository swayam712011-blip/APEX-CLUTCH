import React, { useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Video,
  Pause,
  RotateCcw,
  Power,
  Lightbulb,
  Wrench,
  CloudRain,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Film,
  Disc3,
  Ghost,
  Trash2,
  Navigation,
  Map as MapIcon,
  SlidersHorizontal,
  ShieldAlert,
  Mic,
  MicOff,
} from 'lucide-react';
import type {
  EnvironmentConfig,
  Gear,
  RoomState,
  TelemetrySnapshot,
  TimeOfDay,
  TrackDefinition,
  WeatherCondition,
} from '../types/sim';
import type { CameraMode, ProjectedTag } from '../sim/ThreeWorld';
import type { SampledTrack } from '../sim/trackSystem';
import { TIRE_COMPOUNDS } from '../sim/wheelManager';
import { useViewportProfile } from '../hooks/useViewportProfile';
import type { VoiceFeedback } from '../hooks/useVoiceCommands';
import { TrackMapOverlay, type RemoteMapBlip } from './TrackMapOverlay';

interface DrivingHudProps {
  telemetry: TelemetrySnapshot;
  sampledTrack: SampledTrack;
  trackDef: TrackDefinition;
  environment: EnvironmentConfig;
  cameraMode: CameraMode;
  muted: boolean;
  hudCollapsed: boolean;
  room: RoomState | null;
  localPlayerId: string | null;
  projectedTags: ProjectedTag[];
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onToggleHeadlights: () => void;
  onToggleHudCollapsed: () => void;
  onChangeEnvironment: (env: EnvironmentConfig) => void;
  onRepairCar: () => void;
  onPauseMenu: () => void;
  onResetCar: () => void;
  onRequestShift: (gear: Gear) => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onCrankIgnition: () => void;
  onPedalOverride: (pedal: 'clutch' | 'brake' | 'throttle', value: number | null) => void;
  clutchLatched: boolean;
  onSetClutchLatch: (latched: boolean) => void;
  onTouchSteer: (dir: 'left' | 'right', active: boolean) => void;
  onTouchHandbrake: (active: boolean) => void;
  onOpenReplays: () => void;
  wheelAutoEnabled: boolean;
  onOpenWheelManager: () => void;
  onResetTrackRubber: () => void;
  ghostEnabled: boolean;
  ghostLapMs: number | null;
  ghostDeltaMs: number | null;
  ghostWorldPos: { x: number; z: number } | null;
  ghostToast: string | null;
  onToggleGhost: () => void;
  onClearGhost: () => void;
  autoSteer: boolean;
  onToggleAutoSteer: () => void;
  remoteMapBlips: RemoteMapBlip[];
  voiceSupported: boolean;
  voiceEnabled: boolean;
  voiceAutoListening: boolean;
  voiceListening: boolean;
  voiceFeedback: VoiceFeedback | null;
  onToggleVoice: () => void;
}

export function formatLapTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--.--';
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((totalSec * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

const GATE_COORDS: Record<Gear, { col: number; row: number }> = {
  '1': { col: 0, row: 0 },
  '3': { col: 1, row: 0 },
  '5': { col: 2, row: 0 },
  '7': { col: 3, row: 0 },
  '9': { col: 4, row: 0 },
  R: { col: 5, row: 0 },
  N: { col: 2.5, row: 1 },
  '2': { col: 0, row: 2 },
  '4': { col: 1, row: 2 },
  '6': { col: 2, row: 2 },
  '8': { col: 3, row: 2 },
  '10': { col: 4, row: 2 },
};

function dmgColor(val: number): string {
  if (val < 0.2) return '#34d399';
  if (val < 0.55) return '#f59e0b';
  return '#ef4444';
}

export const DrivingHud: React.FC<DrivingHudProps> = ({
  telemetry,
  sampledTrack,
  trackDef,
  environment,
  cameraMode,
  muted,
  hudCollapsed,
  room,
  localPlayerId,
  projectedTags,
  onCycleCamera,
  onToggleMute,
  onToggleHeadlights,
  onToggleHudCollapsed,
  onChangeEnvironment,
  onRepairCar,
  onPauseMenu,
  onResetCar,
  onRequestShift,
  onShiftUp,
  onShiftDown,
  onCrankIgnition,
  onPedalOverride,
  clutchLatched,
  onSetClutchLatch,
  onTouchSteer,
  onTouchHandbrake,
  onOpenReplays,
  wheelAutoEnabled,
  onOpenWheelManager,
  onResetTrackRubber,
  ghostEnabled,
  ghostLapMs,
  ghostDeltaMs,
  ghostWorldPos,
  ghostToast,
  onToggleGhost,
  onClearGhost,
  autoSteer,
  onToggleAutoSteer,
  remoteMapBlips,
  voiceSupported,
  voiceEnabled,
  voiceAutoListening,
  voiceListening,
  voiceFeedback,
  onToggleVoice,
}) => {
  const viewport = useViewportProfile();
  const isCompact = viewport.isCompactMobile;
  const isNarrowPortrait = viewport.isNarrowPortrait;
  const showTouch = viewport.showTouchControls;

  const [envOpen, setEnvOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [damageDrawerOpen, setDamageDrawerOpen] = useState(false);
  const [trackMapOpen, setTrackMapOpen] = useState(true);

  const [touchLeftPressed, setTouchLeftPressed] = useState(false);
  const [touchRightPressed, setTouchRightPressed] = useState(false);
  const [touchHandbrakePressed, setTouchHandbrakePressed] = useState(false);

  const rpmRatio = Math.min(1, telemetry.rpm / telemetry.redlineRpm);
  const arcTotal = 215;
  const arcProgress = rpmRatio * arcTotal;

  // Multi-touch safe pointer map so Clutch + Gas or Clutch + Brake can be held together
  const activePedalPointersRef = useRef<Map<number, 'clutch' | 'brake' | 'throttle'>>(new Map());
  const clutchPressMetaRef = useRef<{
    pointerId: number;
    startY: number;
    startTime: number;
    maxMove: number;
  } | null>(null);

  // H-gate hand-drag state so players can slide the stick across gates by touch or mouse
  const hGateDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastGear: Gear | null;
  }>({ active: false, pointerId: null, lastGear: null });

  const resolveHGateGear = (
    clientX: number,
    clientY: number,
    rect: DOMRect,
  ): Gear | null => {
    const relX = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(0.999, (clientY - rect.top) / rect.height));
    const col = Math.min(5, Math.floor(relX * 6));
    if (relY >= 0.36 && relY <= 0.64) return 'N';
    if (relY < 0.36) return (['1', '3', '5', '7', '9', 'R'] as Gear[])[col];
    return col < 5 ? (['2', '4', '6', '8', '10'] as Gear[])[col] : null;
  };

  const handlePedalPointer = (
    pedal: 'clutch' | 'brake' | 'throttle',
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onPedalOverride(pedal, relY);
  };

  const releasePedalPointer = (
    pedal: 'clutch' | 'brake' | 'throttle',
    pointerId: number,
  ) => {
    activePedalPointersRef.current.delete(pointerId);
    const stillHeld = Array.from(activePedalPointersRef.current.values()).includes(pedal);
    if (!stillHeld) {
      onPedalOverride(pedal, null);
    }
  };

  const knobPos = GATE_COORDS[telemetry.gear];
  const clutchReady = telemetry.clutch >= (telemetry.damage.transmission > 0.45 ? 0.78 : 0.62);

  const maxDmg = Math.max(
    telemetry.damage.body,
    telemetry.damage.engine,
    telemetry.damage.transmission,
    ...telemetry.damage.tires,
    ...telemetry.damage.suspension,
  );
  const overallHealthPct = Math.max(
    0,
    Math.round(
      100 -
        (telemetry.damage.body * 25 +
          telemetry.damage.engine * 35 +
          telemetry.damage.transmission * 15 +
          ((telemetry.damage.tires[0] +
            telemetry.damage.tires[1] +
            telemetry.damage.tires[2] +
            telemetry.damage.tires[3]) /
            4) *
            25),
    ),
  );

  const avgTireHealthPct = Math.round(
    (1 -
      (telemetry.damage.tires[0] +
        telemetry.damage.tires[1] +
        telemetry.damage.tires[2] +
        telemetry.damage.tires[3]) /
        4) *
      100,
  );

  const avgTireTempC = Math.round(
    (telemetry.wheels[0].tempC +
      telemetry.wheels[1].tempC +
      telemetry.wheels[2].tempC +
      telemetry.wheels[3].tempC) /
      4,
  );

  const isHostOrSolo = !room || room.hostId === localPlayerId;

  const damageCardContent = (
    <div
      className={`bg-[#0E1117]/94 border border-white/14 rounded-xl flex items-center gap-3 w-fit shadow-xl ${
        isCompact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      }`}
    >
      {/* Compact Top-Down Car Damage SVG */}
      <svg width="46" height="68" viewBox="0 0 46 68" className="shrink-0">
        <rect
          x="11"
          y="8"
          width="24"
          height="52"
          rx="6"
          fill="#161b24"
          stroke={dmgColor(telemetry.damage.body)}
          strokeWidth="2"
        />
        <rect
          x="16"
          y="13"
          width="14"
          height="11"
          rx="2"
          fill={dmgColor(telemetry.damage.engine)}
          opacity="0.85"
        />
        <rect
          x="18"
          y="27"
          width="10"
          height="13"
          rx="2"
          fill={dmgColor(telemetry.damage.transmission)}
          opacity="0.85"
        />
        <rect
          x="4"
          y="13"
          width="5"
          height="11"
          rx="1.5"
          fill={dmgColor(Math.max(telemetry.damage.tires[0], telemetry.damage.suspension[0]))}
        />
        <rect
          x="37"
          y="13"
          width="5"
          height="11"
          rx="1.5"
          fill={dmgColor(Math.max(telemetry.damage.tires[1], telemetry.damage.suspension[1]))}
        />
        <rect
          x="4"
          y="44"
          width="5"
          height="11"
          rx="1.5"
          fill={dmgColor(Math.max(telemetry.damage.tires[2], telemetry.damage.suspension[2]))}
        />
        <rect
          x="37"
          y="44"
          width="5"
          height="11"
          rx="1.5"
          fill={dmgColor(Math.max(telemetry.damage.tires[3], telemetry.damage.suspension[3]))}
        />
      </svg>

      <div className="text-[11px] space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-zinc-400">Chassis</span>
          <span className="font-mono-num font-semibold text-white">{overallHealthPct}%</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-zinc-400">Engine</span>
          <span className="font-mono-num" style={{ color: dmgColor(telemetry.damage.engine) }}>
            {Math.round((1 - telemetry.damage.engine) * 100)}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-zinc-400">Tires / Susp</span>
          <span
            className="font-mono-num"
            style={{
              color: dmgColor(
                Math.max(...telemetry.damage.tires, ...telemetry.damage.suspension),
              ),
            }}
          >
            {avgTireHealthPct}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-zinc-400">Compound</span>
          <span className="font-mono-num text-zinc-200 flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: TIRE_COMPOUNDS[telemetry.tireCompound].stripeHex }}
            />
            {TIRE_COMPOUNDS[telemetry.tireCompound].shortCode} · {avgTireTempC}°C
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-zinc-400">Steering</span>
          <button
            onClick={onToggleAutoSteer}
            className={`font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded cursor-pointer ${
              autoSteer
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-zinc-800 text-zinc-300'
            }`}
          >
            {autoSteer ? 'AUTO [T]' : 'MANUAL [T]'}
          </button>
        </div>
        {maxDmg > 0.05 && (
          <button
            onClick={onRepairCar}
            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-[10px] font-semibold text-amber-300 cursor-pointer"
          >
            <Wrench className="w-3 h-3" />
            Pit Repair [F]
          </button>
        )}
      </div>
    </div>
  );

  const steeringTouchCluster = showTouch ? (
    <div className="flex items-end gap-1.5">
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setTouchLeftPressed(true);
          onTouchSteer('left', true);
        }}
        onPointerUp={() => {
          setTouchLeftPressed(false);
          onTouchSteer('left', false);
        }}
        onPointerCancel={() => {
          setTouchLeftPressed(false);
          onTouchSteer('left', false);
        }}
        aria-label="Steer Left"
        className={`flex flex-col items-center justify-center rounded-xl border transition-colors touch-none select-none cursor-pointer ${
          isNarrowPortrait
            ? 'w-[48px] h-[48px]'
            : isCompact
              ? 'w-[52px] min-[680px]:w-[58px] h-[50px] min-[680px]:h-[54px]'
              : 'w-[64px] h-[60px]'
        } ${
          touchLeftPressed
            ? 'bg-amber-500 text-zinc-950 border-amber-300'
            : 'bg-[#0E1117]/92 text-zinc-100 border-white/16 active:bg-amber-500 active:text-zinc-950'
        }`}
      >
        <ChevronLeft className="w-6 h-6" />
        <span className="text-[9px] font-bold tracking-wider -mt-0.5">LEFT</span>
      </button>

      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setTouchRightPressed(true);
          onTouchSteer('right', true);
        }}
        onPointerUp={() => {
          setTouchRightPressed(false);
          onTouchSteer('right', false);
        }}
        onPointerCancel={() => {
          setTouchRightPressed(false);
          onTouchSteer('right', false);
        }}
        aria-label="Steer Right"
        className={`flex flex-col items-center justify-center rounded-xl border transition-colors touch-none select-none cursor-pointer ${
          isNarrowPortrait
            ? 'w-[48px] h-[48px]'
            : isCompact
              ? 'w-[52px] min-[680px]:w-[58px] h-[50px] min-[680px]:h-[54px]'
              : 'w-[64px] h-[60px]'
        } ${
          touchRightPressed
            ? 'bg-amber-500 text-zinc-950 border-amber-300'
            : 'bg-[#0E1117]/92 text-zinc-100 border-white/16 active:bg-amber-500 active:text-zinc-950'
        }`}
      >
        <ChevronRight className="w-6 h-6" />
        <span className="text-[9px] font-bold tracking-wider -mt-0.5">RIGHT</span>
      </button>

      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setTouchHandbrakePressed(true);
          onTouchHandbrake(true);
        }}
        onPointerUp={() => {
          setTouchHandbrakePressed(false);
          onTouchHandbrake(false);
        }}
        onPointerCancel={() => {
          setTouchHandbrakePressed(false);
          onTouchHandbrake(false);
        }}
        aria-label="Handbrake"
        className={`flex flex-col items-center justify-center rounded-xl border font-mono-num font-bold transition-colors touch-none select-none cursor-pointer ${
          isNarrowPortrait
            ? 'w-[38px] h-[48px] text-[10px]'
            : isCompact
              ? 'w-[40px] min-[680px]:w-[44px] h-[50px] min-[680px]:h-[54px] text-[10px]'
              : 'w-[48px] h-[60px] text-[11px]'
        } ${
          touchHandbrakePressed
            ? 'bg-rose-500 text-white border-rose-300'
            : 'bg-[#0E1117]/92 text-rose-300 border-rose-500/35'
        }`}
      >
        <span>HB</span>
      </button>
    </div>
  ) : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Remote Player Floating Nameplates */}
      {room &&
        projectedTags.map((tag) => {
          if (!tag.visible) return null;
          const rp = room.players.find((p) => p.id === tag.id);
          if (!rp) return null;
          return (
            <div
              key={tag.id}
              style={{
                transform: `translate3d(${tag.x}px, ${tag.y}px, 0) translate(-50%, -100%)`,
              }}
              className="absolute top-0 left-0 px-2 py-0.5 bg-[#0B0D10]/90 border border-white/15 rounded text-[11px] font-medium text-zinc-100 whitespace-nowrap"
            >
              <span
                className="inline-block w-2 h-2 rounded-xs mr-1.5 align-middle"
                style={{ backgroundColor: rp.color }}
              />
              {rp.name}
            </div>
          );
        })}

      {/* Top-Left Timing, Surface & Grip Readout */}
      {!hudCollapsed && (
        <div
          className={`pointer-events-auto absolute flex flex-col ${
            isCompact
              ? 'top-2 left-[max(0.5rem,env(safe-area-inset-left))] gap-1.5 max-w-[44vw]'
              : 'top-4 left-4 gap-2'
          }`}
        >
          <div
            className={`bg-[#0E1117]/92 border border-white/12 rounded-lg shadow-lg ${
              isCompact ? 'px-2.5 py-1.5' : 'px-4 py-2.5'
            }`}
          >
            <div
              className={`flex items-center text-zinc-400 ${
                isCompact ? 'gap-1.5 text-[10px]' : 'gap-2.5 text-xs'
              }`}
            >
              <span className={`font-medium text-zinc-200 truncate ${isCompact ? 'max-w-[84px]' : ''}`}>
                {trackDef.name}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num text-amber-400">
                L{Math.min(telemetry.lap, telemetry.totalLaps)}/{telemetry.totalLaps}
              </span>
              {!isCompact && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{environment.weather}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono-num text-zinc-200">{telemetry.gripPercent}% Grip</span>
            </div>

            {!isCompact && (
              <div className="mt-1 flex items-center gap-2 text-[11px]">
                <span
                  className={`font-semibold ${
                    telemetry.lineStatus === 'rubbered'
                      ? 'text-emerald-400'
                      : telemetry.lineStatus === 'offline' || telemetry.lineStatus === 'offtrack'
                        ? 'text-rose-400'
                        : telemetry.lineStatus === 'curb'
                          ? 'text-amber-300'
                          : 'text-zinc-300'
                  }`}
                >
                  {telemetry.lineStatus === 'rubbered'
                    ? `Rubbered Line (${Math.round(telemetry.trackRubber * 100)}%)`
                    : telemetry.lineStatus === 'offline'
                      ? 'Off-Line (Slippery)'
                      : telemetry.lineStatus === 'offtrack'
                        ? 'Off-Track'
                        : telemetry.lineStatus === 'curb'
                          ? 'Curb'
                          : 'Green Asphalt'}
                </span>
                <span className="text-zinc-600">·</span>
                <span className="font-mono-num text-zinc-400">
                  Track Rubber {Math.round(telemetry.avgLineRubber * 100)}%
                </span>
              </div>
            )}

            <div className={`flex items-baseline ${isCompact ? 'mt-0.5 gap-3' : 'mt-1.5 gap-5'}`}>
              <div>
                {!isCompact && <div className="text-[10px] text-zinc-500">Current Lap</div>}
                <div
                  className={`font-mono-num font-bold text-white tracking-tight ${
                    isCompact ? 'text-sm' : 'text-xl'
                  }`}
                >
                  {formatLapTime(telemetry.currentLapMs)}
                </div>
              </div>
              <div>
                {!isCompact && <div className="text-[10px] text-zinc-500">Best Lap</div>}
                <div
                  className={`font-mono-num font-semibold text-emerald-400 ${
                    isCompact ? 'text-[11px]' : 'text-sm'
                  }`}
                >
                  {isCompact ? `Best ${formatLapTime(telemetry.bestLapMs)}` : formatLapTime(telemetry.bestLapMs)}
                </div>
              </div>
              {!isCompact && telemetry.lastLapMs !== null && (
                <div>
                  <div className="text-[10px] text-zinc-500">Last</div>
                  <div className="font-mono-num text-sm text-zinc-300">
                    {formatLapTime(telemetry.lastLapMs)}
                  </div>
                </div>
              )}
              {isCompact && !room && ghostEnabled && ghostDeltaMs !== null && (
                <span
                  className={`font-mono-num text-[11px] font-bold ${
                    ghostDeltaMs <= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {ghostDeltaMs <= 0 ? '-' : '+'}
                  {(Math.abs(ghostDeltaMs) / 1000).toFixed(2)}s
                </span>
              )}
            </div>

            {!isCompact && !room && (
              <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center justify-between gap-3 text-[11px]">
                <div className="flex items-center gap-2">
                  <Ghost
                    className={`w-3.5 h-3.5 ${
                      ghostLapMs !== null && ghostEnabled ? 'text-sky-400' : 'text-zinc-500'
                    }`}
                  />
                  {ghostLapMs !== null ? (
                    <span className="font-mono-num text-zinc-300">
                      Ghost <strong className="text-sky-300">{formatLapTime(ghostLapMs)}</strong>
                    </span>
                  ) : (
                    <span className="text-zinc-500">Complete 1 lap to record Ghost</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {ghostEnabled && ghostDeltaMs !== null && (
                    <span
                      className={`font-mono-num font-bold ${
                        ghostDeltaMs <= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {ghostDeltaMs <= 0 ? '-' : '+'}
                      {(Math.abs(ghostDeltaMs) / 1000).toFixed(2)}s
                    </span>
                  )}
                  {ghostLapMs !== null && (
                    <button
                      onClick={onClearGhost}
                      title="Clear saved Ghost lap for this track"
                      className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-white/8 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {room && (
            <div
              className={`bg-[#0E1117]/92 border border-white/12 rounded-lg ${
                isCompact ? 'px-2.5 py-1 text-[10px] max-w-[190px]' : 'px-3.5 py-2 text-xs max-w-[260px]'
              }`}
            >
              <div className="flex items-center justify-between text-zinc-400 mb-1">
                <span>Grid · {room.code}</span>
                <span className="font-mono-num text-zinc-300">{room.players.length} Drivers</span>
              </div>
              <div className="space-y-0.5">
                {[...room.players]
                  .sort((a, b) => b.lap + b.progress - (a.lap + a.progress))
                  .slice(0, isCompact ? 3 : 5)
                  .map((p, idx) => (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between ${
                        p.id === localPlayerId ? 'text-white font-semibold' : 'text-zinc-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="font-mono-num text-zinc-500 w-3">{idx + 1}</span>
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="truncate">{p.name}</span>
                      </div>
                      <span className="font-mono-num text-zinc-400 ml-2">L{p.lap}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top-Right Controls, Weather/Tools Switcher & Minimap */}
      <div
        className={`pointer-events-auto absolute flex items-start ${
          isCompact
            ? 'top-2 right-[max(0.5rem,env(safe-area-inset-right))] gap-1.5'
            : 'top-4 right-4 gap-2.5'
        }`}
      >
        <div className="relative flex flex-col items-end gap-1.5">
          {isCompact ? (
            /* Compact Mobile Landscape Top Toolbar (Full Facilities via Quick Tools Drawer) */
            <div className="flex items-center gap-0.5 bg-[#0E1117]/92 border border-white/12 rounded-lg p-1">
              <button
                onClick={onCycleCamera}
                title="Switch Camera (V)"
                className="flex items-center gap-1 px-1.5 min-[640px]:px-2 py-1.5 rounded text-[11px] font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5 text-amber-400" />
                <span className="capitalize hidden min-[640px]:inline">{cameraMode}</span>
              </button>
              <button
                onClick={onToggleAutoSteer}
                title="Toggle Auto-Steering Assist (T)"
                className={`p-1.5 rounded cursor-pointer ${
                  autoSteer ? 'text-emerald-300 bg-emerald-500/20' : 'text-zinc-300 hover:bg-white/10'
                }`}
              >
                <Navigation className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onToggleVoice}
                title={
                  voiceSupported
                    ? "Voice Commands (K) — Auto-activates on Clutch! Say 'First Gear'..'Tenth Gear', 'Shift Up', 'Shift Down', 'Ignition'"
                    : 'SpeechRecognition unavailable in this browser'
                }
                className={`p-1.5 rounded cursor-pointer ${
                  !voiceSupported
                    ? 'text-zinc-600'
                    : voiceAutoListening
                      ? 'text-amber-300 bg-amber-500/25'
                      : voiceEnabled
                        ? 'text-sky-300 bg-sky-500/20'
                        : 'text-zinc-300 hover:bg-white/10'
                }`}
              >
                {voiceEnabled || voiceAutoListening ? (
                  <Mic className="w-3.5 h-3.5" />
                ) : (
                  <MicOff className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                onClick={onOpenWheelManager}
                title="Auto Wheel & Tire Manager"
                className="flex items-center gap-1 px-1.5 py-1.5 rounded text-[11px] font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
              >
                <Disc3 className="w-3.5 h-3.5 text-amber-400" />
                <span
                  className="font-mono-num text-[10px] font-bold"
                  style={{ color: TIRE_COMPOUNDS[telemetry.tireCompound].stripeHex }}
                >
                  {TIRE_COMPOUNDS[telemetry.tireCompound].shortCode}
                </span>
              </button>
              <button
                onClick={() => {
                  setEnvOpen((v) => !v);
                  setToolsOpen(false);
                }}
                title="Weather & Time of Day"
                className={`p-1.5 rounded cursor-pointer ${
                  envOpen ? 'text-amber-300 bg-white/10' : 'text-sky-400 hover:bg-white/10'
                }`}
              >
                <CloudRain className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setToolsOpen((v) => !v);
                  setEnvOpen(false);
                }}
                title="More Cockpit Facilities"
                className={`p-1.5 rounded cursor-pointer ${
                  toolsOpen ? 'text-amber-300 bg-white/10' : 'text-zinc-200 hover:bg-white/10'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onPauseMenu}
                title="Pause / Menu (Esc)"
                className="flex items-center gap-1 px-2 py-1.5 rounded bg-white/10 hover:bg-white/18 text-[11px] font-semibold text-white cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Menu</span>
              </button>
            </div>
          ) : (
            /* Desktop & Tablet Full Top Toolbar */
            <div className="flex items-center gap-1 bg-[#0E1117]/92 border border-white/12 rounded-lg p-1.5">
              <button
                onClick={onCycleCamera}
                title="Switch Camera (V)"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Video className="w-3.5 h-3.5 text-amber-400" />
                <span className="capitalize">{cameraMode}</span>
              </button>
              <button
                onClick={onToggleHeadlights}
                title="Toggle Headlights (L)"
                className={`p-1.5 rounded hover:bg-white/10 transition-colors cursor-pointer ${
                  telemetry.headlightsOn ? 'text-amber-300' : 'text-zinc-400'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setEnvOpen((v) => !v)}
                title="Weather & Time of Day"
                className={`flex items-center gap-1 px-2 py-1.5 rounded text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer ${
                  envOpen ? 'text-amber-300 bg-white/10' : 'text-zinc-200'
                }`}
              >
                <CloudRain className="w-3.5 h-3.5 text-sky-400" />
                <span className="capitalize hidden sm:inline">{environment.timeOfDay}</span>
              </button>
              <button
                onClick={onResetCar}
                title="Reset to Grid (Backspace)"
                className="p-1.5 rounded text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onToggleMute}
                title="Toggle Audio (M)"
                className="p-1.5 rounded text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={onOpenWheelManager}
                title="Auto Wheel & Tire Manager"
                className="flex items-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Disc3 className="w-3.5 h-3.5 text-amber-400" />
                <span
                  className="font-mono-num text-[11px] font-bold"
                  style={{ color: TIRE_COMPOUNDS[telemetry.tireCompound].stripeHex }}
                >
                  {TIRE_COMPOUNDS[telemetry.tireCompound].shortCode}
                </span>
                {wheelAutoEnabled && (
                  <span className="text-[9px] font-semibold text-emerald-400 hidden sm:inline">
                    AUTO
                  </span>
                )}
              </button>
              <button
                onClick={onToggleAutoSteer}
                title="Toggle Auto-Steering Assist (T) — A/D overrides anytime"
                className={`flex items-center gap-1 px-2 py-1.5 rounded text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer ${
                  autoSteer ? 'text-emerald-300 bg-emerald-500/15 border border-emerald-500/35' : 'text-zinc-300'
                }`}
              >
                <Navigation className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{autoSteer ? 'Auto-Steer' : 'Steer'}</span>
              </button>
              <button
                onClick={onToggleVoice}
                title={
                  voiceSupported
                    ? "Voice Commands (K) — Auto-activates on Clutch! Say 'First Gear'..'Tenth Gear', 'Shift Up', 'Shift Down', 'Ignition'"
                    : 'SpeechRecognition unavailable in this browser'
                }
                className={`flex items-center gap-1 px-2 py-1.5 rounded text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  !voiceSupported
                    ? 'text-zinc-500 opacity-60'
                    : voiceAutoListening
                      ? 'text-amber-300 bg-amber-500/15 border border-amber-500/40'
                      : voiceEnabled
                        ? 'text-sky-300 bg-sky-500/15 border border-sky-500/35'
                        : 'text-zinc-300'
                }`}
              >
                {voiceEnabled || voiceAutoListening ? (
                  <Mic className="w-3.5 h-3.5" />
                ) : (
                  <MicOff className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {voiceAutoListening
                    ? 'Clutch Mic'
                    : voiceEnabled
                      ? voiceListening
                        ? 'Listening'
                        : 'Voice On'
                      : 'Voice'}
                </span>
              </button>
              {!room && (
                <button
                  onClick={onToggleGhost}
                  title="Toggle Best-Lap Ghost Car (G)"
                  className={`flex items-center gap-1 px-2 py-1.5 rounded text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer ${
                    ghostEnabled ? 'text-sky-300 bg-sky-500/12' : 'text-zinc-400'
                  }`}
                >
                  <Ghost className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{ghostEnabled ? 'Ghost' : 'Off'}</span>
                </button>
              )}
              <button
                onClick={onOpenReplays}
                title="Save / Watch Replays"
                className="p-1.5 rounded text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-amber-400" />
              </button>
              <button
                onClick={() => setTrackMapOpen((v) => !v)}
                title="Toggle Track Map Overlay"
                className={`p-1.5 rounded hover:bg-white/10 transition-colors cursor-pointer ${
                  trackMapOpen ? 'text-amber-300 bg-white/8' : 'text-zinc-400'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onToggleHudCollapsed}
                title="Collapse / Expand HUD (H)"
                className="p-1.5 rounded text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
              >
                {hudCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={onPauseMenu}
                title="Pause / Menu (Esc)"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-white/8 hover:bg-white/15 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Menu</span>
              </button>
            </div>
          )}

          {/* Compact Landscape Overflow Facilities Drawer */}
          {isCompact && toolsOpen && (
            <div className="bg-[#0E1117]/96 border border-white/15 rounded-lg p-2.5 w-60 shadow-xl grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                onClick={() => {
                  onOpenReplays();
                  setToolsOpen(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-amber-400" />
                Replays
              </button>
              <button
                onClick={() => setTrackMapOpen((v) => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded cursor-pointer ${
                  trackMapOpen ? 'bg-amber-500/20 text-amber-300' : 'bg-zinc-900 text-zinc-300'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                {trackMapOpen ? 'Map On' : 'Map Off'}
              </button>
              <button
                onClick={onToggleHeadlights}
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded cursor-pointer ${
                  telemetry.headlightsOn ? 'bg-amber-500/20 text-amber-300' : 'bg-zinc-900 text-zinc-300'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                Lights
              </button>
              {!room && (
                <button
                  onClick={onToggleGhost}
                  className={`flex items-center gap-1.5 px-2.5 py-2 rounded cursor-pointer ${
                    ghostEnabled ? 'bg-sky-500/20 text-sky-300' : 'bg-zinc-900 text-zinc-300'
                  }`}
                >
                  <Ghost className="w-3.5 h-3.5" />
                  {ghostEnabled ? 'Ghost On' : 'Ghost Off'}
                </button>
              )}
              <button
                onClick={onToggleMute}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 cursor-pointer"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <button
                onClick={() => {
                  onResetCar();
                  setToolsOpen(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Grid
              </button>
              <button
                onClick={() => {
                  onRepairCar();
                  setToolsOpen(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                Pit Repair
              </button>
              <button
                onClick={() => {
                  onToggleHudCollapsed();
                  setToolsOpen(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 cursor-pointer"
              >
                {hudCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {hudCollapsed ? 'Show HUD' : 'Zen Mode'}
              </button>
              {!room && ghostLapMs !== null && (
                <button
                  onClick={onClearGhost}
                  className="col-span-2 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Ghost Lap ({formatLapTime(ghostLapMs)})
                </button>
              )}
            </div>
          )}

          {/* Environment Quick Switcher Popover */}
          {envOpen && (
            <div className="bg-[#0E1117]/96 border border-white/15 rounded-lg p-3 w-64 space-y-2.5 shadow-xl">
              <div>
                <div className="text-[11px] font-medium text-zinc-400 mb-1.5">Weather Condition</div>
                <div className="grid grid-cols-4 gap-1">
                  {(['clear', 'fog', 'rain', 'storm'] as WeatherCondition[]).map((w) => (
                    <button
                      key={w}
                      disabled={!isHostOrSolo}
                      onClick={() => onChangeEnvironment({ ...environment, weather: w })}
                      className={`py-1 rounded text-[11px] font-medium capitalize cursor-pointer disabled:opacity-50 ${
                        environment.weather === w
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-zinc-400 mb-1.5">Time of Day</div>
                <div className="grid grid-cols-4 gap-1">
                  {(['dawn', 'midday', 'dusk', 'night'] as TimeOfDay[]).map((t) => (
                    <button
                      key={t}
                      disabled={!isHostOrSolo}
                      onClick={() =>
                        onChangeEnvironment({ ...environment, timeOfDay: t, dynamicCycle: false })
                      }
                      className={`py-1 rounded text-[11px] font-medium capitalize cursor-pointer disabled:opacity-50 ${
                        !environment.dynamicCycle && environment.timeOfDay === t
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between text-xs text-zinc-300 cursor-pointer pt-1 border-t border-white/10">
                <span>Dynamic Day-Night Cycle</span>
                <input
                  type="checkbox"
                  disabled={!isHostOrSolo}
                  checked={environment.dynamicCycle}
                  onChange={(e) =>
                    onChangeEnvironment({ ...environment, dynamicCycle: e.target.checked })
                  }
                  className="accent-amber-400"
                />
              </label>

              <button
                disabled={!isHostOrSolo}
                onClick={onResetTrackRubber}
                className="w-full py-1.5 px-2.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-medium text-zinc-300 cursor-pointer disabled:opacity-50"
              >
                Wash Track to Green (0% Rubber)
              </button>
            </div>
          )}
        </div>

        {/* Real-Time Track Map Overlay */}
        {!hudCollapsed && trackMapOpen && !envOpen && !(isCompact && toolsOpen) && (
          <TrackMapOverlay
            sampledTrack={sampledTrack}
            trackName={trackDef.name}
            playerX={telemetry.x}
            playerZ={telemetry.z}
            playerYaw={telemetry.yaw}
            progress={telemetry.progress}
            surface={telemetry.surface}
            sectors={telemetry.sectors}
            currentSector={telemetry.currentSector}
            recentSector={telemetry.recentSector}
            ghostPos={!room && ghostEnabled ? ghostWorldPos : null}
            remoteBlips={remoteMapBlips}
            compact={isCompact}
          />
        )}
      </div>

      {/* Center-Top Countdown or Clutch/Stall/Damage Alert */}
      {room && room.status === 'countdown' && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 bg-[#0E1117]/95 border border-amber-500/50 rounded-xl text-center ${
            isCompact ? 'top-12 px-5 py-2.5' : 'top-20 px-8 py-4'
          }`}
        >
          <div className="text-xs text-zinc-400">Hold Clutch [CLU / Space] &amp; Select Gear 1</div>
          <div
            className={`font-display font-bold text-amber-400 font-mono-num mt-0.5 ${
              isCompact ? 'text-3xl' : 'text-5xl'
            }`}
          >
            {room.countdownSec}
          </div>
        </div>
      )}

      {(telemetry.grindMessage || telemetry.stalled || !telemetry.ignitionOn) && (
        <div
          className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 bg-[#171112]/95 border border-rose-500/60 rounded-lg flex items-center gap-2.5 shadow-xl max-w-[68vw] ${
            isCompact ? 'top-12 px-3 py-1.5' : 'top-5 px-4 py-2'
          }`}
        >
          <span className={`${isCompact ? 'text-[11px]' : 'text-xs'} font-semibold text-rose-300 truncate`}>
            {telemetry.stalled
              ? 'Stalled — Shift N or Hold Clutch, then Crank'
              : !telemetry.ignitionOn
                ? 'Ignition Off — Crank Starter'
                : telemetry.grindMessage}
          </span>
          {(telemetry.stalled || !telemetry.ignitionOn) && (
            <button
              onClick={onCrankIgnition}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <Power className="w-3 h-3" />
              Crank
            </button>
          )}
        </div>
      )}

      {telemetry.autoWheelStatus && !telemetry.grindMessage && !telemetry.stalled && telemetry.ignitionOn && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 bg-[#0E1117]/94 border border-emerald-500/45 rounded-lg px-3 py-1 text-[11px] font-semibold text-emerald-300 shadow-lg max-w-[65vw] truncate ${
            isCompact ? 'top-12' : 'top-16'
          }`}
        >
          {telemetry.autoWheelStatus}
        </div>
      )}

      {ghostToast && !telemetry.grindMessage && !telemetry.stalled && telemetry.ignitionOn && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 bg-[#0E1117]/94 border border-sky-400/50 rounded-lg px-3 py-1 flex items-center gap-1.5 text-[11px] font-semibold text-sky-300 shadow-lg max-w-[65vw] truncate ${
            isCompact ? 'top-20' : 'top-26'
          }`}
        >
          <Ghost className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="truncate">{ghostToast}</span>
        </div>
      )}

      {voiceFeedback && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 bg-[#0E1117]/94 rounded-lg px-3 py-1 flex items-center gap-1.5 text-[11px] font-semibold shadow-lg max-w-[70vw] truncate ${
            voiceFeedback.tone === 'error'
              ? 'border border-rose-500/55 text-rose-300'
              : voiceFeedback.tone === 'ok'
                ? 'border border-emerald-500/50 text-emerald-300'
                : 'border border-sky-400/50 text-sky-300'
          } ${
            telemetry.grindMessage || telemetry.stalled || !telemetry.ignitionOn
              ? isCompact
                ? 'top-20'
                : 'top-16'
              : isCompact
                ? 'top-12'
                : 'top-16'
          }`}
        >
          <Mic className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{voiceFeedback.label}</span>
        </div>
      )}

      {telemetry.gear === 'N' &&
        telemetry.throttle > 0.3 &&
        telemetry.speedKmh < 3 &&
        telemetry.ignitionOn &&
        !telemetry.stalled && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 bg-[#0E1117]/92 border border-amber-400/50 rounded-lg px-3 py-1 text-[11px] font-medium text-amber-300 max-w-[70vw] truncate ${
              isCompact ? 'top-12' : 'top-16'
            }`}
          >
            In Neutral (N) — Hold Clutch + Select Gear 1
          </div>
        )}

      {/* Bottom-Left: Touch Steering + Damage Telemetry Schematic */}
      {!hudCollapsed && (
        <div
          className={`pointer-events-auto absolute flex flex-col ${
            isCompact
              ? 'bottom-2 left-[max(0.5rem,env(safe-area-inset-left))] gap-1.5'
              : 'bottom-4 left-4 gap-2'
          }`}
        >
          {isCompact ? (
            <>
              {damageDrawerOpen && <div className="mb-0.5">{damageCardContent}</div>}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setDamageDrawerOpen((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-mono-num font-semibold cursor-pointer ${
                    maxDmg > 0.25
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                      : 'bg-[#0E1117]/92 border-white/14 text-zinc-200'
                  }`}
                >
                  <ShieldAlert className="w-3 h-3 text-amber-400" />
                  <span>{overallHealthPct}%</span>
                  <span className="text-zinc-500">·</span>
                  <span>{TIRE_COMPOUNDS[telemetry.tireCompound].shortCode} {avgTireTempC}°C</span>
                </button>

                {maxDmg > 0.05 && (
                  <button
                    onClick={onRepairCar}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/25 border border-amber-400/50 text-[10px] font-semibold text-amber-300 cursor-pointer"
                  >
                    <Wrench className="w-3 h-3" />
                    Repair
                  </button>
                )}
              </div>
              {steeringTouchCluster}
            </>
          ) : (
            <>
              {steeringTouchCluster}
              {damageCardContent}
              <div className="hidden lg:flex bg-[#0E1117]/88 border border-white/10 rounded-lg px-3 py-1.5 text-[11px] text-zinc-400 items-center gap-2.5">
                <span><strong className="text-zinc-200">W/S</strong> Gas/Brake</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-zinc-200">A/D</strong> Steer</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-amber-300">Space</strong> Clutch</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-zinc-200">1-0/N/R</strong> Shift</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-zinc-200">L</strong> Lights</span>
                <span aria-hidden="true">·</span>
                <span><strong className={autoSteer ? 'text-emerald-300' : 'text-zinc-200'}>T</strong> Auto-Steer</span>
                <span aria-hidden="true">·</span>
                <span><strong className={voiceEnabled ? 'text-sky-300' : 'text-zinc-200'}>K</strong> Voice</span>
                {!room && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span><strong className="text-sky-300">G</strong> Ghost</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span><strong className="text-zinc-200">H</strong> Zen</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* Bottom-Right Manual Cockpit Cluster: Pedals + H-Gate Shifter + Tachometer */}
      {!hudCollapsed && (
        <div
          className={`pointer-events-auto absolute flex items-end ${
            isNarrowPortrait
              ? 'bottom-2 right-[max(0.5rem,env(safe-area-inset-right))] flex-col-reverse gap-1.5'
              : isCompact
                ? 'bottom-2 right-[max(0.5rem,env(safe-area-inset-right))] gap-1.5'
                : 'bottom-4 right-4 gap-2.5'
          }`}
        >
          {/* Interactive 3-Pedal Box (Multi-touch enabled) */}
          <div
            className={`bg-[#0E1117]/94 border border-white/12 rounded-xl flex items-end ${
              isCompact ? 'p-1.5 gap-1.5' : 'p-2.5 gap-2'
            }`}
          >
            <div className="flex flex-col items-center gap-0.5">
              <div
                onPointerDown={(e) => {
                  e.preventDefault();
                  activePedalPointersRef.current.set(e.pointerId, 'clutch');
                  e.currentTarget.setPointerCapture(e.pointerId);
                  clutchPressMetaRef.current = {
                    pointerId: e.pointerId,
                    startY: e.clientY,
                    startTime: performance.now(),
                    maxMove: 0,
                  };
                  if (!clutchLatched) {
                    handlePedalPointer('clutch', e);
                  }
                }}
                onPointerMove={(e) => {
                  if (activePedalPointersRef.current.get(e.pointerId) === 'clutch') {
                    const meta = clutchPressMetaRef.current;
                    if (meta && meta.pointerId === e.pointerId) {
                      meta.maxMove = Math.max(meta.maxMove, Math.abs(e.clientY - meta.startY));
                      if (meta.maxMove >= 8) {
                        if (clutchLatched) onSetClutchLatch(false);
                        handlePedalPointer('clutch', e);
                      }
                    } else {
                      handlePedalPointer('clutch', e);
                    }
                  }
                }}
                onPointerUp={(e) => {
                  const meta = clutchPressMetaRef.current;
                  const wasQuickTap =
                    meta !== null &&
                    meta.pointerId === e.pointerId &&
                    meta.maxMove < 8 &&
                    performance.now() - meta.startTime < 260;
                  clutchPressMetaRef.current = null;
                  if (wasQuickTap) {
                    activePedalPointersRef.current.delete(e.pointerId);
                    onSetClutchLatch(!clutchLatched);
                  } else {
                    if (clutchLatched) onSetClutchLatch(false);
                    releasePedalPointer('clutch', e.pointerId);
                  }
                }}
                onPointerCancel={(e) => {
                  clutchPressMetaRef.current = null;
                  if (clutchLatched) onSetClutchLatch(false);
                  releasePedalPointer('clutch', e.pointerId);
                }}
                title="Click/Tap to Latch Clutch + Activate Mic, or Drag for Bite Point (Space)"
                className={`relative bg-zinc-900 rounded overflow-hidden cursor-ns-resize touch-none ${
                  clutchLatched
                    ? 'border-2 border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.35)]'
                    : 'border border-white/15'
                } ${
                  isNarrowPortrait
                    ? 'w-8 h-[72px]'
                    : isCompact
                      ? 'w-8 min-[680px]:w-9 h-[82px] min-[680px]:h-[88px]'
                      : showTouch
                        ? 'w-9 h-24'
                        : 'w-7 h-24'
                }`}
              >
                <div
                  className="absolute left-0 right-0 bg-amber-500/20 border-y border-amber-400/40"
                  style={{ bottom: '26%', height: '46%' }}
                />
                <div
                  className={`absolute bottom-0 left-0 right-0 transition-none ${
                    clutchReady ? 'bg-amber-400' : 'bg-amber-600/80'
                  }`}
                  style={{ height: `${Math.round(telemetry.clutch * 100)}%` }}
                />
              </div>
              <span
                className={`font-mono-num text-[9.5px] font-semibold ${
                  clutchLatched ? 'text-amber-200' : 'text-amber-300'
                }`}
              >
                {clutchLatched ? 'HOLD' : 'CLU'}
              </span>
            </div>

            <div className="flex flex-col items-center gap-0.5">
              <div
                onPointerDown={(e) => {
                  e.preventDefault();
                  activePedalPointersRef.current.set(e.pointerId, 'brake');
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handlePedalPointer('brake', e);
                }}
                onPointerMove={(e) => {
                  if (activePedalPointersRef.current.get(e.pointerId) === 'brake') {
                    handlePedalPointer('brake', e);
                  }
                }}
                onPointerUp={(e) => releasePedalPointer('brake', e.pointerId)}
                onPointerCancel={(e) => releasePedalPointer('brake', e.pointerId)}
                title="Brake Pedal (S / Down)"
                className={`relative bg-zinc-900 border border-white/15 rounded overflow-hidden cursor-ns-resize touch-none ${
                  isNarrowPortrait
                    ? 'w-8 h-[72px]'
                    : isCompact
                      ? 'w-8 min-[680px]:w-9 h-[82px] min-[680px]:h-[88px]'
                      : showTouch
                        ? 'w-9 h-24'
                        : 'w-7 h-24'
                }`}
              >
                <div
                  className="absolute bottom-0 left-0 right-0 bg-rose-500"
                  style={{ height: `${Math.round(telemetry.brake * 100)}%` }}
                />
              </div>
              <span className="font-mono-num text-[9.5px] font-semibold text-rose-400">
                BRK
              </span>
            </div>

            <div className="flex flex-col items-center gap-0.5">
              <div
                onPointerDown={(e) => {
                  e.preventDefault();
                  activePedalPointersRef.current.set(e.pointerId, 'throttle');
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handlePedalPointer('throttle', e);
                }}
                onPointerMove={(e) => {
                  if (activePedalPointersRef.current.get(e.pointerId) === 'throttle') {
                    handlePedalPointer('throttle', e);
                  }
                }}
                onPointerUp={(e) => releasePedalPointer('throttle', e.pointerId)}
                onPointerCancel={(e) => releasePedalPointer('throttle', e.pointerId)}
                title="Throttle Pedal (W / Up)"
                className={`relative bg-zinc-900 border border-white/15 rounded overflow-hidden cursor-ns-resize touch-none ${
                  isNarrowPortrait
                    ? 'w-8 h-[72px]'
                    : isCompact
                      ? 'w-8 min-[680px]:w-9 h-[82px] min-[680px]:h-[88px]'
                      : showTouch
                        ? 'w-9 h-24'
                        : 'w-7 h-24'
                }`}
              >
                <div
                  className="absolute bottom-0 left-0 right-0 bg-emerald-500"
                  style={{ height: `${Math.round(telemetry.throttle * 100)}%` }}
                />
              </div>
              <span className="font-mono-num text-[9.5px] font-semibold text-emerald-400">
                GAS
              </span>
            </div>
          </div>

          {/* Interactive H-Pattern Manual Shifter Gate + Digital Telemetry Header on Compact Landscape */}
          <div
            className={`bg-[#0E1117]/94 border border-white/12 rounded-xl ${
              isCompact ? 'p-1.5' : 'p-2.5'
            }`}
          >
            {isCompact ? (
              <div className="mb-1.5 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-baseline gap-0.5">
                    <span className="font-mono-num text-sm font-bold text-white leading-none">
                      {telemetry.speedKmh}
                    </span>
                    <span className="text-[7.5px] text-zinc-400">KM/H</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onShiftDown}
                      title="Shift Down by Hand"
                      className="w-5 h-5 flex items-center justify-center rounded bg-zinc-800 hover:bg-zinc-700 active:bg-amber-500 active:text-zinc-950 text-[11px] font-bold text-zinc-200 cursor-pointer"
                    >
                      -
                    </button>
                    <span
                      className={`font-display font-mono-num text-sm font-bold leading-none min-w-[18px] text-center ${
                        telemetry.gear === 'N'
                          ? 'text-zinc-300'
                          : telemetry.gear === 'R'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {telemetry.gear}
                    </span>
                    <button
                      type="button"
                      onClick={onShiftUp}
                      title="Shift Up by Hand"
                      className="w-5 h-5 flex items-center justify-center rounded bg-zinc-800 hover:bg-zinc-700 active:bg-amber-500 active:text-zinc-950 text-[11px] font-bold text-zinc-200 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${rpmRatio > 0.86 ? 'bg-rose-500' : 'bg-amber-400'}`}
                    style={{ width: `${Math.round(rpmRatio * 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-medium text-zinc-400">H-Gate (Drag/Tap)</span>
                <span
                  className={`text-[10px] font-mono-num font-semibold ${
                    clutchReady ? 'text-emerald-400' : 'text-zinc-500'
                  }`}
                >
                  {clutchLatched ? 'CLUTCH HOLD' : clutchReady ? 'CLUTCH IN' : 'ENGAGED'}
                </span>
              </div>
            )}

            <div
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('[data-ignition-btn]')) return;
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                const g = resolveHGateGear(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
                hGateDragRef.current = { active: true, pointerId: e.pointerId, lastGear: g };
                if (g) onRequestShift(g);
              }}
              onPointerMove={(e) => {
                const drag = hGateDragRef.current;
                if (!drag.active || drag.pointerId !== e.pointerId) return;
                const g = resolveHGateGear(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
                if (g && g !== drag.lastGear) {
                  drag.lastGear = g;
                  onRequestShift(g);
                }
              }}
              onPointerUp={(e) => {
                if (hGateDragRef.current.pointerId === e.pointerId) {
                  hGateDragRef.current = { active: false, pointerId: null, lastGear: null };
                }
              }}
              onPointerCancel={(e) => {
                if (hGateDragRef.current.pointerId === e.pointerId) {
                  hGateDragRef.current = { active: false, pointerId: null, lastGear: null };
                }
              }}
              className={`relative bg-zinc-950 border border-white/10 rounded-lg touch-none select-none cursor-grab active:cursor-grabbing ${
                isNarrowPortrait
                  ? 'w-[144px] h-[74px] p-1'
                  : isCompact
                    ? 'w-[144px] min-[680px]:w-[154px] h-[78px] min-[680px]:h-[82px] p-1'
                    : 'w-[172px] h-[94px] p-1.5'
              }`}
            >
              <svg
                viewBox="0 0 156 82"
                className="absolute inset-1 w-[calc(100%-8px)] h-[calc(100%-8px)] pointer-events-none"
              >
                <line x1="13" y1="41" x2="143" y2="41" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="13" y1="14" x2="13" y2="68" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="39" y1="14" x2="39" y2="68" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="65" y1="14" x2="65" y2="68" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="91" y1="14" x2="91" y2="68" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="117" y1="14" x2="117" y2="68" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="143" y1="14" x2="143" y2="41" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
                <circle
                  cx={13 + knobPos.col * 26}
                  cy={14 + knobPos.row * 27}
                  r="7.5"
                  fill={telemetry.gear === 'R' ? '#e11d48' : '#f59e0b'}
                  stroke="#0b0d10"
                  strokeWidth="2"
                />
              </svg>

              <div className="relative z-10 grid grid-cols-6 grid-rows-3 h-full text-[10px] font-mono-num font-bold">
                {(['1', '3', '5', '7', '9', 'R'] as Gear[]).map((g) => (
                  <div
                    key={g}
                    className={`flex items-start justify-center pt-0.5 rounded pointer-events-none ${
                      telemetry.gear === g ? 'text-white' : 'text-zinc-400'
                    }`}
                  >
                    {g}
                  </div>
                ))}
                <div
                  className={`col-span-6 flex items-center justify-center rounded pointer-events-none ${
                    telemetry.gear === 'N' ? 'text-amber-300' : 'text-zinc-500'
                  }`}
                >
                  N
                </div>
                {(['2', '4', '6', '8', '10'] as Gear[]).map((g) => (
                  <div
                    key={g}
                    className={`flex items-end justify-center pb-0.5 rounded pointer-events-none ${
                      telemetry.gear === g ? 'text-white' : 'text-zinc-400'
                    }`}
                  >
                    {g}
                  </div>
                ))}
                <button
                  type="button"
                  data-ignition-btn="true"
                  onClick={onCrankIgnition}
                  title="Ignition / Crank Starter (I)"
                  className={`flex items-end justify-center pb-0.5 cursor-pointer rounded hover:bg-white/5 ${
                    telemetry.stalled || !telemetry.ignitionOn ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  <Power className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Full Circular Tachometer & Speedometer Cluster (Desktop & Tablet) */}
          {!isCompact && (
            <div className="bg-[#0E1117]/94 border border-white/12 rounded-xl px-3.5 py-2.5 flex items-center gap-3">
              <div className="relative w-[124px] h-[112px]">
                <svg viewBox="0 0 120 110" className="w-full h-full">
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke="#1e293b"
                    strokeWidth="9"
                    strokeDasharray={`${arcTotal} 360`}
                    strokeLinecap="round"
                    transform="rotate(145 60 60)"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke="#7f1d1d"
                    strokeWidth="9"
                    strokeDasharray="34 360"
                    strokeDashoffset="-181"
                    transform="rotate(145 60 60)"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke={rpmRatio > 0.86 ? '#ef4444' : '#f59e0b'}
                    strokeWidth="9"
                    strokeDasharray={`${arcProgress} 360`}
                    strokeLinecap="round"
                    transform="rotate(145 60 60)"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                  <div className="font-mono-num text-2xl font-bold text-white leading-none">
                    {telemetry.speedKmh}
                  </div>
                  <div className="text-[9px] text-zinc-400 mt-0.5">KM/H</div>
                  <div className="font-mono-num text-[11px] text-amber-400 mt-1">
                    {telemetry.rpm} RPM
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center min-w-[54px] border-l border-white/10 pl-3">
                <span className="text-[10px] text-zinc-500">GEAR</span>
                <span
                  className={`font-display font-mono-num font-bold leading-none mt-1 ${
                    telemetry.gear === '10' ? 'text-3xl' : 'text-4xl'
                  } ${
                    telemetry.gear === 'N'
                      ? 'text-zinc-300'
                      : telemetry.gear === 'R'
                        ? 'text-rose-400'
                        : 'text-amber-400'
                  }`}
                >
                  {telemetry.gear}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
