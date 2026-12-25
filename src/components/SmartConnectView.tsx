import { useState } from 'react';
import { ChevronLeft, ChevronRight, Gauge, Pause, Play, WifiOff } from 'lucide-react';
import { BrowserLinkProbe } from './BrowserLinkProbe';
import { FleetPanel } from './FleetPanel';
import { HysteresisPanel } from './HysteresisPanel';
import { PredictiveRoamingPanel } from './PredictiveRoamingPanel';
import { SignalTransitionChart } from './SignalTransitionChart';
import { CORRIDOR_SCENARIOS, DISRUPTION_CATALOG } from '../data/presets';
import type {
  CorridorScenario,
  CorridorTransitionRecord,
  CorridorWaypoint,
  DisruptionId,
  FleetUnit,
  HandoverMetrics,
  HysteresisConfig,
  HysteresisLiveStatus,
  LinkValidationState,
  NetworkEventLog,
  PolicyGuardrails,
  PolicyWeights,
  PreAuthSession,
  PredictiveForecast,
  PredictiveMetrics,
  PredictiveRoamingConfig,
  SignalSample,
  TransportLink,
} from '../types/multiverse';

interface SmartConnectViewProps {
  activeCorridor: CorridorScenario;
  activeWaypoint: CorridorWaypoint;
  routeProgressIdx: number;
  routePlaybackActive: boolean;
  activeDisruptions: DisruptionId[];
  batteryPct: number;
  internetOverrideOffline: boolean;
  policyWeights: PolicyWeights;
  guardrails: PolicyGuardrails;
  hysteresis: HysteresisConfig;
  hysteresisStatus: HysteresisLiveStatus;
  handoverMetrics: HandoverMetrics;
  activeEsimId: string;
  activeEsimName: string;
  predictiveConfig: PredictiveRoamingConfig;
  predictiveForecast: PredictiveForecast;
  predictiveMetrics: PredictiveMetrics;
  preAuthSession: PreAuthSession | null;
  transitionHistory: CorridorTransitionRecord[];
  fleetUnits: FleetUnit[];
  pendingAlertCount: number;
  cycleSpendUsd: number;
  budgetUsd: number;
  transports: TransportLink[];
  activeTransport: TransportLink | null;
  history: SignalSample[];
  eventLog: NetworkEventLog[];
  simPaused: boolean;
  onTogglePause: () => void;
  onToggleRoutePlayback: () => void;
  onJumpToWaypoint: (index: number) => void;
  onSelectCorridor: (id: string) => void;
  onToggleDisruption: (id: DisruptionId) => void;
  onSetBatteryPct: (val: number) => void;
  onSetPolicyWeights: (weights: Partial<PolicyWeights>) => void;
  onSetHysteresis: (patch: Partial<HysteresisConfig>) => void;
  onSetPredictiveConfig: (patch: Partial<PredictiveRoamingConfig>) => void;
  onManualPreAuth: (esimId: string) => void;
  onCancelPreAuth: () => void;
  onClearTransitionHistory: () => void;
  onToggleFleetUnitOutage: (unitId: string) => void;
  onPingFleetUnit: (unitId: string) => void;
  onToggleGuardrail: (key: keyof PolicyGuardrails) => void;
  onToggleInternetOffline: () => void;
  onEnterDriveMode: () => void;
}

function linkStatusDisplay(state: LinkValidationState) {
  switch (state) {
    case 'VALIDATED':
      return { glyph: '●', text: 'Validated', cls: 'text-emerald-400' };
    case 'CONNECTING':
      return { glyph: '▲', text: 'Connecting', cls: 'text-cyan-400' };
    case 'DEGRADED':
      return { glyph: '▲', text: 'Degraded', cls: 'text-amber-400' };
    case 'OFFLINE':
    default:
      return { glyph: '✖', text: 'Offline', cls: 'text-red-400' };
  }
}

export function SmartConnectView({
  activeCorridor,
  activeWaypoint,
  routeProgressIdx,
  routePlaybackActive,
  activeDisruptions,
  batteryPct,
  internetOverrideOffline,
  policyWeights,
  guardrails,
  hysteresis,
  hysteresisStatus,
  handoverMetrics,
  activeEsimId,
  activeEsimName,
  predictiveConfig,
  predictiveForecast,
  predictiveMetrics,
  preAuthSession,
  transitionHistory,
  fleetUnits,
  pendingAlertCount,
  cycleSpendUsd,
  budgetUsd,
  transports,
  activeTransport,
  history,
  eventLog,
  simPaused,
  onTogglePause,
  onToggleRoutePlayback,
  onJumpToWaypoint,
  onSelectCorridor,
  onToggleDisruption,
  onSetBatteryPct,
  onSetPolicyWeights,
  onSetHysteresis,
  onSetPredictiveConfig,
  onManualPreAuth,
  onCancelPreAuth,
  onClearTransitionHistory,
  onToggleFleetUnitOutage,
  onPingFleetUnit,
  onToggleGuardrail,
  onToggleInternetOffline,
  onEnterDriveMode,
}: SmartConnectViewProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [stageTab, setStageTab] = useState<'telemetry' | 'tuning' | 'fleet'>('telemetry');

  const avgGapMs =
    handoverMetrics.totalHandovers > 0
      ? Math.round(handoverMetrics.totalDowntimeMs / handoverMetrics.totalHandovers)
      : 0;

  // Build SVG oscilloscope paths
  const chartW = 760;
  const chartH = 190;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const maxY = 120;

  const samples = history.length > 0 ? history : [];
  const toX = (i: number) => {
    if (samples.length <= 1) return padL + innerW;
    return padL + (i / (samples.length - 1)) * innerW;
  };
  const toY = (mbps: number) => padT + innerH - (Math.min(maxY, Math.max(0, mbps)) / maxY) * innerH;

  const buildPath = (getter: (s: SignalSample) => number) =>
    samples.map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(getter(s)).toFixed(1)}`).join(' ');

  const activeLine = buildPath((s) => s.downMbps);
  const p5Line = buildPath((s) => s.primary5gMbps);
  const lteLine = buildPath((s) => s.partnerLteMbps);
  const satLine = buildPath((s) => s.satMbps);
  const activeArea =
    samples.length > 1
      ? `${activeLine} L ${toX(samples.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${toX(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  const hoveredSample = hoverIdx !== null && samples[hoverIdx] ? samples[hoverIdx] : null;
  const activeMeta = linkStatusDisplay(activeTransport?.validationState ?? 'OFFLINE');
  const nextWaypoint = activeCorridor.waypoints[(routeProgressIdx + 1) % activeCorridor.waypoints.length];

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 border-b border-[#1E293B] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs text-[#8A96A8]">
            Smart Connect · Android ConnectivityManager simulation
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#EEF2F7] md:text-3xl text-balance">
            One intelligent network. Multiple ways to connect.
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#8A96A8]">
            Choose between authorized cellular, Wi-Fi, private yard core, and satellite links with anti-flap hysteresis and simulated route dead-zone playback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onEnterDriveMode}
            className="inline-flex items-center gap-2 rounded-sm bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#07090E] hover:bg-amber-400 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Gauge className="h-3.5 w-3.5" />
            Drive Mode
          </button>
          <button
            type="button"
            onClick={onToggleInternetOffline}
            className={`inline-flex items-center gap-2 rounded-sm px-3.5 py-2 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              internetOverrideOffline
                ? 'bg-red-500/20 text-red-300 border border-red-500/60 hover:bg-red-500/30'
                : 'bg-[#101520] text-[#EEF2F7] border border-[#1E293B] hover:border-amber-500/60'
            }`}
          >
            <WifiOff className="h-3.5 w-3.5" />
            {internetOverrideOffline ? 'Restore Links' : 'Total Outage'}
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            className="inline-flex items-center gap-2 rounded-sm border border-[#1E293B] bg-[#101520] px-3.5 py-2 text-xs font-medium text-[#EEF2F7] hover:border-[#2C3B52] cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            {simPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {simPaused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>

      {!(window as Window & { MultiverseConsole?: unknown }).MultiverseConsole && <BrowserLinkProbe />}

      {/* Real Route Dead-Zone Playback Strip */}
      <section className="border border-[#1E293B] bg-[#0B0E17] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Route Dead-Zone Playback · {activeCorridor.name}
            </h2>
            <p className="text-xs text-[#8A96A8]">
              Now at <span className="font-mono text-[#EEF2F7]">{activeWaypoint.mileLabel}</span> {activeWaypoint.landmark} — {activeWaypoint.note}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onJumpToWaypoint(Math.max(0, routeProgressIdx - 1))}
              aria-label="Previous route waypoint"
              className="p-2 rounded-sm border border-[#1E293B] bg-[#101520] text-[#EEF2F7] hover:border-amber-500/70 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleRoutePlayback}
              className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                routePlaybackActive
                  ? 'bg-cyan-500 text-[#07090E] hover:bg-cyan-400'
                  : 'border border-[#2C3B52] bg-[#161D2B] text-[#EEF2F7] hover:border-amber-500'
              }`}
            >
              {routePlaybackActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {routePlaybackActive ? 'Pause Route' : 'Play Corridor'}
            </button>
            <button
              type="button"
              onClick={() => onJumpToWaypoint((routeProgressIdx + 1) % activeCorridor.waypoints.length)}
              aria-label="Next route waypoint"
              className="p-2 rounded-sm border border-[#1E293B] bg-[#101520] text-[#EEF2F7] hover:border-amber-500/70 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Interactive segment scrubber */}
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${activeCorridor.waypoints.length}, minmax(0, 1fr))` }}>
          {activeCorridor.waypoints.map((wp, idx) => {
            const isCurrent = idx === routeProgressIdx;
            const segColor =
              wp.coverageQuality === 'deadzone'
                ? 'bg-red-500/80'
                : wp.coverageQuality === 'degraded'
                ? 'bg-amber-500/80'
                : 'bg-emerald-500/80';
            return (
              <button
                key={wp.mileLabel}
                type="button"
                onClick={() => onJumpToWaypoint(idx)}
                className={`group text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-sm p-1 transition-colors ${
                  isCurrent ? 'bg-[#161D2B]' : 'hover:bg-[#101520]'
                }`}
              >
                <div className={`h-2 w-full rounded-[1px] ${segColor} ${isCurrent ? 'ring-1 ring-[#EEF2F7]' : 'opacity-65 group-hover:opacity-100'}`} />
                <div className="mt-1.5 flex items-baseline justify-between gap-1">
                  <span className={`font-mono text-[10px] tabular-nums truncate ${isCurrent ? 'text-[#EEF2F7] font-semibold' : 'text-[#8A96A8]'}`}>
                    {wp.mileLabel}
                  </span>
                </div>
                <p className="hidden md:block text-[10px] text-[#627084] truncate">
                  {wp.landmark}
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8A96A8]">
          <span>
            Next sector: <span className="font-mono text-[#EEF2F7]">{nextWaypoint.mileLabel}</span> {nextWaypoint.landmark}{' '}
            <span className={nextWaypoint.coverageQuality === 'deadzone' ? 'text-red-400' : nextWaypoint.coverageQuality === 'degraded' ? 'text-amber-400' : 'text-emerald-400'}>
              ({nextWaypoint.coverageQuality === 'deadzone' ? 'Dead zone ahead' : nextWaypoint.coverageQuality === 'degraded' ? 'Degraded signal' : 'Strong coverage'})
            </span>
          </span>
          <span className="flex items-center gap-3">
            <span>● Strong</span>
            <span className="text-amber-400">▲ Degraded</span>
            <span className="text-red-400">✖ Dead zone</span>
          </span>
        </div>
      </section>

      {/* Asymmetric Split Console */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left control column */}
        <section className="space-y-5 lg:col-span-4">
          {/* Corridor scenario */}
          <div className="border border-[#1E293B] bg-[#101520] p-4 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Road Corridor
            </h2>
            <div className="grid grid-cols-1 gap-2">
              {CORRIDOR_SCENARIOS.map((c) => {
                const selected = c.id === activeCorridor.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCorridor(c.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-sm border cursor-pointer transition-colors ${
                      selected
                        ? 'border-amber-500 bg-[#161D2B]'
                        : 'border-[#1E293B] bg-[#0B0E17] hover:border-[#2C3B52]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#EEF2F7]">
                        {c.name}
                      </span>
                      <span className="font-mono text-[11px] text-[#8A96A8] tabular-nums">
                        {selected ? 'Active' : `${c.waypoints.length} stops`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#8A96A8]">
                      {c.region} · {c.mileageNote}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Policy weights */}
          <div className="border border-[#1E293B] bg-[#101520] p-4 space-y-4">
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Switching Policy Weights
            </h2>
            {(
              [
                { key: 'speed', label: 'Throughput speed' },
                { key: 'stability', label: 'Link stability' },
                { key: 'cost', label: 'Cost efficiency' },
                { key: 'battery', label: 'Battery preservation' },
              ] as const
            ).map((item) => (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#8A96A8]">{item.label}</span>
                  <span className="font-mono tabular-nums text-[#EEF2F7]">
                    {policyWeights[item.key]}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={policyWeights[item.key]}
                  onChange={(e) => onSetPolicyWeights({ [item.key]: Number(e.target.value) })}
                  className="cab-slider"
                />
              </div>
            ))}

            <div className="border-t border-[#1E293B] pt-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8A96A8]">Simulated device battery</span>
                <span className={`font-mono tabular-nums ${batteryPct <= 20 ? 'text-amber-400' : 'text-[#EEF2F7]'}`}>
                  {batteryPct}%
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                step={1}
                value={batteryPct}
                onChange={(e) => onSetBatteryPct(Number(e.target.value))}
                className="cab-slider"
              />
            </div>

            <div className="border-t border-[#1E293B] pt-3 space-y-2">
              <label className="flex items-center justify-between gap-2 text-xs text-[#8A96A8] cursor-pointer">
                <span>Penalize roaming over cap</span>
                <input
                  type="checkbox"
                  checked={guardrails.avoidRoamingAboveCap}
                  onChange={() => onToggleGuardrail('avoidRoamingAboveCap')}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs text-[#8A96A8] cursor-pointer">
                <span>Battery saver below 20%</span>
                <input
                  type="checkbox"
                  checked={guardrails.batterySaverBelow20}
                  onChange={() => onToggleGuardrail('batterySaverBelow20')}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs text-[#8A96A8] cursor-pointer">
                <span>Require sky view for satellite</span>
                <input
                  type="checkbox"
                  checked={guardrails.requireSkyViewForSat}
                  onChange={() => onToggleGuardrail('requireSkyViewForSat')}
                  className="accent-amber-500"
                />
              </label>
            </div>
          </div>

          {/* Inject disruptions */}
          <div className="border border-[#1E293B] bg-[#101520] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
                Manual Disruption Overrides
              </h2>
              <span className="font-mono text-[11px] text-[#8A96A8] tabular-nums">
                {activeDisruptions.length} on
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {DISRUPTION_CATALOG.map((d) => {
                const active = activeDisruptions.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onToggleDisruption(d.id)}
                    className={`w-full text-left px-3 py-2 rounded-sm border cursor-pointer transition-colors ${
                      active
                        ? 'border-amber-500/80 bg-amber-500/10'
                        : 'border-[#1E293B] bg-[#0B0E17] hover:border-[#2C3B52]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#EEF2F7]">
                        {d.label}
                      </span>
                      <span className={`font-mono text-[11px] ${active ? 'text-amber-400' : 'text-[#627084]'}`}>
                        {active ? 'On' : 'Off'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Main visualization stage */}
        <section className="space-y-5 lg:col-span-8">
          {/* Active route summary strip (focal anchor) */}
          <div className="border border-[#1E293B] bg-[#101520] p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between border-b border-[#1E293B] pb-4">
              <div>
                <p className="text-xs text-[#8A96A8]">
                  Active Default Route · {activeWaypoint.mileLabel} {activeWaypoint.landmark}
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-3">
                  <h2 className="font-display text-2xl font-bold text-[#EEF2F7]">
                    {activeTransport ? activeTransport.name : 'No Validated Link'}
                  </h2>
                  <span className={`text-xs font-medium ${activeMeta.cls}`}>
                    {activeMeta.glyph} {activeMeta.text}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#8A96A8]">
                  {activeTransport
                    ? activeTransport.statusNote
                    : 'All external links lost. Outgoing GuardianOS alerts remain queued safely offline.'}
                </p>
              </div>
              {activeTransport && (
                <div className="text-left md:text-right shrink-0">
                  <p className="text-[11px] text-[#8A96A8]">Policy score</p>
                  <p className="font-mono text-3xl font-semibold tabular-nums text-amber-400">
                    {activeTransport.score}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-[#8A96A8]">Downlink</p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#EEF2F7]">
                  {activeTransport ? activeTransport.downMbps.toFixed(1) : '0.0'}
                  <span className="ml-1 text-xs font-normal text-[#8A96A8]">Mbps</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A96A8]">Latency</p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#EEF2F7]">
                  {activeTransport ? activeTransport.latencyMs : '—'}
                  <span className="ml-1 text-xs font-normal text-[#8A96A8]">ms</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A96A8]">Signal</p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#EEF2F7]">
                  {activeTransport ? activeTransport.signalDbm : -125}
                  <span className="ml-1 text-xs font-normal text-[#8A96A8]">dBm</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A96A8]">Radio draw</p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#EEF2F7]">
                  {activeTransport ? activeTransport.batteryDrainMw : 420}
                  <span className="ml-1 text-xs font-normal text-[#8A96A8]">mW</span>
                </p>
              </div>
            </div>

            {/* Handover drop metrics bar */}
            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-[#1E293B] pt-3 sm:grid-cols-4 text-xs">
              <div>
                <p className="text-[11px] text-[#627084]">Handovers</p>
                <p className="font-mono tabular-nums text-[#EEF2F7]">{handoverMetrics.totalHandovers}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#627084]">Flaps suppressed</p>
                <p className="font-mono tabular-nums text-cyan-400">{handoverMetrics.suppressedFlaps}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#627084]">Avg handover gap</p>
                <p className="font-mono tabular-nums text-[#EEF2F7]">
                  {avgGapMs > 0 ? `${avgGapMs} ms` : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#627084]">Total switch drop</p>
                <p className="font-mono tabular-nums text-[#EEF2F7]">
                  {(handoverMetrics.totalDowntimeMs / 1000).toFixed(1)} s
                </p>
              </div>
            </div>
          </div>

          {/* Compact stage tabs to keep Smart Connect scannable */}
          <div
            role="tablist"
            aria-label="Smart Connect workspace sections"
            className="flex items-center gap-3 sm:gap-6 overflow-x-auto border-b border-[#1E293B]"
          >
            {(
              [
                { id: 'telemetry', label: 'Demo Telemetry' },
                { id: 'tuning', label: 'Hysteresis & Predictive' },
                {
                  id: 'fleet',
                  label: `Fleet Units (${fleetUnits.length + 1})`,
                },
              ] as const
            ).map((tab) => {
              const active = stageTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setStageTab(tab.id)}
                  className={`pb-2.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors border-b-2 -mb-px ${
                    active
                      ? 'border-amber-500 text-[#EEF2F7]'
                      : 'border-transparent text-[#8A96A8] hover:text-[#EEF2F7]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {stageTab === 'tuning' && (
            <div className="space-y-5">
              <HysteresisPanel
                hysteresis={hysteresis}
                status={hysteresisStatus}
                onSetHysteresis={onSetHysteresis}
              />

              <PredictiveRoamingPanel
                corridorId={activeCorridor.id}
                corridorName={activeCorridor.name}
                activeEsimId={activeEsimId}
                config={predictiveConfig}
                forecast={predictiveForecast}
                metrics={predictiveMetrics}
                preAuthSession={preAuthSession}
                transitionHistory={transitionHistory}
                onSetConfig={onSetPredictiveConfig}
                onManualPreAuth={onManualPreAuth}
                onCancelPreAuth={onCancelPreAuth}
                onClearHistory={onClearTransitionHistory}
              />
            </div>
          )}

          {stageTab === 'fleet' && (
            <FleetPanel
              fleetUnits={fleetUnits}
              activeCorridorId={activeCorridor.id}
              activeWaypoint={activeWaypoint}
              activeTransport={activeTransport}
              activeEsimName={activeEsimName}
              batteryPct={batteryPct}
              pendingAlertCount={pendingAlertCount}
              cycleSpendUsd={cycleSpendUsd}
              budgetUsd={budgetUsd}
              onFocusCorridor={onSelectCorridor}
              onToggleUnitOutage={onToggleFleetUnitOutage}
              onPingUnit={onPingFleetUnit}
            />
          )}

          {stageTab === 'telemetry' && (
            <div className="space-y-5">
              <SignalTransitionChart
                history={history}
                corridorName={activeCorridor.name}
              />

          {/* Live SVG Oscilloscope */}
          <div className="border border-[#1E293B] bg-[#0B0E17] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
                  Multi-Channel Throughput Trace
                </h2>
                <p className="text-[11px] text-[#8A96A8]">
                  Hover chart to probe exact sampled bandwidth across active and standby transports.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#8A96A8]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3 bg-cyan-400" /> Active route
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3 bg-amber-500/70" /> Primary 5G
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3 bg-[#8A96A8]/70" /> Backup LTE
                </span>
              </div>
            </div>

            <div className="relative overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="h-[190px] w-full min-w-[460px] cursor-crosshair select-none"
                onMouseLeave={() => setHoverIdx(null)}
                onMouseMove={(e) => {
                  if (samples.length === 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relX = ((e.clientX - rect.left) / rect.width) * chartW;
                  const ratio = Math.max(0, Math.min(1, (relX - padL) / innerW));
                  const idx = Math.round(ratio * Math.max(0, samples.length - 1));
                  setHoverIdx(idx);
                }}
              >
                <defs>
                  <linearGradient id="activeAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#06B6D4" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {[0, 30, 60, 90, 120].map((val) => {
                  const y = toY(val);
                  return (
                    <g key={val}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke="#1E293B"
                        strokeWidth={1}
                        strokeDasharray={val === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="#627084"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {activeArea && <path d={activeArea} fill="url(#activeAreaGrad)" />}
                {lteLine && (
                  <path
                    d={lteLine}
                    fill="none"
                    stroke="#8A96A8"
                    strokeOpacity="0.6"
                    strokeWidth={1.25}
                    strokeDasharray="4 3"
                  />
                )}
                {p5Line && (
                  <path
                    d={p5Line}
                    fill="none"
                    stroke="#F59E0B"
                    strokeOpacity="0.7"
                    strokeWidth={1.4}
                  />
                )}
                {satLine && (
                  <path
                    d={satLine}
                    fill="none"
                    stroke="#10B981"
                    strokeOpacity="0.55"
                    strokeWidth={1.2}
                  />
                )}
                {activeLine && (
                  <path d={activeLine} fill="none" stroke="#06B6D4" strokeWidth={2.2} />
                )}

                {hoveredSample && hoverIdx !== null && (
                  <g>
                    <line
                      x1={toX(hoverIdx)}
                      x2={toX(hoverIdx)}
                      y1={padT}
                      y2={padT + innerH}
                      stroke="#EEF2F7"
                      strokeOpacity="0.35"
                      strokeWidth={1}
                    />
                    <circle
                      cx={toX(hoverIdx)}
                      cy={toY(hoveredSample.downMbps)}
                      r={4}
                      fill="#06B6D4"
                      stroke="#07090E"
                      strokeWidth={1.5}
                    />
                  </g>
                )}

                <text x={padL} y={chartH - 5} fill="#627084" fontSize="10" fontFamily="JetBrains Mono, monospace">
                  Mbps
                </text>
                {samples.length > 0 && (
                  <text
                    x={chartW - padR}
                    y={chartH - 5}
                    textAnchor="end"
                    fill="#627084"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {samples[samples.length - 1].timestamp}
                  </text>
                )}
              </svg>
            </div>

            {hoveredSample && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#1E293B] pt-2 text-[11px] font-mono tabular-nums text-[#8A96A8]">
                <span className="text-[#EEF2F7]">{hoveredSample.timestamp}</span>
                <span>Active {hoveredSample.downMbps.toFixed(1)} Mbps</span>
                <span>5G {hoveredSample.primary5gMbps.toFixed(1)} Mbps</span>
                <span>LTE {hoveredSample.partnerLteMbps.toFixed(1)} Mbps</span>
                <span>LEO {hoveredSample.satMbps.toFixed(2)} Mbps</span>
                <span>{hoveredSample.latencyMs} ms</span>
              </div>
            )}
          </div>

          {/* Ranked transport matrix */}
          <div className="border border-[#1E293B] bg-[#101520]">
            <div className="border-b border-[#1E293B] px-4 py-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
                Available Transports &amp; Policy Ranking
              </h2>
              <span className="text-[11px] text-[#8A96A8]">
                Single default route per Android OS rule
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#1E293B] bg-[#0B0E17] text-[11px] text-[#8A96A8]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Transport</th>
                    <th className="px-3 py-2.5 font-medium">State</th>
                    <th className="px-3 py-2.5 font-medium text-right">Signal</th>
                    <th className="px-3 py-2.5 font-medium text-right">Down / Up</th>
                    <th className="px-3 py-2.5 font-medium text-right">Latency</th>
                    <th className="px-3 py-2.5 font-medium text-right">Cost / GB</th>
                    <th className="px-4 py-2.5 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]">
                  {[...transports]
                    .sort((a, b) => b.score - a.score)
                    .map((t) => {
                      const meta = linkStatusDisplay(t.validationState);
                      const isActive = activeTransport?.id === t.id;
                      return (
                        <tr
                          key={t.id}
                          className={isActive ? 'bg-amber-500/8' : 'hover:bg-[#161D2B]/60 transition-colors'}
                        >
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-[#EEF2F7]">
                              {t.name}
                              {isActive && (
                                <span className="ml-2 text-[11px] font-mono text-amber-400">
                                  Selected
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#627084]">{t.provider}</div>
                          </td>
                          <td className={`px-3 py-2.5 whitespace-nowrap font-medium ${meta.cls}`}>
                            {meta.glyph} {meta.text}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#EEF2F7] whitespace-nowrap">
                            {t.signalDbm} dBm
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#EEF2F7] whitespace-nowrap">
                            {t.downMbps.toFixed(1)} / {t.upMbps.toFixed(1)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#8A96A8] whitespace-nowrap">
                            {t.latencyMs > 0 ? `${t.latencyMs} ms` : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#8A96A8] whitespace-nowrap">
                            {t.costPerGbUsd === 0 ? '$0.00' : `$${t.costPerGbUsd.toFixed(2)}`}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#EEF2F7]">
                            {t.score}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom ConnectivityManager Callback Log */}
      <section className="border border-[#1E293B] bg-[#0B0E17]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] px-4 py-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              ConnectivityManager Transition Log
            </h2>
            <p className="text-[11px] text-[#8A96A8]">
              Tracks Android callback lifecycle, route segment changes, handover drop gaps, and suppressed flaps.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#627084] tabular-nums">
            {eventLog.length} events logged
          </span>
        </div>
        <div className="max-h-56 overflow-y-auto divide-y divide-[#1E293B]">
          {eventLog.slice(0, 20).map((ev) => {
            const sevColor =
              ev.severity === 'ok'
                ? 'text-emerald-400'
                : ev.severity === 'warn'
                ? 'text-amber-400'
                : ev.severity === 'error'
                ? 'text-red-400'
                : 'text-cyan-400';
            return (
              <div
                key={ev.id}
                className="flex flex-col gap-1 px-4 py-2 text-xs sm:flex-row sm:items-center sm:gap-4"
              >
                <span className="font-mono tabular-nums text-[#627084] shrink-0">
                  {ev.timestamp}
                </span>
                <span className={`font-mono shrink-0 w-44 ${sevColor}`}>
                  {ev.callback}
                </span>
                <span className="font-medium text-[#EEF2F7] shrink-0 sm:w-48 truncate">
                  {ev.transportName}
                </span>
                <span className="text-[#8A96A8] min-w-0 truncate sm:whitespace-normal">
                  {ev.summary}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
