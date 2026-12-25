import { useEffect, useState } from 'react';
import { CheckCircle2, Pause, Play, ShieldAlert, X } from 'lucide-react';
import type {
  AlertPriority,
  CorridorScenario,
  CorridorWaypoint,
  TransportLink,
} from '../types/multiverse';

interface DriveModeOverlayProps {
  open: boolean;
  onClose: () => void;
  activeCorridor: CorridorScenario;
  activeWaypoint: CorridorWaypoint;
  routeProgressIdx: number;
  routePlaybackActive: boolean;
  activeTransport: TransportLink | null;
  internetAvailable: boolean;
  satelliteSmsReady: boolean;
  batteryPct: number;
  pendingAlertCount: number;
  watchdogRemainingSec: number | null;
  onToggleRoutePlayback: () => void;
  onCheckInSafe: () => void;
  onEnqueueAlert: (payload: {
    priority: AlertPriority;
    message: string;
    viaMesh?: boolean;
  }) => void;
}

export function DriveModeOverlay({
  open,
  onClose,
  activeCorridor,
  activeWaypoint,
  routeProgressIdx,
  routePlaybackActive,
  activeTransport,
  internetAvailable,
  satelliteSmsReady,
  batteryPct,
  pendingAlertCount,
  watchdogRemainingSec,
  onToggleRoutePlayback,
  onCheckInSafe,
  onEnqueueAlert,
}: DriveModeOverlayProps) {
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const nextWaypoint =
    activeCorridor.waypoints[(routeProgressIdx + 1) % activeCorridor.waypoints.length];

  const statusTone = internetAvailable
    ? { glyph: '●', label: 'Validated Link', cls: 'text-emerald-400', border: 'border-emerald-500/50' }
    : satelliteSmsReady
    ? { glyph: '▲', label: 'Satellite SMS Only', cls: 'text-amber-400', border: 'border-amber-500/60' }
    : { glyph: '✖', label: 'Offline · Queuing Alerts', cls: 'text-red-400', border: 'border-red-500/60' };

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const handleCheckIn = () => {
    onCheckInSafe();
    flash(
      internetAvailable
        ? 'Simulation: check-in acknowledged in model only.'
        : 'Simulation: check-in queued. Nothing was sent.'
    );
  };

  const handleEmergency = () => {
    onEnqueueAlert({
      priority: 'Emergency',
      message: `Emergency assistance requested from Drive Mode at ${activeWaypoint.mileLabel} · ${activeWaypoint.landmark}.`,
      viaMesh: true,
    });
    flash(
      internetAvailable
        ? 'Simulation: modeled acknowledgment. No real alert sent.'
        : satelliteSmsReady
        ? 'Simulation: modeled satellite SMS. No real message sent.'
        : 'Simulation: alert queued in model. Nothing was sent.'
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simulated Drive Mode"
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-[#05070B] p-5 md:p-8"
    >
      {/* Minimal top strip */}
      <div className="flex items-center justify-between gap-4 border-b border-[#1E293B] pb-4">
        <div className="min-w-0">
          <p className="font-display text-lg font-bold text-[#EEF2F7] truncate">
            SIMULATION · {activeCorridor.name}
          </p>
          <p className="font-mono text-xs text-[#8A96A8] tabular-nums">
            {activeWaypoint.mileLabel} · {activeWaypoint.landmark}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 rounded-sm border border-[#2C3B52] bg-[#101520] px-4 py-2.5 text-xs font-semibold text-[#EEF2F7] hover:border-amber-500 cursor-pointer whitespace-nowrap shrink-0"
        >
          <X className="h-4 w-4" />
          Exit Drive Mode
        </button>
      </div>

      {/* Dominant glance stage */}
      <div className="my-auto flex flex-col items-center justify-center gap-6 py-6 text-center">
        <div className={`w-full max-w-2xl border ${statusTone.border} bg-[#0B0E17] px-6 py-8`}>
          <p className={`text-sm font-semibold tracking-wide ${statusTone.cls}`}>
            {statusTone.glyph} {statusTone.label}
          </p>
          <h2 className="mt-2 font-display text-4xl font-bold text-[#EEF2F7] md:text-5xl text-balance">
            {activeTransport ? activeTransport.name : 'No External Signal'}
          </h2>
          <p className="mt-3 text-sm text-[#8A96A8]">
            Next sector: <span className="font-mono text-[#EEF2F7]">{nextWaypoint.mileLabel}</span> {nextWaypoint.landmark}{' '}
            <span className={nextWaypoint.coverageQuality === 'deadzone' ? 'text-red-400' : nextWaypoint.coverageQuality === 'degraded' ? 'text-amber-400' : 'text-emerald-400'}>
              ({nextWaypoint.coverageQuality === 'deadzone' ? 'Dead zone ahead' : nextWaypoint.coverageQuality === 'degraded' ? 'Degraded ahead' : 'Clear signal'})
            </span>
          </p>
        </div>

        {/* 4 high-contrast oversized numeric readouts */}
        <div className="grid w-full max-w-3xl grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="border border-[#1E293B] bg-[#0B0E17] p-4">
            <p className="text-xs text-[#8A96A8]">Speed</p>
            <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-[#EEF2F7]">
              {activeTransport ? activeTransport.downMbps.toFixed(1) : '0.0'}
            </p>
            <p className="text-[11px] font-mono text-[#627084]">Mbps</p>
          </div>
          <div className="border border-[#1E293B] bg-[#0B0E17] p-4">
            <p className="text-xs text-[#8A96A8]">Battery</p>
            <p className={`mt-1 font-mono text-3xl font-semibold tabular-nums ${batteryPct <= 20 ? 'text-amber-400' : 'text-[#EEF2F7]'}`}>
              {batteryPct}%
            </p>
            <p className="text-[11px] font-mono text-[#627084]">Cab device</p>
          </div>
          <div className="border border-[#1E293B] bg-[#0B0E17] p-4">
            <p className="text-xs text-[#8A96A8]">Queued Alerts</p>
            <p className={`mt-1 font-mono text-3xl font-semibold tabular-nums ${pendingAlertCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
              {pendingAlertCount}
            </p>
            <p className="text-[11px] font-mono text-[#627084]">Awaiting receipt</p>
          </div>
          <div className="border border-[#1E293B] bg-[#0B0E17] p-4">
            <p className="text-xs text-[#8A96A8]">Check-in Due</p>
            <p className={`mt-1 font-mono text-3xl font-semibold tabular-nums ${watchdogRemainingSec !== null && watchdogRemainingSec <= 10 ? 'text-amber-400' : 'text-[#EEF2F7]'}`}>
              {watchdogRemainingSec !== null ? `${watchdogRemainingSec}s` : 'Off'}
            </p>
            <p className="text-[11px] font-mono text-[#627084]">Watchdog</p>
          </div>
        </div>

        {feedback && (
          <p className="text-sm font-medium text-amber-300">{feedback}</p>
        )}
      </div>

      {/* Large thumb-friendly road actions */}
      <div className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-3 sm:grid-cols-3 border-t border-[#1E293B] pt-5">
        <button
          type="button"
          onClick={handleCheckIn}
          className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-sm bg-emerald-600 px-5 py-3 text-sm font-semibold text-[#EEF2F7] hover:bg-emerald-500 cursor-pointer transition-colors"
        >
          <CheckCircle2 className="h-5 w-5" />
          Test Check-In
        </button>
        <button
          type="button"
          onClick={onToggleRoutePlayback}
          className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-sm border border-[#2C3B52] bg-[#101520] px-5 py-3 text-sm font-semibold text-[#EEF2F7] hover:border-amber-500 cursor-pointer transition-colors"
        >
          {routePlaybackActive ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          {routePlaybackActive ? 'Pause Route' : 'Play Route'}
        </button>
        <button
          type="button"
          onClick={handleEmergency}
          className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-sm bg-red-600 px-5 py-3 text-sm font-semibold text-[#EEF2F7] hover:bg-red-500 cursor-pointer transition-colors"
        >
          <ShieldAlert className="h-5 w-5" />
          Test Alert
        </button>
      </div>
    </div>
  );
}
