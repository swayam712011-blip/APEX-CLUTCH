import React, { useState } from 'react';
import { Film, Play, Save, Trash2, X, Check } from 'lucide-react';
import type { SavedReplay } from '../types/sim';
import { CAR_SPECS } from '../sim/carPhysics';
import { formatLapTime } from './DrivingHud';

interface ReplayModalProps {
  savedReplays: SavedReplay[];
  hasLastLap: boolean;
  lastLapTimeMs: number | null;
  currentFrameCount: number;
  currentTrackName: string;
  onSaveReplay: (source: 'last-lap' | 'current', name: string) => SavedReplay | null;
  onWatchReplay: (replay: SavedReplay) => void;
  onDeleteReplay: (id: string) => void;
  onClose: () => void;
}

function formatDurationSec(ms: number): string {
  const sec = Math.max(0, ms / 1000);
  const mins = Math.floor(sec / 60);
  const rem = (sec % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

export const ReplayModal: React.FC<ReplayModalProps> = ({
  savedReplays,
  hasLastLap,
  lastLapTimeMs,
  currentFrameCount,
  currentTrackName,
  onSaveReplay,
  onWatchReplay,
  onDeleteReplay,
  onClose,
}) => {
  const canSaveLast = hasLastLap;
  const canSaveCurrent = currentFrameCount >= 10;
  const canSaveAny = canSaveLast || canSaveCurrent;

  const [source, setSource] = useState<'last-lap' | 'current'>(
    canSaveLast ? 'last-lap' : 'current',
  );
  const [clipName, setClipName] = useState<string>(() =>
    canSaveLast && lastLapTimeMs
      ? `${currentTrackName} · ${formatLapTime(lastLapTimeMs)}`
      : `${currentTrackName} · Telemetry Run`,
  );
  const [justSavedId, setJustSavedId] = useState<string | null>(null);

  const handleSourceChange = (next: 'last-lap' | 'current') => {
    setSource(next);
    setClipName(
      next === 'last-lap' && lastLapTimeMs
        ? `${currentTrackName} · ${formatLapTime(lastLapTimeMs)}`
        : `${currentTrackName} · Telemetry Run`,
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = onSaveReplay(source, clipName);
    if (saved) {
      setJustSavedId(saved.id);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#07090C]/90 p-2 sm:p-4">
      <div className="w-full max-w-2xl max-h-[94dvh] flex flex-col bg-[#11151C] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 sm:px-5 sm:py-4 border-b border-white/10 bg-[#0D1016]">
          <div className="flex items-center gap-2.5">
            <Film className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-white leading-none">
                Telemetry Replays
              </h2>
              <p className="text-xs text-zinc-400 mt-1 hidden sm:block">
                Save recorded lap telemetry and review your driving from multiple camera angles
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 sm:space-y-5">
          {/* Save Recording Panel */}
          {canSaveAny && (
            <form
              onSubmit={handleSave}
              className="bg-[#0B0E14] border border-amber-500/30 rounded-lg p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Save Recorded Telemetry
                </div>
                <div className="text-[11px] font-mono-num text-zinc-400">
                  {source === 'last-lap' && lastLapTimeMs
                    ? `Completed Lap · ${formatLapTime(lastLapTimeMs)}`
                    : `Live Buffer · ${currentFrameCount} samples`}
                </div>
              </div>

              {canSaveLast && canSaveCurrent && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSourceChange('last-lap')}
                    className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      source === 'last-lap'
                        ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                        : 'bg-[#131822] border-white/10 text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    Last Completed Lap ({formatLapTime(lastLapTimeMs)})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSourceChange('current')}
                    className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      source === 'current'
                        ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                        : 'bg-[#131822] border-white/10 text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    Current Session ({Math.round(currentFrameCount * 0.05)}s)
                  </button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={clipName}
                  onChange={(e) => setClipName(e.target.value)}
                  maxLength={48}
                  placeholder="Replay title..."
                  className="flex-1 px-3 py-2 bg-[#141820] border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs transition-colors cursor-pointer shrink-0"
                >
                  {justSavedId ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Saved
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      Save Replay
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Saved Replays Library */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Saved Replays ({savedReplays.length})
              </h3>
              {!canSaveAny && (
                <span className="text-[11px] text-zinc-500">
                  Drive a session or finish a lap to record telemetry
                </span>
              )}
            </div>

            {savedReplays.length === 0 ? (
              <div className="py-10 px-4 text-center bg-[#0B0E14] border border-white/10 rounded-lg">
                <Film className="w-7 h-7 text-zinc-600 mx-auto mb-2" />
                <div className="text-sm font-medium text-zinc-300">No replays saved yet</div>
                <p className="text-xs text-zinc-500 mt-1">
                  Complete a lap or drive on track, then click Save Replay to capture your run.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {savedReplays.map((rep) => {
                  const specName = CAR_SPECS[rep.carSpec]?.name ?? rep.carSpec;
                  const isNewlySaved = rep.id === justSavedId;
                  return (
                    <div
                      key={rep.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border transition-colors ${
                        isNewlySaved
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : 'bg-[#0B0E14] border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: rep.carColor }}
                          />
                          <span className="text-sm font-semibold text-white truncate">
                            {rep.name}
                          </span>
                          {isNewlySaved && (
                            <span className="text-[10px] font-semibold text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-500/15">
                              NEW
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-400">
                          <span className="text-zinc-300">{rep.track.name}</span>
                          <span aria-hidden="true">·</span>
                          <span>{specName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">
                            {rep.environment.weather} / {rep.environment.timeOfDay}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num text-zinc-300">
                            {formatDurationSec(rep.durationMs)}
                          </span>
                          {rep.lapTimeMs !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num text-emerald-400 font-semibold">
                                Lap {formatLapTime(rep.lapTimeMs)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => onWatchReplay(rep)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs transition-colors cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Watch
                        </button>
                        <button
                          onClick={() => onDeleteReplay(rep.id)}
                          className="p-1.5 rounded-lg bg-[#161B24] hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-zinc-400 hover:text-rose-300 transition-colors cursor-pointer"
                          title="Delete Replay"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
