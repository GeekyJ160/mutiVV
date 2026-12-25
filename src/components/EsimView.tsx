import { AlertTriangle, RotateCcw } from 'lucide-react';
import { ECOSYSTEM_REFERENCES, ESIM_PROFILES, ESIM_RATE_PER_GB_USD } from '../data/presets';
import type { EsimProfile, PreAuthSession, TransportLink } from '../types/multiverse';

interface EsimViewProps {
  activeEsimId: string;
  switchingToEsimId: string | null;
  switchRemainingSec: number;
  transports: TransportLink[];
  esimUsageGb: Record<string, number>;
  roamingBudgetUsd: number;
  esimBudgetSummary: {
    cycleSpendUsd: number;
    budgetUsd: number;
    usagePct: number;
    overCapProfiles: string[];
    nearCapProfiles: string[];
  };
  preAuthSession: PreAuthSession | null;
  onSwitchProfile: (profileId: string) => void;
  onSetBudgetUsd: (val: number) => void;
  onResetUsage: () => void;
}

export function EsimView({
  activeEsimId,
  switchingToEsimId,
  switchRemainingSec,
  transports,
  esimUsageGb,
  roamingBudgetUsd,
  esimBudgetSummary,
  preAuthSession,
  onSwitchProfile,
  onSetBudgetUsd,
  onResetUsage,
}: EsimViewProps) {
  const activeProfile: EsimProfile =
    ESIM_PROFILES.find((p) => p.id === activeEsimId) ?? ESIM_PROFILES[0];

  const budgetOver = esimBudgetSummary.cycleSpendUsd >= esimBudgetSummary.budgetUsd;
  const budgetWarn = esimBudgetSummary.usagePct >= 80 && !budgetOver;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#1E293B] pb-5">
        <p className="text-xs text-[#8A96A8]">
          Universal eSIM · Partner carriers, live roaming accrual &amp; private cores
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#EEF2F7] md:text-3xl">
          Authorized Multi-Network Profiles
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-[#8A96A8]">
          Usage accrues continuously while traffic flows over the active validated link. Adjust your cycle roaming budget below to trigger honest over-cap warnings.
        </p>
      </div>

      {/* Live Cycle Spend & Budget Guard */}
      <section className="border border-[#1E293B] bg-[#101520] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Demo Roaming Budget Guard
            </h2>
            <p className="text-[11px] text-[#8A96A8]">
              Demo accrual scales active throughput so you can watch cost exposure climb across partner profiles.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetUsage}
            className="inline-flex items-center gap-1.5 text-[11px] text-[#8A96A8] hover:text-[#EEF2F7] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" />
            Reset cycle counters
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-center">
          <div className="md:col-span-6 space-y-1.5">
            <div className="flex items-baseline justify-between text-xs font-mono tabular-nums">
              <span className="text-[#8A96A8]">Estimated cycle spend</span>
              <span
                className={`text-lg font-semibold ${
                  budgetOver ? 'text-red-400' : budgetWarn ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                ${esimBudgetSummary.cycleSpendUsd.toFixed(2)}{' '}
                <span className="text-xs font-normal text-[#627084]">
                  / ${esimBudgetSummary.budgetUsd.toFixed(0)} ({esimBudgetSummary.usagePct}%)
                </span>
              </span>
            </div>
            <div className="h-2 w-full bg-[#1E293B]">
              <div
                className={`h-full transition-all ${
                  budgetOver ? 'bg-red-500' : budgetWarn ? 'bg-amber-500' : 'bg-cyan-500'
                }`}
                style={{ width: `${Math.min(100, esimBudgetSummary.usagePct)}%` }}
              />
            </div>
          </div>

          <div className="md:col-span-6 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8A96A8]">Monthly budget cap alert</span>
              <span className="font-mono tabular-nums text-[#EEF2F7]">${roamingBudgetUsd}</span>
            </div>
            <input
              type="range"
              min={10}
              max={200}
              step={5}
              value={roamingBudgetUsd}
              onChange={(e) => onSetBudgetUsd(Number(e.target.value))}
              className="cab-slider"
            />
          </div>
        </div>

        {(budgetOver || budgetWarn || esimBudgetSummary.overCapProfiles.length > 0 || esimBudgetSummary.nearCapProfiles.length > 0) && (
          <div
            className={`border px-3 py-2 text-xs flex items-start gap-2 ${
              budgetOver || esimBudgetSummary.overCapProfiles.length > 0
                ? 'border-red-500/60 bg-red-500/10 text-red-200'
                : 'border-amber-500/60 bg-amber-500/10 text-amber-200'
            }`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {budgetOver && (
                <p>Cycle spend crossed your ${roamingBudgetUsd} roaming budget cap.</p>
              )}
              {esimBudgetSummary.overCapProfiles.length > 0 && (
                <p>Over 100% GB allocation: {esimBudgetSummary.overCapProfiles.join(', ')}.</p>
              )}
              {!budgetOver && budgetWarn && (
                <p>Approaching monthly budget cap ({esimBudgetSummary.usagePct}% used).</p>
              )}
              {esimBudgetSummary.nearCapProfiles.length > 0 && (
                <p>Above 80% GB allocation: {esimBudgetSummary.nearCapProfiles.join(', ')}.</p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Switching status banner when active */}
      {switchingToEsimId && (
        <div className="border border-cyan-500/60 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            ▲ Reconfiguring modem profile to{' '}
            <strong className="text-[#EEF2F7]">
              {ESIM_PROFILES.find((p) => p.id === switchingToEsimId)?.name}
            </strong>
            . Active TCP sockets may briefly reset during SIM attachment.
          </span>
          <span className="font-mono tabular-nums font-semibold">
            {switchRemainingSec.toFixed(1)}s remaining
          </span>
        </div>
      )}

      {/* Profile Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {ESIM_PROFILES.map((profile) => {
          const isActive = profile.id === activeProfile.id;
          const isSwitching = switchingToEsimId === profile.id;
          const isPreAuthed =
            preAuthSession !== null && preAuthSession.esimId === profile.id;
          const linked = transports.find((t) => t.id === profile.linkedTransportId);
          const usedGb = esimUsageGb[profile.id] ?? profile.usedGb;
          const usagePct = Math.min(100, Math.round((usedGb / profile.roamingCapGb) * 100));
          const profileSpendUsd = usedGb * (ESIM_RATE_PER_GB_USD[profile.id] ?? 0);

          return (
            <article
              key={profile.id}
              className={`flex flex-col justify-between border p-5 transition-colors ${
                isActive
                  ? 'border-amber-500 bg-[#101520]'
                  : isSwitching
                  ? 'border-cyan-500 bg-[#101520]'
                  : isPreAuthed
                  ? 'border-emerald-500/70 bg-[#101520]'
                  : 'border-[#1E293B] bg-[#0B0E17]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-[#8A96A8]">
                      {profile.partner} · {profile.architecture}
                    </p>
                    <h2 className="mt-0.5 font-display text-lg font-semibold text-[#EEF2F7]">
                      {profile.name}
                    </h2>
                  </div>
                  <span
                    className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                      isSwitching
                        ? 'text-cyan-400'
                        : isActive
                        ? 'text-emerald-400'
                        : isPreAuthed
                        ? 'text-cyan-300'
                        : 'text-[#8A96A8]'
                    }`}
                  >
                    {isSwitching
                      ? '▲ Switching'
                      : isActive
                      ? '● Active SIM'
                      : isPreAuthed
                      ? `● Warm (${preAuthSession?.ttlRemainingSec}s)`
                      : 'Standby'}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-[#8A96A8]">
                  {profile.coverageNote}
                </p>

                <div className="grid grid-cols-3 gap-3 border-t border-[#1E293B] pt-3 text-xs">
                  <div>
                    <p className="text-[11px] text-[#627084]">Cost tier</p>
                    <p className="mt-0.5 font-mono text-[#EEF2F7]">{profile.costLabel}</p>
                    <p className="font-mono text-[10px] text-[#627084] tabular-nums">
                      ${profileSpendUsd.toFixed(2)} accrued
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#627084]">Switch delay</p>
                    <p className="mt-0.5 font-mono tabular-nums text-[#EEF2F7]">
                      ~
                      {isPreAuthed && preAuthSession?.state === 'PRE_AUTH_READY'
                        ? (profile.switchDelaySec * 0.4).toFixed(1)
                        : profile.switchDelaySec.toFixed(1)}{' '}
                      s
                    </p>
                    {isPreAuthed && (
                      <p className="text-[10px] text-emerald-400">Warm attach</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] text-[#627084]">Current link</p>
                    <p
                      className={`mt-0.5 font-medium ${
                        linked?.validationState === 'VALIDATED'
                          ? 'text-emerald-400'
                          : linked?.validationState === 'DEGRADED'
                          ? 'text-amber-400'
                          : 'text-[#8A96A8]'
                      }`}
                    >
                      {linked?.validationState ?? 'OFFLINE'}
                    </p>
                  </div>
                </div>

                {/* Live Quota meter */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#8A96A8]">
                    <span>Cycle allocation</span>
                    <span
                      className={`font-mono tabular-nums ${
                        usagePct >= 100
                          ? 'text-red-400 font-semibold'
                          : usagePct >= 80
                          ? 'text-amber-400'
                          : 'text-[#8A96A8]'
                      }`}
                    >
                      {usedGb.toFixed(2)} / {profile.roamingCapGb} GB ({usagePct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#1E293B]">
                    <div
                      className={`h-full transition-all ${
                        usagePct >= 100
                          ? 'bg-red-500'
                          : usagePct >= 80
                          ? 'bg-amber-500'
                          : 'bg-cyan-500'
                      }`}
                      style={{ width: `${usagePct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#1E293B] pt-3">
                <span className="text-[11px] text-[#627084]">
                  {profile.requiresCommercialAgreement
                    ? 'Requires MVNO / roaming agreement'
                    : 'Self-hosted open-source core'}
                </span>
                <button
                  type="button"
                  disabled={isActive || Boolean(switchingToEsimId)}
                  onClick={() => onSwitchProfile(profile.id)}
                  className={`rounded-sm px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#161D2B] text-[#627084] cursor-default'
                      : switchingToEsimId
                      ? 'bg-[#161D2B] text-[#627084] cursor-not-allowed'
                      : 'bg-amber-500 text-[#07090E] hover:bg-amber-400 cursor-pointer'
                  }`}
                >
                  {isActive ? 'Selected' : isPreAuthed ? 'Warm Switch' : 'Switch Profile'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Real-world constraints & ecosystem grounding */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 border-t border-[#1E293B] pt-6">
        <div className="lg:col-span-5 space-y-2.5">
          <h2 className="font-display text-base font-semibold text-[#EEF2F7]">
            Real-World Platform &amp; Carrier Limits
          </h2>
          <ul className="space-y-2 text-xs leading-relaxed text-[#8A96A8]">
            <li>
              • AI cannot authorize itself onto another carrier&apos;s towers; multi-carrier switching requires commercial MVNO or roaming partnerships.
            </li>
            <li>
              • Android enforces one active default cellular route at a time; apps cannot arbitrarily bond dual SIMs for general traffic.
            </li>
            <li>
              • Programmatic eSIM switching is restricted on standard consumer devices without system privileges or user confirmation.
            </li>
            <li>
              • Rapidly registering callbacks without cleanup triggers Android&apos;s 100-callback UID limit (<span className="font-mono text-[#EEF2F7]">TooManyRequestsException</span>).
            </li>
          </ul>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {ECOSYSTEM_REFERENCES.map((ref) => (
            <div key={ref.name} className="border-b border-[#1E293B] pb-3 sm:border sm:p-4 sm:bg-[#101520]">
              <h3 className="text-sm font-semibold text-[#EEF2F7]">{ref.name}</h3>
              <p className="mt-0.5 text-[11px] text-amber-400">{ref.role}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#8A96A8]">{ref.note}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
