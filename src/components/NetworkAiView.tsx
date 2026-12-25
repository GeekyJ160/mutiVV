import { useEffect, useState } from 'react';
import { AlertTriangle, Camera, Download, ExternalLink, Send, Sliders, Sparkles } from 'lucide-react';
import type {
  AiChatTurn,
  AiDiagnosticResult,
  GuardianAlert,
  HandoverMetrics,
  HysteresisConfig,
  NetworkEventLog,
  PolicyWeights,
  TelemetrySnapshot,
} from '../types/multiverse';
import { exportEventsCsv, exportFullDiagnosticsJson } from '../utils/exportReports';
import { answerOffline, diagnoseOffline } from '../utils/offlineDiagnostics';

interface NetworkAiViewProps {
  corridorName: string;
  routeProgressPct: number;
  hysteresis: HysteresisConfig;
  handoverMetrics: HandoverMetrics;
  eventLog: NetworkEventLog[];
  alerts: GuardianAlert[];
  snapshots: TelemetrySnapshot[];
  aiReports: AiDiagnosticResult[];
  aiChat: AiChatTurn[];
  currentPolicyWeights: PolicyWeights;
  onCaptureSnapshot: () => TelemetrySnapshot;
  onSaveReport: (report: AiDiagnosticResult) => void;
  onApplyPolicy: (weights: PolicyWeights) => void;
  onAppendChat: (turns: AiChatTurn[]) => void;
  onClearChat: () => void;
}

function nowTime() {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function NetworkAiView({
  corridorName,
  routeProgressPct,
  hysteresis,
  handoverMetrics,
  eventLog,
  alerts,
  snapshots,
  aiReports,
  aiChat,
  currentPolicyWeights,
  onCaptureSnapshot,
  onSaveReport,
  onApplyPolicy,
  onAppendChat,
  onClearChat,
}: NetworkAiViewProps) {
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [appliedReportId, setAppliedReportId] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/ai/status')
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setAiConfigured(Boolean(d?.configured)); })
      .catch(() => { if (!cancelled) setAiConfigured(false); });
    return () => { cancelled = true; };
  }, []);

  const latestReport = aiReports[0] ?? null;

  const handleAnalyzeNow = async (existingSnapshot?: TelemetrySnapshot) => {
    setDiagError(null);
    setDiagnosing(true);
    const snap = existingSnapshot ?? onCaptureSnapshot();
    const saveDiagnosis = (d: Omit<AiDiagnosticResult, 'id' | 'snapshotId' | 'createdAt' | 'corridorName'>) => {
      onSaveReport({
        id: `rep-${Date.now()}`,
        snapshotId: snap.id,
        createdAt: nowTime(),
        corridorName: snap.corridorName,
        severity: d.severity,
        summary: d.summary,
        rootCause: d.rootCause,
        predictedGap: d.predictedGap,
        recommendedTransport: d.recommendedTransport,
        suggestedPolicyWeights: d.suggestedPolicyWeights,
        guardianOsGuidance: d.guardianOsGuidance,
        hardwareConstraints: d.hardwareConstraints ?? [],
        actionSteps: d.actionSteps ?? [],
      });
    };
    if (aiConfigured === false) {
      saveDiagnosis(diagnoseOffline(snap, currentPolicyWeights));
      setDiagnosing(false);
      return;
    }
    try {
      const response = await fetch('/api/ai/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshot: snap,
          policyWeights: currentPolicyWeights,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Network AI diagnosis failed.');
      }

      saveDiagnosis(data.diagnosis);
    } catch (err) {
      saveDiagnosis(diagnoseOffline(snap, currentPolicyWeights));
      setDiagError(
        `${err instanceof Error ? err.message : 'Unable to reach Network AI endpoint.'} Showing offline rules-based analysis instead.`,
      );
    } finally {
      setDiagnosing(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking) return;
    const cleanQ = question.trim();
    setQuestion('');
    setAskError(null);
    setAsking(true);

    const userTurn: AiChatTurn = {
      id: `chat-u-${Date.now()}`,
      role: 'user',
      text: cleanQ,
      timestamp: nowTime(),
    };
    onAppendChat([userTurn]);

    if (aiConfigured === false) {
      onAppendChat([{
        id: `chat-a-${Date.now()}`,
        role: 'assistant',
        text: answerOffline(cleanQ, snapshots[0] ?? null),
        timestamp: nowTime(),
        sources: [],
      }]);
      setAsking(false);
      return;
    }
    try {
      const response = await fetch('/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: cleanQ,
          snapshot: snapshots[0] ?? null,
          history: aiChat.slice(-6),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Network AI question failed.');
      }
      onAppendChat([
        {
          id: `chat-a-${Date.now()}`,
          role: 'assistant',
          text: String(data.answer ?? ''),
          timestamp: nowTime(),
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
    } catch (err) {
      onAppendChat([{
        id: `chat-a-${Date.now()}`,
        role: 'assistant',
        text: answerOffline(cleanQ, snapshots[0] ?? null),
        timestamp: nowTime(),
        sources: [],
      }]);
      setAskError(
        `${err instanceof Error ? err.message : 'Unable to reach Network AI endpoint.'} Answered with offline rules instead.`,
      );
    } finally {
      setAsking(false);
    }
  };

  const severityMeta = (sev: AiDiagnosticResult['severity']) => {
    if (sev === 'Critical') return { glyph: '✖', cls: 'text-red-400' };
    if (sev === 'Caution') return { glyph: '▲', cls: 'text-amber-400' };
    return { glyph: '●', cls: 'text-emerald-400' };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-[#1E293B] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs text-[#8A96A8]">
            Network AI · OpenAI when configured · offline rules fallback · simulated data
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#EEF2F7] md:text-3xl">
            Diagnostics &amp; Coverage Gap Analysis
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#8A96A8]">
            Analyze a simulated telemetry snapshot for modeled outages, budget exposure, and switching policy. This is not a live coverage forecast or carrier control.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              exportFullDiagnosticsJson({
                corridorName,
                routeProgressPct,
                policyWeights: currentPolicyWeights,
                hysteresis,
                handoverMetrics,
                snapshots,
                aiReports,
                eventLog,
                alerts,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-xs font-medium text-[#EEF2F7] hover:border-amber-500/60 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => exportEventsCsv(eventLog)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-xs font-medium text-[#EEF2F7] hover:border-amber-500/60 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Events CSV
          </button>
          <button
            type="button"
            onClick={() => onCaptureSnapshot()}
            className="inline-flex items-center gap-2 rounded-sm border border-[#2C3B52] bg-[#101520] px-3.5 py-2 text-xs font-medium text-[#EEF2F7] hover:border-amber-500/60 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Camera className="h-3.5 w-3.5" />
            Capture Snapshot
          </button>
          <button
            type="button"
            disabled={diagnosing}
            onClick={() => handleAnalyzeNow()}
            className="inline-flex items-center gap-2 rounded-sm bg-amber-500 px-4 py-2 text-xs font-semibold text-[#07090E] hover:bg-amber-400 disabled:opacity-60 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {diagnosing ? 'Analyzing...' : 'Analyze with Network AI'}
          </button>
        </div>
      </div>

      {aiConfigured === false && (
        <div role="alert" className="border border-amber-500/60 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <p className="font-medium text-amber-300">OpenAI offline — using local rules</p>
            <p className="mt-0.5 text-amber-200/90">Diagnostics still work with offline rules. Set OPENAI_API_KEY in the server .env file and restart the server to enable OpenAI diagnostics.</p>
          </div>
        </div>
      )}

      {diagError && (
        <div role="alert" className="border border-red-500/60 bg-red-500/10 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
          <div>
            <p className="font-medium text-red-300">OpenAI request failed — offline fallback used</p>
            <p className="mt-0.5 text-red-200/90">{diagError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Active Diagnostic Report + History */}
        <section className="space-y-5 lg:col-span-7">
          {diagnosing ? (
            <div className="border border-[#1E293B] bg-[#101520] p-5 space-y-4 animate-pulse">
              <div className="h-4 w-44 bg-[#1E293B]" />
              <div className="h-14 w-full bg-[#1E293B]" />
              <div className="grid grid-cols-2 gap-4">
                <div className="h-20 bg-[#1E293B]" />
                <div className="h-20 bg-[#1E293B]" />
              </div>
            </div>
          ) : latestReport ? (
            <article className="border border-[#1E293B] bg-[#101520] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E293B] pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span className={`font-semibold ${severityMeta(latestReport.severity).cls}`}>
                      {severityMeta(latestReport.severity).glyph} {latestReport.severity}
                    </span>
                    <span aria-hidden="true" className="text-[#627084]">·</span>
                    <span className="text-[#EEF2F7]">{latestReport.corridorName}</span>
                    <span aria-hidden="true" className="text-[#627084]">·</span>
                    <span className="font-mono tabular-nums text-[#8A96A8]">{latestReport.createdAt}</span>
                  </div>
                  <h2 className="mt-1 font-display text-lg font-semibold text-[#EEF2F7]">
                    {latestReport.recommendedTransport}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onApplyPolicy(latestReport.suggestedPolicyWeights);
                    setAppliedReportId(latestReport.id);
                    window.setTimeout(() => setAppliedReportId(null), 3000);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-amber-500/70 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/25 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  {appliedReportId === latestReport.id ? 'Policy Applied' : 'Apply Suggested Policy'}
                </button>
              </div>

              <p className="text-sm leading-relaxed text-[#EEF2F7]">
                {latestReport.summary}
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-[#1E293B] pt-4 text-xs">
                <div>
                  <p className="text-[#627084]">Root cause</p>
                  <p className="mt-1 text-[#EEF2F7] leading-relaxed">{latestReport.rootCause}</p>
                </div>
                <div>
                  <p className="text-[#627084]">Predicted next gap</p>
                  <p className="mt-1 text-[#EEF2F7] leading-relaxed">{latestReport.predictedGap}</p>
                </div>
              </div>

              {/* Suggested Weights */}
              <div className="border-t border-[#1E293B] pt-4">
                <p className="text-[11px] text-[#627084] mb-2">Suggested Smart Connect weights</p>
                <div className="grid grid-cols-4 gap-3 text-center">
                  {(
                    [
                      ['Speed', latestReport.suggestedPolicyWeights.speed],
                      ['Stability', latestReport.suggestedPolicyWeights.stability],
                      ['Cost', latestReport.suggestedPolicyWeights.cost],
                      ['Battery', latestReport.suggestedPolicyWeights.battery],
                    ] as const
                  ).map(([label, val]) => (
                    <div key={label} className="border border-[#1E293B] bg-[#0B0E17] py-2">
                      <p className="text-[11px] text-[#8A96A8]">{label}</p>
                      <p className="font-mono text-lg font-semibold tabular-nums text-amber-400">
                        {val}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* GuardianOS guidance */}
              <div className="border-t border-[#1E293B] pt-4 space-y-1">
                <p className="text-[11px] text-[#627084]">GuardianOS alert retry guidance</p>
                <p className="text-xs leading-relaxed text-[#EEF2F7]">{latestReport.guardianOsGuidance}</p>
              </div>

              {/* Action steps & constraints */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-[#1E293B] pt-4 text-xs">
                <div>
                  <p className="text-[#627084] mb-1.5">Recommended actions</p>
                  <ul className="space-y-1.5 text-[#EEF2F7] leading-relaxed">
                    {latestReport.actionSteps.map((s, idx) => (
                      <li key={idx}>• {s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-[#627084] mb-1.5">Hardware &amp; carrier realities</p>
                  <ul className="space-y-1.5 text-[#8A96A8] leading-relaxed">
                    {latestReport.hardwareConstraints.map((c, idx) => (
                      <li key={idx}>• {c}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </article>
          ) : (
            <div className="border border-[#1E293B] bg-[#101520] px-6 py-12 text-center space-y-3">
              <h2 className="font-display text-base font-semibold text-[#EEF2F7]">
                No diagnostic report yet
              </h2>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-[#8A96A8]">
                Click Analyze to capture the simulated corridor state and fictional GuardianOS queue for OpenAI or local rule-based analysis.
              </p>
            </div>
          )}

          {/* Previous reports & snapshots */}
          <div className="border border-[#1E293B] bg-[#0B0E17]">
            <div className="border-b border-[#1E293B] px-4 py-2.5 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#EEF2F7]">
                Captured Telemetry Snapshots
              </h3>
              <span className="font-mono text-[11px] text-[#627084] tabular-nums">
                {snapshots.length} saved locally
              </span>
            </div>
            {snapshots.length === 0 ? (
              <p className="px-4 py-6 text-xs text-[#627084]">
                Snapshots appear here whenever you capture or analyze a corridor state.
              </p>
            ) : (
              <div className="divide-y divide-[#1E293B] max-h-56 overflow-y-auto">
                {snapshots.map((snap) => (
                  <div key={snap.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#EEF2F7]">
                        {snap.corridorName} · {snap.activeTransportName}
                      </p>
                      <p className="font-mono text-[11px] text-[#8A96A8] tabular-nums">
                        {new Date(snap.capturedAt).toLocaleTimeString()} · Battery {snap.batteryPct}% · {snap.queuedAlertsCount} pending alert{snap.queuedAlertsCount === 1 ? '' : 's'}
                        {snap.predictiveSummary
                          ? ` · Risk ${snap.predictiveSummary.riskScorePct}%`
                          : ''}
                        {snap.esimBudgetSummary
                          ? ` · Spend $${snap.esimBudgetSummary.cycleSpendUsd.toFixed(2)}`
                          : ''}
                        {snap.fleetSummary
                          ? ` · Fleet ${snap.fleetSummary.totalUnits - snap.fleetSummary.offlineUnits}/${snap.fleetSummary.totalUnits} up`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={diagnosing}
                      onClick={() => handleAnalyzeNow(snap)}
                      className="rounded-sm border border-[#2C3B52] bg-[#161D2B] px-3 py-1.5 text-[11px] font-medium text-[#EEF2F7] hover:border-amber-500 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      Re-analyze
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Follow-up Diagnostic Thread */}
        <section className="flex flex-col border border-[#1E293B] bg-[#0B0E17] lg:col-span-5 min-h-[460px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] px-4 py-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
                Field Diagnostics Thread
              </h2>
              <p className="text-[11px] text-[#8A96A8]">
                Simulated telemetry only · No live web access
              </p>
            </div>
            <div className="flex items-center gap-3">
              {aiChat.length > 0 && (
                <button
                  type="button"
                  onClick={onClearChat}
                  className="text-[11px] text-[#8A96A8] hover:text-[#EEF2F7] cursor-pointer whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {aiChat.length === 0 ? (
              <div className="space-y-3 text-xs text-[#8A96A8]">
                <p>Ask about simulated switching, carrier requirements, MVNO planning, or continuity. Answers use simulated telemetry only — no live data lookup.</p>
                <div className="space-y-2">
                  {[
                    'What are the real limits of direct-to-cell satellite fallback in a steel cab?',
                    'How should hysteresis margins be tuned for a mountain corridor?',
                    'Open5GS vs Magma private LTE core tradeoffs for fleet yards',
                    'How should GuardianOS retry an emergency alert without false delivery?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setQuestion(prompt)}
                      className="block w-full text-left border border-[#1E293B] bg-[#101520] px-3 py-2 text-xs text-[#EEF2F7] hover:border-amber-500/60 cursor-pointer transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              aiChat.map((turn) => (
                <div
                  key={turn.id}
                  className={
                    turn.role === 'user'
                      ? 'ml-6 border border-[#2C3B52] bg-[#161D2B] px-3.5 py-2.5'
                      : 'mr-4 border-b border-[#1E293B] pb-3'
                  }
                >
                  <div className="flex items-center justify-between text-[11px] text-[#627084] mb-1">
                    <span>{turn.role === 'user' ? 'Operator' : 'Network AI'}</span>
                    <span className="font-mono tabular-nums">{turn.timestamp}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#EEF2F7] whitespace-pre-wrap">
                    {turn.text}
                  </p>
                  {turn.sources && turn.sources.length > 0 && (
                    <div className="mt-2.5 border-t border-[#1E293B]/80 pt-2 space-y-1">
                      <p className="text-[10px] text-[#627084]">Web sources</p>
                      <div className="flex flex-col gap-1">
                        {turn.sources.map((src) => (
                          <a
                            key={src.url}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[11px] text-cyan-400 hover:text-cyan-300 underline underline-offset-2 truncate"
                          >
                            <ExternalLink className="h-3 w-3 shrink-0" />
                            <span className="truncate">{src.title || src.url}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
            {asking && (
              <div className="text-xs text-[#8A96A8] animate-pulse">
                Generating grounded diagnostic response...
              </div>
            )}
            {askError && (
              <div className="border border-red-500/60 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {askError}
              </div>
            )}
          </div>

          <form onSubmit={handleAsk} className="border-t border-[#1E293B] p-3 flex items-center gap-2 bg-[#101520]">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about outage recovery, eSIM, satellite..."
              className="flex-1 min-w-0 rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-xs text-[#EEF2F7] placeholder:text-[#627084] focus:border-amber-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#07090E] hover:bg-amber-400 disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              Ask
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
