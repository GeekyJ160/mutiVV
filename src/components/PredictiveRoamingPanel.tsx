import { useMemo, useState } from 'react';
import { Route, ShieldCheck, Trash2, X, Zap } from 'lucide-react';
import { ESIM_PROFILES } from '../data/presets';
import type {
  CorridorTransitionRecord,
  PreAuthSession,
  PredictiveForecast,
  PredictiveMetrics,
  PredictiveRoamingConfig,
} from '../types/multiverse';
import { getCorridorName } from '../utils/predictiveRoaming';

interface PredictiveRoamingPanelProps {
  corridorId: string;
  corridorName: string;
  activeEsimId: string;
  config: PredictiveRoamingConfig;
  forecast: PredictiveForecast;
  metrics: PredictiveMetrics;
  preAuthSession: PreAuthSession | null;
  transitionHistory: CorridorTransitionRecord[];
  onSetConfig: (patch: Partial<PredictiveRoamingConfig>) => void;
  onManualPreAuth: (esimId: string) => void;
  onCancelPreAuth: () => void;
  onClearHistory: () => void;
}

function actionMeta(action: PredictiveForecast['action']) {
  switch (action) {
    case 'pre-auth-ready':
      return { glyph: '●', label: 'Pre-Auth Ready', cls: 'text-emerald-400' };
    case 'pre-auth-trigger':
      return { glyph: '▲', label: 'Pre-Auth Recommended', cls: 'text-amber-400' };
    case 'active-matches':
      return { glyph: '●', label: 'Optimal Profile Active', cls: 'text-cyan-400' };
    case 'no-history':
      return { glyph: '▲', label: 'Insufficient History', cls: 'text-[#8A96A8]' };
    case 'standby':
    default:
      return { glyph: '●', label: 'Standby (Low Risk)', cls: 'text-[#8A96A8]' };
  }
}

export function PredictiveRoamingPanel({
  corridorId,
  corridorName,
  activeEsimId,
  config,
  forecast,
  metrics,
  preAuthSession,
  transitionHistory,
  onSetConfig,
  onManualPreAuth,
  onCancelPreAuth,
  onClearHistory,
}: PredictiveRoamingPanelProps) {
  const [showAllCorridors, setShowAllCorridors] = useState(false);

  const meta = actionMeta(forecast.action);
  const visibleRecords = useMemo(() => {
    const filtered = showAllCorridors
      ? transitionHistory
      : transitionHistory.filter((r) => r.corridorId === corridorId);
    return [...filtered].sort((a, b) => {
      const rateA = a.degradationEvents / Math.max(1, a.totalTraversals);
      const rateB = b.degradationEvents / Math.max(1, b.totalTraversals);
      return rateB - rateA;
    });
  }, [transitionHistory, corridorId, showAllCorridors]);

  const riskBarCls =
    forecast.riskScorePct >= 70
      ? 'bg-red-500'
      : forecast.riskScorePct >= config.riskThresholdPct
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  const canManualPreAuth =
    forecast.recommendedEsimId !== null &&
    forecast.recommendedEsimId !== activeEsimId &&
    (!preAuthSession || preAuthSession.esimId !== forecast.recommendedEsimId);

  return (
    <section className="border border-[#1E293B] bg-[#101520] p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E293B] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Route className="h-3.5 w-3.5 text-cyan-400" />
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Predictive Roaming &amp; eSIM Pre-Authentication
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8A96A8]">
            Analyzes past corridor transitions to warm partner eSIM credentials before RF collapse cuts handover downtime.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSetConfig({ enabled: !config.enabled })}
            className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
              config.enabled
                ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-300'
                : 'border-[#1E293B] bg-[#0B0E17] text-[#8A96A8] hover:border-[#2C3B52]'
            }`}
          >
            <Zap className="h-3 w-3" />
            {config.enabled ? 'Auto Pre-Auth On' : 'Auto Pre-Auth Off'}
          </button>
          <button
            type="button"
            onClick={onClearHistory}
            title="Clear learned corridor transitions"
            className="inline-flex items-center gap-1 text-[11px] text-[#8A96A8] hover:text-red-300 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="h-3 w-3" />
            Clear log
          </button>
        </div>
      </div>

      {/* Metrics summary strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
        <div className="border border-[#1E293B] bg-[#0B0E17] px-3 py-2">
          <p className="text-[10px] text-[#627084]">Learned segments</p>
          <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#EEF2F7]">
            {transitionHistory.length}
          </p>
        </div>
        <div className="border border-[#1E293B] bg-[#0B0E17] px-3 py-2">
          <p className="text-[10px] text-[#627084]">Warm handovers</p>
          <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-cyan-400">
            {metrics.warmHandoversUsed}
            <span className="ml-1 text-[10px] font-normal text-[#627084]">
              / {metrics.totalPreAuths} pre-auth
            </span>
          </p>
        </div>
        <div className="border border-[#1E293B] bg-[#0B0E17] px-3 py-2">
          <p className="text-[10px] text-[#627084]">Est. gap saved</p>
          <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-emerald-400">
            {metrics.estimatedMsSaved >= 1000
              ? `${(metrics.estimatedMsSaved / 1000).toFixed(2)} s`
              : `${metrics.estimatedMsSaved} ms`}
          </p>
        </div>
        <div className="border border-[#1E293B] bg-[#0B0E17] px-3 py-2">
          <p className="text-[10px] text-[#627084]">Unused expiries</p>
          <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#8A96A8]">
            {metrics.falseAlarms}
          </p>
        </div>
      </div>

      {/* Live Forecast Bay */}
      <div className="border border-[#1E293B] bg-[#0B0E17] p-3.5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`font-semibold ${meta.cls}`}>
                {meta.glyph} {meta.label}
              </span>
              <span className="font-mono text-[11px] text-[#8A96A8]">
                Lookahead +{forecast.hopsAhead} stop{forecast.hopsAhead === 1 ? '' : 's'} · {forecast.targetMile} {forecast.targetLandmark}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#8A96A8]">{forecast.rationale}</p>
          </div>

          {canManualPreAuth && forecast.recommendedEsimId && (
            <button
              type="button"
              onClick={() => onManualPreAuth(forecast.recommendedEsimId!)}
              className="inline-flex items-center gap-1.5 rounded-sm bg-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-[#07090E] hover:bg-cyan-400 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Pre-Auth Now
            </button>
          )}
        </div>

        {/* Risk / Confidence / Gap meters */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-[11px]">
          <div className="space-y-1">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-[#627084]">Degradation risk</span>
              <span className="text-[#EEF2F7]">
                {forecast.riskScorePct}% / {config.riskThresholdPct}% gate
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#1E293B]">
              <div
                className={`h-full transition-all ${riskBarCls}`}
                style={{ width: `${forecast.riskScorePct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-[#627084]">History confidence</span>
              <span className="text-[#EEF2F7]">
                {forecast.confidencePct}% ({forecast.evidenceTraversals} passes)
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#1E293B]">
              <div
                className="h-full bg-cyan-500 transition-all"
                style={{ width: `${forecast.confidencePct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col justify-between font-mono tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#627084]">Expected RF drop</span>
              <span className="text-amber-400">-{forecast.predictedDropDbm} dBm</span>
            </div>
            <div className="flex justify-between text-[10px]">
              <span className="text-[#627084]">Handover gap</span>
              <span className="text-emerald-400">
                {forecast.normalGapMs}ms → {forecast.warmGapMs}ms (−{forecast.savedMs}ms)
              </span>
            </div>
          </div>
        </div>

        {/* Active Pre-Auth Context Bar */}
        {preAuthSession && (
          <div className="border-t border-[#1E293B] pt-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <span
                  className={`font-semibold ${
                    preAuthSession.state === 'PRE_AUTH_READY' ? 'text-emerald-400' : 'text-cyan-400'
                  }`}
                >
                  {preAuthSession.state === 'PRE_AUTH_READY' ? '● Warm Context Ready' : '▲ Authenticating Context'}
                </span>
                <span className="text-[#EEF2F7] font-medium">{preAuthSession.profileName}</span>
                <span className="text-[#627084]">({preAuthSession.partnerName})</span>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums text-[#8A96A8]">
                <span>TTL {preAuthSession.ttlRemainingSec}s</span>
                <button
                  type="button"
                  onClick={onCancelPreAuth}
                  className="inline-flex items-center gap-1 text-[#8A96A8] hover:text-red-300 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Release
                </button>
              </div>
            </div>
            <div className="h-1.5 w-full bg-[#1E293B]">
              <div
                className={`h-full transition-all ${
                  preAuthSession.state === 'PRE_AUTH_READY' ? 'bg-emerald-500' : 'bg-cyan-400'
                }`}
                style={{ width: `${preAuthSession.progressPct}%` }}
              />
            </div>
            <p className="text-[10px] text-[#627084]">
              Triggered ({preAuthSession.triggeredBy}): {preAuthSession.reason}. Pre-auth keeps partner attach/auth context warm; actual carrier RF signal is still required to carry data.
            </p>
          </div>
        )}
      </div>

      {/* Tuning Sliders */}
      <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#8A96A8]">Risk trigger</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">{config.riskThresholdPct}%</span>
          </div>
          <input
            type="range"
            min={20}
            max={90}
            step={5}
            value={config.riskThresholdPct}
            onChange={(e) => onSetConfig({ riskThresholdPct: Number(e.target.value) })}
            className="cab-slider"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#8A96A8]">Min confidence</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">{config.minConfidencePct}%</span>
          </div>
          <input
            type="range"
            min={25}
            max={95}
            step={5}
            value={config.minConfidencePct}
            onChange={(e) => onSetConfig({ minConfidencePct: Number(e.target.value) })}
            className="cab-slider"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#8A96A8]">Lookahead hops</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">{config.lookaheadHops} stop{config.lookaheadHops === 1 ? '' : 's'}</span>
          </div>
          <input
            type="range"
            min={1}
            max={3}
            step={1}
            value={config.lookaheadHops}
            onChange={(e) => onSetConfig({ lookaheadHops: Number(e.target.value) })}
            className="cab-slider"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#8A96A8]">Pre-auth TTL</span>
            <span className="font-mono tabular-nums text-[#EEF2F7]">{config.preAuthTtlSec} s</span>
          </div>
          <input
            type="range"
            min={15}
            max={90}
            step={5}
            value={config.preAuthTtlSec}
            onChange={(e) => onSetConfig({ preAuthTtlSec: Number(e.target.value) })}
            className="cab-slider"
          />
        </div>
      </div>

      {/* Learned Corridor Transitions Table */}
      <div className="border border-[#1E293B] bg-[#0B0E17]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] px-3 py-2">
          <span className="text-[11px] font-semibold text-[#EEF2F7]">
            Historical Transition Memory · {showAllCorridors ? 'All Corridors' : corridorName}
          </span>
          <button
            type="button"
            onClick={() => setShowAllCorridors((v) => !v)}
            className="text-[11px] text-[#8A96A8] hover:text-[#EEF2F7] underline underline-offset-4 cursor-pointer"
          >
            {showAllCorridors ? 'Active corridor only' : `Show all (${transitionHistory.length})`}
          </button>
        </div>

        <div className="max-h-48 overflow-auto">
          {visibleRecords.length === 0 ? (
            <p className="px-3 py-4 text-xs text-[#627084]">
              No transitions learned yet. Step through waypoints or play the corridor to record live handoff history.
            </p>
          ) : (
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-[#1E293B] text-[10px] text-[#627084] bg-[#07090E]/50">
                <tr>
                  <th className="px-3 py-1.5 font-medium">Segment</th>
                  {showAllCorridors && <th className="px-2 py-1.5 font-medium">Corridor</th>}
                  <th className="px-2 py-1.5 font-medium text-right">Passes</th>
                  <th className="px-2 py-1.5 font-medium text-right">Degrade Rate</th>
                  <th className="px-2 py-1.5 font-medium text-right">Avg Drop</th>
                  <th className="px-3 py-1.5 font-medium">Best Partner eSIM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/80 font-mono tabular-nums">
                {visibleRecords.slice(0, 12).map((r) => {
                  const pct = Math.round((r.degradationEvents / Math.max(1, r.totalTraversals)) * 100);
                  const isPredicted =
                    r.corridorId === corridorId && r.toMile === forecast.targetMile;
                  const profile = ESIM_PROFILES.find((p) => p.id === r.bestCarrierEsimId);
                  return (
                    <tr
                      key={r.id}
                      className={isPredicted ? 'bg-cyan-500/8' : 'hover:bg-[#101520]'}
                    >
                      <td className="px-3 py-1.5 text-[#EEF2F7] whitespace-nowrap">
                        {r.fromMile} → {r.toMile}
                        {isPredicted && (
                          <span className="ml-2 text-[10px] text-cyan-400">Next</span>
                        )}
                      </td>
                      {showAllCorridors && (
                        <td className="px-2 py-1.5 font-sans text-[#8A96A8] truncate max-w-[140px]">
                          {getCorridorName(r.corridorId)}
                        </td>
                      )}
                      <td className="px-2 py-1.5 text-right text-[#8A96A8]">{r.totalTraversals}</td>
                      <td
                        className={`px-2 py-1.5 text-right ${
                          pct >= 70 ? 'text-red-400' : pct >= 45 ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      >
                        {pct}%
                      </td>
                      <td className="px-2 py-1.5 text-right text-[#8A96A8]">-{r.avgSignalDropDbm} dBm</td>
                      <td className="px-3 py-1.5 font-sans text-[#EEF2F7] truncate max-w-[160px]">
                        {profile?.name ?? 'Primary MVNO'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
