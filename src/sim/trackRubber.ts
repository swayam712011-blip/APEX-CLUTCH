import * as THREE from 'three';
import type { WeatherCondition } from '../types/sim';

export type RacingLineStatus = 'rubbered' | 'green' | 'offline';

export interface RubberGripSample {
  rubber: number; // 0..1 at current car lateral position
  marble: number; // 0..1 loose marbles off-line
  gripMultiplier: number; // multiplier applied on asphalt
  lineStatus: RacingLineStatus;
}

/**
 * Spatial 2D surface grip & rubber buildup field over a closed-loop track.
 * Longitudinal axis: `segments` (matching track samples 0..N-1).
 * Lateral axis: `lanes` across [-halfWidth, +halfWidth].
 */
export class TrackRubberField {
  public readonly segments: number;
  public readonly lanes: number;
  public readonly data: Float32Array;
  public readonly marbles: Float32Array;
  public dirtyForTexture = true;

  private dirtyIndices = new Set<number>();
  private segPeakCache: Float32Array;
  private cachedAvgPeak = 0;
  private peakCacheDirty = true;

  constructor(segments = 340, lanes = 32) {
    this.segments = segments;
    this.lanes = lanes;
    this.data = new Float32Array(segments * lanes);
    this.marbles = new Float32Array(segments * lanes);
    this.segPeakCache = new Float32Array(segments);
  }

  public reset() {
    this.data.fill(0);
    this.marbles.fill(0);
    this.segPeakCache.fill(0);
    this.cachedAvgPeak = 0;
    this.peakCacheDirty = false;
    this.dirtyForTexture = true;
    this.dirtyIndices.clear();
  }

  private toSegIndex(sampleIndex: number, sampleCount: number): number {
    if (sampleCount <= 0) return 0;
    const mapped = Math.floor((sampleIndex / sampleCount) * this.segments);
    return ((mapped % this.segments) + this.segments) % this.segments;
  }

  private toLaneFloat(lateralOffset: number, halfWidth: number): number {
    const norm = (lateralOffset / Math.max(1, halfWidth)) * 0.5 + 0.5; // 0..1
    return THREE.MathUtils.clamp(norm, 0, 0.9999) * (this.lanes - 1);
  }

  /**
   * Deposits tire rubber along the car's left & right tire paths and flings
   * slight rubber marbles toward outer unrubbered lanes under high lateral load/slip.
   */
  public depositAtTrackPos(
    sampleIndex: number,
    sampleCount: number,
    lateralOffset: number,
    halfWidth: number,
    speedMs: number,
    slip: number,
    dt: number,
    weather: WeatherCondition,
    recordDeltas = false,
  ): boolean {
    if (speedMs < 3.5 || Math.abs(lateralOffset) > halfWidth + 0.35) {
      return false;
    }

    const weatherFactor =
      weather === 'clear'
        ? 1.0
        : weather === 'fog'
          ? 0.78
          : weather === 'rain'
            ? 0.16
            : 0.08;

    const speedFactor = THREE.MathUtils.clamp((speedMs - 3.5) / 28, 0.15, 1.35);
    const loadFactor = 1.0 + THREE.MathUtils.clamp(slip, 0, 1) * 2.1;
    // Calibrated so a clean single-car lap builds ~18-26% rubber along the driven line
    const baseDeposit = 0.78 * speedFactor * loadFactor * weatherFactor * dt;
    if (baseDeposit <= 0.0001) return false;

    const centerSeg = this.toSegIndex(sampleIndex, sampleCount);
    const trackHalfGauge = 0.86; // Left & right tire pair spacing (~1.72m track width)
    const wheelOffsets = [lateralOffset - trackHalfGauge, lateralOffset + trackHalfGauge];

    let changed = false;

    for (let w = 0; w < wheelOffsets.length; w++) {
      const wLat = wheelOffsets[w];
      if (Math.abs(wLat) > halfWidth) continue;

      const laneF = this.toLaneFloat(wLat, halfWidth);
      const laneCenter = Math.round(laneF);

      for (let ds = -1; ds <= 1; ds++) {
        const seg = (centerSeg + ds + this.segments) % this.segments;
        const segWeight = ds === 0 ? 1.0 : 0.45;

        for (let dl = -2; dl <= 2; dl++) {
          const lane = laneCenter + dl;
          if (lane < 0 || lane >= this.lanes) continue;

          const dist = Math.abs(lane - laneF);
          const laneWeight = Math.max(0, 1 - dist / 2.2);
          if (laneWeight <= 0) continue;

          const idx = seg * this.lanes + lane;
          const prev = this.data[idx];
          // Diminishing returns as cell saturates toward 1.0
          const delta = baseDeposit * segWeight * laneWeight * (1 - prev * 0.72);
          const next = Math.min(1, prev + delta);

          if (next > prev + 0.0002) {
            this.data[idx] = next;
            // Driving over a lane sweeps loose marbles clear
            if (this.marbles[idx] > 0) {
              this.marbles[idx] = Math.max(0, this.marbles[idx] - delta * 2.5);
            }
            if (recordDeltas) this.dirtyIndices.add(idx);
            changed = true;
          }
        }
      }
    }

    // Fling a tiny amount of loose marbles toward the outer edge of the corner
    if (slip > 0.16 && weatherFactor > 0.4) {
      const marbleLane =
        lateralOffset >= 0
          ? Math.min(this.lanes - 1, Math.round(this.lanes * 0.88))
          : Math.max(0, Math.round(this.lanes * 0.12));
      const idx = centerSeg * this.lanes + marbleLane;
      if (this.data[idx] < 0.2) {
        this.marbles[idx] = Math.min(1, this.marbles[idx] + baseDeposit * 0.18 * slip);
        changed = true;
      }
    }

    if (changed) {
      this.dirtyForTexture = true;
      this.peakCacheDirty = true;
    }
    return changed;
  }

  public applyRainWash(dt: number, weather: WeatherCondition) {
    if (weather !== 'rain' && weather !== 'storm') return;
    const wash = (weather === 'storm' ? 0.012 : 0.005) * dt;
    let any = false;
    for (let i = 0; i < this.data.length; i++) {
      if (this.data[i] > 0.01) {
        this.data[i] = Math.max(0, this.data[i] - wash);
        any = true;
      }
      if (this.marbles[i] > 0.01) {
        this.marbles[i] = Math.max(0, this.marbles[i] - wash * 2.5);
      }
    }
    if (any) {
      this.dirtyForTexture = true;
      this.peakCacheDirty = true;
    }
  }

  public sampleGripInfo(
    sampleIndex: number,
    sampleCount: number,
    lateralOffset: number,
    halfWidth: number,
    weather: WeatherCondition,
  ): RubberGripSample {
    const seg = this.toSegIndex(sampleIndex, sampleCount);
    const laneF = this.toLaneFloat(lateralOffset, halfWidth);
    const l0 = Math.floor(laneF);
    const l1 = Math.min(this.lanes - 1, l0 + 1);
    const frac = laneF - l0;

    const base = seg * this.lanes;
    const rubber = THREE.MathUtils.lerp(this.data[base + l0], this.data[base + l1], frac);
    const marble = THREE.MathUtils.lerp(this.marbles[base + l0], this.marbles[base + l1], frac);

    // Find the peak rubber in this track segment to detect when the car is off the established line
    let segPeak = 0;
    for (let l = 0; l < this.lanes; l++) {
      const v = this.data[base + l];
      if (v > segPeak) segPeak = v;
    }

    const absNormLat = Math.abs(lateralOffset) / Math.max(1, halfWidth);
    const isWet = weather === 'rain' || weather === 'storm';

    let gripMultiplier: number;
    let lineStatus: RacingLineStatus;

    if (isWet) {
      // Wet physics: rubbered line holds a subtle film of standing water, making fresh/off-line slightly more consistent
      const wetRubberPenalty = rubber * (weather === 'storm' ? 0.08 : 0.05);
      gripMultiplier = 0.94 - wetRubberPenalty - marble * 0.04;
      lineStatus = rubber >= 0.25 ? 'rubbered' : absNormLat > 0.68 ? 'offline' : 'green';
    } else {
      // Dry / Fog physics:
      // - Unrubbered green tarmac starts at 0.89x
      // - Off-line outer margins & marble zones drop down to 0.79x..0.83x
      // - Rubbered racing line ramps smoothly up to 1.18x (+29% over green, +45% over dusty off-line)
      const edgePenalty = THREE.MathUtils.smoothstep(absNormLat, 0.58, 0.96) * 0.075;
      const marblePenalty = marble * 0.055;
      const unrubberedOffLineDrop =
        segPeak > 0.25 && rubber < segPeak * 0.35 ? 0.045 * (1 - rubber / 0.35) : 0;

      const greenBase = Math.max(0.77, 0.89 - edgePenalty - marblePenalty - unrubberedOffLineDrop);
      const rubberBonus = Math.pow(rubber, 0.82) * 0.29;
      gripMultiplier = greenBase + rubberBonus;

      if (rubber >= 0.2) {
        lineStatus = 'rubbered';
      } else if (absNormLat > 0.62 || unrubberedOffLineDrop > 0.015 || marble > 0.08) {
        lineStatus = 'offline';
      } else {
        lineStatus = 'green';
      }
    }

    return {
      rubber,
      marble,
      gripMultiplier,
      lineStatus,
    };
  }

  /**
   * Returns 0..1 average peak rubber across the whole circuit.
   */
  public getAverageLineBuildup(): number {
    if (this.peakCacheDirty) {
      let sum = 0;
      for (let s = 0; s < this.segments; s++) {
        const base = s * this.lanes;
        let peak = 0;
        for (let l = 0; l < this.lanes; l++) {
          if (this.data[base + l] > peak) peak = this.data[base + l];
        }
        this.segPeakCache[s] = peak;
        sum += peak;
      }
      this.cachedAvgPeak = sum / Math.max(1, this.segments);
      this.peakCacheDirty = false;
    }
    return this.cachedAvgPeak;
  }

  public consumeDeltas(): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    for (const idx of this.dirtyIndices) {
      out.push([idx, Math.round(this.data[idx] * 255)]);
    }
    this.dirtyIndices.clear();
    return out;
  }

  public exportQuantized(): number[] {
    const out = new Array<number>(this.data.length);
    for (let i = 0; i < this.data.length; i++) {
      out[i] = Math.round(this.data[i] * 255);
    }
    return out;
  }

  public applyServerDelta(
    serverSegments: number,
    serverLanes: number,
    updates: Array<[number, number]>,
  ) {
    for (let i = 0; i < updates.length; i++) {
      const [sIdx, qVal] = updates[i];
      const sSeg = Math.floor(sIdx / serverLanes);
      const sLane = sIdx % serverLanes;
      const val = THREE.MathUtils.clamp(qVal / 255, 0, 1);

      const segStart = Math.floor((sSeg / serverSegments) * this.segments);
      const segEnd = Math.max(segStart + 1, Math.floor(((sSeg + 1) / serverSegments) * this.segments));
      const laneStart = Math.floor((sLane / serverLanes) * this.lanes);
      const laneEnd = Math.max(laneStart + 1, Math.floor(((sLane + 1) / serverLanes) * this.lanes));

      for (let seg = segStart; seg < segEnd && seg < this.segments; seg++) {
        for (let lane = laneStart; lane < laneEnd && lane < this.lanes; lane++) {
          const idx = seg * this.lanes + lane;
          // Preserve whichever is higher for smooth optimistic reconciliation
          if (val > this.data[idx]) {
            this.data[idx] = val;
          }
        }
      }
    }
    this.dirtyForTexture = true;
    this.peakCacheDirty = true;
  }

  public applyServerFull(serverSegments: number, serverLanes: number, quantized: number[]) {
    for (let seg = 0; seg < this.segments; seg++) {
      const sSeg = Math.min(serverSegments - 1, Math.floor((seg / this.segments) * serverSegments));
      for (let lane = 0; lane < this.lanes; lane++) {
        const sLane = Math.min(serverLanes - 1, Math.floor((lane / this.lanes) * serverLanes));
        const q = quantized[sSeg * serverLanes + sLane] ?? 0;
        this.data[seg * this.lanes + lane] = THREE.MathUtils.clamp(q / 255, 0, 1);
      }
    }
    this.dirtyForTexture = true;
    this.peakCacheDirty = true;
  }

  public writeToTextureBuffer(rgba: Uint8Array) {
    const total = this.segments * this.lanes;
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      rgba[p] = Math.min(255, Math.round(this.data[i] * 255));
      rgba[p + 1] = Math.min(255, Math.round(this.marbles[i] * 255));
      rgba[p + 2] = 0;
      rgba[p + 3] = 255;
    }
    this.dirtyForTexture = false;
  }
}
