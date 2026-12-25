import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_HYSTERESIS, HYSTERESIS_PRESETS } from '../data/presets';
import type { HysteresisConfig, HysteresisLiveStatus } from '../types/multiverse';

interface HysteresisPanelProps {
  hysteresis: HysteresisConfig;
  status: HysteresisLiveStatus;
  onSetHysteresis: (patch: Partial<HysteresisConfig>) => void;
}

function gateMeta(gateState: HysteresisLiveStatus['gateState']) {
  switch (gateState) {
    case 'emergency-bypass':
      return { glyph: '✖', label: 'Emergency Bypass', cls: 'text-red-400' };
    case 'rate-limited':
      return { glyph: '▲', label: 'Rate Limited', cls: 'text-red-400' };
    case 'dwell-blocked':
      return { glyph: '▲', label: 'Dwell Hold Active', cls: 'text-amber-400' };
    case 'margin-blocked':
      return { glyph: '▲', label: 'Score Margin Hold', cls: 'text-amber-400' };
    case 'dbm-blocked':
      return { glyph: '▲', label: 'RF Margin Hold', cls: 'text-amber-400' };
    case 'ttt-pending':
      return { glyph: '▲', label: 'Confirming TTT', cls: 'text-cyan-400' };
    case 'stable':
    default:
      return { glyph: '●', label: 'Active Link Stable', cls: 'text-emerald-400' };
  }
}

export function HysteresisPanel({
  hysteresis,
  status,
  onSetHysteresis,
}: HysteresisPanelProps) {
  const meta = gateMeta(status.gateState);
  const scoreFillPct =
    hysteresis.scoreMargin > 0
      ? Math.max(0, Math.min(100, Math.round((Math.max(0, status.scoreDelta) / hysteresis.scoreMargin) * 100)))
      : 100;
  const dbmFillPct =
    hysteresis.dbmHysteresis > 0
      ? Math.max(0, Math.min(100, Math.round((Math.max(0, status.dbmDelta) / hysteresis.dbmHysteresis) * 100)))
      : 100;
  const rateFillPct = Math.max(
    0,
    Math.min(100, Math.round((status.handoversLastMin / Math.max(1, hysteresis.maxHandoversPerMin)) * 100))
  );

  const isPresetActive = (cfg: HysteresisConfig) =>
    cfg.scoreMargin === hysteresis.scoreMargin &&
    cfg.minDwellSec === hysteresis.minDwellSec &&
    cfg.dbmHysteresis === hysteresis.dbmHysteresis &&
    cfg.emergencyFloorDbm === hysteresis.emergencyFloorDbm &&
    cfg.recoveryConfirmTicks === hysteresis.recoveryConfirmTicks &&
    cfg.maxHandoversPerMin === hysteresis.maxHandoversPerMin;

  return (
    <section className="border border-[#1E293B] bg-[#101520] p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#1E293B] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Anti-Flap Hysteresis Fine-Tuning
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8A96A8]">
            Adjust handoff margins, RF drop bypass, dwell cooldown, and time-to-trigger (TTT) live.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSetHysteresis(DEFAULT_HYSTERESIS)}
          className="inline-flex items-center gap-1 text-[11px] text-[#8A96A8] hover:text-[#EEF2F7] cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      {/* Presets */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {HYSTERESIS_PRESETS.map((preset) => {
          const active = isPresetActive(preset.config);
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSetHysteresis(preset.config)}
              className={`rounded-sm border px-2.5 py-2 text-left cursor-pointer transition-colors ${
                active
                  ? 'border-amber-500 bg-[#161D2B]'
                  : 'border-[#1E293B] bg-[#0B0E17] hover:border-[#2C3B52]'
              }`}
            >
              <p className={`text-[11px] font-semibold ${active ? 'text-amber-400' : 'text-[#EEF2F7]'}`}>
                {preset.label}
              </p>
              <p className="text-[10px] text-[#627084] truncate">{preset.note}</p>
            </button>
          );
        })}
      </div>

      {/* Live arbitrator gate telemetry */}
      <div className="border border-[#1E293B] bg-[#0B0E17] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className={`font-semibold ${meta.cls}`}>
            {meta.glyph} {meta.label}
          </span>
          <span className="font-mono tabular-nums text-[#8A96A8]">
            {status.challengerName ? `Challenger: ${status.challengerName}` : 'No rival link'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-[11px]">
          <div className="space-y-1">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-[#627084]">Score Δ</span>
              <span className="text-[#EEF2F7]">
                {status.scoreDelta >= 0 ? `+${status.scoreDelta}` : status.scoreDelta} / +{hysteresis.scoreMargin}
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#1E293B]">
              <div
                className="h-full bg-cyan-500 transition-all"
                style={{ width: `${scoreFillPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-[#627084]">RF Δ</span>
              <span className="text-[#EEF2F7]">
                {status.dbmDelta >= 0 ? `+${status.dbmDelta}` : status.dbmDelta} / +{hysteresis.dbmHysteresis} dBm
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#1E293B]">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${dbmFillPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-[#627084]">60s rate</span>
              <span className={status.handoversLastMin >= hysteresis.maxHandoversPerMin ? 'text-red-400' : 'text-[#EEF2F7]'}>
                {status.handoversLastMin} / {hysteresis.maxHandoversPerMin}
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#1E293B]">
              <div
                className={`h-full transition-all ${status.handoversLastMin >= hysteresis.maxHandoversPerMin ? 'bg-red-500' : 'bg-amber-500'}`}
                style={{ width: `${rateFillPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E293B]/80 pt-2 text-[11px] font-mono tabular-nums text-[#8A96A8]">
          <span>
            Dwell hold:{' '}
            <strong className={status.dwellRemainingSec > 0 ? 'text-amber-400' : 'text-emerald-400'}>
              {status.dwellRemainingSec > 0 ? `${status.dwellRemainingSec.toFixed(1)}s left` : 'Ready'}
            </strong>
          </span>
          <span className="flex items-center gap-1.5">
            TTT ticks:
            <span className="inline-flex items-center gap-1">
              {Array.from({ length: status.tttTarget }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2 w-2 rounded-[1px] ${
                    i < status.tttCount ? 'bg-cyan-400' : 'bg-[#1E293B]'
                  }`}
                />
              ))}
            </span>
            <strong className="text-[#EEF2F7]">
              {status.tttCount}/{status.tttTarget}
            </strong>
          </span>
        </div>
      </div>

      {/* Six precision real-time sliders */}
      <div className="grid grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8A96A8]">Score margin</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">+{hysteresis.scoreMargin} pts</span>
          </div>
          <input
            type="range"
            min={0}
            max={25}
            step={1}
            value={hysteresis.scoreMargin}
            onChange={(e) => onSetHysteresis({ scoreMargin: Number(e.target.value) })}
            className="cab-slider"
          />
          <p className="text-[10px] text-[#627084]">Advantage required to unseat active link.</p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8A96A8]">Minimum dwell timer</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">{hysteresis.minDwellSec} s</span>
          </div>
          <input
            type="range"
            min={0}
            max={20}
            step={1}
            value={hysteresis.minDwellSec}
            onChange={(e) => onSetHysteresis({ minDwellSec: Number(e.target.value) })}
            className="cab-slider"
          />
          <p className="text-[10px] text-[#627084]">Cooldown before another normal switch.</p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8A96A8]">RF signal hysteresis</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">+{hysteresis.dbmHysteresis} dBm</span>
          </div>
          <input
            type="range"
            min={0}
            max={15}
            step={1}
            value={hysteresis.dbmHysteresis}
            onChange={(e) => onSetHysteresis({ dbmHysteresis: Number(e.target.value) })}
            className="cab-slider"
          />
          <p className="text-[10px] text-[#627084]">RF gain required on peer carrier handoff.</p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8A96A8]">Emergency drop floor</span>
            <span className="font-mono tabular-nums text-amber-400">{hysteresis.emergencyFloorDbm} dBm</span>
          </div>
          <input
            type="range"
            min={-120}
            max={-90}
            step={1}
            value={hysteresis.emergencyFloorDbm}
            onChange={(e) => onSetHysteresis({ emergencyFloorDbm: Number(e.target.value) })}
            className="cab-slider"
          />
          <p className="text-[10px] text-[#627084]">Bypasses dwell/margin when signal collapses.</p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8A96A8]">Time-to-trigger (TTT)</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">
              {hysteresis.recoveryConfirmTicks} tick{hysteresis.recoveryConfirmTicks === 1 ? '' : 's'}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={hysteresis.recoveryConfirmTicks}
            onChange={(e) => onSetHysteresis({ recoveryConfirmTicks: Number(e.target.value) })}
            className="cab-slider"
          />
          <p className="text-[10px] text-[#627084]">Consecutive qualifying samples to confirm.</p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8A96A8]">Max switches / minute</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">{hysteresis.maxHandoversPerMin} / min</span>
          </div>
          <input
            type="range"
            min={1}
            max={12}
            step={1}
            value={hysteresis.maxHandoversPerMin}
            onChange={(e) => onSetHysteresis({ maxHandoversPerMin: Number(e.target.value) })}
            className="cab-slider"
          />
          <p className="text-[10px] text-[#627084]">Hard sliding-window flap rate cap.</p>
        </div>
      </div>
    </section>
  );
}
