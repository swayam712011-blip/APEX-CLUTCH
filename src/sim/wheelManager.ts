import * as THREE from 'three';
import type {
  DamageState,
  TireCompoundId,
  WeatherCondition,
  WheelConfig,
  WheelRimFinish,
  WheelRimStyle,
  WheelTelemetry,
} from '../types/sim';

export interface TireCompoundSpec {
  id: TireCompoundId;
  shortCode: string;
  name: string;
  description: string;
  dryGripMult: number;
  wetGripMult: number;
  brakeWetBonus: number;
  hydroplaneReduction: number; // 0..1 fraction of hydroplaning removed
  wearRate: number;
  optimalTempC: number;
  rubberDepositBonus: number;
  stripeHex: string;
}

export const TIRE_COMPOUNDS: Record<TireCompoundId, TireCompoundSpec> = {
  soft: {
    id: 'soft',
    shortCode: 'S',
    name: 'Soft Slicks',
    description: 'Maximum dry grip & fast rubbering; wears quickly and struggles in rain.',
    dryGripMult: 1.13,
    wetGripMult: 0.6,
    brakeWetBonus: 0.85,
    hydroplaneReduction: 0.05,
    wearRate: 1.45,
    optimalTempC: 88,
    rubberDepositBonus: 1.38,
    stripeHex: '#ef4444',
  },
  medium: {
    id: 'medium',
    shortCode: 'M',
    name: 'Medium Sport',
    description: 'Balanced dry traction, predictable warmup, and moderate damp tolerance.',
    dryGripMult: 1.02,
    wetGripMult: 0.82,
    brakeWetBonus: 0.96,
    hydroplaneReduction: 0.22,
    wearRate: 1.0,
    optimalTempC: 78,
    rubberDepositBonus: 1.0,
    stripeHex: '#f59e0b',
  },
  hard: {
    id: 'hard',
    shortCode: 'H',
    name: 'Hard Endurance',
    description: 'Long-stint durability with slow thermal buildup and consistent wear.',
    dryGripMult: 0.94,
    wetGripMult: 0.78,
    brakeWetBonus: 0.92,
    hydroplaneReduction: 0.18,
    wearRate: 0.55,
    optimalTempC: 74,
    rubberDepositBonus: 0.72,
    stripeHex: '#e2e8f0',
  },
  wet: {
    id: 'wet',
    shortCode: 'W',
    name: 'Full Wet Grooved',
    description: 'Deep tread channels evacuate standing water for superior rain & storm grip.',
    dryGripMult: 0.87,
    wetGripMult: 1.38,
    brakeWetBonus: 1.28,
    hydroplaneReduction: 0.78,
    wearRate: 1.25,
    optimalTempC: 58,
    rubberDepositBonus: 0.45,
    stripeHex: '#38bdf8',
  },
};

export const RIM_STYLES: Array<{ id: WheelRimStyle; name: string }> = [
  { id: 'twin-spoke', name: 'Twin-Spoke' },
  { id: 'mesh-forged', name: 'Forged Mesh' },
  { id: 'aero-fan', name: 'Aero Fan' },
  { id: 'deep-dish', name: 'Deep Dish' },
];

export const RIM_FINISHES: Record<
  WheelRimFinish,
  { name: string; hex: string; metalness: number; roughness: number }
> = {
  silver: { name: 'Brushed Silver', hex: '#d1d5db', metalness: 0.88, roughness: 0.22 },
  bronze: { name: 'Matte Bronze', hex: '#b47b44', metalness: 0.78, roughness: 0.34 },
  gunmetal: { name: 'Graphite Gunmetal', hex: '#475569', metalness: 0.85, roughness: 0.28 },
  gold: { name: 'Anodized Gold', hex: '#eab308', metalness: 0.9, roughness: 0.24 },
};

export function createDefaultWheelConfig(): WheelConfig {
  return {
    autoEnabled: true,
    autoWeatherCompound: true,
    autoWearReplace: true,
    autoPressureTrim: true,
    wearReplaceThreshold: 0.72,
    compound: 'medium',
    rimStyle: 'twin-spoke',
    rimFinish: 'silver',
    targetPsiFront: 31.0,
    targetPsiRear: 29.5,
  };
}

export interface WheelPhysicsModifiers {
  compoundGripMult: number;
  compoundBrakeMult: number;
  hydroplaneReduction: number;
  rubberDepositMult: number;
}

export class WheelManager {
  public config: WheelConfig;
  public temps: [number, number, number, number] = [42, 42, 42, 42];
  public psis: [number, number, number, number] = [31, 31, 29.5, 29.5];
  public gripIndices: [number, number, number, number] = [1, 1, 1, 1];
  public statusMessage: string | null = null;

  private statusTimer = 0;
  private autoSwapCooldown = 0;
  private preferredDryCompound: TireCompoundId = 'medium';

  constructor(initialConfig?: WheelConfig) {
    this.config = initialConfig ? { ...initialConfig } : createDefaultWheelConfig();
    if (this.config.compound !== 'wet') {
      this.preferredDryCompound = this.config.compound;
    }
  }

  public setConfig(next: WheelConfig) {
    const prevCompound = this.config.compound;
    this.config = { ...next };
    if (next.compound !== 'wet') {
      this.preferredDryCompound = next.compound;
    }
    if (prevCompound !== next.compound) {
      // Newly fitted set comes off tire warmers
      this.temps = [64, 64, 64, 64];
      this.statusMessage = `Fitted ${TIRE_COMPOUNDS[next.compound].name}`;
      this.statusTimer = 2.4;
    }
  }

  public resetTempsForFreshSet() {
    this.temps = [58, 58, 58, 58];
    this.psis = [
      this.config.targetPsiFront,
      this.config.targetPsiFront,
      this.config.targetPsiRear,
      this.config.targetPsiRear,
    ];
  }

  public swapSingleWheel(index: number, damage: DamageState) {
    if (index < 0 || index > 3) return;
    damage.tires[index] = 0;
    this.temps[index] = 58;
    const labels = ['Front-Left', 'Front-Right', 'Rear-Left', 'Rear-Right'];
    this.statusMessage = `Wheel Manager: Replaced ${labels[index]} Tire`;
    this.statusTimer = 2.2;
  }

  public swapAllWheels(damage: DamageState) {
    damage.tires = [0, 0, 0, 0];
    this.resetTempsForFreshSet();
    this.statusMessage = `Wheel Manager: Fresh ${TIRE_COMPOUNDS[this.config.compound].name} Fitted`;
    this.statusTimer = 2.4;
  }

  public step(
    dt: number,
    speedMs: number,
    wheelSpinSlip: number,
    lateralSlip: number,
    brake: number,
    weather: WeatherCondition,
    surface: 'asphalt' | 'curb' | 'offtrack',
    damage: DamageState,
    onCompoundChanged?: (compound: TireCompoundId) => void,
  ): WheelPhysicsModifiers {
    if (this.statusTimer > 0) {
      this.statusTimer = Math.max(0, this.statusTimer - dt);
      if (this.statusTimer === 0) this.statusMessage = null;
    }
    if (this.autoSwapCooldown > 0) {
      this.autoSwapCooldown = Math.max(0, this.autoSwapCooldown - dt);
    }

    const isWetWeather = weather === 'rain' || weather === 'storm';

    // 1. Auto Weather Compound Switching
    if (this.config.autoEnabled && this.config.autoWeatherCompound && this.autoSwapCooldown <= 0) {
      if (isWetWeather && this.config.compound !== 'wet') {
        this.config.compound = 'wet';
        this.temps = [56, 56, 56, 56];
        this.autoSwapCooldown = 3.5;
        this.statusMessage = 'Auto Wheel Manager: Fitted Full Wet Tires for rain';
        this.statusTimer = 3.2;
        onCompoundChanged?.('wet');
      } else if (!isWetWeather && this.config.compound === 'wet') {
        const dryTarget = this.preferredDryCompound;
        this.config.compound = dryTarget;
        this.temps = [68, 68, 68, 68];
        this.autoSwapCooldown = 3.5;
        this.statusMessage = `Auto Wheel Manager: Fitted ${TIRE_COMPOUNDS[dryTarget].name} for dry track`;
        this.statusTimer = 3.2;
        onCompoundChanged?.(dryTarget);
      }
    }

    const spec = TIRE_COMPOUNDS[this.config.compound];

    // 2. Auto Tire Pressure & Balance Trim
    if (this.config.autoEnabled && this.config.autoPressureTrim) {
      const idealColdFront = isWetWeather ? 28.5 : 30.5;
      const idealColdRear = isWetWeather ? 27.5 : 29.5;
      this.config.targetPsiFront = THREE.MathUtils.lerp(
        this.config.targetPsiFront,
        idealColdFront,
        1 - Math.exp(-0.5 * dt),
      );
      this.config.targetPsiRear = THREE.MathUtils.lerp(
        this.config.targetPsiRear,
        idealColdRear,
        1 - Math.exp(-0.5 * dt),
      );
    }

    // 3. Per-wheel thermal, PSI, and realistic driving wear
    const ambientC = weather === 'storm' ? 14 : weather === 'rain' ? 16 : weather === 'fog' ? 18 : 26;
    const speedFactor = THREE.MathUtils.clamp(speedMs / 35, 0, 1.5);
    const totalSlip = Math.max(wheelSpinSlip, lateralSlip);
    const dryPenaltyOnWet = !isWetWeather && this.config.compound === 'wet' ? 1.85 : 1.0;
    const offtrackAbrasion = surface === 'offtrack' ? 2.1 : surface === 'curb' ? 1.35 : 1.0;

    let sumGrip = 0;
    for (let i = 0; i < 4; i++) {
      const isFront = i < 2;
      const basePsi = isFront ? this.config.targetPsiFront : this.config.targetPsiRear;

      // Front tires heat more under braking; rear tires heat more under drive wheelspin
      const axleLoadHeat = isFront ? brake * 22 + lateralSlip * 18 : wheelSpinSlip * 26 + lateralSlip * 15;
      const rollingHeat = speedFactor * 14;
      const wetCooling = isWetWeather ? (this.config.compound === 'wet' ? 12 : 16) : 0;
      const heatGen = (rollingHeat + axleLoadHeat) * (dryPenaltyOnWet > 1 ? 1.35 : 1.0);
      const cooling = (this.temps[i] - ambientC) * (0.045 + speedFactor * 0.02 + wetCooling * 0.004);

      this.temps[i] = THREE.MathUtils.clamp(
        this.temps[i] + (heatGen * 0.18 - cooling) * dt,
        ambientC,
        128,
      );

      // Hot PSI rises with temp and drops if tire carcass is damaged
      const thermalPsiRatio = 1 + (this.temps[i] - 24) * 0.0024;
      const damageLeak = 1 - damage.tires[i] * 0.38;
      this.psis[i] = Math.round(basePsi * thermalPsiRatio * damageLeak * 10) / 10;

      // Gradual driving wear (noticeable over sustained laps/drifting without annoying instant wear)
      const wearBase =
        (0.0014 * speedFactor + 0.011 * totalSlip * totalSlip + 0.0025 * brake * speedFactor) *
        spec.wearRate *
        dryPenaltyOnWet *
        offtrackAbrasion;
      damage.tires[i] = Math.min(1, damage.tires[i] + wearBase * dt);

      // Thermal & pressure grip curve per wheel
      const tempDelta = Math.abs(this.temps[i] - spec.optimalTempC);
      const thermalGrip = 1.0 - THREE.MathUtils.clamp((tempDelta - 14) / 90, 0, 0.16);
      const psiDelta = Math.abs(this.psis[i] - 31.5);
      const psiGrip = 1.0 - THREE.MathUtils.clamp((psiDelta - 2.5) / 28, 0, 0.12);
      const wheelWearGrip = 1 - damage.tires[i] * 0.42;

      const baseCompGrip = isWetWeather ? spec.wetGripMult : spec.dryGripMult;
      const wGrip = baseCompGrip * thermalGrip * psiGrip * wheelWearGrip;
      this.gripIndices[i] = wGrip;
      sumGrip += wGrip;
    }

    // 4. Auto Wear Replacement when any tire passes threshold
    if (this.config.autoEnabled && this.config.autoWearReplace && this.autoSwapCooldown <= 0) {
      const worstWear = Math.max(
        damage.tires[0],
        damage.tires[1],
        damage.tires[2],
        damage.tires[3],
      );
      if (worstWear >= this.config.wearReplaceThreshold) {
        damage.tires = [0, 0, 0, 0];
        this.temps = [64, 64, 64, 64];
        this.autoSwapCooldown = 4.0;
        this.statusMessage = `Auto Wheel Manager: Swapped worn tires (${Math.round((1 - worstWear) * 100)}% tread)`;
        this.statusTimer = 3.2;
      }
    }

    const avgCornerGrip = sumGrip * 0.25;
    // Normalize out damage.tires factor here because CarPhysics already applies tireHealthMult separately
    const avgWearFactor = Math.max(
      0.52,
      1 -
        ((damage.tires[0] + damage.tires[1] + damage.tires[2] + damage.tires[3]) * 0.25) * 0.42,
    );
    const compoundGripMult = avgCornerGrip / avgWearFactor;

    return {
      compoundGripMult,
      compoundBrakeMult: isWetWeather ? spec.brakeWetBonus : THREE.MathUtils.lerp(1.0, spec.dryGripMult, 0.7),
      hydroplaneReduction: spec.hydroplaneReduction,
      rubberDepositMult: spec.rubberDepositBonus,
    };
  }

  public getWheelTelemetry(damage: DamageState): [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry] {
    return [0, 1, 2, 3].map((i) => ({
      wear: damage.tires[i],
      tempC: Math.round(this.temps[i]),
      psi: this.psis[i],
      gripIndex: Math.round(this.gripIndices[i] * 100) / 100,
    })) as [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];
  }
}
