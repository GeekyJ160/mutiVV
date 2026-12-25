import { ECOSYSTEM_REFERENCES, ESIM_PROFILES } from '../data/presets';
import type { EsimProfile, TransportLink } from '../types/multiverse';

interface EsimViewProps {
  activeEsimId: string;
  switchingToEsimId: string | null;
  switchRemainingSec: number;
  transports: TransportLink[];
  onSwitchProfile: (profileId: string) => void;
}

export function EsimView({
  activeEsimId,
  switchingToEsimId,
  switchRemainingSec,
  transports,
  onSwitchProfile,
}: EsimViewProps) {
  const activeProfile: EsimProfile =
    ESIM_PROFILES.find((p) => p.id === activeEsimId) ?? ESIM_PROFILES[0];

  return (
    <div className="space-y-6">
      <div className="border-b border-[#1E293B] pb-5">
        <p className="text-xs text-[#8A96A8]">
          Universal eSIM · Partner carriers &amp; open-source private cores
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#EEF2F7] md:text-3xl">
          Authorized Multi-Network Profiles
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-[#8A96A8]">
          Switch between partner MVNO profiles, Helium-style Passpoint Wi-Fi offload, and Open5GS or Magma private yard cores. Switching triggers a realistic transient modem gap while the device re-validates.
        </p>
      </div>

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
          const linked = transports.find((t) => t.id === profile.linkedTransportId);
          const usagePct = Math.min(100, Math.round((profile.usedGb / profile.roamingCapGb) * 100));

          return (
            <article
              key={profile.id}
              className={`flex flex-col justify-between border p-5 transition-colors ${
                isActive
                  ? 'border-amber-500 bg-[#101520]'
                  : isSwitching
                  ? 'border-cyan-500 bg-[#101520]'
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
                        : 'text-[#8A96A8]'
                    }`}
                  >
                    {isSwitching ? '▲ Switching' : isActive ? '● Active SIM' : 'Standby'}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-[#8A96A8]">
                  {profile.coverageNote}
                </p>

                <div className="grid grid-cols-3 gap-3 border-t border-[#1E293B] pt-3 text-xs">
                  <div>
                    <p className="text-[11px] text-[#627084]">Cost tier</p>
                    <p className="mt-0.5 font-mono text-[#EEF2F7]">{profile.costLabel}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#627084]">Switch delay</p>
                    <p className="mt-0.5 font-mono tabular-nums text-[#EEF2F7]">
                      ~{profile.switchDelaySec.toFixed(1)} s
                    </p>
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

                {/* Quota meter */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#8A96A8]">
                    <span>Cycle allocation</span>
                    <span className="font-mono tabular-nums">
                      {profile.usedGb.toFixed(1)} / {profile.roamingCapGb} GB ({usagePct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#1E293B]">
                    <div
                      className={`h-full transition-all ${usagePct > 80 ? 'bg-amber-500' : 'bg-cyan-500'}`}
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
                  {isActive ? 'Selected' : 'Switch Profile'}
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
