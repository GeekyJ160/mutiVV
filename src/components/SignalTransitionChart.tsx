import { useMemo, useState } from 'react';
import type { SignalSample, TransportId } from '../types/multiverse';

interface SignalTransitionChartProps {
  history: SignalSample[];
  corridorName: string;
}

type ChannelKey = 'active' | 'primary5g' | 'partnerLte' | 'satellite';

const CHANNEL_META: Record<ChannelKey, { label: string; color: string }> = {
  active: { label: 'Active corridor link', color: '#06B6D4' },
  primary5g: { label: 'Primary 5G', color: '#F59E0B' },
  partnerLte: { label: 'Backup LTE', color: '#94A3B8' },
  satellite: { label: 'Satellite LEO', color: '#10B981' },
};

function transportColor(id: TransportId | null): string {
  switch (id) {
    case 'primary-5g':
      return '#F59E0B';
    case 'partner-lte':
      return '#94A3B8';
    case 'helium-wifi':
    case 'yard-core':
      return '#06B6D4';
    case 'satellite-leo':
      return '#10B981';
    case 'local-mesh':
      return '#38BDF8';
    default:
      return '#EF4444';
  }
}

export function SignalTransitionChart({
  history,
  corridorName,
}: SignalTransitionChartProps) {
  const [windowSize, setWindowSize] = useState<'15' | '30' | 'all'>('30');
  const [visible, setVisible] = useState<Record<ChannelKey, boolean>>({
    active: true,
    primary5g: true,
    partnerLte: true,
    satellite: true,
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);

  const samples = useMemo(() => {
    if (windowSize === '15') return history.slice(-15);
    if (windowSize === '30') return history.slice(-30);
    return history;
  }, [history, windowSize]);

  const toggleChannel = (key: ChannelKey) => {
    setVisible((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Chart dimensions
  const chartW = 760;
  const chartH = 225;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 42;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const maxDbm = -50;
  const minDbm = -125;

  const toX = (i: number) => {
    if (samples.length <= 1) return padL + innerW;
    return padL + (i / (samples.length - 1)) * innerW;
  };
  const toY = (dbm: number) => {
    const clamped = Math.max(minDbm, Math.min(maxDbm, dbm));
    return padT + ((maxDbm - clamped) / (maxDbm - minDbm)) * innerH;
  };

  const buildPath = (getter: (s: SignalSample) => number) =>
    samples
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(getter(s)).toFixed(1)}`)
      .join(' ');

  const handoverIndices = samples
    .map((s, i) => (s.handoverFrom ? i : -1))
    .filter((i) => i >= 0);

  const inspectIdx =
    hoverIdx !== null && samples[hoverIdx]
      ? hoverIdx
      : pinnedIdx !== null && samples[pinnedIdx]
      ? pinnedIdx
      : samples.length > 0
      ? samples.length - 1
      : null;

  const inspected = inspectIdx !== null ? samples[inspectIdx] : null;
  const prevSample = inspectIdx !== null && inspectIdx > 0 ? samples[inspectIdx - 1] : null;
  const dbmDelta =
    inspected && prevSample ? inspected.signalDbm - prevSample.signalDbm : null;

  const strongestSample =
    samples.length > 0
      ? samples.reduce((best, s) => (s.signalDbm > best.signalDbm ? s : best), samples[0])
      : null;
  const weakestSample =
    samples.length > 0
      ? samples.reduce((low, s) => (s.signalDbm < low.signalDbm ? s : low), samples[0])
      : null;

  const stripY = padT + innerH + 10;
  const segW = samples.length > 0 ? innerW / samples.length : innerW;

  return (
    <section className="border border-[#1E293B] bg-[#0B0E17] p-4 space-y-3">
      {/* Header + Window Selector */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
            Signal Strength Transitions · {corridorName}
          </h2>
          <p className="text-[11px] text-[#8A96A8]">
            dBm signal trace over time with handover markers and corridor color band. Hover to probe or click a point to pin it.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-sm bg-[#101520] p-1 shrink-0">
          {([
            ['15', '15 ticks'],
            ['30', '30 ticks'],
            ['all', 'All'],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => {
                setWindowSize(val);
                setPinnedIdx(null);
              }}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                windowSize === val
                  ? 'bg-[#161D2B] text-[#EEF2F7]'
                  : 'text-[#8A96A8] hover:text-[#EEF2F7]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive channel toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#1E293B]/70 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {(Object.keys(CHANNEL_META) as ChannelKey[]).map((key) => {
            const meta = CHANNEL_META[key];
            const isOn = visible[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleChannel(key)}
                className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  isOn
                    ? 'border-[#2C3B52] bg-[#101520] text-[#EEF2F7]'
                    : 'border-[#1E293B] bg-transparent text-[#627084] hover:text-[#8A96A8]'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-[1px] shrink-0"
                  style={{ backgroundColor: isOn ? meta.color : '#334155' }}
                />
                {meta.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-[#8A96A8]">
          <span>Transitions: <strong className="text-[#EEF2F7]">{handoverIndices.length}</strong></span>
          {strongestSample && (
            <span>Peak <strong className="text-emerald-400">{strongestSample.signalDbm} dBm</strong></span>
          )}
          {weakestSample && (
            <span>Low <strong className="text-red-400">{weakestSample.signalDbm} dBm</strong></span>
          )}
        </div>
      </div>

      {/* SVG Signal Chart */}
      <div className="relative overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="h-[225px] w-full min-w-[480px] cursor-crosshair select-none"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            if (samples.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * chartW;
            const ratio = Math.max(0, Math.min(1, (relX - padL) / innerW));
            const idx = Math.round(ratio * Math.max(0, samples.length - 1));
            setHoverIdx(idx);
          }}
          onClick={() => {
            if (hoverIdx !== null) {
              setPinnedIdx((prev) => (prev === hoverIdx ? null : hoverIdx));
            }
          }}
        >
          {/* Quality zones */}
          <rect
            x={padL}
            y={toY(-50)}
            width={innerW}
            height={toY(-85) - toY(-50)}
            fill="#10B981"
            fillOpacity={0.045}
          />
          <rect
            x={padL}
            y={toY(-85)}
            width={innerW}
            height={toY(-105) - toY(-85)}
            fill="#F59E0B"
            fillOpacity={0.04}
          />
          <rect
            x={padL}
            y={toY(-105)}
            width={innerW}
            height={toY(-125) - toY(-105)}
            fill="#EF4444"
            fillOpacity={0.055}
          />

          {/* Horizontal dBm gridlines */}
          {[-50, -70, -85, -105, -125].map((dbm) => {
            const y = toY(dbm);
            const labelColor =
              dbm === -85 ? '#10B981' : dbm === -105 ? '#F59E0B' : '#627084';
            return (
              <g key={dbm}>
                <line
                  x1={padL}
                  x2={chartW - padR}
                  y1={y}
                  y2={y}
                  stroke={dbm === -85 || dbm === -105 ? labelColor : '#1E293B'}
                  strokeOpacity={dbm === -85 || dbm === -105 ? 0.35 : 1}
                  strokeWidth={1}
                  strokeDasharray={dbm === -50 || dbm === -125 ? undefined : '3 3'}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill={labelColor}
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {dbm}
                </text>
              </g>
            );
          })}

          {/* Zone annotations on right edge */}
          <text x={chartW - padR - 4} y={toY(-82)} textAnchor="end" fill="#10B981" fillOpacity="0.65" fontSize="9" fontFamily="JetBrains Mono, monospace">
            Strong
          </text>
          <text x={chartW - padR - 4} y={toY(-102)} textAnchor="end" fill="#F59E0B" fillOpacity="0.65" fontSize="9" fontFamily="JetBrains Mono, monospace">
            Degraded
          </text>
          <text x={chartW - padR - 4} y={toY(-121)} textAnchor="end" fill="#EF4444" fillOpacity="0.7" fontSize="9" fontFamily="JetBrains Mono, monospace">
            Dead Zone
          </text>

          {/* Handover vertical markers */}
          {handoverIndices.map((idx) => {
            const x = toX(idx);
            const y = toY(samples[idx].signalDbm);
            return (
              <g key={`ho-${samples[idx].tick}-${idx}`}>
                <line
                  x1={x}
                  x2={x}
                  y1={padT}
                  y2={padT + innerH}
                  stroke="#EEF2F7"
                  strokeOpacity={0.3}
                  strokeWidth={1}
                  strokeDasharray="2 3"
                />
                <polygon
                  points={`${x},${y - 5} ${x + 5},${y} ${x},${y + 5} ${x - 5},${y}`}
                  fill="#F59E0B"
                  stroke="#07090E"
                  strokeWidth={1}
                />
              </g>
            );
          })}

          {/* Signal lines */}
          {samples.length > 0 && visible.satellite && (
            <path
              d={buildPath((s) => s.satDbm)}
              fill="none"
              stroke={CHANNEL_META.satellite.color}
              strokeOpacity={0.7}
              strokeWidth={1.35}
              strokeDasharray="4 3"
            />
          )}
          {samples.length > 0 && visible.partnerLte && (
            <path
              d={buildPath((s) => s.partnerLteDbm)}
              fill="none"
              stroke={CHANNEL_META.partnerLte.color}
              strokeOpacity={0.75}
              strokeWidth={1.4}
            />
          )}
          {samples.length > 0 && visible.primary5g && (
            <path
              d={buildPath((s) => s.primary5gDbm)}
              fill="none"
              stroke={CHANNEL_META.primary5g.color}
              strokeOpacity={0.85}
              strokeWidth={1.55}
            />
          )}
          {samples.length > 0 && visible.active && (
            <path
              d={buildPath((s) => s.signalDbm)}
              fill="none"
              stroke={CHANNEL_META.active.color}
              strokeWidth={2.4}
            />
          )}

          {/* Hover / Pinned Crosshair */}
          {inspectIdx !== null && inspected && (
            <g>
              <line
                x1={toX(inspectIdx)}
                x2={toX(inspectIdx)}
                y1={padT}
                y2={stripY + 8}
                stroke={pinnedIdx === inspectIdx ? '#F59E0B' : '#EEF2F7'}
                strokeOpacity={0.55}
                strokeWidth={1}
              />
              <circle
                cx={toX(inspectIdx)}
                cy={toY(inspected.signalDbm)}
                r={4.5}
                fill={pinnedIdx === inspectIdx ? '#F59E0B' : '#06B6D4'}
                stroke="#07090E"
                strokeWidth={1.5}
              />
            </g>
          )}

          {/* Active transport strip over time */}
          {samples.map((s, i) => (
            <rect
              key={`seg-${s.tick}-${i}`}
              x={padL + i * segW}
              y={stripY}
              width={Math.max(1.5, segW - 0.5)}
              height={7}
              fill={transportColor(s.activeTransportId)}
              fillOpacity={inspectIdx === i ? 1 : 0.72}
            />
          ))}

          {/* X-axis labels */}
          <text x={padL} y={chartH - 8} fill="#627084" fontSize="10" fontFamily="JetBrains Mono, monospace">
            {samples[0] ? `${samples[0].timestamp} · ${samples[0].waypointLabel}` : 'dBm'}
          </text>
          <text x={padL + innerW / 2} y={chartH - 8} textAnchor="middle" fill="#627084" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            Active carrier strip (◆ handover marker)
          </text>
          {samples.length > 1 && (
            <text x={chartW - padR} y={chartH - 8} textAnchor="end" fill="#627084" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {samples[samples.length - 1].timestamp} · {samples[samples.length - 1].waypointLabel}
            </text>
          )}
        </svg>
      </div>

      {/* Inspection readout footer */}
      {inspected && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E293B] pt-2.5 text-[11px] font-mono tabular-nums">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#8A96A8]">
            <span className="text-[#EEF2F7]">
              {inspected.timestamp} · {inspected.waypointLabel}
            </span>
            <span>
              Active: <strong className="text-cyan-400">{inspected.activeTransportName}</strong> ({inspected.signalDbm} dBm
              {dbmDelta !== null && dbmDelta !== 0 && (
                <span className={dbmDelta > 0 ? ' text-emerald-400' : ' text-red-400'}>
                  {' '}{dbmDelta > 0 ? `+${dbmDelta}` : dbmDelta}
                </span>
              )}
              )
            </span>
            <span>5G {inspected.primary5gDbm}</span>
            <span>LTE {inspected.partnerLteDbm}</span>
            <span>LEO {inspected.satDbm}</span>
            {inspected.handoverFrom && (
              <span className="text-amber-400">
                ◆ Handover from {inspected.handoverFrom}
              </span>
            )}
          </div>
          {pinnedIdx !== null && (
            <button
              type="button"
              onClick={() => setPinnedIdx(null)}
              className="text-amber-400 hover:text-amber-300 cursor-pointer underline underline-offset-2 font-sans"
            >
              Unpin point
            </button>
          )}
        </div>
      )}
    </section>
  );
}
