import { Capacitor } from '@capacitor/core';
import type {
  AiDiagnosticResult,
  PolicyWeights,
  TelemetrySnapshot,
} from '../types/multiverse';

const API_BASE_STORAGE_KEY = 'multiverse_ai_api_base_url';

export function isNativeAndroidOrIos(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getAiApiBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore storage errors
  }
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  return envUrl.trim().replace(/\/+$/, '');
}

export function setAiApiBaseUrl(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (cleaned) {
      window.localStorage.setItem(API_BASE_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(API_BASE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function shouldAttemptLiveBackend(): boolean {
  if (!isNativeAndroidOrIos()) {
    return true;
  }
  return Boolean(getAiApiBaseUrl());
}

function nowTime(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function clampWeight(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function buildOfflineDiagnosis(
  snapshot: TelemetrySnapshot,
  currentWeights: PolicyWeights
): AiDiagnosticResult {
  const validated = snapshot.transports
    .filter((t) => t.state === 'VALIDATED')
    .sort((a, b) => b.score - a.score);
  const bestTransport = validated[0] ?? [...snapshot.transports].sort((a, b) => b.score - a.score)[0];
  const active = snapshot.transports.find((t) => t.name === snapshot.activeTransportName) ?? bestTransport;

  const hasDisruptions = snapshot.activeDisruptions.length > 0;
  const lowBattery = snapshot.batteryPct <= 25;
  const predRisk = snapshot.predictiveSummary?.riskScorePct ?? 0;

  let severity: AiDiagnosticResult['severity'] = 'Nominal';
  if (
    !snapshot.internetAvailable ||
    snapshot.activeTransportState === 'OFFLINE' ||
    (active && active.signalDbm <= -115) ||
    snapshot.queuedAlertsCount >= 3
  ) {
    severity = 'Critical';
  } else if (
    snapshot.activeTransportState === 'DEGRADED' ||
    hasDisruptions ||
    lowBattery ||
    predRisk >= 55 ||
    snapshot.queuedAlertsCount > 0
  ) {
    severity = 'Caution';
  }

  const disruptionText = hasDisruptions
    ? snapshot.activeDisruptions.join(', ')
    : 'none detected';

  const summary =
    severity === 'Critical'
      ? `[On-Device Analysis] ${snapshot.corridorName} is experiencing a critical connectivity loss on ${snapshot.activeTransportName} (${snapshot.activeTransportState}). Prioritize failover to ${bestTransport?.name ?? 'Satellite / Mesh relay'} and hold non-urgent traffic while GuardianOS queues ${snapshot.queuedAlertsCount} pending alert(s).`
      : severity === 'Caution'
      ? `[On-Device Analysis] ${snapshot.corridorName} is operating under degraded conditions (${disruptionText}) on ${snapshot.activeTransportName} at ${active?.signalDbm ?? -100} dBm. Keep hysteresis margins firm and stage ${bestTransport?.name ?? snapshot.activeTransportName} as primary failover.`
      : `[On-Device Analysis] ${snapshot.corridorName} link continuity is nominal on ${snapshot.activeTransportName} (${active?.signalDbm ?? -78} dBm, ${active?.latencyMs ?? 35} ms RTT). Maintain current switching weights and monitor upcoming corridor segments.`;

  const rootCause = hasDisruptions
    ? `Active corridor disruptions (${disruptionText}) combined with ${snapshot.skyObstruction} sky geometry and ${active?.packetLossPct ?? 0}% packet loss on ${snapshot.activeTransportName}.`
    : !snapshot.internetAvailable
    ? 'All terrestrial IP backhauls are currently unvalidated or offline.'
    : `Nominal RF propagation on ${snapshot.activeTransportName} with ${snapshot.handoverMetrics?.suppressedFlaps ?? 0} flap(s) suppressed by hysteresis.`;

  const predictedGap = snapshot.predictiveSummary
    ? `Upcoming segment ${snapshot.predictiveSummary.targetMile} carries ${snapshot.predictiveSummary.riskScorePct}% fade risk (${snapshot.predictiveSummary.predictedDropDbm} dBm expected drop, ${snapshot.predictiveSummary.confidencePct}% confidence).`
    : `Monitor transitions under ${snapshot.skyObstruction} sky conditions; keep backup eSIM and satellite SMS readiness active.`;

  const recommendedTransport = bestTransport
    ? `${bestTransport.name} (${bestTransport.state}, score ${bestTransport.score})`
    : snapshot.activeTransportName;

  const suggestedPolicyWeights: PolicyWeights = {
    speed: clampWeight(severity === 'Critical' ? 20 : lowBattery ? 25 : currentWeights.speed),
    stability: clampWeight(severity === 'Nominal' ? Math.max(currentWeights.stability, 45) : 70),
    cost: clampWeight(
      (snapshot.esimBudgetSummary?.usagePct ?? 0) >= 80
        ? Math.max(currentWeights.cost, 55)
        : currentWeights.cost
    ),
    battery: clampWeight(lowBattery ? 65 : currentWeights.battery),
  };

  const guardianOsGuidance =
    snapshot.queuedAlertsCount > 0
      ? `${snapshot.queuedAlertsCount} GuardianOS alert(s) waiting for delivery. ${
          snapshot.satelliteSmsReady
            ? 'Satellite emergency SMS path is ready for critical escalations.'
            : 'Clear sky view is obstructed for satellite; rely on Community Mesh relay until terrestrial backhaul validates.'
        }`
      : 'GuardianOS alert queue is clear. Keep automatic mesh-relay fallback enabled for dead-zone check-ins.';

  const hardwareConstraints = [
    'Android ConnectivityManager enforces OS-level network validation before routing sockets.',
    'Single-modem eSIM profile switches incur a brief attach gap (typically 6–15 s).',
    snapshot.skyObstruction !== 'open-sky'
      ? `Current sky obstruction (${snapshot.skyObstruction}) limits direct LEO satellite acquisition.`
      : 'Open-sky geometry supports LEO satellite fallback when terrestrial links drop.',
  ];

  const actionSteps = [
    bestTransport && bestTransport.name !== snapshot.activeTransportName
      ? `Stage handover to ${bestTransport.name} once TTT hysteresis confirms stability.`
      : `Hold active session on ${snapshot.activeTransportName} to avoid unnecessary radio flapping.`,
    lowBattery
      ? `Battery at ${snapshot.batteryPct}%: raise Battery policy weight and limit high-draw radio scans.`
      : `Battery at ${snapshot.batteryPct}%: normal multi-radio monitoring cadence is safe.`,
    snapshot.queuedAlertsCount > 0
      ? 'Verify GuardianOS alert queue flush as soon as a VALIDATED uplink or mesh gateway appears.'
      : 'Keep Drive Mode active on night corridors for low-glare failover visibility.',
  ];

  return {
    id: `rep-offline-${Date.now()}`,
    snapshotId: snapshot.id,
    createdAt: nowTime(),
    corridorName: snapshot.corridorName,
    severity,
    summary,
    rootCause,
    predictedGap,
    recommendedTransport,
    suggestedPolicyWeights,
    guardianOsGuidance,
    hardwareConstraints,
    actionSteps,
  };
}

export function buildOfflineAnswer(
  question: string,
  snapshot: TelemetrySnapshot | null
): string {
  const q = question.toLowerCase();
  const lines: string[] = [];

  if (snapshot) {
    lines.push(
      `On-device analysis for ${snapshot.corridorName} (Active: ${snapshot.activeTransportName} · ${snapshot.activeTransportState}, Battery: ${snapshot.batteryPct}%, Sky: ${snapshot.skyObstruction}):`
    );
  } else {
    lines.push('On-device Network AI (offline mode — capture a snapshot for live telemetry context):');
  }

  if (q.includes('esim') || q.includes('carrier') || q.includes('roam')) {
    const budget = snapshot?.esimBudgetSummary;
    lines.push(
      budget
        ? `• eSIM budget is at ${budget.usagePct}% ($${budget.cycleSpendUsd.toFixed(2)} / $${budget.budgetUsd.toFixed(2)}).`
        : '• Dual-eSIM standby keeps a partner carrier ready, though active profile switches take several seconds to re-register.'
    );
    lines.push(
      '• Raise Cost weight when approaching roaming caps and pre-stage switches ahead of known dead zones.'
    );
  } else if (q.includes('sat') || q.includes('starlink') || q.includes('sky')) {
    lines.push(
      snapshot?.satelliteSmsReady
        ? '• Satellite emergency SMS is currently ready under open-sky conditions.'
        : '• Satellite links require line-of-sight to the sky; dense tree canopy, tunnels, or steel cab roofs block acquisition.'
    );
    lines.push('• Use Satellite Bridge for critical GuardianOS alerts and low-bandwidth check-ins during terrestrial outages.');
  } else if (q.includes('mesh') || q.includes('relay') || q.includes('alert') || q.includes('guardian')) {
    lines.push(
      `• Community Mesh relays queued GuardianOS alerts across nearby fleet units (${snapshot?.queuedAlertsCount ?? 0} currently queued).`
    );
    lines.push('• Alerts flush automatically as soon as any relay node reaches a validated internet uplink.');
  } else if (q.includes('hysteresis') || q.includes('flap') || q.includes('handover')) {
    lines.push(
      `• Hysteresis prevents ping-pong switching (${snapshot?.handoverMetrics?.suppressedFlaps ?? 0} flaps suppressed so far). Increase score margin or min dwell time if links oscillate at cell edges.`
    );
  } else {
    const best = snapshot?.transports
      .filter((t) => t.state === 'VALIDATED')
      .sort((a, b) => b.score - a.score)[0];
    lines.push(
      best
        ? `• Highest-scoring validated transport right now is ${best.name} (${best.signalDbm} dBm, ${best.downMbps} Mbps, score ${best.score}).`
        : '• No terrestrial transport is currently validated; rely on Satellite Bridge (open sky) or Community Mesh relay.'
    );
    lines.push('• To use live Gemini AI with web grounding from the Android app, set a hosted Multiverse AI Backend URL above.');
  }

  return lines.join('\n');
}
