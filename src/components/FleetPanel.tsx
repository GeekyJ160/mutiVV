import { Radio, WifiOff } from 'lucide-react';
import { CORRIDOR_SCENARIOS } from '../data/presets';
import type {
  CorridorWaypoint,
  FleetUnit,
  LinkValidationState,
  TransportLink,
} from '../types/multiverse';

interface FleetPanelProps {
  fleetUnits: FleetUnit[];
  activeCorridorId: string;
  activeWaypoint: CorridorWaypoint;
  activeTransport: TransportLink | null;
  activeEsimName: string;
  batteryPct: number;
  pendingAlertCount: number;
  cycleSpendUsd: number;
  budgetUsd: number;
  onFocusCorridor: (corridorId: string) => void;
  onToggleUnitOutage: (unitId: string) => void;
  onPingUnit: (unitId: string) => void;
}

function statusMeta(state: LinkValidationState) {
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

export function FleetPanel({
  fleetUnits,
  activeCorridorId,
  activeWaypoint,
  activeTransport,
  activeEsimName,
  batteryPct,
  pendingAlertCount,
  cycleSpendUsd,
  budgetUsd,
  onFocusCorridor,
  onToggleUnitOutage,
  onPingUnit,
}: FleetPanelProps) {
  const cabState: LinkValidationState = activeTransport?.validationState ?? 'OFFLINE';
  const totalUnits = fleetUnits.length + 1;
  const onlineUnits =
    fleetUnits.filter((u) => u.validationState === 'VALIDATED').length +
    (cabState === 'VALIDATED' ? 1 : 0);
  const issueUnits =
    fleetUnits.filter((u) => u.validationState !== 'VALIDATED').length +
    (cabState !== 'VALIDATED' ? 1 : 0);
  const totalAlerts = fleetUnits.reduce((sum, u) => sum + u.pendingAlerts, 0) + pendingAlertCount;

  const cabCorridorName =
    CORRIDOR_SCENARIOS.find((c) => c.id === activeCorridorId)?.name ?? activeCorridorId;

  return (
    <section className="space-y-4">
      {/* Fleet summary counters */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="border border-[#1E293B] bg-[#101520] px-3.5 py-2.5">
          <p className="text-[11px] text-[#627084]">Fleet online</p>
          <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-400">
            {onlineUnits}
            <span className="ml-1 text-xs font-normal text-[#627084]">/ {totalUnits}</span>
          </p>
        </div>
        <div className="border border-[#1E293B] bg-[#101520] px-3.5 py-2.5">
          <p className="text-[11px] text-[#627084]">Degraded / offline</p>
          <p
            className={`mt-0.5 font-mono text-xl font-semibold tabular-nums ${
              issueUnits > 0 ? 'text-amber-400' : 'text-[#EEF2F7]'
            }`}
          >
            {issueUnits}
          </p>
        </div>
        <div className="border border-[#1E293B] bg-[#101520] px-3.5 py-2.5">
          <p className="text-[11px] text-[#627084]">Held safety alerts</p>
          <p
            className={`mt-0.5 font-mono text-xl font-semibold tabular-nums ${
              totalAlerts > 0 ? 'text-red-400' : 'text-[#EEF2F7]'
            }`}
          >
            {totalAlerts}
          </p>
        </div>
        <div className="border border-[#1E293B] bg-[#101520] px-3.5 py-2.5">
          <p className="text-[11px] text-[#627084]">Cycle roaming spend</p>
          <p
            className={`mt-0.5 font-mono text-xl font-semibold tabular-nums ${
              cycleSpendUsd >= budgetUsd ? 'text-red-400' : 'text-cyan-400'
            }`}
          >
            ${cycleSpendUsd.toFixed(2)}
            <span className="ml-1 text-xs font-normal text-[#627084]">/ ${budgetUsd}</span>
          </p>
        </div>
      </div>

      {/* Live Fleet Table */}
      <div className="border border-[#1E293B] bg-[#101520]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] px-4 py-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Multi-Vehicle Dispatch Telemetry
            </h2>
            <p className="text-[11px] text-[#8A96A8]">
              Cab-04 tracks your live console; peer units advance along active freight and security corridors.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#627084] tabular-nums">
            {totalUnits} vehicles tracked
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#1E293B] bg-[#0B0E17] text-[11px] text-[#8A96A8]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Unit / Operator</th>
                <th className="px-3 py-2.5 font-medium">Corridor &amp; Sector</th>
                <th className="px-3 py-2.5 font-medium">Active Link</th>
                <th className="px-3 py-2.5 font-medium text-right">Signal</th>
                <th className="px-3 py-2.5 font-medium text-right">Battery</th>
                <th className="px-3 py-2.5 font-medium text-right">Alerts</th>
                <th className="px-4 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]">
              {/* Primary live unit Cab-04 */}
              <tr className="bg-amber-500/8">
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="font-semibold text-[#EEF2F7]">
                    Cab-04
                    <span className="ml-2 text-[10px] font-mono text-amber-400">Console</span>
                  </div>
                  <div className="text-[11px] text-[#8A96A8]">Tractor · Primary Cab</div>
                </td>
                <td className="px-3 py-3">
                  <div className="text-[#EEF2F7]">{cabCorridorName}</div>
                  <div className="text-[11px] font-mono text-[#8A96A8]">
                    {activeWaypoint.mileLabel} · {activeWaypoint.landmark}
                  </div>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <div className={`font-medium ${statusMeta(cabState).cls}`}>
                    {statusMeta(cabState).glyph} {statusMeta(cabState).text}
                  </div>
                  <div className="text-[11px] text-[#627084]">
                    {activeTransport?.name ?? 'Offline'} · {activeEsimName}
                  </div>
                </td>
                <td className="px-3 py-3 text-right font-mono tabular-nums text-[#EEF2F7] whitespace-nowrap">
                  {activeTransport ? activeTransport.signalDbm : -125} dBm
                </td>
                <td className="px-3 py-3 text-right font-mono tabular-nums text-[#EEF2F7] whitespace-nowrap">
                  {batteryPct}%
                </td>
                <td
                  className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                    pendingAlertCount > 0 ? 'text-red-400 font-semibold' : 'text-[#8A96A8]'
                  }`}
                >
                  {pendingAlertCount}
                </td>
                <td className="px-4 py-3 text-right text-[11px] text-[#627084] whitespace-nowrap">
                  Controlled above
                </td>
              </tr>

              {/* Remote fleet units */}
              {fleetUnits.map((unit) => {
                const corridor =
                  CORRIDOR_SCENARIOS.find((c) => c.id === unit.corridorId) ?? CORRIDOR_SCENARIOS[0];
                const wp =
                  corridor.waypoints[Math.max(0, Math.min(corridor.waypoints.length - 1, unit.waypointIdx))];
                const meta = statusMeta(unit.validationState);
                return (
                  <tr key={unit.id} className="hover:bg-[#161D2B]/60 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-[#EEF2F7]">{unit.callsign}</div>
                      <div className="text-[11px] text-[#627084]">
                        {unit.role} · {unit.driverName}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-[#EEF2F7]">{corridor.name}</div>
                      <div className="text-[11px] font-mono text-[#627084]">
                        {wp.mileLabel} · {wp.landmark}
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className={`font-medium ${meta.cls}`}>
                        {meta.glyph} {meta.text}
                      </div>
                      <div className="text-[11px] text-[#627084]">
                        {unit.activeTransportName} · {unit.lastCheckInLabel}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#EEF2F7] whitespace-nowrap">
                      {unit.signalDbm} dBm
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        unit.batteryPct <= 25 ? 'text-amber-400' : 'text-[#EEF2F7]'
                      }`}
                    >
                      {unit.batteryPct}%
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        unit.pendingAlerts > 0 ? 'text-red-400 font-semibold' : 'text-[#8A96A8]'
                      }`}
                    >
                      {unit.pendingAlerts}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPingUnit(unit.id)}
                          className="inline-flex items-center gap-1 rounded-sm border border-[#1E293B] bg-[#0B0E17] px-2 py-1 text-[11px] text-[#EEF2F7] hover:border-cyan-500/60 cursor-pointer"
                        >
                          <Radio className="h-3 w-3 text-cyan-400" />
                          Ping
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleUnitOutage(unit.id)}
                          className={`inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-[11px] cursor-pointer ${
                            unit.offlineOverride
                              ? 'border-red-500/70 bg-red-500/15 text-red-300'
                              : 'border-[#1E293B] bg-[#0B0E17] text-[#8A96A8] hover:border-amber-500/60 hover:text-[#EEF2F7]'
                          }`}
                        >
                          <WifiOff className="h-3 w-3" />
                          {unit.offlineOverride ? 'Restore' : 'Drop'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onFocusCorridor(unit.corridorId)}
                          className="rounded-sm border border-[#2C3B52] bg-[#161D2B] px-2 py-1 text-[11px] text-[#EEF2F7] hover:border-amber-500 cursor-pointer"
                        >
                          Corridor
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
