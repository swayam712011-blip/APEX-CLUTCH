import React, { useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';

interface LandscapeGuardProps {
  onContinuePortrait?: () => void;
}

export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ onContinuePortrait }) => {
  const [lockAttempted, setLockAttempted] = useState(false);

  const handleRequestLandscape = async () => {
    setLockAttempted(true);
    try {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
      const orient = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
      }
    } catch {
      // Browsers like iOS Safari block programmatic orientation.lock; physical rotation unlocks immediately.
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0D10]/96 flex flex-col items-center justify-center p-5 text-center">
      <div className="w-full max-w-xs bg-[#11151C] border border-white/15 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-500/12 border border-amber-500/35 flex items-center justify-center">
          <Smartphone className="w-9 h-9 text-amber-400 -rotate-90 transition-transform" />
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
            Apex Clutch
          </div>
          <h1 className="font-display text-xl font-bold text-white leading-tight">
            Landscape Recommended
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Rotate your phone sideways for the widescreen cockpit, or continue in compact portrait mode.
          </p>
        </div>

        <div className="space-y-2">
          <button
            onClick={() => void handleRequestLandscape()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition-colors cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            Switch to Fullscreen Landscape
          </button>

          {onContinuePortrait && (
            <button
              onClick={onContinuePortrait}
              className="w-full min-h-[42px] flex items-center justify-center py-2 px-4 rounded-xl bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-semibold text-zinc-200 transition-colors cursor-pointer"
            >
              Continue in Portrait Mode
            </button>
          )}
        </div>

        {lockAttempted && (
          <p className="text-[11px] text-zinc-500">
            If your browser stays upright, unlock screen rotation or tap Continue in Portrait Mode.
          </p>
        )}
      </div>
    </div>
  );
};
