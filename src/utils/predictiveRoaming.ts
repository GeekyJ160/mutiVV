import { CORRIDOR_SCENARIOS, ESIM_PROFILES } from '../data/presets';
import type {
  CorridorScenario,
  CorridorTransitionRecord,
  PredictiveForecast,
  PredictiveRoamingConfig,
  PreAuthSession,
  SignalSample,
  TransportId,
  TransportLink,
} from '../types/multiverse';

export const DEFAULT_PREDICTIVE_CONFIG: PredictiveRoamingConfig = {
  enabled: true,
  riskThresholdPct: 45,
  minConfidencePct: 45,
  preAuthTtlSec: 45,
  lookaheadHops: 2,
};

export const DEFAULT_PREDICTIVE_METRICS = {
  totalPreAuths: 0,
  warmHandoversUsed: 0,
  estimatedMsSaved: 0,
  falseAlarms: 0,
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function coldGapForTransport(id: TransportId | null): number {
  if (!id) return 0;
  if (id === 'satellite-leo') return 1650;
  if (id === 'helium-wifi' || id === 'yard-core') return 260;
  return 440;
}

export function warmGapForTransport(id: TransportId | null): number {
  const cold = coldGapForTransport(id);
  if (cold === 0) return 0;
  if (id === 'satellite-leo') return 720;
  if (id === 'helium-wifi' || id === 'yard-core') return 120;
  return 165;
}

export function transportToEsimId(transportId: TransportId | null): string | null {
  if (!transportId) return null;
  const profile = ESIM_PROFILES.find((p) => p.linkedTransportId === transportId);
  return profile?.id ?? null;
}

export function esimIdToTransportId(esimId: string | null): TransportId | null {
  if (!esimId) return null;
  const profile = ESIM_PROFILES.find((p) => p.id === esimId);
  return profile?.linkedTransportId ?? null;
}

export function seedInitialTransitionHistory(): CorridorTransitionRecord[] {
  const now = Date.now();
  const ts = new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return [
    {
      id: 'tr-mp-1',
      corridorId: 'mountain-pass',
      fromMile: 'MM 162',
      toMile: 'MM 166',
      timestamp: ts,
      totalTraversals: 14,
      degradationEvents: 9,
      avgSignalDropDbm: 14,
      bestCarrierEsimId: 'partner-backup',
      bestTransportId: 'partner-lte',
      avgRecoveryGapMs: 420,
      lastSeenMs: now - 1000 * 60 * 18,
    },
    {
      id: 'tr-mp-2',
      corridorId: 'mountain-pass',
      fromMile: 'MM 166',
      toMile: 'MM 171',
      timestamp: ts,
      totalTraversals: 12,
      degradationEvents: 9,
      avgSignalDropDbm: 16,
      bestCarrierEsimId: 'partner-backup',
      bestTransportId: 'partner-lte',
      avgRecoveryGapMs: 410,
      lastSeenMs: now - 1000 * 60 * 14,
    },
    {
      id: 'tr-mp-3',
      corridorId: 'mountain-pass',
      fromMile: 'MM 171',
      toMile: 'MM 175',
      timestamp: ts,
      totalTraversals: 15,
      degradationEvents: 14,
      avgSignalDropDbm: 26,
      bestCarrierEsimId: 'partner-backup',
      bestTransportId: 'partner-lte',
      avgRecoveryGapMs: 440,
      lastSeenMs: now - 1000 * 60 * 11,
    },
    {
      id: 'tr-mp-4',
      corridorId: 'mountain-pass',
      fromMile: 'MM 175',
      toMile: 'MM 179',
      timestamp: ts,
      totalTraversals: 11,
      degradationEvents: 8,
      avgSignalDropDbm: 18,
      bestCarrierEsimId: 'partner-backup',
      bestTransportId: 'partner-lte',
      avgRecoveryGapMs: 430,
      lastSeenMs: now - 1000 * 60 * 9,
    },
    {
      id: 'tr-mp-5',
      corridorId: 'mountain-pass',
      fromMile: 'MM 179',
      toMile: 'MM 183',
      timestamp: ts,
      totalTraversals: 13,
      degradationEvents: 12,
      avgSignalDropDbm: 24,
      bestCarrierEsimId: 'partner-backup',
      bestTransportId: 'partner-lte',
      avgRecoveryGapMs: 435,
      lastSeenMs: now - 1000 * 60 * 7,
    },
    {
      id: 'tr-mp-6',
      corridorId: 'mountain-pass',
      fromMile: 'MM 183',
      toMile: 'MM 188',
      timestamp: ts,
      totalTraversals: 10,
      degradationEvents: 1,
      avgSignalDropDbm: 3,
      bestCarrierEsimId: 'private-yard-core',
      bestTransportId: 'yard-core',
      avgRecoveryGapMs: 250,
      lastSeenMs: now - 1000 * 60 * 5,
    },
    {
      id: 'tr-uc-1',
      corridorId: 'urban-canyon',
      fromMile: 'BLK 01',
      toMile: 'BLK 04',
      timestamp: ts,
      totalTraversals: 9,
      degradationEvents: 6,
      avgSignalDropDbm: 13,
      bestCarrierEsimId: 'partner-backup',
      bestTransportId: 'partner-lte',
      avgRecoveryGapMs: 415,
      lastSeenMs: now - 1000 * 60 * 24,
    },
    {
      id: 'tr-uc-2',
      corridorId: 'urban-canyon',
      fromMile: 'BLK 04',
      toMile: 'BLK 07',
      timestamp: ts,
      totalTraversals: 10,
      degradationEvents: 9,
      avgSignalDropDbm: 27,
      bestCarrierEsimId: 'helium-offload',
      bestTransportId: 'helium-wifi',
      avgRecoveryGapMs: 260,
      lastSeenMs: now - 1000 * 60 * 20,
    },
    {
      id: 'tr-uc-3',
      corridorId: 'urban-canyon',
      fromMile: 'BLK 11',
      toMile: 'BLK 14',
      timestamp: ts,
      totalTraversals: 8,
      degradationEvents: 7,
      avgSignalDropDbm: 22,
      bestCarrierEsimId: 'partner-backup',
      bestTransportId: 'partner-lte',
      avgRecoveryGapMs: 430,
      lastSeenMs: now - 1000 * 60 * 16,
    },
    {
      id: 'tr-rp-1',
      corridorId: 'rural-patrol',
      fromMile: 'KM 09',
      toMile: 'KM 16',
      timestamp: ts,
      totalTraversals: 11,
      degradationEvents: 10,
      avgSignalDropDbm: 25,
      bestCarrierEsimId: 'partner-backup',
      bestTransportId: 'partner-lte',
      avgRecoveryGapMs: 440,
      lastSeenMs: now - 1000 * 60 * 30,
    },
    {
      id: 'tr-rp-2',
      corridorId: 'rural-patrol',
      fromMile: 'KM 24',
      toMile: 'KM 31',
      timestamp: ts,
      totalTraversals: 7,
      degradationEvents: 1,
      avgSignalDropDbm: 4,
      bestCarrierEsimId: 'private-yard-core',
      bestTransportId: 'yard-core',
      avgRecoveryGapMs: 245,
      lastSeenMs: now - 1000 * 60 * 28,
    },
    {
      id: 'tr-wy-1',
      corridorId: 'warehouse-yard',
      fromMile: 'GATE A',
      toMile: 'BAY 12',
      timestamp: ts,
      totalTraversals: 12,
      degradationEvents: 7,
      avgSignalDropDbm: 11,
      bestCarrierEsimId: 'helium-offload',
      bestTransportId: 'helium-wifi',
      avgRecoveryGapMs: 240,
      lastSeenMs: now - 1000 * 60 * 40,
    },
    {
      id: 'tr-wy-2',
      corridorId: 'warehouse-yard',
      fromMile: 'BAY 24',
      toMile: 'GATE D',
      timestamp: ts,
      totalTraversals: 10,
      degradationEvents: 2,
      avgSignalDropDbm: 5,
      bestCarrierEsimId: 'mvno-primary',
      bestTransportId: 'primary-5g',
      avgRecoveryGapMs: 420,
      lastSeenMs: now - 1000 * 60 * 35,
    },
  ];
}

export function recordTransitionObservation(
  existing: CorridorTransitionRecord[],
  params: {
    corridorId: string;
    fromMile: string;
    toMile: string;
    signalDropDbm: number;
    wasDegraded: boolean;
    bestTransportId: TransportId | null;
    recoveryGapMs: number;
    timestamp: string;
  }
): CorridorTransitionRecord[] {
  const {
    corridorId,
    fromMile,
    toMile,
    signalDropDbm,
    wasDegraded,
    bestTransportId,
    recoveryGapMs,
    timestamp,
  } = params;

  if (fromMile === toMile) return existing;

  const bestCarrierEsimId = transportToEsimId(bestTransportId);
  const now = Date.now();
  const idx = existing.findIndex(
    (r) => r.corridorId === corridorId && r.fromMile === fromMile && r.toMile === toMile
  );

  if (idx >= 0) {
    const prev = existing[idx];
    const nextTotal = prev.totalTraversals + 1;
    const nextDeg = prev.degradationEvents + (wasDegraded ? 1 : 0);
    // Exponential moving average leaning slightly toward recent field passes
    const avgDrop = Math.round(prev.avgSignalDropDbm * 0.72 + Math.max(0, signalDropDbm) * 0.28);
    const avgGap =
      recoveryGapMs > 0
        ? Math.round(prev.avgRecoveryGapMs * 0.7 + recoveryGapMs * 0.3)
        : prev.avgRecoveryGapMs;

    const updated: CorridorTransitionRecord = {
      ...prev,
      timestamp,
      totalTraversals: nextTotal,
      degradationEvents: nextDeg,
      avgSignalDropDbm: avgDrop,
      bestCarrierEsimId: bestCarrierEsimId ?? prev.bestCarrierEsimId,
      bestTransportId: bestTransportId ?? prev.bestTransportId,
      avgRecoveryGapMs: avgGap,
      lastSeenMs: now,
    };

    const next = [...existing];
    next[idx] = updated;
    return next;
  }

  const created: CorridorTransitionRecord = {
    id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    corridorId,
    fromMile,
    toMile,
    timestamp,
    totalTraversals: 1,
    degradationEvents: wasDegraded ? 1 : 0,
    avgSignalDropDbm: Math.max(0, Math.round(signalDropDbm)),
    bestCarrierEsimId,
    bestTransportId,
    avgRecoveryGapMs: recoveryGapMs > 0 ? Math.round(recoveryGapMs) : coldGapForTransport(bestTransportId),
    lastSeenMs: now,
  };

  return [created, ...existing].slice(0, 60);
}

function computeLiveSlopeDbm(history: SignalSample[]): number {
  if (history.length < 3) return 0;
  const windowSamples = history.slice(-5);
  const first = windowSamples[0].signalDbm;
  const last = windowSamples[windowSamples.length - 1].signalDbm;
  return (last - first) / Math.max(1, windowSamples.length - 1);
}

export function evaluatePredictiveForecast(params: {
  corridor: CorridorScenario;
  routeProgressIdx: number;
  activeEsimId: string;
  transports: TransportLink[];
  transitionHistory: CorridorTransitionRecord[];
  signalHistory: SignalSample[];
  config: PredictiveRoamingConfig;
  preAuthSession: PreAuthSession | null;
}): PredictiveForecast {
  const {
    corridor,
    routeProgressIdx,
    activeEsimId,
    transports,
    transitionHistory,
    signalHistory,
    config,
    preAuthSession,
  } = params;

  const wpCount = corridor.waypoints.length;
  const currentWp = corridor.waypoints[Math.max(0, Math.min(wpCount - 1, routeProgressIdx))];
  const liveSlope = computeLiveSlopeDbm(signalHistory);

  // Score candidate lookahead waypoints within 1..lookaheadHops
  let bestCandidate: PredictiveForecast | null = null;

  for (let hop = 1; hop <= Math.max(1, config.lookaheadHops); hop++) {
    const prevIdx = (routeProgressIdx + hop - 1) % wpCount;
    const targetIdx = (routeProgressIdx + hop) % wpCount;
    const fromWp = corridor.waypoints[prevIdx];
    const targetWp = corridor.waypoints[targetIdx];

    const directRecord = transitionHistory.find(
      (r) =>
        r.corridorId === corridor.id &&
        r.fromMile === fromWp.mileLabel &&
        r.toMile === targetWp.mileLabel
    );

    // Secondary lookup: any transition ending at this target mile
    const inboundRecords = transitionHistory.filter(
      (r) => r.corridorId === corridor.id && r.toMile === targetWp.mileLabel
    );
    const totalInboundTraversals = inboundRecords.reduce((acc, r) => acc + r.totalTraversals, 0);
    const totalInboundDegradations = inboundRecords.reduce((acc, r) => acc + r.degradationEvents, 0);

    const record = directRecord ?? inboundRecords[0] ?? null;

    // Prior from target waypoint terrain class (Bayesian smoothing so cold-start works gracefully)
    const terrainPrior =
      targetWp.coverageQuality === 'deadzone'
        ? 0.85
        : targetWp.coverageQuality === 'degraded'
        ? 0.58
        : 0.12;

    const alpha = 3.0;
    const observedRate =
      directRecord && directRecord.totalTraversals > 0
        ? (directRecord.degradationEvents + alpha * terrainPrior) /
          (directRecord.totalTraversals + alpha)
        : totalInboundTraversals > 0
        ? (totalInboundDegradations + alpha * terrainPrior) / (totalInboundTraversals + alpha)
        : terrainPrior * 0.7;

    // Live RF downward trend boosts immediate risk
    const slopePenalty = liveSlope < -1.5 ? clamp(Math.abs(liveSlope) * 4.5, 0, 22) : 0;
    const hopWeight = hop === 1 ? 1 : hop === 2 ? 0.9 : 0.78;
    const riskScorePct = Math.round(
      clamp((observedRate * 92 + slopePenalty) * hopWeight, 0, 100)
    );

    const travCount = directRecord?.totalTraversals ?? totalInboundTraversals;
    const degCount = directRecord?.degradationEvents ?? totalInboundDegradations;
    const confidencePct =
      travCount > 0
        ? Math.round(
            clamp(
              (1 - Math.exp(-travCount / 5.5)) * 88 + (directRecord ? 10 : 0),
              12,
              98
            )
          )
        : 18;

    const predictedDropDbm = record
      ? record.avgSignalDropDbm
      : targetWp.coverageQuality === 'deadzone'
      ? 24
      : targetWp.coverageQuality === 'degraded'
      ? 14
      : 3;

    // Pick best partner eSIM profile to pre-authenticate
    let recommendedEsimId: string | null = record?.bestCarrierEsimId ?? null;
    if (!recommendedEsimId) {
      if (targetWp.disruptions.includes('yard-wifi-range')) {
        recommendedEsimId = 'private-yard-core';
      } else if (
        targetWp.disruptions.includes('carrier-outage') ||
        targetWp.disruptions.includes('rural-deadzone') ||
        targetWp.disruptions.includes('dense-canopy')
      ) {
        recommendedEsimId = 'partner-backup';
      } else {
        recommendedEsimId = 'mvno-primary';
      }
    }

    // If the historically best profile is currently OFFLINE in live radio check, pick best alternate eSIM
    const recTransportId = esimIdToTransportId(recommendedEsimId);
    const recLink = transports.find((t) => t.id === recTransportId);
    if (!recLink || recLink.validationState === 'OFFLINE' || recLink.id === 'satellite-leo' || recLink.id === 'local-mesh') {
      const altProfile = ESIM_PROFILES.find((p) => {
        const t = transports.find((x) => x.id === p.linkedTransportId);
        return p.id !== activeEsimId && t && t.validationState !== 'OFFLINE';
      });
      recommendedEsimId = altProfile?.id ?? null;
    }

    const finalTransportId = esimIdToTransportId(recommendedEsimId);
    const recProfile = ESIM_PROFILES.find((p) => p.id === recommendedEsimId) ?? null;

    const normalGapMs = record?.avgRecoveryGapMs ?? coldGapForTransport(finalTransportId);
    const warmGapMs = warmGapForTransport(finalTransportId);
    const savedMs = Math.max(0, normalGapMs - warmGapMs);

    const activeMatches = recommendedEsimId === activeEsimId;
    const isPreAuthReady =
      preAuthSession !== null &&
      preAuthSession.esimId === recommendedEsimId &&
      preAuthSession.state === 'PRE_AUTH_READY';

    let action: PredictiveForecast['action'] = 'standby';
    let rationale = `${currentWp.mileLabel} → ${targetWp.mileLabel} shows low RF risk (${riskScorePct}%). Keeping standby eSIM dormant to conserve modem power.`;

    if (travCount === 0) {
      action = 'no-history';
      rationale = `No recorded transitions for ${fromWp.mileLabel} → ${targetWp.mileLabel}. Using terrain prior (${targetWp.coverageQuality}) until field samples accumulate.`;
    } else if (!recommendedEsimId) {
      action = 'standby';
      rationale = 'No available alternate simulated profile; do not warm attach.';
    } else if (riskScorePct >= config.riskThresholdPct && confidencePct >= config.minConfidencePct) {
      if (activeMatches) {
        action = 'active-matches';
        rationale = `Active profile (${recProfile?.name ?? 'Current eSIM'}) already matches the best historical carrier for ${targetWp.mileLabel}.`;
      } else if (isPreAuthReady) {
        action = 'pre-auth-ready';
        rationale = `${recProfile?.name ?? 'Partner eSIM'} context is pre-authenticated ahead of ${targetWp.mileLabel} (cuts attach gap ~${normalGapMs} ms → ${warmGapMs} ms).`;
      } else {
        action = 'pre-auth-trigger';
        rationale = `${degCount}/${travCount} past passes degraded entering ${targetWp.mileLabel} (avg -${predictedDropDbm} dBm). Pre-authenticate ${recProfile?.name ?? 'partner eSIM'} now.`;
      }
    } else if (riskScorePct >= config.riskThresholdPct && confidencePct < config.minConfidencePct) {
      action = 'standby';
      rationale = `Risk elevated (${riskScorePct}%) for ${targetWp.mileLabel}, but history confidence (${confidencePct}%) is below your ${config.minConfidencePct}% gate.`;
    }

    const candidate: PredictiveForecast = {
      targetWaypointIdx: targetIdx,
      targetMile: targetWp.mileLabel,
      targetLandmark: targetWp.landmark,
      hopsAhead: hop,
      riskScorePct,
      confidencePct,
      predictedDropDbm,
      recommendedEsimId,
      recommendedTransportId: finalTransportId,
      recommendedProfileName: recProfile?.name ?? null,
      evidenceTraversals: travCount,
      evidenceDegradations: degCount,
      normalGapMs,
      warmGapMs,
      savedMs,
      action,
      rationale,
    };

    if (!bestCandidate || candidate.riskScorePct > bestCandidate.riskScorePct) {
      bestCandidate = candidate;
    }
  }

  return bestCandidate!;
}

export function getCorridorName(corridorId: string): string {
  return CORRIDOR_SCENARIOS.find((c) => c.id === corridorId)?.name ?? corridorId;
}
