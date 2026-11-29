import * as THREE from 'three';
import type {
  CarSpecId,
  DamageState,
  EnvironmentConfig,
  ReplayFrame,
  SavedReplay,
  TrackDefinition,
} from '../types/sim';
import type { CarPhysics } from './carPhysics';

const REPLAY_STORAGE_KEY = 'apex_clutch_replays_v1';
const SAMPLE_INTERVAL_MS = 50; // 20 Hz telemetry recording
const MAX_SESSION_FRAMES = 3600; // Up to 3 minutes rolling buffer
const MAX_SAVED_REPLAYS = 10;

function cloneDamage(d: DamageState): DamageState {
  return {
    body: Math.round(d.body * 1000) / 1000,
    engine: Math.round(d.engine * 1000) / 1000,
    transmission: Math.round(d.transmission * 1000) / 1000,
    tires: d.tires.map((v) => Math.round(v * 1000) / 1000) as [number, number, number, number],
    suspension: d.suspension.map((v) => Math.round(v * 1000) / 1000) as [number, number, number, number],
    zones: {
      front: Math.round(d.zones.front * 1000) / 1000,
      rear: Math.round(d.zones.rear * 1000) / 1000,
      left: Math.round(d.zones.left * 1000) / 1000,
      right: Math.round(d.zones.right * 1000) / 1000,
    },
  };
}

export class ReplayRecorder {
  private lapFrames: ReplayFrame[] = [];
  private lastCompletedLap: { frames: ReplayFrame[]; lapTimeMs: number } | null = null;
  private accumMs = 0;
  private lapElapsedMs = 0;

  public reset() {
    this.lapFrames = [];
    this.lastCompletedLap = null;
    this.accumMs = 0;
    this.lapElapsedMs = 0;
  }

  public recordStep(dt: number, phys: CarPhysics) {
    const dtMs = dt * 1000;
    this.accumMs += dtMs;
    this.lapElapsedMs += dtMs;

    if (this.accumMs < SAMPLE_INTERVAL_MS && this.lapFrames.length > 0) {
      return;
    }
    this.accumMs = 0;

    const frame: ReplayFrame = {
      tMs: Math.round(this.lapElapsedMs),
      x: Math.round(phys.x * 1000) / 1000,
      y: Math.round(phys.y * 1000) / 1000,
      z: Math.round(phys.z * 1000) / 1000,
      yaw: Math.round(phys.yaw * 10000) / 10000,
      pitch: Math.round(phys.pitch * 10000) / 10000,
      roll: Math.round(phys.roll * 10000) / 10000,
      roadPitch: Math.round(phys.roadPitch * 10000) / 10000,
      bankRoll: Math.round(phys.bankRoll * 10000) / 10000,
      steerAngle: Math.round(phys.steerAngle * 10000) / 10000,
      wheelSpinAngle: Math.round(phys.wheelSpinAngle * 1000) / 1000,
      speedKmh: Math.round(Math.abs(phys.getForwardSpeed()) * 3.6),
      rpm: Math.round(phys.rpm),
      gear: phys.gear,
      clutch: Math.round(phys.clutch * 1000) / 1000,
      throttle: Math.round(phys.throttle * 1000) / 1000,
      brake: Math.round(phys.brake * 1000) / 1000,
      ignitionOn: phys.ignitionOn,
      stalled: phys.stalled,
      headlightsOn: phys.headlightsOn,
      wheelSpinSlip: Math.round(Math.max(phys.wheelSpinSlip, phys.lateralSlip) * 1000) / 1000,
      surface: phys.surface,
      gripPercent: phys.effectiveGripPercent,
      trackRubber: Math.round(phys.trackRubber * 1000) / 1000,
      damage: cloneDamage(phys.damage),
      lap: phys.lap,
      progress: Math.round(phys.progress * 10000) / 10000,
    };

    this.lapFrames.push(frame);
    if (this.lapFrames.length > MAX_SESSION_FRAMES) {
      this.lapFrames.shift();
      const baseT = this.lapFrames[0].tMs;
      for (const f of this.lapFrames) {
        f.tMs -= baseT;
      }
      this.lapElapsedMs -= baseT;
    }
  }

  public onLapCompleted(lapTimeMs: number) {
    if (this.lapFrames.length >= 10) {
      this.lastCompletedLap = {
        frames: this.lapFrames.map((f) => ({ ...f })),
        lapTimeMs: Math.round(lapTimeMs),
      };
    }
    this.lapFrames = [];
    this.lapElapsedMs = 0;
    this.accumMs = 0;
  }

  public hasLastCompletedLap(): boolean {
    return this.lastCompletedLap !== null && this.lastCompletedLap.frames.length >= 10;
  }

  public getCurrentFrameCount(): number {
    return this.lapFrames.length;
  }

  public getLastCompletedLapTimeMs(): number | null {
    return this.lastCompletedLap?.lapTimeMs ?? null;
  }

  public buildSavedReplay(
    source: 'last-lap' | 'current',
    customName: string,
    track: TrackDefinition,
    environment: EnvironmentConfig,
    carSpec: CarSpecId,
    carColor: string,
  ): SavedReplay | null {
    const chosen =
      source === 'last-lap' && this.lastCompletedLap
        ? this.lastCompletedLap.frames
        : this.lapFrames;
    if (chosen.length < 2) return null;

    const firstT = chosen[0].tMs;
    const normalizedFrames = chosen.map((f) => ({
      ...f,
      tMs: Math.max(0, f.tMs - firstT),
    }));
    const durationMs = normalizedFrames[normalizedFrames.length - 1].tMs;
    const lapTimeMs =
      source === 'last-lap' && this.lastCompletedLap ? this.lastCompletedLap.lapTimeMs : null;

    return {
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: customName.trim() || `${track.name} Replay`,
      createdAt: Date.now(),
      durationMs: Math.max(100, durationMs),
      lapTimeMs,
      track: JSON.parse(JSON.stringify(track)) as TrackDefinition,
      environment: { ...environment },
      carSpec,
      carColor,
      frames: normalizedFrames,
    };
  }
}

export function loadSavedReplays(): SavedReplay[] {
  try {
    const raw = localStorage.getItem(REPLAY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedReplay[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r) => Array.isArray(r.frames) && r.frames.length >= 2);
  } catch {
    return [];
  }
}

export function persistReplay(replay: SavedReplay): SavedReplay[] {
  const existing = loadSavedReplays();
  const next = [replay, ...existing.filter((r) => r.id !== replay.id)].slice(0, MAX_SAVED_REPLAYS);

  for (let limit = next.length; limit >= 1; limit--) {
    try {
      const candidate = next.slice(0, limit);
      localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(candidate));
      return candidate;
    } catch {
      // Storage quota exceeded: trim oldest replay and retry
    }
  }
  return next;
}

export function deleteSavedReplay(id: string): SavedReplay[] {
  const next = loadSavedReplays().filter((r) => r.id !== id);
  try {
    localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function sampleReplayAtTime(replay: SavedReplay, timeMs: number): ReplayFrame {
  const frames = replay.frames;
  if (frames.length === 1 || timeMs <= frames[0].tMs) return frames[0];
  const lastIdx = frames.length - 1;
  if (timeMs >= frames[lastIdx].tMs) return frames[lastIdx];

  // Binary search for bracketing frames
  let lo = 0;
  let hi = lastIdx;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].tMs <= timeMs) lo = mid;
    else hi = mid;
  }

  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(1, b.tMs - a.tMs);
  const t = THREE.MathUtils.clamp((timeMs - a.tMs) / span, 0, 1);

  return {
    tMs: timeMs,
    x: THREE.MathUtils.lerp(a.x, b.x, t),
    y: THREE.MathUtils.lerp(a.y, b.y, t),
    z: THREE.MathUtils.lerp(a.z, b.z, t),
    yaw: lerpAngle(a.yaw, b.yaw, t),
    pitch: THREE.MathUtils.lerp(a.pitch, b.pitch, t),
    roll: THREE.MathUtils.lerp(a.roll, b.roll, t),
    roadPitch: THREE.MathUtils.lerp(a.roadPitch, b.roadPitch, t),
    bankRoll: THREE.MathUtils.lerp(a.bankRoll, b.bankRoll, t),
    steerAngle: THREE.MathUtils.lerp(a.steerAngle, b.steerAngle, t),
    wheelSpinAngle: THREE.MathUtils.lerp(a.wheelSpinAngle, b.wheelSpinAngle, t),
    speedKmh: Math.round(THREE.MathUtils.lerp(a.speedKmh, b.speedKmh, t)),
    rpm: Math.round(THREE.MathUtils.lerp(a.rpm, b.rpm, t)),
    gear: t < 0.5 ? a.gear : b.gear,
    clutch: THREE.MathUtils.lerp(a.clutch, b.clutch, t),
    throttle: THREE.MathUtils.lerp(a.throttle, b.throttle, t),
    brake: THREE.MathUtils.lerp(a.brake, b.brake, t),
    ignitionOn: t < 0.5 ? a.ignitionOn : b.ignitionOn,
    stalled: t < 0.5 ? a.stalled : b.stalled,
    headlightsOn: t < 0.5 ? a.headlightsOn : b.headlightsOn,
    wheelSpinSlip: THREE.MathUtils.lerp(a.wheelSpinSlip, b.wheelSpinSlip, t),
    surface: t < 0.5 ? a.surface : b.surface,
    gripPercent: Math.round(THREE.MathUtils.lerp(a.gripPercent, b.gripPercent, t)),
    damage: t < 0.5 ? a.damage : b.damage,
    lap: t < 0.5 ? a.lap : b.lap,
    progress: THREE.MathUtils.lerp(a.progress, b.progress, t),
  };
}
