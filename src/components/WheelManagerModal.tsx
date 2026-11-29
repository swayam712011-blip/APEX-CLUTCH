import React from 'react';
import { Disc3, RefreshCw, ShieldCheck, Thermometer, X } from 'lucide-react';
import type {
  TireCompoundId,
  WheelConfig,
  WheelRimFinish,
  WheelRimStyle,
  WheelTelemetry,
} from '../types/sim';
import { RIM_FINISHES, RIM_STYLES, TIRE_COMPOUNDS } from '../sim/wheelManager';

interface WheelManagerModalProps {
  config: WheelConfig;
  wheels: [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];
  weather: string;
  onChangeConfig: (next: WheelConfig) => void;
  onSwapSingleWheel: (index: number) => void;
  onSwapAllWheels: () => void;
  onClose: () => void;
}

const CORNER_LABELS = ['Front Left (FL)', 'Front Right (FR)', 'Rear Left (RL)', 'Rear Right (RR)'];

function treadColor(wear: number): string {
  const health = 1 - wear;
  if (health >= 0.65) return 'text-emerald-400';
  if (health >= 0.32) return 'text-amber-400';
  return 'text-rose-400';
}

function treadBarColor(wear: number): string {
  const health = 1 - wear;
  if (health >= 0.65) return 'bg-emerald-400';
  if (health >= 0.32) return 'bg-amber-400';
  return 'bg-rose-500';
}

function tempBadgeColor(tempC: number, optimalC: number): string {
  const diff = tempC - optimalC;
  if (diff > 20) return 'text-rose-400';
  if (diff < -18) return 'text-sky-400';
  return 'text-emerald-400';
}

export const WheelManagerModal: React.FC<WheelManagerModalProps> = ({
  config,
  wheels,
  weather,
  onChangeConfig,
  onSwapSingleWheel,
  onSwapAllWheels,
  onClose,
}) => {
  const activeSpec = TIRE_COMPOUNDS[config.compound];

  const update = (patch: Partial<WheelConfig>) => {
    onChangeConfig({ ...config, ...patch });
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#07090C]/90 p-2 sm:p-4">
      <div className="w-full max-w-3xl max-h-[94dvh] flex flex-col bg-[#11151C] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 sm:px-5 sm:py-4 border-b border-white/10 bg-[#0D1016]">
          <div className="flex items-center gap-2.5">
            <Disc3 className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-white leading-none">
                Auto Wheel &amp; Tire Manager
              </h2>
              <p className="text-xs text-zinc-400 mt-1 hidden sm:block">
                Automated compound switching, wear replacement, pressure trim &amp; 3D wheel setup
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
          {/* Auto Wheel Manager Automation Panel */}
          <div className="bg-[#0B0E14] border border-amber-500/30 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    Auto Wheel Manager
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Monitors weather ({weather}), tread wear, and tire temperature automatically
                  </div>
                </div>
              </div>
              <button
                onClick={() => update({ autoEnabled: !config.autoEnabled })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  config.autoEnabled
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {config.autoEnabled ? 'AUTO: ON' : 'MANUAL ONLY'}
              </button>
            </div>

            <div
              className={`grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/10 ${
                config.autoEnabled ? '' : 'opacity-50 pointer-events-none'
              }`}
            >
              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-[#131822] border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoWeatherCompound}
                  onChange={(e) => update({ autoWeatherCompound: e.target.checked })}
                  className="mt-0.5 accent-amber-400"
                />
                <div>
                  <div className="text-xs font-medium text-white">Auto Weather Tires</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    Swaps to Full Wet in rain/storm and back to dry rubber when clear
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-[#131822] border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoWearReplace}
                  onChange={(e) => update({ autoWearReplace: e.target.checked })}
                  className="mt-0.5 accent-amber-400"
                />
                <div>
                  <div className="text-xs font-medium text-white">Auto Pit Tire Swap</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    Replaces worn tires at {Math.round((1 - config.wearReplaceThreshold) * 100)}% tread left
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-[#131822] border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoPressureTrim}
                  onChange={(e) => update({ autoPressureTrim: e.target.checked })}
                  className="mt-0.5 accent-amber-400"
                />
                <div>
                  <div className="text-xs font-medium text-white">Auto Pressure Trim</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    Balances cold PSI targets dynamically for dry vs wet tarmac
                  </div>
                </div>
              </label>
            </div>

            {config.autoEnabled && config.autoWearReplace && (
              <div className="flex items-center justify-between gap-4 pt-1 text-xs text-zinc-300">
                <span className="text-zinc-400">
                  Auto-Replace Trigger (Tread Remaining):
                </span>
                <div className="flex items-center gap-2.5">
                  <input
                    type="range"
                    min={0.5}
                    max={0.9}
                    step={0.05}
                    value={config.wearReplaceThreshold}
                    onChange={(e) =>
                      update({ wearReplaceThreshold: Number(e.target.value) })
                    }
                    className="w-32 accent-amber-400 cursor-pointer"
                  />
                  <span className="font-mono-num text-amber-400 font-semibold w-10 text-right">
                    {Math.round((1 - config.wearReplaceThreshold) * 100)}%
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 4-Wheel Live Telemetry & Quick Service */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                4-Corner Wheel Telemetry &amp; Service
              </h3>
              <button
                onClick={onSwapAllWheels}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-semibold text-emerald-300 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Swap All 4 Tires
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {wheels.map((w, idx) => {
                const treadPct = Math.max(0, Math.round((1 - w.wear) * 100));
                return (
                  <div
                    key={idx}
                    className="bg-[#0B0E14] border border-white/10 rounded-lg p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-zinc-200">
                        {CORNER_LABELS[idx]}
                      </span>
                      <span className={`font-mono-num text-xs font-bold ${treadColor(w.wear)}`}>
                        {treadPct}%
                      </span>
                    </div>

                    <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${treadBarColor(w.wear)}`}
                        style={{ width: `${treadPct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono-num">
                      <span className={`flex items-center gap-1 ${tempBadgeColor(w.tempC, activeSpec.optimalTempC)}`}>
                        <Thermometer className="w-3 h-3" />
                        {w.tempC}°C
                      </span>
                      <span className="text-zinc-300">{w.psi.toFixed(1)} PSI</span>
                    </div>

                    <button
                      onClick={() => onSwapSingleWheel(idx)}
                      className="w-full py-1 rounded bg-[#161B24] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer"
                    >
                      Replace Tire
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tire Compound Selection */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Tire Compound
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(Object.keys(TIRE_COMPOUNDS) as TireCompoundId[]).map((id) => {
                const comp = TIRE_COMPOUNDS[id];
                const selected = config.compound === id;
                return (
                  <button
                    key={id}
                    onClick={() => update({ compound: id })}
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-500/12 border-amber-400'
                        : 'bg-[#0B0E14] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full border border-white/20"
                          style={{ backgroundColor: comp.stripeHex }}
                        />
                        <span className="text-sm font-semibold text-white">{comp.name}</span>
                      </div>
                      <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-200">
                        {comp.shortCode}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                      {comp.description}
                    </p>
                    <div className="mt-2 flex items-center gap-3 text-[10px] font-mono-num text-zinc-300">
                      <span>Dry {Math.round(comp.dryGripMult * 100)}%</span>
                      <span>Wet {Math.round(comp.wetGripMult * 100)}%</span>
                      <span>Wear {comp.wearRate.toFixed(1)}x</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3D Rim Style, Finish & Target Cold Pressures */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="bg-[#0B0E14] border border-white/10 rounded-lg p-3.5 space-y-3">
              <div>
                <div className="text-xs font-semibold text-zinc-300 mb-2">3D Rim Design</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RIM_STYLES.map((st) => (
                    <button
                      key={st.id}
                      onClick={() => update({ rimStyle: st.id as WheelRimStyle })}
                      className={`py-1.5 px-2.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                        config.rimStyle === st.id
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'bg-[#161B24] text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {st.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-zinc-300 mb-2">Rim Finish</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(RIM_FINISHES) as WheelRimFinish[]).map((finId) => {
                    const fin = RIM_FINISHES[finId];
                    const active = config.rimFinish === finId;
                    return (
                      <button
                        key={finId}
                        onClick={() => update({ rimFinish: finId })}
                        className={`flex flex-col items-center gap-1 py-1.5 px-1 rounded border text-[10px] cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-500/15 text-white'
                            : 'border-white/10 bg-[#161B24] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-white/25"
                          style={{ backgroundColor: fin.hex }}
                        />
                        <span className="capitalize">{finId}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="bg-[#0B0E14] border border-white/10 rounded-lg p-3.5 space-y-3">
              <div className="text-xs font-semibold text-zinc-300">
                Cold Tire Pressure Targets
              </div>
              <div>
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
                  <span>Front Axle (FL / FR)</span>
                  <span className="font-mono-num text-white font-semibold">
                    {config.targetPsiFront.toFixed(1)} PSI
                  </span>
                </div>
                <input
                  type="range"
                  min={24}
                  max={38}
                  step={0.5}
                  value={config.targetPsiFront}
                  onChange={(e) =>
                    update({
                      targetPsiFront: Number(e.target.value),
                      autoPressureTrim: false,
                    })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
                  <span>Rear Axle (RL / RR)</span>
                  <span className="font-mono-num text-white font-semibold">
                    {config.targetPsiRear.toFixed(1)} PSI
                  </span>
                </div>
                <input
                  type="range"
                  min={24}
                  max={38}
                  step={0.5}
                  value={config.targetPsiRear}
                  onChange={(e) =>
                    update({
                      targetPsiRear: Number(e.target.value),
                      autoPressureTrim: false,
                    })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>
              <p className="text-[11px] text-zinc-500">
                Adjusting pressure manually disables Auto Pressure Trim until re-enabled.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
