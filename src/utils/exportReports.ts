import type {
  AiDiagnosticResult,
  GuardianAlert,
  HandoverMetrics,
  HysteresisConfig,
  NetworkEventLog,
  PolicyWeights,
  TelemetrySnapshot,
} from '../types/multiverse';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        void navigator.share({ title: filename, files: [file] }).catch(() => {});
        return;
      }
    } catch {
      // fall through to standard anchor download
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateSlug() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

export function exportFullDiagnosticsJson(payload: {
  corridorName: string;
  routeProgressPct: number;
  policyWeights: PolicyWeights;
  hysteresis: HysteresisConfig;
  handoverMetrics: HandoverMetrics;
  snapshots: TelemetrySnapshot[];
  aiReports: AiDiagnosticResult[];
  eventLog: NetworkEventLog[];
  alerts: GuardianAlert[];
}) {
  const content = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      application: 'Multiverse AI',
      ...payload,
    },
    null,
    2
  );
  triggerDownload(`multiverse-diagnostics-${dateSlug()}.json`, content, 'application/json');
}

export function exportEventsCsv(events: NetworkEventLog[]) {
  const headers = ['Timestamp', 'Callback', 'Transport', 'Severity', 'Summary'];
  const rows = events.map((e) =>
    [e.timestamp, e.callback, e.transportName, e.severity, e.summary]
      .map(escapeCsvCell)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  triggerDownload(`multiverse-events-${dateSlug()}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportAlertsCsv(alerts: GuardianAlert[]) {
  const headers = [
    'Alert ID',
    'Created At',
    'Priority',
    'State',
    'Delivered Via',
    'Retry Count',
    'Escalated',
    'Location',
    'Message',
    'Latest Outcome',
  ];
  const rows = alerts.map((a) =>
    [
      a.id,
      a.createdAt,
      a.priority,
      a.state,
      a.deliveredVia ?? '',
      a.retryCount,
      a.escalated ? 'Yes' : 'No',
      a.locationLabel,
      a.message,
      a.attempts[0]?.outcome ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  triggerDownload(`multiverse-guardian-alerts-${dateSlug()}.csv`, csv, 'text/csv;charset=utf-8');
}
