import React from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipBack,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  LogOut,
} from 'lucide-react';
import type { ReplayFrame, SavedReplay } from '../types/sim';
import type { CameraMode } from '../sim/ThreeWorld';
import { useViewportProfile } from '../hooks/useViewportProfile';
import { formatLapTime } from './DrivingHud';

export const REPLAY_CAMERAS: Array<{ id: CameraMode; label: string }> = [
  { id: 'trackside', label: 'Trackside' },
  { id: 'chase', label: 'Chase' },
  { id: 'fender', label: 'Fender' },
  { id: 'hood', label: 'Hood' },
  { id: 'bumper', label: 'Bumper' },
  { id: 'drone', label: 'Drone' },
];

const SPEED_OPTIONS = [0.25, 0.5, 1, 2];

interface ReplayHudProps {
  replay: SavedReplay;
  frame: ReplayFrame;
  currentTimeMs: number;
  playing: boolean;
  playbackSpeed: number;
  cameraMode: CameraMode;
  muted: boolean;
  hudCollapsed: boolean;
  onTogglePlay: () => void;
  onSeek: (timeMs: number) => void;
  onChangeSpeed: (speed: number) => void;
  onSelectCamera: (mode: CameraMode) => void;
  onToggleMute: () => void;
  onToggleHudCollapsed: () => void;
  onExitReplay: () => void;
}

function formatReplayClock(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((totalSec * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const ReplayHud: React.FC<ReplayHudProps> = ({
  replay,
  frame,
  currentTimeMs,
  playing,
  playbackSpeed,
  cameraMode,
  muted,
  hudCollapsed,
  onTogglePlay,
  onSeek,
  onChangeSpeed,
  onSelectCamera,
  onToggleMute,
  onToggleHudCollapsed,
  onExitReplay,
}) => {
  const viewport = useViewportProfile();
  const isCompact = viewport.isCompactMobile;
  const clutchEngaged = frame.clutch >= 0.62;
  const activeCameraLabel =
    REPLAY_CAMERAS.find((c) => c.id === cameraMode)?.label ?? cameraMode;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Top-Left Replay Metadata & Recorded Telemetry Stack */}
      {!hudCollapsed && (
        <div
          className={`pointer-events-auto absolute flex flex-col ${
            isCompact
              ? 'top-2 left-[max(0.5rem,env(safe-area-inset-left))] gap-1.5 max-w-[54vw]'
              : 'top-4 left-4 gap-2 max-w-sm'
          }`}
        >
          <div
            className={`bg-[#0E1117]/92 border border-white/12 rounded-lg shadow-lg ${
              isCompact ? 'px-2.5 py-1.5' : 'px-4 py-2.5'
            }`}
          >
            <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              <span>Replay Playback</span>
              <span className="text-zinc-500">·</span>
              <span className="text-zinc-300">{activeCameraLabel} Cam</span>
            </div>
            <div className={`font-bold text-white truncate ${isCompact ? 'text-xs' : 'mt-0.5 text-sm'}`}>
              {replay.name}
            </div>
            {!isCompact && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400">
                <span>{replay.track.name}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{replay.environment.weather}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{replay.environment.timeOfDay}</span>
                {replay.lapTimeMs !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-emerald-400 font-semibold">
                      Lap {formatLapTime(replay.lapTimeMs)}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          <div
            className={`bg-[#0E1117]/92 border border-white/12 rounded-lg shadow-lg flex items-center w-fit ${
              isCompact ? 'px-2.5 py-1.5 gap-2.5' : 'p-3 gap-4'
            }`}
          >
            <div className="flex flex-col items-center">
              <div className="text-[10px] text-zinc-400 uppercase">Gear</div>
              <div className="font-display text-2xl font-bold text-amber-400 leading-none mt-0.5 min-w-9 px-0.5 text-center">
                {frame.gear}
              </div>
            </div>

            <div className="h-9 w-px bg-white/10" />

            <div>
              <div className="font-mono-num text-xl font-bold text-white leading-none">
                {frame.speedKmh}
                <span className="text-[10px] font-normal text-zinc-400 ml-1">KM/H</span>
              </div>
              <div className="font-mono-num text-[11px] text-zinc-400 mt-1">
                {frame.rpm} RPM · {frame.gripPercent}% Grip
              </div>
            </div>

            <div className="h-9 w-px bg-white/10" />

            {/* Recorded Pedal Input Bars */}
            <div className="flex items-end gap-1.5 h-10">
              <div className="flex flex-col items-center gap-1">
                <div className="w-2.5 h-7 bg-zinc-900 border border-white/10 rounded-xs overflow-hidden flex items-end">
                  <div
                    className={`w-full ${clutchEngaged ? 'bg-sky-400' : 'bg-sky-600'}`}
                    style={{ height: `${Math.round(frame.clutch * 100)}%` }}
                  />
                </div>
                <span className="text-[9px] text-zinc-400">CLU</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <div className="w-2.5 h-7 bg-zinc-900 border border-white/10 rounded-xs overflow-hidden flex items-end">
                  <div
                    className="w-full bg-rose-500"
                    style={{ height: `${Math.round(frame.brake * 100)}%` }}
                  />
                </div>
                <span className="text-[9px] text-zinc-400">BRK</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <div className="w-2.5 h-7 bg-zinc-900 border border-white/10 rounded-xs overflow-hidden flex items-end">
                  <div
                    className="w-full bg-emerald-400"
                    style={{ height: `${Math.round(frame.throttle * 100)}%` }}
                  />
                </div>
                <span className="text-[9px] text-zinc-400">GAS</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top-Right Controls */}
      <div
        className={`pointer-events-auto absolute flex items-center gap-1.5 bg-[#0E1117]/92 border border-white/12 rounded-lg p-1.5 shadow-lg ${
          isCompact ? 'top-2 right-[max(0.5rem,env(safe-area-inset-right))]' : 'top-4 right-4'
        }`}
      >
        <button
          onClick={onToggleMute}
          title="Toggle Audio (M)"
          className="p-1.5 rounded text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
        >
          {muted ? (
            <VolumeX className="w-4 h-4 text-rose-400" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
        <button
          onClick={onToggleHudCollapsed}
          title="Collapse / Expand Telemetry (H)"
          className="p-1.5 rounded text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
        >
          {hudCollapsed ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>
        <button
          onClick={onExitReplay}
          title="Exit Replay (Esc)"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 text-amber-400" />
          <span>Exit Replay</span>
        </button>
      </div>

      {/* Bottom-Center Transport & Camera Bar */}
      <div
        className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 w-[min(96vw,660px)] bg-[#0E1117]/94 border border-white/15 rounded-xl shadow-2xl ${
          isCompact ? 'bottom-2 px-3 py-2 space-y-1.5' : 'bottom-4 px-4 py-3 space-y-2.5'
        }`}
      >
        {/* Camera Angle Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 shrink-0">
            <Video className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Camera (V)</span>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto">
            {REPLAY_CAMERAS.map((cam) => (
              <button
                key={cam.id}
                onClick={() => onSelectCamera(cam.id)}
                className={`px-2 sm:px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  cameraMode === cam.id
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'bg-[#161B24] text-zinc-300 hover:bg-white/10'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>
        </div>

        {/* Timeline Scrubber */}
        <div className="flex items-center gap-3">
          <span className="font-mono-num text-[11px] text-zinc-200 w-12">
            {formatReplayClock(currentTimeMs)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(100, replay.durationMs)}
            step={16}
            value={Math.min(currentTimeMs, replay.durationMs)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="flex-1 accent-amber-400 cursor-pointer"
          />
          <span className="font-mono-num text-[11px] text-zinc-400 w-12 text-right">
            {formatReplayClock(replay.durationMs)}
          </span>
        </div>

        {/* Playback Transport Controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onSeek(0)}
              title="Restart Replay"
              className="p-1.5 rounded bg-[#161B24] hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onSeek(Math.max(0, currentTimeMs - 3000))}
              title="Back 3s (Left Arrow)"
              className="p-1.5 rounded bg-[#161B24] hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onTogglePlay}
              title="Play / Pause (Space)"
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs transition-colors cursor-pointer"
            >
              {playing ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Play
                </>
              )}
            </button>
            <button
              onClick={() => onSeek(Math.min(replay.durationMs, currentTimeMs + 3000))}
              title="Forward 3s (Right Arrow)"
              className="p-1.5 rounded bg-[#161B24] hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                onClick={() => onChangeSpeed(spd)}
                className={`px-2 py-1 rounded font-mono-num text-[11px] transition-colors cursor-pointer ${
                  playbackSpeed === spd
                    ? 'bg-white/20 text-white font-semibold'
                    : 'bg-[#161B24] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
