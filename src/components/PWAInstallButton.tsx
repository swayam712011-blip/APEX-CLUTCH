import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  variant?: 'default' | 'subtle';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  variant = 'default',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  // Hide when already launched as an installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const baseStyles =
    variant === 'subtle'
      ? 'bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-zinc-100'
      : 'bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
          compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2.5 text-xs'
        } ${baseStyles} ${className}`}
        title={
          isInstallable
            ? 'Install Apex Clutch as an app on your device'
            : 'Download / Install Apex Clutch App'
        }
      >
        <Download className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>Download App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090C]/88 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto bg-[#11151C] border border-white/15 rounded-xl p-5 shadow-2xl space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4 text-amber-400" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-white leading-tight">
                    Download Apex Clutch
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Install for fullscreen cockpit &amp; offline play
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close download instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="bg-[#0B0E14] border border-white/10 rounded-lg p-3.5 space-y-2.5 text-xs text-zinc-300">
                <div className="font-semibold text-white">
                  Install on iPhone / iPad (Safari)
                </div>
                <ol className="space-y-1.5 list-decimal list-inside text-zinc-300 leading-relaxed">
                  <li>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-white font-medium">
                      <Share className="w-3 h-3" /> Share
                    </span>{' '}
                    button in Safari&apos;s toolbar.
                  </li>
                  <li>
                    Scroll down and tap{' '}
                    <strong className="text-white">Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong className="text-amber-300">Add</strong> to launch
                    Apex Clutch like a native app.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="bg-[#0B0E14] border border-white/10 rounded-lg p-3.5 space-y-2.5 text-xs text-zinc-300">
                <div className="font-semibold text-white">
                  {isAndroid
                    ? 'Install on Android (Chrome / Edge)'
                    : 'Install on Desktop or Mobile'}
                </div>
                <ol className="space-y-1.5 list-decimal list-inside text-zinc-300 leading-relaxed">
                  {isInIframe && (
                    <li>
                      Open the app in its own browser tab using the button below
                      (embedded preview frames block native install prompts).
                    </li>
                  )}
                  <li>
                    In Chrome, Edge, or Brave, click the{' '}
                    <strong className="text-white">Install</strong> icon in the
                    address bar or open the browser menu (<strong className="text-white">⋮</strong>).
                  </li>
                  <li>
                    Choose{' '}
                    <strong className="text-amber-300">
                      Install Apex Clutch
                    </strong>{' '}
                    or <strong className="text-amber-300">Add to Home Screen</strong>.
                  </li>
                </ol>
              </div>
            )}

            <div className="flex flex-col gap-2">
              {isInIframe && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in Browser Tab to Install
                </a>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied Link
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-amber-400" />
                      Copy App Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="py-2 px-3 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
