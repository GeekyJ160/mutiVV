import { useState } from 'react';
import { Send } from 'lucide-react';
import type { AlertPriority, SkyObstruction, TransportLink } from '../types/multiverse';
import { getSkyMetrics } from '../utils/simulation';

interface SatelliteViewProps {
  tick: number;
  skyObstruction: SkyObstruction;
  inTunnel: boolean;
  satTransport: TransportLink | undefined;
  onSetSkyObstruction: (val: SkyObstruction) => void;
  onEnqueueAlert: (payload: {
    priority: AlertPriority;
    message: string;
    viaMesh?: boolean;
  }) => void;
}

const OBSTRUCTIONS: Array<{ id: SkyObstruction; label: string; desc: string }> = [
  { id: 'open-sky', label: 'Open Sky', desc: 'Unobstructed horizon suited for LEO direct-to-cell lock.' },
  { id: 'tree-canopy', label: 'Tree Canopy', desc: 'Dense foliage breaks continuous data; short SMS may retry through.' },
  { id: 'mountain-canyon', label: 'Mountain Canyon', desc: 'Ridgelines narrow the visible satellite pass window.' },
  { id: 'steel-cab', label: 'Steel Cab / Garage', desc: 'Metal roofs and concrete structures block direct-to-cell signals.' },
];

export function SatelliteView({
  tick,
  skyObstruction,
  inTunnel,
  satTransport,
  onSetSkyObstruction,
  onEnqueueAlert,
}: SatelliteViewProps) {
  const [beaconSentMsg, setBeaconSentMsg] = useState<string | null>(null);
  const sky = getSkyMetrics(skyObstruction, inTunnel);

  // Move 3 LEO satellites across the sky radar dome based on tick
  const sats = [
    { id: 'LEO-14', angle: ((tick * 11 + 35) % 360) * (Math.PI / 180), elev: 0.34 },
    { id: 'LEO-29', angle: ((tick * 7 + 160) % 360) * (Math.PI / 180), elev: 0.58 },
    { id: 'LEO-41', angle: ((tick * 9 + 275) % 360) * (Math.PI / 180), elev: 0.72 },
  ];

  const cx = 170;
  const cy = 170;
  const rMax = 135;
  const maskRadius = rMax * (1 - sky.losPct / 100);

  const handleSendBeacon = () => {
    const msg = `Test emergency beacon (${sky.label}, LOS ${sky.losPct}%). Requesting safety confirmation.`;
    onEnqueueAlert({ priority: 'Emergency', message: msg, viaMesh: false });
    setBeaconSentMsg(
      sky.smsReady
        ? 'Beacon queued and routed via emergency satellite SMS window. Check Alert Queue for status.'
        : 'Sky blocked — beacon held honestly in GuardianOS offline queue until line-of-sight clears.'
    );
    window.setTimeout(() => setBeaconSentMsg(null), 5000);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#1E293B] pb-5">
        <p className="text-xs text-[#8A96A8]">
          Satellite Bridge · T-Satellite (Starlink) direct-to-cell model
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#EEF2F7] md:text-3xl">
          Sky-View Horizon &amp; Safety Fallback
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-[#8A96A8]">
          Direct-to-cell satellite acts as a low-bandwidth safety net when terrestrial towers disappear. Clear outdoor sky line-of-sight is required, and modem battery draw increases noticeably while locked or searching.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Horizon Radar SVG */}
        <section className="border border-[#1E293B] bg-[#0B0E17] p-5 lg:col-span-5 flex flex-col items-center">
          <div className="w-full flex items-center justify-between text-xs mb-3">
            <span className="font-display font-semibold text-[#EEF2F7]">Horizon Sky Radar</span>
            <span
              className={`font-medium ${
                sky.satState === 'VALIDATED'
                  ? 'text-emerald-400'
                  : sky.satState === 'DEGRADED'
                  ? 'text-amber-400'
                  : 'text-red-400'
              }`}
            >
              {sky.satState === 'VALIDATED' ? '●' : sky.satState === 'DEGRADED' ? '▲' : '✖'} {sky.label}
            </span>
          </div>

          <svg viewBox="0 0 340 340" className="w-full max-w-[320px] select-none">
            {/* Concentric elevation rings */}
            {[1, 0.66, 0.33].map((scale) => (
              <circle
                key={scale}
                cx={cx}
                cy={cy}
                r={rMax * scale}
                fill="none"
                stroke="#1E293B"
                strokeWidth={1}
              />
            ))}
            {/* Crosshair axes */}
            <line x1={cx - rMax} x2={cx + rMax} y1={cy} y2={cy} stroke="#1E293B" strokeDasharray="3 3" />
            <line x1={cx} x2={cx} y1={cy - rMax} y2={cy + rMax} stroke="#1E293B" strokeDasharray="3 3" />

            {/* Obstruction ring from outer horizon inward */}
            {maskRadius > 0 && (
              <circle
                cx={cx}
                cy={cy}
                r={rMax}
                fill="none"
                stroke="#EF4444"
                strokeOpacity={0.22}
                strokeWidth={maskRadius * 1.4}
              />
            )}

            {/* Moving LEO nodes */}
            {sats.map((sat) => {
              const r = rMax * sat.elev;
              const x = cx + Math.cos(sat.angle) * r;
              const y = cy + Math.sin(sat.angle) * r;
              const visible = sat.elev <= sky.losPct / 100 && !inTunnel;
              return (
                <g key={sat.id}>
                  {visible && (
                    <line
                      x1={cx}
                      y1={cy}
                      x2={x}
                      y2={y}
                      stroke="#06B6D4"
                      strokeOpacity="0.45"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={visible ? 5 : 4}
                    fill={visible ? '#06B6D4' : '#627084'}
                  />
                  <text
                    x={x + 8}
                    y={y + 4}
                    fill={visible ? '#EEF2F7' : '#627084'}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {sat.id}
                  </text>
                </g>
              );
            })}

            {/* Cab center point */}
            <circle cx={cx} cy={cy} r={5} fill="#F59E0B" />
            <text x={cx} y={cy - rMax - 10} textAnchor="middle" fill="#8A96A8" fontSize="10" fontFamily="JetBrains Mono, monospace">N</text>
            <text x={cx} y={cy + rMax + 18} textAnchor="middle" fill="#8A96A8" fontSize="10" fontFamily="JetBrains Mono, monospace">S</text>
            <text x={cx - rMax - 14} y={cy + 4} textAnchor="middle" fill="#8A96A8" fontSize="10" fontFamily="JetBrains Mono, monospace">W</text>
            <text x={cx + rMax + 14} y={cy + 4} textAnchor="middle" fill="#8A96A8" fontSize="10" fontFamily="JetBrains Mono, monospace">E</text>
          </svg>

          <p className="mt-2 text-center text-xs text-[#8A96A8]">
            {sky.note}
          </p>
        </section>

        {/* Right controls & capability matrix */}
        <section className="space-y-5 lg:col-span-7">
          <div className="border border-[#1E293B] bg-[#101520] p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Sky Obstruction Condition
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {OBSTRUCTIONS.map((opt) => {
                const selected = skyObstruction === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSetSkyObstruction(opt.id)}
                    className={`text-left px-3.5 py-3 rounded-sm border cursor-pointer transition-colors ${
                      selected
                        ? 'border-amber-500 bg-[#161D2B]'
                        : 'border-[#1E293B] bg-[#0B0E17] hover:border-[#2C3B52]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#EEF2F7]">{opt.label}</p>
                    <p className="mt-1 text-[11px] text-[#8A96A8] leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Metrics readout */}
          <div className="border border-[#1E293B] bg-[#101520] p-5">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-[#8A96A8]">Visible sky</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#EEF2F7]">
                  {sky.losPct}%
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A96A8]">Peak data</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#EEF2F7]">
                  {satTransport ? satTransport.downMbps.toFixed(1) : '0.0'}
                  <span className="ml-1 text-xs font-normal text-[#8A96A8]">Mbps</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A96A8]">Latency</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#EEF2F7]">
                  {satTransport && satTransport.latencyMs > 0 ? satTransport.latencyMs : '—'}
                  <span className="ml-1 text-xs font-normal text-[#8A96A8]">ms</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A96A8]">Battery penalty</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-400">
                  {sky.batteryMultiplier.toFixed(1)}×
                </p>
              </div>
            </div>

            <div className="mt-4 border-t border-[#1E293B] pt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div>
                <p className="text-[#627084]">Emergency 911 / SMS</p>
                <p className={`mt-0.5 font-medium ${sky.smsReady ? 'text-emerald-400' : 'text-red-400'}`}>
                  {sky.smsReady ? '● Ready' : '✖ Blocked'}
                </p>
              </div>
              <div>
                <p className="text-[#627084]">GPS Location Ping</p>
                <p className={`mt-0.5 font-medium ${sky.smsReady ? 'text-emerald-400' : 'text-red-400'}`}>
                  {sky.smsReady ? '● Ready' : '✖ Blocked'}
                </p>
              </div>
              <div>
                <p className="text-[#627084]">Optimized Data Apps</p>
                <p className={`mt-0.5 font-medium ${sky.dataReady ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {sky.dataReady ? '● ~4 Mbps max' : '▲ Suspended'}
                </p>
              </div>
              <div>
                <p className="text-[#627084]">HD Video / Streaming</p>
                <p className="mt-0.5 font-medium text-[#8A96A8]">
                  ✖ Not supported
                </p>
              </div>
            </div>
          </div>

          {/* Emergency test action */}
          <div className="border border-[#1E293B] bg-[#0B0E17] p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#EEF2F7]">
                Test Emergency Beacon via GuardianOS
              </h3>
              <p className="mt-0.5 text-xs text-[#8A96A8]">
                Queues a real alert record using the current sky obstruction state.
              </p>
              {beaconSentMsg && (
                <p className="mt-2 text-xs text-amber-300">{beaconSentMsg}</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleSendBeacon}
              className="inline-flex items-center gap-2 rounded-sm bg-amber-500 px-4 py-2 text-xs font-semibold text-[#07090E] hover:bg-amber-400 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              Queue Test Beacon
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
