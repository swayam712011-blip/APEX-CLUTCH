import { useEffect, useState } from 'react';

export interface ViewportProfile {
  width: number;
  height: number;
  isPortrait: boolean;
  isTouchDevice: boolean;
  isMobilePortraitBlocked: boolean;
  isCompactLandscape: boolean;
  isNarrowPortrait: boolean;
  isCompactMobile: boolean;
  showTouchControls: boolean;
}

function readViewportProfile(): ViewportProfile {
  if (typeof window === 'undefined') {
    return {
      width: 1440,
      height: 900,
      isPortrait: false,
      isTouchDevice: false,
      isMobilePortraitBlocked: false,
      isCompactLandscape: false,
      isNarrowPortrait: false,
      isCompactMobile: false,
      showTouchControls: false,
    };
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const isPortrait = height > width;
  const minDim = Math.min(width, height);
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const isTouchDevice =
    coarsePointer ||
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);

  // Mobile phones in portrait mode prompt for landscape (with optional portrait fallback).
  const isMobilePortraitBlocked =
    isPortrait && ((isTouchDevice && minDim <= 640) || width <= 560);

  // Mobile phones in landscape mode have short viewport height (typically 320px-480px).
  const isCompactLandscape = !isPortrait && ((isTouchDevice && height <= 560) || height <= 500);

  const isNarrowPortrait = isPortrait && width < 640;
  const isCompactMobile = isCompactLandscape || isNarrowPortrait;
  const showTouchControls = isTouchDevice || isCompactMobile;

  return {
    width,
    height,
    isPortrait,
    isTouchDevice,
    isMobilePortraitBlocked,
    isCompactLandscape,
    isNarrowPortrait,
    isCompactMobile,
    showTouchControls,
  };
}

export function useViewportProfile(): ViewportProfile {
  const [profile, setProfile] = useState<ViewportProfile>(() => readViewportProfile());

  useEffect(() => {
    const sync = () => {
      setProfile(readViewportProfile());
    };

    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    const mq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    mq?.addEventListener?.('change', sync);

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      mq?.removeEventListener?.('change', sync);
    };
  }, []);

  return profile;
}
