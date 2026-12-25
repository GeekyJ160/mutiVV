import { useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Send, Trash2, X } from 'lucide-react';
import type { AlertPriority, GuardianAlert } from '../types/multiverse';
import { exportAlertsCsv } from '../utils/exportReports';

interface AlertQueueDrawerProps {
  open: boolean;
  onClose: () => void;
  alerts: GuardianAlert[];
  nowMs: number;
  internetAvailable: boolean;
  satelliteSmsReady: boolean;
  activeCorridorNote: string;
  watchdogIntervalSec: number;
  watchdogRemainingSec: number | null;
  onSetWatchdogInterval: (sec: number) => void;
  onCheckInSafe: () => void;
  onEnqueueAlert: (payload: {
    priority: AlertPriority;
    message: string;
    locationLabel?: string;
    viaMesh?: boolean;
  }) => void;
  onRetryAlert: (alertId: string) => void;
  onClearDelivered: () => void;
}

const PRIORITIES: AlertPriority[] = [
  'Check-in',
  'Maintenance',
  'Security Escalation',
  'Emergency',
];

function stateMeta(state: GuardianAlert['state']) {
  switch (state) {
    case 'Acknowledged (Delivered)':
      return { glyph: '●', color: 'text-emerald-400', label: 'Acknowledged' };
    case 'Mesh Relay (Pending Dispatch)':
      return { glyph: '▲', color: 'text-cyan-400', label: 'Mesh Relay · Pending Uplink' };
    case 'Retrying (Validating Link)':
      return { glyph: '▲', color: 'text-amber-400', label: 'Retrying' };
    case 'Queued (Offline)':
    default:
      return { glyph: '✖', color: 'text-amber-400', label: 'Queued (Offline)' };
  }
}

export function AlertQueueDrawer({
  open,
  onClose,
  alerts,
  nowMs,
  internetAvailable,
  satelliteSmsReady,
  activeCorridorNote,
  watchdogIntervalSec,
  watchdogRemainingSec,
  onSetWatchdogInterval,
  onCheckInSafe,
  onEnqueueAlert,
  onRetryAlert,
  onClearDelivered,
}: AlertQueueDrawerProps) {
  const [priority, setPriority] = useState<AlertPriority>('Security Escalation');
  const [message, setMessage] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [viaMesh, setViaMesh] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'delivered'>('all');
  const [formError, setFormError] = useState<string | null>(null);

  if (!open) return null;

  const filtered = alerts.filter((a) => {
    if (filter === 'pending') return a.state !== 'Acknowledged (Delivered)';
    if (filter === 'delivered') return a.state === 'Acknowledged (Delivered)';
    return true;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      setFormError('Enter an alert message before queuing.');
      return;
    }
    setFormError(null);
    onEnqueueAlert({
      priority,
      message,
      locationLabel: locationLabel || activeCorridorNote,
      viaMesh,
    });
    setMessage('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="GuardianOS Alert Retry Queue"
        className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-[#1E293B] bg-[#0B0E17]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#1E293B] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#EEF2F7]">
              GuardianOS Demo Alert Queue
            </h2>
            <p className="mt-0.5 text-xs text-[#8A96A8]">
              {internetAvailable
                ? '● Validated uplink available — alerts transmit immediately'
                : satelliteSmsReady
                ? '▲ Terrestrial offline · Satellite SMS ready for emergency alerts'
                : '✖ Offline — alerts hold in local queue until link validates'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alert queue"
            className="p-2 text-[#8A96A8] hover:text-[#EEF2F7] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-sm"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Missed-checkin watchdog strip */}
        <div className="border-b border-[#1E293B] bg-[#0E131D] px-5 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#EEF2F7]">
                Missed-Checkin Escalation Watchdog
              </p>
              <p className="text-[11px] text-[#8A96A8]">
                {watchdogRemainingSec !== null
                  ? `Next check-in due in ${watchdogRemainingSec}s (demo timer)`
                  : 'Off — select a demo interval to test auto-escalation'}
              </p>
            </div>
            <button
              type="button"
              onClick={onCheckInSafe}
              className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-500/60 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Check In Safe
            </button>
          </div>
          <div className="flex items-center gap-1">
            {[
              { sec: 0, label: 'Off' },
              { sec: 15, label: '15s' },
              { sec: 30, label: '30s' },
              { sec: 60, label: '60s' },
            ].map((opt) => (
              <button
                key={opt.sec}
                type="button"
                onClick={() => onSetWatchdogInterval(opt.sec)}
                className={`px-2.5 py-1 text-[11px] font-mono rounded-sm cursor-pointer transition-colors ${
                  watchdogIntervalSec === opt.sec
                    ? 'bg-amber-500 text-[#07090E] font-semibold'
                    : 'bg-[#161D2B] text-[#8A96A8] hover:text-[#EEF2F7]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compose form */}
        <form onSubmit={handleSubmit} className="border-b border-[#1E293B] bg-[#101520] px-5 py-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs text-[#8A96A8] mb-1">Priority</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as AlertPriority)}
                className="w-full rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-xs text-[#EEF2F7] focus:border-amber-500 focus:outline-none"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs text-[#8A96A8] mb-1">Location marker</span>
              <input
                type="text"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder={activeCorridorNote}
                className="w-full rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-xs text-[#EEF2F7] placeholder:text-[#627084] focus:border-amber-500 focus:outline-none"
              />
            </label>
          </div>

          <label className="block">
            <span className="block text-xs text-[#8A96A8] mb-1">Alert message</span>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Describe safety check-in, mechanical stop, or escalation..."
              className="w-full rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-sm text-[#EEF2F7] placeholder:text-[#627084] focus:border-amber-500 focus:outline-none resize-none"
            />
          </label>

          {formError && (
            <p className="text-xs text-red-400">{formError}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-[#8A96A8] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={viaMesh}
                onChange={(e) => setViaMesh(e.target.checked)}
                className="accent-amber-500"
              />
              Relay locally over mesh if offline
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-sm bg-amber-500 px-4 py-2 text-xs font-semibold text-[#07090E] hover:bg-amber-400 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              Send Safety Alert
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-[#627084]">
            GuardianOS never reports an offline alert as delivered. Unacknowledged payloads remain queued with full attempt history until a validated terrestrial or emergency satellite path confirms receipt.
          </p>
        </form>

        {/* Filter bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[#1E293B] px-5 py-2.5">
          <div className="flex items-center gap-1 rounded-sm bg-[#101520] p-1">
            {(['all', 'pending', 'delivered'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-sm cursor-pointer transition-colors capitalize whitespace-nowrap shrink-0 ${
                  filter === tab
                    ? 'bg-[#161D2B] text-[#EEF2F7]'
                    : 'text-[#8A96A8] hover:text-[#EEF2F7]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => exportAlertsCsv(alerts)}
              className="inline-flex items-center gap-1.5 text-xs text-[#8A96A8] hover:text-[#EEF2F7] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={onClearDelivered}
              className="inline-flex items-center gap-1.5 text-xs text-[#8A96A8] hover:text-[#EEF2F7] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear delivered
            </button>
          </div>
        </div>

        {/* Queue list */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#1E293B]">
          {filtered.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm text-[#8A96A8]">No alerts match this view.</p>
              <p className="mt-1 text-xs text-[#627084]">
                Use the form above to test queuing under offline or degraded links.
              </p>
            </div>
          ) : (
            filtered.map((alert) => {
              const meta = stateMeta(alert.state);
              const isPending = alert.state !== 'Acknowledged (Delivered)';
              const retryInSec =
                isPending && alert.nextRetryAtMs !== null
                  ? Math.max(0, Math.ceil((alert.nextRetryAtMs - nowMs) / 1000))
                  : null;
              return (
                <article key={alert.id} className="px-5 py-4 space-y-2.5 hover:bg-[#101520]/60 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className={`font-medium ${meta.color}`}>
                          {meta.glyph} {meta.label}
                        </span>
                        <span aria-hidden="true" className="text-[#627084]">·</span>
                        <span className="text-[#EEF2F7] font-medium">
                          {alert.escalated ? `Escalated · ${alert.priority}` : alert.priority}
                        </span>
                        <span aria-hidden="true" className="text-[#627084]">·</span>
                        <span className="font-mono tabular-nums text-[#8A96A8]">{alert.createdAt}</span>
                      </div>
                      <p className="mt-1.5 text-sm text-[#EEF2F7] leading-relaxed">
                        {alert.message}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#8A96A8]">
                        <span>{alert.locationLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {alert.retryCount} attempt{alert.retryCount === 1 ? '' : 's'}
                        </span>
                        {retryInSec !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-amber-400">
                              Retry in {retryInSec}s (backoff {alert.backoffDelaySec}s)
                            </span>
                          </>
                        )}
                        {alert.deliveredVia && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-400">via {alert.deliveredVia}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {isPending && (
                      <button
                        type="button"
                        onClick={() => onRetryAlert(alert.id)}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-[#2C3B52] bg-[#161D2B] px-3 py-1.5 text-xs font-medium text-[#EEF2F7] hover:border-amber-500 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Retry
                      </button>
                    )}
                  </div>

                  {/* Attempt log */}
                  <div className="border-t border-[#1E293B]/80 pt-2 space-y-1">
                    {alert.attempts.slice(0, 3).map((attempt, idx) => (
                      <div
                        key={`${alert.id}-att-${idx}`}
                        className="flex items-start gap-2 text-[11px] text-[#627084]"
                      >
                        <span className="font-mono tabular-nums shrink-0 text-[#8A96A8]">
                          {attempt.timestamp}
                        </span>
                        <span className="shrink-0 text-[#8A96A8]">{attempt.transportName} —</span>
                        <span className="min-w-0">{attempt.outcome}</span>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
