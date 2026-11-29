import * as THREE from 'three';
import type { CarSpecId, GhostFrame, GhostLapRecord } from '../types/sim';
import type { CarPhysics } from './carPhysics';

const GHOST_STORAGE_KEY = 'apex_clutch_ghosts_v1';
const SAMPLE_INTERVAL_MS = 50; // 20 Hz lightweight ghost recording
const MAX_GHOST_FRAMES = 4000;
const MAX_STORED_TRACK_GHOSTS = 12;

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class GhostRecorder {
  private frames: GhostFrame[] = [];
  private lastSampleMs = -SAMPLE_INTERVAL_MS;

  public reset() {
    this.frames = [];
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;
  }

  public recordStep(phys: CarPhysics) {
    const tMs = Math.max(0, Math.round(phys.currentLapMs));
    if (this.frames.length > 0 && tMs - this.lastSampleMs < SAMPLE_INTERVAL_MS) {
      return;
    }
    if (this.frames.length >= MAX_GHOST_FRAMES) {
      return;
    }
    this.lastSampleMs = tMs;

    this.frames.push({
      tMs,
      x: round3(phys.x),
      y: round3(phys.y),
      z: round3(phys.z),
      yaw: round4(phys.yaw),
      pitch: round4(phys.pitch),
      roll: round4(phys.roll),
      roadPitch: round4(phys.roadPitch),
      bankRoll: round4(phys.bankRoll),
      steerAngle: round4(phys.steerAngle),
      wheelSpinAngle: round3(phys.wheelSpinAngle),
      brake: round3(phys.brake),
      progress: round4(phys.progress),
    });
  }

  public consumeCompletedLap(lapTimeMs: number, phys: CarPhysics): GhostFrame[] | null {
    const completed = this.frames;
    this.frames = [];
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;

    if (completed.length < 10 || lapTimeMs < 4500) {
      return null;
    }

    const last = completed[completed.length - 1];
    if (lapTimeMs > last.tMs + 5) {
      completed.push({
        tMs: Math.round(lapTimeMs),
        x: round3(phys.x),
        y: round3(phys.y),
        z: round3(phys.z),
        yaw: round4(phys.yaw),
        pitch: round4(phys.pitch),
        roll: round4(phys.roll),
        roadPitch: round4(phys.roadPitch),
        bankRoll: round4(phys.bankRoll),
        steerAngle: round4(phys.steerAngle),
        wheelSpinAngle: round3(phys.wheelSpinAngle),
        brake: round3(phys.brake),
        progress: 1,
      });
    }

    return completed;
  }
}

export function createEmptyGhostFrame(): GhostFrame {
  return {
    tMs: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    roadPitch: 0,
    bankRoll: 0,
    steerAngle: 0,
    wheelSpinAngle: 0,
    brake: 0,
    progress: 0,
  };
}

/**
 * Zero-allocation frame sampler for 60fps Three.js loop.
 * Returns false if the ghost lap has already finished for the current lap time.
 */
export function sampleGhostAtTimeInto(
  ghost: GhostLapRecord,
  timeMs: number,
  out: GhostFrame,
): boolean {
  const frames = ghost.frames;
  if (!frames || frames.length === 0) return false;

  const clampedMs = Math.max(0, timeMs);
  const lastIdx = frames.length - 1;

  if (clampedMs <= frames[0].tMs) {
    Object.assign(out, frames[0]);
    return true;
  }
  if (clampedMs >= frames[lastIdx].tMs) {
    Object.assign(out, frames[lastIdx]);
    // Keep ghost briefly visible at finish line for 1.5s, then hide cleanly until next lap
    return clampedMs <= frames[lastIdx].tMs + 1500;
  }

  let lo = 0;
  let hi = lastIdx;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].tMs <= clampedMs) lo = mid;
    else hi = mid;
  }

  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(1, b.tMs - a.tMs);
  const t = THREE.MathUtils.clamp((clampedMs - a.tMs) / span, 0, 1);

  out.tMs = clampedMs;
  out.x = THREE.MathUtils.lerp(a.x, b.x, t);
  out.y = THREE.MathUtils.lerp(a.y, b.y, t);
  out.z = THREE.MathUtils.lerp(a.z, b.z, t);
  out.yaw = lerpAngle(a.yaw, b.yaw, t);
  out.pitch = THREE.MathUtils.lerp(a.pitch, b.pitch, t);
  out.roll = THREE.MathUtils.lerp(a.roll, b.roll, t);
  out.roadPitch = THREE.MathUtils.lerp(a.roadPitch, b.roadPitch, t);
  out.bankRoll = THREE.MathUtils.lerp(a.bankRoll, b.bankRoll, t);
  out.steerAngle = THREE.MathUtils.lerp(a.steerAngle, b.steerAngle, t);
  out.wheelSpinAngle = THREE.MathUtils.lerp(a.wheelSpinAngle, b.wheelSpinAngle, t);
  out.brake = THREE.MathUtils.lerp(a.brake, b.brake, t);
  out.progress = THREE.MathUtils.lerp(a.progress, b.progress, t);
  return true;
}

/**
 * Computes live split delta (ms) vs the recorded ghost lap at the player's current track progress.
 * Negative values mean the player is ahead of their best lap; positive means behind.
 */
export function computeGhostDeltaMs(
  ghost: GhostLapRecord,
  playerLapMs: number,
  playerProgress: number,
): number | null {
  const frames = ghost.frames;
  if (!frames || frames.length < 6 || playerLapMs < 1500) return null;

  const earlyLap = playerLapMs < ghost.lapTimeMs * 0.45;
  const lateLap = playerLapMs > ghost.lapTimeMs * 0.55;

  let bestIdx = -1;
  let bestDist = Infinity;

  for (let i = 0; i < frames.length; i++) {
    const fp = frames[i].progress;
    // Prevent matching start/finish wrap-around frames on the wrong end of the lap
    if (earlyLap && fp > 0.8) continue;
    if (lateLap && fp < 0.2) continue;

    const d = Math.abs(fp - playerProgress);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }

  if (bestIdx < 0 || bestDist > 0.12) return null;

  let ghostTimeAtProgress = frames[bestIdx].tMs;
  if (bestIdx + 1 < frames.length) {
    const a = frames[bestIdx];
    const b = frames[bestIdx + 1];
    const dp = b.progress - a.progress;
    if (dp > 0.0001 && dp < 0.25) {
      const frac = THREE.MathUtils.clamp((playerProgress - a.progress) / dp, 0, 1);
      ghostTimeAtProgress = THREE.MathUtils.lerp(a.tMs, b.tMs, frac);
    }
  }

  return Math.round(playerLapMs - ghostTimeAtProgress);
}

function loadGhostMap(): Record<string, GhostLapRecord> {
  try {
    const raw = localStorage.getItem(GHOST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, GhostLapRecord>;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

function persistGhostMap(map: Record<string, GhostLapRecord>) {
  const entries = Object.entries(map).sort((a, b) => b[1].recordedAt - a[1].recordedAt);
  for (let limit = Math.min(entries.length, MAX_STORED_TRACK_GHOSTS); limit >= 0; limit--) {
    try {
      const trimmed = Object.fromEntries(entries.slice(0, limit));
      localStorage.setItem(GHOST_STORAGE_KEY, JSON.stringify(trimmed));
      return;
    } catch {
      // Storage quota exceeded: drop oldest track ghost and retry
    }
  }
}

export function getGhostForTrack(trackId: string): GhostLapRecord | null {
  const map = loadGhostMap();
  const found = map[trackId];
  if (!found || !Array.isArray(found.frames) || found.frames.length < 10) return null;
  return found;
}

export function saveBestGhostIfFaster(
  trackId: string,
  carSpec: CarSpecId,
  lapTimeMs: number,
  frames: GhostFrame[],
): { saved: boolean; record: GhostLapRecord } {
  const map = loadGhostMap();
  const existing = map[trackId];
  if (existing && existing.lapTimeMs <= lapTimeMs) {
    return { saved: false, record: existing };
  }

  const record: GhostLapRecord = {
    trackId,
    carSpec,
    lapTimeMs: Math.round(lapTimeMs),
    recordedAt: Date.now(),
    frames,
  };
  map[trackId] = record;
  persistGhostMap(map);
  return { saved: true, record };
}

export function clearGhostForTrack(trackId: string): void {
  const map = loadGhostMap();
  if (map[trackId]) {
    delete map[trackId];
    persistGhostMap(map);
  }
}
