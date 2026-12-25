import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CORRIDOR_SCENARIOS,
  createInitialState,
  DEFAULT_ESIM_USAGE_GB,
  DEFAULT_HANDOVER_METRICS,
  DEFAULT_HYSTERESIS,
  DEFAULT_ROAMING_BUDGET_USD,
  ESIM_PROFILES,
  ESIM_RATE_PER_GB_USD,
  INITIAL_FLEET_UNITS,
} from '../data/presets';
import type {
  AiChatTurn,
  AiDiagnosticResult,
  AlertPriority,
  DisruptionId,
  GuardianAlert,
  HysteresisConfig,
  HysteresisLiveStatus,
  MeshDispatch,
  NetworkEventLog,
  PersistedMultiverseState,
  PolicyGuardrails,
  PolicyWeights,
  PreAuthSession,
  PredictiveRoamingConfig,
  SignalSample,
  SkyObstruction,
  TelemetrySnapshot,
  TransportId,
} from '../types/multiverse';
import {
  coldGapForTransport,
  DEFAULT_PREDICTIVE_CONFIG,
  DEFAULT_PREDICTIVE_METRICS,
  evaluatePredictiveForecast,
  recordTransitionObservation,
  seedInitialTransitionHistory,
  warmGapForTransport,
} from '../utils/predictiveRoaming';
import { computeTransports, findMeshRoute } from '../utils/simulation';

const STORAGE_KEY = 'multiverse_ai_console_v1';

function timeStampNow() {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function nextBackoffSec(current: number) {
  return Math.min(60, Math.max(5, current * 2));
}

function estimateGapMs(fromId: TransportId | null, toId: TransportId | null) {
  if (!toId) return 0;
  if (!fromId) return 420;
  if (toId === 'satellite-leo' || fromId === 'satellite-leo') return 1650;
  if (toId === 'helium-wifi' || toId === 'yard-core') return 260;
  return 440;
}

function loadState(): PersistedMultiverseState {
  const fallback = createInitialState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedMultiverseState>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const migratedAlerts: GuardianAlert[] = Array.isArray(parsed.alerts)
      ? parsed.alerts.map((a) => ({
          ...a,
          backoffDelaySec: typeof a.backoffDelaySec === 'number' ? a.backoffDelaySec : 5,
          nextRetryAtMs: typeof a.nextRetryAtMs === 'number' ? a.nextRetryAtMs : null,
        }))
      : fallback.alerts;

    return {
      ...fallback,
      ...parsed,
      version: 2,
      routeProgressIdx:
        typeof parsed.routeProgressIdx === 'number' ? parsed.routeProgressIdx : fallback.routeProgressIdx,
      routePlaybackActive: Boolean(parsed.routePlaybackActive),
      hysteresis: { ...DEFAULT_HYSTERESIS, ...(parsed.hysteresis ?? {}) },
      handoverMetrics: { ...DEFAULT_HANDOVER_METRICS, ...(parsed.handoverMetrics ?? {}) },
      watchdogIntervalSec:
        typeof parsed.watchdogIntervalSec === 'number' ? parsed.watchdogIntervalSec : 0,
      lastCheckInAtMs:
        typeof parsed.lastCheckInAtMs === 'number' ? parsed.lastCheckInAtMs : Date.now(),
      alerts: migratedAlerts,
      transitionHistory:
        Array.isArray(parsed.transitionHistory) && parsed.transitionHistory.length > 0
          ? parsed.transitionHistory
          : seedInitialTransitionHistory(),
      predictiveConfig: {
        ...DEFAULT_PREDICTIVE_CONFIG,
        ...(parsed.predictiveConfig ?? {}),
      },
      predictiveMetrics: {
        ...DEFAULT_PREDICTIVE_METRICS,
        ...(parsed.predictiveMetrics ?? {}),
      },
      esimUsageGb: {
        ...DEFAULT_ESIM_USAGE_GB,
        ...(parsed.esimUsageGb ?? {}),
      },
      roamingBudgetUsd:
        typeof parsed.roamingBudgetUsd === 'number'
          ? parsed.roamingBudgetUsd
          : DEFAULT_ROAMING_BUDGET_USD,
      fleetUnits:
        Array.isArray(parsed.fleetUnits) && parsed.fleetUnits.length > 0
          ? parsed.fleetUnits
          : INITIAL_FLEET_UNITS.map((u) => ({ ...u })),
      meshMotionActive: Boolean(parsed.meshMotionActive),
      meshNodes: Array.isArray(parsed.meshNodes)
        ? parsed.meshNodes.map((n, idx) => {
            const fallbackNode = fallback.meshNodes[idx];
            return {
              ...n,
              carriedAlertIds: Array.isArray(n.carriedAlertIds) ? n.carriedAlertIds : [],
              vx: typeof n.vx === 'number' ? n.vx : (fallbackNode?.vx ?? 0),
              vy: typeof n.vy === 'number' ? n.vy : (fallbackNode?.vy ?? 0),
            };
          })
        : fallback.meshNodes,
    };
  } catch {
    return fallback;
  }
}

export function useMultiverseStore() {
  const [state, setState] = useState<PersistedMultiverseState>(loadState);
  const [tick, setTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [simPaused, setSimPaused] = useState(false);
  const [switchingToEsimId, setSwitchingToEsimId] = useState<string | null>(null);
  const [switchRemainingSec, setSwitchRemainingSec] = useState(0);
  const [history, setHistory] = useState<SignalSample[]>([]);
  const [committedTransportId, setCommittedTransportId] = useState<TransportId | null>(null);
  const [tttCount, setTttCount] = useState(0);
  const [preAuthSession, setPreAuthSession] = useState<PreAuthSession | null>(null);

  const lastSuppressedLogRef = useRef<string>('');
  const prevInternetRef = useRef<boolean | null>(null);
  const tttChallengerRef = useRef<{ id: TransportId | null; count: number; lastTick: number }>({
    id: null,
    count: 0,
    lastTick: -1,
  });
  const switchTimestampsRef = useRef<number[]>([]);
  const lastAutoPreAuthKeyRef = useRef<string>('');
  const lastSignalDbmRef = useRef<number>(-82);
  const preAuthSessionRef = useRef<PreAuthSession | null>(null);
  preAuthSessionRef.current = preAuthSession;
  const budgetWarnedRef = useRef<Set<string>>(new Set());

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors safely
    }
  }, [state]);

  // 1s wall-clock timer for backoff countdowns, dwell timers, and missed-checkin watchdog
  useEffect(() => {
    const clock = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(clock);
  }, []);

  // Tick timer for simulated telemetry
  useEffect(() => {
    if (simPaused) return;
    const timer = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [simPaused]);

  const activeCorridor = useMemo(
    () =>
      CORRIDOR_SCENARIOS.find((c) => c.id === state.corridorId) ?? CORRIDOR_SCENARIOS[0],
    [state.corridorId]
  );

  const activeWaypoint = useMemo(() => {
    const idx = Math.max(
      0,
      Math.min(activeCorridor.waypoints.length - 1, state.routeProgressIdx)
    );
    return activeCorridor.waypoints[idx];
  }, [activeCorridor, state.routeProgressIdx]);

  // Apply waypoint environment helper + record corridor transition for predictive learning
  const jumpToWaypoint = useCallback(
    (index: number) => {
      const clampedIdx = Math.max(
        0,
        Math.min(activeCorridor.waypoints.length - 1, index)
      );
      const wp = activeCorridor.waypoints[clampedIdx];
      if (!wp) return;

      setState((prev) => {
        const prevWp = activeCorridor.waypoints[prev.routeProgressIdx];
        const ts = timeStampNow();
        const estimatedDrop =
          wp.coverageQuality === 'deadzone'
            ? 24
            : wp.coverageQuality === 'degraded'
            ? 14
            : 3;
        const bestTransportId: TransportId = wp.disruptions.includes('yard-wifi-range')
          ? 'yard-core'
          : wp.disruptions.includes('carrier-outage') ||
            wp.disruptions.includes('rural-deadzone') ||
            wp.disruptions.includes('dense-canopy')
          ? 'partner-lte'
          : 'primary-5g';
        const nextHistory =
          prevWp && prevWp.mileLabel !== wp.mileLabel
            ? recordTransitionObservation(prev.transitionHistory, {
                corridorId: activeCorridor.id,
                fromMile: prevWp.mileLabel,
                toMile: wp.mileLabel,
                signalDropDbm: estimatedDrop,
                wasDegraded: wp.coverageQuality !== 'good',
                bestTransportId,
                recoveryGapMs: coldGapForTransport(bestTransportId),
                timestamp: ts,
              })
            : prev.transitionHistory;

        return {
          ...prev,
          routeProgressIdx: clampedIdx,
          activeDisruptions: [...wp.disruptions],
          skyObstruction: wp.skyObstruction,
          batteryPct: Math.max(12, Math.min(100, prev.batteryPct - (wp.coverageQuality === 'deadzone' ? 1 : 0))),
          transitionHistory: nextHistory,
          eventLog: [
            {
              id: `evt-wp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              timestamp: ts,
              callback: 'routeSegment' as const,
              transportName: `${wp.mileLabel} · ${wp.landmark}`,
              summary: wp.note,
              severity:
                wp.coverageQuality === 'deadzone'
                  ? ('error' as const)
                  : wp.coverageQuality === 'degraded'
                  ? ('warn' as const)
                  : ('ok' as const),
            },
            ...prev.eventLog,
          ].slice(0, 60),
        };
      });
    },
    [activeCorridor]
  );

  // Route dead-zone playback loop (also learns corridor transitions live)
  useEffect(() => {
    if (!state.routePlaybackActive) return;
    const timer = window.setInterval(() => {
      setState((prev) => {
        const corridor =
          CORRIDOR_SCENARIOS.find((c) => c.id === prev.corridorId) ?? CORRIDOR_SCENARIOS[0];
        const prevWp = corridor.waypoints[prev.routeProgressIdx];
        const nextIdx = (prev.routeProgressIdx + 1) % corridor.waypoints.length;
        const wp = corridor.waypoints[nextIdx];
        const ts = timeStampNow();
        const estimatedDrop =
          wp.coverageQuality === 'deadzone'
            ? 24
            : wp.coverageQuality === 'degraded'
            ? 14
            : 3;
        const bestTransportId: TransportId = wp.disruptions.includes('yard-wifi-range')
          ? 'yard-core'
          : wp.disruptions.includes('carrier-outage') ||
            wp.disruptions.includes('rural-deadzone') ||
            wp.disruptions.includes('dense-canopy')
          ? 'partner-lte'
          : 'primary-5g';
        const nextHistory =
          prevWp && prevWp.mileLabel !== wp.mileLabel
            ? recordTransitionObservation(prev.transitionHistory, {
                corridorId: corridor.id,
                fromMile: prevWp.mileLabel,
                toMile: wp.mileLabel,
                signalDropDbm: estimatedDrop,
                wasDegraded: wp.coverageQuality !== 'good',
                bestTransportId,
                recoveryGapMs: coldGapForTransport(bestTransportId),
                timestamp: ts,
              })
            : prev.transitionHistory;

        return {
          ...prev,
          routeProgressIdx: nextIdx,
          activeDisruptions: [...wp.disruptions],
          skyObstruction: wp.skyObstruction,
          batteryPct: Math.max(
            12,
            prev.batteryPct - (wp.coverageQuality === 'deadzone' ? 1 : 0)
          ),
          transitionHistory: nextHistory,
          eventLog: [
            {
              id: `evt-wp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              timestamp: ts,
              callback: 'routeSegment' as const,
              transportName: `${wp.mileLabel} · ${wp.landmark}`,
              summary: wp.note,
              severity:
                wp.coverageQuality === 'deadzone'
                  ? ('error' as const)
                  : wp.coverageQuality === 'degraded'
                  ? ('warn' as const)
                  : ('ok' as const),
            },
            ...prev.eventLog,
          ].slice(0, 60),
        };
      });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [state.routePlaybackActive]);

  // Pre-auth warming progress & TTL countdown loop
  useEffect(() => {
    if (!preAuthSession || preAuthSession.state === 'EXPIRED' || preAuthSession.state === 'COMMITTED') {
      return;
    }
    const timer = window.setInterval(() => {
      const now = Date.now();
      const remaining = Math.ceil((preAuthSession.expiresAtMs - now) / 1000);
      if (preAuthSession.state === 'PRE_AUTH_READY' && remaining <= 0) {
        const expiredName = preAuthSession.profileName;
        setPreAuthSession(null);
        setState((st) => ({
          ...st,
          predictiveMetrics: {
            ...st.predictiveMetrics,
            falseAlarms: st.predictiveMetrics.falseAlarms + 1,
          },
          eventLog: [
            {
              id: `evt-pa-exp-${now}`,
              timestamp: timeStampNow(),
              callback: 'preAuth' as const,
              transportName: expiredName,
              summary: 'Pre-auth context expired unused after TTL window (modem released).',
              severity: 'info' as const,
            },
            ...st.eventLog,
          ].slice(0, 60),
        }));
        return;
      }
      setPreAuthSession((prev) => {
        if (!prev || prev.state === 'EXPIRED' || prev.state === 'COMMITTED') return prev;
        if (prev.state === 'WARMING') {
          const nextPct = Math.min(100, prev.progressPct + 25);
          if (nextPct >= 100) {
            return {
              ...prev,
              state: 'PRE_AUTH_READY',
              progressPct: 100,
              ttlRemainingSec: Math.max(1, Math.ceil((prev.expiresAtMs - now) / 1000)),
            };
          }
          return {
            ...prev,
            progressPct: nextPct,
            ttlRemainingSec: Math.max(1, Math.ceil((prev.expiresAtMs - now) / 1000)),
          };
        }
        return { ...prev, ttlRemainingSec: Math.max(0, remaining) };
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [preAuthSession]);

  // eSIM realistic switch countdown timer
  useEffect(() => {
    if (!switchingToEsimId) return;
    if (switchRemainingSec <= 0) {
      const targetProfile = ESIM_PROFILES.find((p) => p.id === switchingToEsimId);
      setSwitchingToEsimId(null);
      if (targetProfile) {
        const preAuth = preAuthSessionRef.current;
        const usedWarm =
          preAuth !== null &&
          preAuth.esimId === targetProfile.id &&
          preAuth.state === 'PRE_AUTH_READY';
        const effectiveDelaySec = usedWarm
          ? Number((targetProfile.switchDelaySec * 0.4).toFixed(1))
          : targetProfile.switchDelaySec;
        const savedMs = usedWarm
          ? Math.round((targetProfile.switchDelaySec - effectiveDelaySec) * 1000)
          : 0;
        if (usedWarm) {
          setPreAuthSession(null);
        }
        setState((prev) => ({
          ...prev,
          activeEsimId: targetProfile.id,
          handoverMetrics: {
            ...prev.handoverMetrics,
            totalHandovers: prev.handoverMetrics.totalHandovers + 1,
            totalDowntimeMs:
              prev.handoverMetrics.totalDowntimeMs +
              Math.round(effectiveDelaySec * 1000),
            lastGapMs: Math.round(effectiveDelaySec * 1000),
            lastSwitchAtMs: Date.now(),
          },
          predictiveMetrics: usedWarm
            ? {
                ...prev.predictiveMetrics,
                warmHandoversUsed: prev.predictiveMetrics.warmHandoversUsed + 1,
                estimatedMsSaved: prev.predictiveMetrics.estimatedMsSaved + savedMs,
              }
            : prev.predictiveMetrics,
          eventLog: [
            {
              id: `evt-${Date.now()}`,
              timestamp: timeStampNow(),
              callback: 'onCapabilitiesChanged' as const,
              transportName: targetProfile.name,
              summary: usedWarm
                ? `Warm eSIM handover validated (${effectiveDelaySec}s vs ${targetProfile.switchDelaySec}s cold · saved ${savedMs}ms).`
                : `NET_CAPABILITY_VALIDATED after modem attach (${targetProfile.switchDelaySec}s transition).`,
              severity: 'ok' as const,
            },
            ...prev.eventLog,
          ].slice(0, 60),
        }));
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setSwitchRemainingSec((s) => Math.max(0, Number((s - 0.5).toFixed(1))));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [switchingToEsimId, switchRemainingSec]);

  const sim = useMemo(
    () =>
      computeTransports({
        tick,
        skyObstruction: state.skyObstruction,
        disruptions: state.activeDisruptions,
        batteryPct: state.batteryPct,
        activeEsimId: state.activeEsimId,
        internetOverrideOffline: state.internetOverrideOffline,
        weights: state.policyWeights,
        guardrails: state.guardrails,
        meshNodes: state.meshNodes,
        switchingToEsimId,
      }),
    [
      tick,
      state.skyObstruction,
      state.activeDisruptions,
      state.batteryPct,
      state.activeEsimId,
      state.internetOverrideOffline,
      state.policyWeights,
      state.guardrails,
      state.meshNodes,
      switchingToEsimId,
    ]
  );

  // Anti-flap hysteresis arbitrator (margin, RF dBm, emergency floor, dwell, TTT, rate cap)
  useEffect(() => {
    const now = Date.now();
    // Prune sliding 60s window
    switchTimestampsRef.current = switchTimestampsRef.current.filter((t) => now - t < 60000);

    const challengerId = sim.recommendedId;
    const challenger = sim.transports.find((t) => t.id === challengerId) ?? null;
    const current = sim.transports.find((t) => t.id === committedTransportId) ?? null;

    if (committedTransportId === challengerId) {
      tttChallengerRef.current = { id: null, count: 0, lastTick: tick };
      if (tttCount !== 0) setTttCount(0);
      return;
    }

    // Initial boot assignment (no handover penalty)
    if (committedTransportId === null && challengerId !== null && state.handoverMetrics.lastSwitchAtMs === null) {
      setCommittedTransportId(challengerId);
      return;
    }

    const currentHealthy =
      current !== null &&
      current.validationState !== 'OFFLINE' &&
      current.validationState !== 'CONNECTING' &&
      current.score > 0 &&
      current.signalDbm > state.hysteresis.emergencyFloorDbm;

    // Emergency bypass: link lost OR signal collapsed below emergencyFloorDbm
    if (!currentHealthy) {
      const preAuth = preAuthSessionRef.current;
      const usedWarm =
        challengerId !== null &&
        preAuth !== null &&
        preAuth.transportId === challengerId &&
        preAuth.state === 'PRE_AUTH_READY';
      const coldGap = estimateGapMs(committedTransportId, challengerId);
      const gapMs = usedWarm ? warmGapForTransport(challengerId) : coldGap;
      const savedMs = usedWarm ? Math.max(0, coldGap - gapMs) : 0;
      const ts = timeStampNow();
      const belowFloor =
        current !== null &&
        current.validationState !== 'OFFLINE' &&
        current.signalDbm <= state.hysteresis.emergencyFloorDbm;
      tttChallengerRef.current = { id: null, count: 0, lastTick: tick };
      setTttCount(0);
      if (usedWarm) setPreAuthSession(null);
      if (challengerId) switchTimestampsRef.current.push(now);
      setCommittedTransportId(challengerId);
      setState((prev) => ({
        ...prev,
        handoverMetrics: {
          ...prev.handoverMetrics,
          totalHandovers: challengerId ? prev.handoverMetrics.totalHandovers + 1 : prev.handoverMetrics.totalHandovers,
          totalDowntimeMs: prev.handoverMetrics.totalDowntimeMs + gapMs,
          lastGapMs: gapMs,
          lastSwitchAtMs: now,
        },
        predictiveMetrics: usedWarm
          ? {
              ...prev.predictiveMetrics,
              warmHandoversUsed: prev.predictiveMetrics.warmHandoversUsed + 1,
              estimatedMsSaved: prev.predictiveMetrics.estimatedMsSaved + savedMs,
            }
          : prev.predictiveMetrics,
        eventLog: [
          challengerId
            ? {
                id: `evt-ho-${now}`,
                timestamp: ts,
                callback: 'handover' as const,
                transportName: challenger?.name ?? 'Fallback',
                summary: usedWarm
                  ? `Pre-auth warm failover → ${challenger?.name} (${gapMs}ms vs ${coldGap}ms cold · saved ${savedMs}ms).`
                  : belowFloor
                  ? `Emergency bypass (${current?.signalDbm} dBm ≤ ${state.hysteresis.emergencyFloorDbm} dBm floor) → ${challenger?.name} (${gapMs}ms gap).`
                  : `Failover from ${current?.name ?? 'Offline'} → ${challenger?.name ?? 'Fallback'} (${gapMs}ms gap).`,
                severity: challenger?.validationState === 'VALIDATED' ? ('ok' as const) : ('warn' as const),
              }
            : {
                id: `evt-lost-${now}`,
                timestamp: ts,
                callback: 'onLost' as const,
                transportName: current?.name ?? 'Default Route',
                summary: 'All validated links lost. Holding outgoing GuardianOS alerts offline.',
                severity: 'error' as const,
              },
          ...prev.eventLog,
        ].slice(0, 60),
      }));
      return;
    }

    if (!challenger) return;
    const scoreDelta = challenger.score - current.score;
    const dbmDelta = challenger.signalDbm - current.signalDbm;
    const elapsedSec = state.handoverMetrics.lastSwitchAtMs
      ? (now - state.handoverMetrics.lastSwitchAtMs) / 1000
      : 999;

    const rateBlocked = switchTimestampsRef.current.length >= state.hysteresis.maxHandoversPerMin;
    const marginBlocked = scoreDelta < state.hysteresis.scoreMargin;
    const dbmBlocked = dbmDelta < state.hysteresis.dbmHysteresis;
    const dwellBlocked = elapsedSec < state.hysteresis.minDwellSec;

    if (rateBlocked || marginBlocked || dbmBlocked || dwellBlocked) {
      tttChallengerRef.current = { id: null, count: 0, lastTick: tick };
      if (tttCount !== 0) setTttCount(0);

      const supTag = rateBlocked ? 'r' : dwellBlocked ? 'd' : marginBlocked ? 'm' : 'rf';
      const supKey = `${current.id}->${challenger.id}:${supTag}`;
      if (lastSuppressedLogRef.current !== supKey) {
        lastSuppressedLogRef.current = supKey;
        const reason = rateBlocked
          ? `rate cap ${switchTimestampsRef.current.length}/${state.hysteresis.maxHandoversPerMin} per min`
          : dwellBlocked
          ? `dwell ${elapsedSec.toFixed(1)}s < ${state.hysteresis.minDwellSec}s hold`
          : marginBlocked
          ? `score Δ +${scoreDelta} < +${state.hysteresis.scoreMargin} pts`
          : `RF Δ +${dbmDelta} < +${state.hysteresis.dbmHysteresis} dBm`;
        setState((prev) => ({
          ...prev,
          handoverMetrics: {
            ...prev.handoverMetrics,
            suppressedFlaps: prev.handoverMetrics.suppressedFlaps + 1,
          },
          eventLog: [
            {
              id: `evt-flap-${now}`,
              timestamp: timeStampNow(),
              callback: 'flapSuppressed' as const,
              transportName: challenger.name,
              summary: `Kept ${current.name} to prevent flapping (${reason}).`,
              severity: 'info' as const,
            },
            ...prev.eventLog,
          ].slice(0, 60),
        }));
      }
      return;
    }

    // Time-to-trigger (TTT) consecutive tick confirmation
    const ttt = tttChallengerRef.current;
    if (ttt.id !== challenger.id) {
      tttChallengerRef.current = { id: challenger.id, count: 1, lastTick: tick };
      setTttCount(1);
    } else if (ttt.lastTick !== tick) {
      const nextCount = ttt.count + 1;
      tttChallengerRef.current = { id: challenger.id, count: nextCount, lastTick: tick };
      setTttCount(nextCount);
    }

    if (tttChallengerRef.current.count < state.hysteresis.recoveryConfirmTicks) {
      return;
    }

    // All gates cleared -> execute smooth handover (leveraging pre-auth session if ready)
    lastSuppressedLogRef.current = '';
    tttChallengerRef.current = { id: null, count: 0, lastTick: tick };
    setTttCount(0);
    switchTimestampsRef.current.push(now);
    const preAuth = preAuthSessionRef.current;
    const usedWarm =
      preAuth !== null &&
      preAuth.transportId === challenger.id &&
      preAuth.state === 'PRE_AUTH_READY';
    const coldGap = estimateGapMs(current.id, challenger.id);
    const gapMs = usedWarm ? warmGapForTransport(challenger.id) : coldGap;
    const savedMs = usedWarm ? Math.max(0, coldGap - gapMs) : 0;
    if (usedWarm) setPreAuthSession(null);
    setCommittedTransportId(challenger.id);
    setState((prev) => ({
      ...prev,
      handoverMetrics: {
        ...prev.handoverMetrics,
        totalHandovers: prev.handoverMetrics.totalHandovers + 1,
        totalDowntimeMs: prev.handoverMetrics.totalDowntimeMs + gapMs,
        lastGapMs: gapMs,
        lastSwitchAtMs: now,
      },
      predictiveMetrics: usedWarm
        ? {
            ...prev.predictiveMetrics,
            warmHandoversUsed: prev.predictiveMetrics.warmHandoversUsed + 1,
            estimatedMsSaved: prev.predictiveMetrics.estimatedMsSaved + savedMs,
          }
        : prev.predictiveMetrics,
      eventLog: [
        {
          id: `evt-ho-${now}`,
          timestamp: timeStampNow(),
          callback: 'handover' as const,
          transportName: challenger.name,
          summary: usedWarm
            ? `Warm handover ${current.name} → ${challenger.name} (+${scoreDelta} pts · ${gapMs}ms vs ${coldGap}ms cold · saved ${savedMs}ms).`
            : `Switched ${current.name} → ${challenger.name} (+${scoreDelta} pts · ${dbmDelta >= 0 ? `+${dbmDelta}` : dbmDelta} dBm · ${gapMs}ms gap).`,
          severity: challenger.validationState === 'VALIDATED' ? ('ok' as const) : ('warn' as const),
        },
        ...prev.eventLog,
      ].slice(0, 60),
    }));
  }, [
    tick,
    sim.recommendedId,
    sim.transports,
    committedTransportId,
    state.hysteresis,
    state.handoverMetrics.lastSwitchAtMs,
    tttCount,
  ]);

  const activeTransport = useMemo(
    () => sim.transports.find((t) => t.id === committedTransportId) ?? null,
    [sim.transports, committedTransportId]
  );

  const activeEsim = useMemo(
    () => ESIM_PROFILES.find((p) => p.id === state.activeEsimId) ?? ESIM_PROFILES[0],
    [state.activeEsimId]
  );

  // Track latest RF reading for transition observation deltas
  useEffect(() => {
    if (activeTransport) lastSignalDbmRef.current = activeTransport.signalDbm;
  }, [activeTransport]);

  // Evaluate predictive roaming forecast over past corridor transitions
  const predictiveForecast = useMemo(
    () =>
      evaluatePredictiveForecast({
        corridor: activeCorridor,
        routeProgressIdx: state.routeProgressIdx,
        activeEsimId: state.activeEsimId,
        transports: sim.transports,
        transitionHistory: state.transitionHistory,
        signalHistory: history,
        config: state.predictiveConfig,
        preAuthSession,
      }),
    [
      activeCorridor,
      state.routeProgressIdx,
      state.activeEsimId,
      sim.transports,
      state.transitionHistory,
      history,
      state.predictiveConfig,
      preAuthSession,
    ]
  );

  const startPreAuth = useCallback(
    (esimId: string, triggeredBy: 'predictive' | 'manual', reason: string) => {
      const profile = ESIM_PROFILES.find((p) => p.id === esimId);
      if (!profile) return;
      const now = Date.now();
      const ttlSec = Math.max(15, state.predictiveConfig.preAuthTtlSec);
      const normalGap = coldGapForTransport(profile.linkedTransportId);
      const warmGap = warmGapForTransport(profile.linkedTransportId);
      setPreAuthSession({
        esimId: profile.id,
        transportId: profile.linkedTransportId,
        profileName: profile.name,
        partnerName: profile.partner,
        state: 'WARMING',
        progressPct: 15,
        ttlRemainingSec: ttlSec,
        triggeredBy,
        reason,
        estimatedNormalGapMs: normalGap,
        estimatedPreAuthGapMs: warmGap,
        startedAtMs: now,
        expiresAtMs: now + ttlSec * 1000,
      });
      setState((prev) => ({
        ...prev,
        predictiveMetrics: {
          ...prev.predictiveMetrics,
          totalPreAuths: prev.predictiveMetrics.totalPreAuths + 1,
        },
        eventLog: [
          {
            id: `evt-pa-${now}`,
            timestamp: timeStampNow(),
            callback: 'preAuth' as const,
            transportName: profile.name,
            summary: `${triggeredBy === 'predictive' ? 'Predictive' : 'Manual'} pre-auth started (${reason}) · target gap ${normalGap}ms → ${warmGap}ms.`,
            severity: 'info' as const,
          },
          ...prev.eventLog,
        ].slice(0, 60),
      }));
    },
    [state.predictiveConfig.preAuthTtlSec]
  );

  // Auto-trigger partner eSIM pre-authentication ahead of known corridor degradation
  useEffect(() => {
    if (!state.predictiveConfig.enabled) return;
    if (predictiveForecast.action !== 'pre-auth-trigger') return;
    const targetEsimId = predictiveForecast.recommendedEsimId;
    if (!targetEsimId || targetEsimId === state.activeEsimId) return;
    if (preAuthSession && preAuthSession.esimId === targetEsimId) return;

    const triggerKey = `${state.corridorId}:${state.routeProgressIdx}->${predictiveForecast.targetMile}:${targetEsimId}`;
    if (lastAutoPreAuthKeyRef.current === triggerKey) return;
    lastAutoPreAuthKeyRef.current = triggerKey;

    startPreAuth(
      targetEsimId,
      'predictive',
      `ahead of ${predictiveForecast.targetMile} (${predictiveForecast.riskScorePct}% risk)`
    );
  }, [
    state.predictiveConfig.enabled,
    state.corridorId,
    state.routeProgressIdx,
    state.activeEsimId,
    predictiveForecast,
    preAuthSession,
    startPreAuth,
  ]);

  // Append live oscilloscope & signal-transition sample on each tick
  useEffect(() => {
    const p5 = sim.transports.find((t) => t.id === 'primary-5g');
    const lte = sim.transports.find((t) => t.id === 'partner-lte');
    const sat = sim.transports.find((t) => t.id === 'satellite-leo');
    const yard = sim.transports.find((t) => t.id === 'yard-core');
    const helium = sim.transports.find((t) => t.id === 'helium-wifi');

    setHistory((prev) => {
      const last = prev[prev.length - 1];
      const currentName = activeTransport?.name ?? 'Offline';
      const handoverFrom =
        last && last.activeTransportId !== (activeTransport?.id ?? null)
          ? last.activeTransportName
          : undefined;

      const sample: SignalSample = {
        tick,
        timestamp: timeStampNow(),
        activeTransportId: activeTransport?.id ?? null,
        activeTransportName: currentName,
        waypointLabel: activeWaypoint.mileLabel,
        downMbps: activeTransport?.downMbps ?? 0,
        latencyMs: activeTransport?.latencyMs ?? 0,
        signalDbm: activeTransport?.signalDbm ?? -125,
        primary5gMbps: p5?.downMbps ?? 0,
        partnerLteMbps: lte?.downMbps ?? 0,
        satMbps: sat?.downMbps ?? 0,
        primary5gDbm: p5?.signalDbm ?? -125,
        partnerLteDbm: lte?.signalDbm ?? -125,
        satDbm: sat?.signalDbm ?? -125,
        yardCoreDbm: yard?.signalDbm ?? -125,
        heliumDbm: helium?.signalDbm ?? -125,
        handoverFrom,
      };
      return [...prev.slice(-59), sample];
    });
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live eSIM data usage accrual + budget cap warning checks on each tick
  useEffect(() => {
    if (tick === 0 || !activeTransport || activeTransport.validationState !== 'VALIDATED') return;
    if (activeTransport.downMbps <= 0) return;

    const esimProfile = ESIM_PROFILES.find((p) => p.linkedTransportId === activeTransport.id);
    if (!esimProfile) return;

    // Accelerated demo accrual (~0.008–0.045 GB per tick) so live spend is visible
    const deltaGb = Math.max(0.006, Math.min(0.06, activeTransport.downMbps * 0.00055));

    setState((prev) => {
      const prevGb = prev.esimUsageGb[esimProfile.id] ?? 0;
      const nextGb = Number((prevGb + deltaGb).toFixed(3));
      const nextUsage = { ...prev.esimUsageGb, [esimProfile.id]: nextGb };
      const capPct = (nextGb / Math.max(1, esimProfile.roamingCapGb)) * 100;

      const totalSpend = Object.entries(nextUsage).reduce(
        (sum, [id, gb]) => sum + gb * (ESIM_RATE_PER_GB_USD[id] ?? 0),
        0
      );

      const newEvents: NetworkEventLog[] = [];
      const ts = timeStampNow();

      const warnKey = `${esimProfile.id}:80`;
      const capKey = `${esimProfile.id}:100`;
      if (capPct >= 100 && !budgetWarnedRef.current.has(capKey)) {
        budgetWarnedRef.current.add(capKey);
        newEvents.push({
          id: `evt-cap-${Date.now()}`,
          timestamp: ts,
          callback: 'budgetAlert',
          transportName: esimProfile.name,
          summary: `Roaming allocation reached 100% (${nextGb.toFixed(2)} / ${esimProfile.roamingCapGb} GB). Over-cap penalty active.`,
          severity: 'error',
        });
      } else if (capPct >= 80 && !budgetWarnedRef.current.has(warnKey)) {
        budgetWarnedRef.current.add(warnKey);
        newEvents.push({
          id: `evt-warn-${Date.now()}`,
          timestamp: ts,
          callback: 'budgetAlert',
          transportName: esimProfile.name,
          summary: `Cycle allocation crossed 80% (${nextGb.toFixed(2)} / ${esimProfile.roamingCapGb} GB).`,
          severity: 'warn',
        });
      }

      const budKey = 'cycle-budget:100';
      if (prev.roamingBudgetUsd > 0 && totalSpend >= prev.roamingBudgetUsd && !budgetWarnedRef.current.has(budKey)) {
        budgetWarnedRef.current.add(budKey);
        newEvents.push({
          id: `evt-bud-${Date.now()}`,
          timestamp: ts,
          callback: 'budgetAlert',
          transportName: 'Cycle Budget',
          summary: `Monthly roaming spend $${totalSpend.toFixed(2)} exceeded $${prev.roamingBudgetUsd.toFixed(0)} budget cap.`,
          severity: 'error',
        });
      }

      return {
        ...prev,
        esimUsageGb: nextUsage,
        eventLog: newEvents.length > 0 ? [...newEvents, ...prev.eventLog].slice(0, 60) : prev.eventLog,
      };
    });
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Background fleet units step along corridors every 3 ticks (~4.5s)
  useEffect(() => {
    if (tick === 0 || tick % 3 !== 0) return;
    setState((prev) => ({
      ...prev,
      fleetUnits: prev.fleetUnits.map((unit) => {
        if (unit.offlineOverride) {
          return {
            ...unit,
            validationState: 'OFFLINE',
            activeTransportName: 'Offline (Simulated)',
            signalDbm: -124,
          };
        }
        const corridor =
          CORRIDOR_SCENARIOS.find((c) => c.id === unit.corridorId) ?? CORRIDOR_SCENARIOS[0];
        const nextIdx = (unit.waypointIdx + 1) % corridor.waypoints.length;
        const wp = corridor.waypoints[nextIdx];
        const hasYard = wp.disruptions.includes('yard-wifi-range');
        const isDead = wp.coverageQuality === 'deadzone';
        const isDeg = wp.coverageQuality === 'degraded';
        const canSat = wp.skyObstruction === 'open-sky' && !wp.disruptions.includes('tunnel-loss');
        return {
          ...unit,
          waypointIdx: nextIdx,
          validationState: isDead ? (canSat ? 'DEGRADED' : 'OFFLINE') : isDeg ? 'DEGRADED' : 'VALIDATED',
          activeTransportName: hasYard
            ? 'Terminal Private Core'
            : isDead
            ? canSat
              ? 'Satellite Bridge (LEO)'
              : 'Offline'
            : isDeg
            ? 'Backup Roaming Partner'
            : 'Multiverse Primary MVNO',
          signalDbm: hasYard
            ? -62
            : isDead
            ? canSat
              ? -106
              : -124
            : isDeg
            ? -96
            : -78,
          batteryPct: Math.max(18, Math.min(100, unit.batteryPct + (hasYard ? 1 : isDead ? -1 : 0))),
          lastCheckInLabel: isDead && !canSat ? 'Delayed (offline)' : 'Just now',
        };
      }),
    }));
  }, [tick]);

  // Moving Mesh Peers & Store-and-Forward Alert Mules (flushes held alerts reaching Yard-Gate-A)
  useEffect(() => {
    if (!state.meshMotionActive) return;
    const timer = window.setInterval(() => {
      setState((prev) => {
        const moved = prev.meshNodes.map((node) => {
          if (!node.online || node.role === 'Yard Gate') return node;
          let vx = node.vx ?? 1.6;
          let vy = node.vy ?? 1.1;
          let x = node.x + vx;
          let y = node.y + vy;
          if (x < 12 || x > 88) {
            vx = -vx;
            x = Math.max(12, Math.min(88, x));
          }
          if (y < 16 || y > 84) {
            vy = -vy;
            y = Math.max(16, Math.min(84, y));
          }
          const distM = Math.round(Math.hypot(x - 16, y - 46) * 10);
          return { ...node, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), vx, vy, distanceMeters: distM };
        });

        // Any pending mesh-relay alerts can be picked up by reachable peers from Cab-04
        const pendingMeshAlertIds = prev.alerts
          .filter((a) => a.state === 'Mesh Relay (Pending Dispatch)')
          .map((a) => a.id);

        const cabOrigin = { x: 16, y: 46 };
        const gateNode = moved.find((n) => n.hasInternetUplink && n.online);
        const canGateSync =
          Boolean(gateNode) &&
          !prev.internetOverrideOffline &&
          !prev.activeDisruptions.includes('tunnel-loss');

        const flushedAlertMap = new Map<string, string>(); // alertId -> carrierCallsign

        const updatedNodes = moved.map((node) => {
          if (!node.online || node.role === 'Yard Gate') return node;
          const carried = new Set(node.carriedAlertIds ?? []);

          // Pick up pending mesh alerts if within hop range of Cab-04 (<= 42 SVG units)
          if (Math.hypot(node.x - cabOrigin.x, node.y - cabOrigin.y) <= 42) {
            for (const aid of pendingMeshAlertIds) {
              carried.add(aid);
            }
          }

          // If carrying alerts and now in range of online Yard-Gate-A with internet, flush them!
          if (
            canGateSync &&
            gateNode &&
            carried.size > 0 &&
            Math.hypot(node.x - gateNode.x, node.y - gateNode.y) <= 42
          ) {
            for (const aid of Array.from(carried)) {
              const targetAlert = prev.alerts.find((a) => a.id === aid);
              if (targetAlert && targetAlert.state !== 'Acknowledged (Delivered)') {
                flushedAlertMap.set(aid, node.callsign);
              }
            }
            carried.clear();
          }

          return { ...node, carriedAlertIds: Array.from(carried) };
        });

        if (flushedAlertMap.size === 0) {
          return { ...prev, meshNodes: updatedNodes };
        }

        const ts = timeStampNow();
        const updatedAlerts = prev.alerts.map((a) => {
          const mule = flushedAlertMap.get(a.id);
          if (!mule) return a;
          return {
            ...a,
            state: 'Acknowledged (Delivered)' as const,
            deliveredVia: `Mesh Mule · ${mule} → Yard-Gate-A`,
            retryCount: a.retryCount + 1,
            lastUpdated: ts,
            nextRetryAtMs: null,
            attempts: [
              {
                timestamp: ts,
                transportName: `Mesh Mule (${mule})`,
                outcome: `Store-and-forward peer reached Yard-Gate-A and flushed alert to dispatch.`,
              },
              ...a.attempts,
            ],
          };
        });

        const flushCount = flushedAlertMap.size;
        return {
          ...prev,
          meshNodes: updatedNodes,
          alerts: updatedAlerts,
          eventLog: [
            {
              id: `evt-mf-${Date.now()}`,
              timestamp: ts,
              callback: 'meshFlush' as const,
              transportName: 'Community Mesh',
              summary: `Moving peer flushed ${flushCount} held GuardianOS alert${flushCount === 1 ? '' : 's'} via Yard-Gate-A.`,
              severity: 'ok' as const,
            },
            ...prev.eventLog,
          ].slice(0, 60),
        };
      });
    }, 1100);
    return () => window.clearInterval(timer);
  }, [state.meshMotionActive]);

  // Exponential backoff retry scheduler + auto-flush on link recovery
  useEffect(() => {
    const validatedTransport = sim.transports.find(
      (t) => t.supportsInternet && t.validationState === 'VALIDATED'
    );
    const linkJustReturned = prevInternetRef.current === false && sim.internetAvailable;
    prevInternetRef.current = sim.internetAvailable;

    const dueAlerts = state.alerts.filter((a) => {
      const isPending =
        a.state === 'Queued (Offline)' ||
        a.state === 'Mesh Relay (Pending Dispatch)' ||
        a.state === 'Retrying (Validating Link)';
      if (!isPending) return false;
      if (linkJustReturned && validatedTransport) return true;
      if (validatedTransport && a.nextRetryAtMs === null) return true;
      if (
        sim.satelliteSmsReady &&
        (a.priority === 'Emergency' || a.priority === 'Security Escalation')
      ) {
        return true;
      }
      return a.nextRetryAtMs !== null && nowMs >= a.nextRetryAtMs;
    });

    if (dueAlerts.length === 0) return;

    const ts = timeStampNow();
    setState((prev) => {
      let deliveredCount = 0;
      const updatedAlerts = prev.alerts.map((alert) => {
        if (!dueAlerts.some((d) => d.id === alert.id)) return alert;

        if (validatedTransport) {
          deliveredCount += 1;
          return {
            ...alert,
            state: 'Acknowledged (Delivered)' as const,
            deliveredVia: validatedTransport.name,
            retryCount: alert.retryCount + 1,
            lastUpdated: ts,
            nextRetryAtMs: null,
            attempts: [
              {
                timestamp: ts,
                transportName: validatedTransport.name,
                outcome: 'HTTP 202 acknowledged by dispatch server.',
              },
              ...alert.attempts,
            ],
          };
        }

        if (
          sim.satelliteSmsReady &&
          (alert.priority === 'Emergency' || alert.priority === 'Security Escalation')
        ) {
          deliveredCount += 1;
          return {
            ...alert,
            state: 'Acknowledged (Delivered)' as const,
            deliveredVia: 'Satellite Bridge (SMS/911)',
            retryCount: alert.retryCount + 1,
            lastUpdated: ts,
            nextRetryAtMs: null,
            attempts: [
              {
                timestamp: ts,
                transportName: 'Satellite Bridge (LEO)',
                outcome: 'Short-burst emergency SMS acknowledged via direct-to-cell pass.',
              },
              ...alert.attempts,
            ],
          };
        }

        // Still offline -> advance exponential backoff cleanly
        const nextDelay = nextBackoffSec(alert.backoffDelaySec);
        return {
          ...alert,
          retryCount: alert.retryCount + 1,
          lastUpdated: ts,
          backoffDelaySec: nextDelay,
          nextRetryAtMs: nowMs + nextDelay * 1000,
          attempts: [
            {
              timestamp: ts,
              transportName: 'Backoff Scheduler',
              outcome: `No validated uplink. Next automatic retry scheduled in ${nextDelay}s.`,
            },
            ...alert.attempts,
          ],
        };
      });

      return {
        ...prev,
        alerts: updatedAlerts,
        eventLog:
          deliveredCount > 0
            ? [
                {
                  id: `evt-flush-${Date.now()}`,
                  timestamp: ts,
                  callback: 'alertQueue' as const,
                  transportName: validatedTransport?.name ?? 'Satellite Bridge (LEO)',
                  summary: `Auto-retried and acknowledged ${deliveredCount} queued GuardianOS alert${deliveredCount > 1 ? 's' : ''}.`,
                  severity: 'ok' as const,
                },
                ...prev.eventLog,
              ].slice(0, 60)
            : prev.eventLog,
      };
    });
  }, [nowMs, sim.internetAvailable, sim.satelliteSmsReady, sim.transports, state.alerts]);

  // Missed-checkin watchdog escalation loop
  useEffect(() => {
    if (state.watchdogIntervalSec <= 0) return;
    const elapsedSec = (nowMs - state.lastCheckInAtMs) / 1000;
    if (elapsedSec < state.watchdogIntervalSec) return;

    const ts = timeStampNow();
    const validatedNet = sim.transports.find(
      (t) => t.supportsInternet && t.validationState === 'VALIDATED'
    );
    const satReady = sim.satelliteSmsReady;

    const deliveredVia = validatedNet
      ? validatedNet.name
      : satReady
      ? 'Satellite Bridge (SMS/911)'
      : null;

    const escalatedAlert: GuardianAlert = {
      id: `alt-wd-${Date.now()}`,
      createdAt: ts,
      priority: 'Security Escalation',
      message: `Missed scheduled safety check-in (${state.watchdogIntervalSec}s demo interval) at ${activeWaypoint.mileLabel} · ${activeWaypoint.landmark}.`,
      locationLabel: `${activeWaypoint.mileLabel} · ${activeWaypoint.landmark}`,
      state: deliveredVia ? 'Acknowledged (Delivered)' : 'Queued (Offline)',
      deliveredVia,
      retryCount: 1,
      lastUpdated: ts,
      backoffDelaySec: 5,
      nextRetryAtMs: deliveredVia ? null : nowMs + 5000,
      escalated: true,
      attempts: [
        {
          timestamp: ts,
          transportName: deliveredVia ?? 'Offline Buffer',
          outcome: deliveredVia
            ? `Auto-escalated and acknowledged over ${deliveredVia}.`
            : 'Watchdog escalated while offline. Held safely for backoff retry (5s).',
        },
      ],
    };

    setState((prev) => ({
      ...prev,
      lastCheckInAtMs: nowMs,
      alerts: [escalatedAlert, ...prev.alerts].slice(0, 50),
      eventLog: [
        {
          id: `evt-wd-${Date.now()}`,
          timestamp: ts,
          callback: 'alertQueue' as const,
          transportName: 'GuardianOS Watchdog',
          summary: `Missed check-in escalated (${escalatedAlert.state}).`,
          severity: deliveredVia ? ('warn' as const) : ('error' as const),
        },
        ...prev.eventLog,
      ].slice(0, 60),
    }));
  }, [
    nowMs,
    state.watchdogIntervalSec,
    state.lastCheckInAtMs,
    sim.transports,
    sim.satelliteSmsReady,
    activeWaypoint.mileLabel,
    activeWaypoint.landmark,
  ]);

  const appendEvent = useCallback((evt: Omit<NetworkEventLog, 'id' | 'timestamp'>) => {
    setState((prev) => ({
      ...prev,
      eventLog: [
        {
          ...evt,
          id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: timeStampNow(),
        },
        ...prev.eventLog,
      ].slice(0, 60),
    }));
  }, []);

  const selectCorridor = useCallback((corridorId: string) => {
    const scenario = CORRIDOR_SCENARIOS.find((c) => c.id === corridorId);
    if (!scenario) return;
    setState((prev) => ({
      ...prev,
      corridorId: scenario.id,
      routeProgressIdx: 0,
      routePlaybackActive: false,
      skyObstruction: scenario.waypoints[0]?.skyObstruction ?? scenario.skyObstruction,
      activeDisruptions: [...(scenario.waypoints[0]?.disruptions ?? scenario.activeDisruptions)],
      batteryPct: scenario.batteryPct,
      eventLog: [
        {
          id: `evt-${Date.now()}`,
          timestamp: timeStampNow(),
          callback: 'onCapabilitiesChanged' as const,
          transportName: scenario.name,
          summary: `Loaded corridor profile: ${scenario.region}.`,
          severity: 'info' as const,
        },
        ...prev.eventLog,
      ].slice(0, 60),
    }));
  }, []);

  const toggleRoutePlayback = useCallback(() => {
    setState((prev) => ({ ...prev, routePlaybackActive: !prev.routePlaybackActive }));
  }, []);

  const toggleDisruption = useCallback((id: DisruptionId) => {
    setState((prev) => {
      const exists = prev.activeDisruptions.includes(id);
      const next = exists
        ? prev.activeDisruptions.filter((d) => d !== id)
        : [...prev.activeDisruptions, id];
      return {
        ...prev,
        activeDisruptions: next,
        eventLog: [
          {
            id: `evt-${Date.now()}`,
            timestamp: timeStampNow(),
            callback: exists ? ('onAvailable' as const) : ('onLost' as const),
            transportName: id.replace(/-/g, ' '),
            summary: exists ? `Cleared disruption: ${id}.` : `Injected disruption: ${id}.`,
            severity: exists ? ('info' as const) : ('warn' as const),
          },
          ...prev.eventLog,
        ].slice(0, 60),
      };
    });
  }, []);

  const setSkyObstruction = useCallback(
    (skyObstruction: SkyObstruction) => {
      setState((prev) => ({ ...prev, skyObstruction }));
      appendEvent({
        callback: 'onCapabilitiesChanged',
        transportName: 'Satellite Bridge (LEO)',
        summary: `Sky obstruction changed to ${skyObstruction.replace(/-/g, ' ')}.`,
        severity: skyObstruction === 'open-sky' ? 'ok' : 'warn',
      });
    },
    [appendEvent]
  );

  const setBatteryPct = useCallback((batteryPct: number) => {
    setState((prev) => ({ ...prev, batteryPct: Math.max(5, Math.min(100, batteryPct)) }));
  }, []);

  const setPolicyWeights = useCallback((weights: Partial<PolicyWeights>) => {
    setState((prev) => ({
      ...prev,
      policyWeights: { ...prev.policyWeights, ...weights },
    }));
  }, []);

  const setHysteresis = useCallback((patch: Partial<HysteresisConfig>) => {
    setState((prev) => ({
      ...prev,
      hysteresis: { ...prev.hysteresis, ...patch },
    }));
  }, []);

  const setWatchdogInterval = useCallback((sec: number) => {
    setState((prev) => ({
      ...prev,
      watchdogIntervalSec: sec,
      lastCheckInAtMs: Date.now(),
    }));
  }, []);

  const toggleGuardrail = useCallback((key: keyof PolicyGuardrails) => {
    setState((prev) => ({
      ...prev,
      guardrails: { ...prev.guardrails, [key]: !prev.guardrails[key] },
    }));
  }, []);

  const toggleInternetOffline = useCallback(() => {
    setState((prev) => {
      const next = !prev.internetOverrideOffline;
      return {
        ...prev,
        internetOverrideOffline: next,
        eventLog: [
          {
            id: `evt-${Date.now()}`,
            timestamp: timeStampNow(),
            callback: next ? ('onUnavailable' as const) : ('onAvailable' as const),
            transportName: 'All External Links',
            summary: next
              ? 'Simulated complete internet blackout. Local mesh remains available.'
              : 'Restored external radio evaluation.',
            severity: next ? ('error' as const) : ('info' as const),
          },
          ...prev.eventLog,
        ].slice(0, 60),
      };
    });
  }, []);

  const triggerManualPreAuth = useCallback(
    (esimId: string) => {
      startPreAuth(esimId, 'manual', 'operator-requested warm attach');
    },
    [startPreAuth]
  );

  const cancelPreAuth = useCallback(() => {
    setPreAuthSession(null);
    lastAutoPreAuthKeyRef.current = '';
  }, []);

  const setPredictiveConfig = useCallback((patch: Partial<PredictiveRoamingConfig>) => {
    setState((prev) => ({
      ...prev,
      predictiveConfig: { ...prev.predictiveConfig, ...patch },
    }));
  }, []);

  const clearTransitionHistory = useCallback(() => {
    lastAutoPreAuthKeyRef.current = '';
    setPreAuthSession(null);
    setState((prev) => ({
      ...prev,
      transitionHistory: [],
      predictiveMetrics: DEFAULT_PREDICTIVE_METRICS,
    }));
  }, []);

  const switchEsimProfile = useCallback(
    (profileId: string) => {
      if (profileId === state.activeEsimId || switchingToEsimId) return;
      const profile = ESIM_PROFILES.find((p) => p.id === profileId);
      if (!profile) return;
      const preAuth = preAuthSessionRef.current;
      const usedWarm =
        preAuth !== null &&
        preAuth.esimId === profile.id &&
        preAuth.state === 'PRE_AUTH_READY';
      const delaySec = usedWarm
        ? Number((profile.switchDelaySec * 0.4).toFixed(1))
        : profile.switchDelaySec;
      setSwitchingToEsimId(profileId);
      setSwitchRemainingSec(delaySec);
      appendEvent({
        callback: 'esimSwitch',
        transportName: profile.name,
        summary: usedWarm
          ? `Using pre-authenticated context for ${profile.name} (~${delaySec}s warm attach vs ${profile.switchDelaySec}s cold).`
          : `Tearing down prior data socket; attaching ${profile.name} (~${profile.switchDelaySec}s modem window).`,
        severity: usedWarm ? 'ok' : 'warn',
      });
    },
    [state.activeEsimId, switchingToEsimId, appendEvent]
  );

  const setRoamingBudgetUsd = useCallback((budget: number) => {
    budgetWarnedRef.current.delete('cycle-budget:100');
    setState((prev) => ({
      ...prev,
      roamingBudgetUsd: Math.max(10, Math.min(500, budget)),
    }));
  }, []);

  const resetEsimUsage = useCallback(() => {
    budgetWarnedRef.current.clear();
    setState((prev) => ({
      ...prev,
      esimUsageGb: {
        'mvno-primary': 0,
        'partner-backup': 0,
        'helium-offload': 0,
        'private-yard-core': 0,
      },
    }));
  }, []);

  const toggleMeshMotion = useCallback(() => {
    setState((prev) => ({ ...prev, meshMotionActive: !prev.meshMotionActive }));
  }, []);

  const toggleFleetUnitOutage = useCallback((unitId: string) => {
    setState((prev) => ({
      ...prev,
      fleetUnits: prev.fleetUnits.map((u) =>
        u.id === unitId
          ? {
              ...u,
              offlineOverride: !u.offlineOverride,
              validationState: !u.offlineOverride ? 'OFFLINE' : 'VALIDATED',
              activeTransportName: !u.offlineOverride ? 'Offline (Simulated)' : 'Multiverse Primary MVNO',
              signalDbm: !u.offlineOverride ? -124 : -80,
              pendingAlerts: !u.offlineOverride ? u.pendingAlerts + 1 : Math.max(0, u.pendingAlerts - 1),
            }
          : u
      ),
    }));
  }, []);

  const pingFleetUnit = useCallback((unitId: string) => {
    setState((prev) => ({
      ...prev,
      fleetUnits: prev.fleetUnits.map((u) =>
        u.id === unitId
          ? {
              ...u,
              lastCheckInLabel: u.validationState === 'OFFLINE' ? 'Held (no uplink)' : 'Ack just now',
              pendingAlerts: u.validationState === 'OFFLINE' ? u.pendingAlerts : 0,
            }
          : u
      ),
    }));
  }, []);

  const toggleMeshNode = useCallback((nodeId: string) => {
    setState((prev) => ({
      ...prev,
      meshNodes: prev.meshNodes.map((n) =>
        n.id === nodeId ? { ...n, online: !n.online } : n
      ),
    }));
  }, []);

  const sendMeshDispatch = useCallback(
    (payload: { category: MeshDispatch['category']; message: string; targetCallsign: string }) => {
      const hopPath = findMeshRoute(state.meshNodes, payload.targetCallsign);
      const targetNode = state.meshNodes.find((n) => n.callsign === payload.targetCallsign);
      const canUplink =
        hopPath.length > 0 &&
        Boolean(targetNode?.hasInternetUplink) &&
        !state.internetOverrideOffline &&
        !state.activeDisruptions.includes('tunnel-loss');

      const dispatch: MeshDispatch = {
        id: `msg-${Date.now()}`,
        timestamp: timeStampNow(),
        category: payload.category,
        message: payload.message.trim(),
        targetCallsign: payload.targetCallsign,
        hopPath,
        hops: hopPath.length > 0 ? hopPath.length - 1 : 0,
        deliveryState:
          hopPath.length === 0
            ? 'No Route (Held)'
            : canUplink
            ? 'Uplink Synced'
            : 'Local Relay Only',
        batteryNote:
          hopPath.length > 0
            ? `Relayed via ${hopPath.length - 1} hop${hopPath.length - 1 === 1 ? '' : 's'} (~14 mW)`
            : 'Held in local flash buffer',
      };

      setState((prev) => ({
        ...prev,
        meshDispatches: [dispatch, ...prev.meshDispatches].slice(0, 30),
        eventLog: [
          {
            id: `evt-mesh-${Date.now()}`,
            timestamp: timeStampNow(),
            callback: 'onCapabilitiesChanged' as const,
            transportName: 'Community Mesh',
            summary:
              hopPath.length > 0
                ? `Mesh dispatch routed: ${hopPath.join(' -> ')} (${dispatch.deliveryState}).`
                : `No active mesh path to ${payload.targetCallsign}; buffered locally.`,
            severity: hopPath.length === 0 ? ('warn' as const) : canUplink ? ('ok' as const) : ('info' as const),
          },
          ...prev.eventLog,
        ].slice(0, 60),
      }));
      return dispatch;
    },
    [state.meshNodes, state.internetOverrideOffline, state.activeDisruptions]
  );

  const enqueueGuardianAlert = useCallback(
    (payload: { priority: AlertPriority; message: string; locationLabel?: string; viaMesh?: boolean }) => {
      const ts = timeStampNow();
      const now = Date.now();
      const validatedNet = sim.transports.find(
        (t) => t.supportsInternet && t.validationState === 'VALIDATED'
      );
      const meshRoute = findMeshRoute(state.meshNodes, 'Yard-Gate-A');

      let initialState: GuardianAlert['state'] = 'Queued (Offline)';
      let deliveredVia: string | null = null;
      let outcome = 'No validated terrestrial or satellite uplink. Backoff retry scheduled in 5s.';

      if (validatedNet) {
        initialState = 'Acknowledged (Delivered)';
        deliveredVia = validatedNet.name;
        outcome = `HTTP 202 acknowledged immediately over ${validatedNet.name}.`;
      } else if (
        sim.satelliteSmsReady &&
        (payload.priority === 'Emergency' || payload.priority === 'Security Escalation')
      ) {
        initialState = 'Acknowledged (Delivered)';
        deliveredVia = 'Satellite Bridge (SMS/911)';
        outcome = 'Short-burst safety alert acknowledged via LEO direct-to-cell window.';
      } else if (payload.viaMesh && meshRoute.length > 0) {
        initialState = 'Mesh Relay (Pending Dispatch)';
        outcome = `Relayed locally via ${meshRoute.join(' -> ')}. Still awaiting internet uplink acknowledgment (retry in 5s).`;
      }

      const isDelivered = initialState === 'Acknowledged (Delivered)';
      const newAlert: GuardianAlert = {
        id: `alt-${now}`,
        createdAt: ts,
        priority: payload.priority,
        message: payload.message.trim(),
        locationLabel:
          payload.locationLabel?.trim() ||
          `${activeWaypoint.mileLabel} · ${activeWaypoint.landmark}`,
        state: initialState,
        deliveredVia,
        retryCount: 1,
        lastUpdated: ts,
        backoffDelaySec: 5,
        nextRetryAtMs: isDelivered ? null : now + 5000,
        attempts: [
          {
            timestamp: ts,
            transportName:
              deliveredVia ??
              (payload.viaMesh && meshRoute.length > 0 ? 'Community Mesh' : 'Offline Buffer'),
            outcome,
          },
        ],
      };

      setState((prev) => ({
        ...prev,
        lastCheckInAtMs: payload.priority === 'Check-in' ? now : prev.lastCheckInAtMs,
        alerts: [newAlert, ...prev.alerts].slice(0, 50),
        eventLog: [
          {
            id: `evt-alt-${now}`,
            timestamp: ts,
            callback: 'alertQueue' as const,
            transportName: 'GuardianOS',
            summary: `${payload.priority} alert ${initialState}.`,
            severity: isDelivered ? ('ok' as const) : ('warn' as const),
          },
          ...prev.eventLog,
        ].slice(0, 60),
      }));

      return newAlert;
    },
    [sim.transports, sim.satelliteSmsReady, state.meshNodes, activeWaypoint.mileLabel, activeWaypoint.landmark]
  );

  const checkInSafeNow = useCallback(() => {
    setState((prev) => ({ ...prev, lastCheckInAtMs: Date.now() }));
    return enqueueGuardianAlert({
      priority: 'Check-in',
      message: `Driver confirmed safe at ${activeWaypoint.mileLabel} · ${activeWaypoint.landmark}.`,
      viaMesh: true,
    });
  }, [enqueueGuardianAlert, activeWaypoint.mileLabel, activeWaypoint.landmark]);

  const retryAlertNow = useCallback(
    (alertId: string) => {
      const ts = timeStampNow();
      const now = Date.now();
      const validatedNet = sim.transports.find(
        (t) => t.supportsInternet && t.validationState === 'VALIDATED'
      );

      setState((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) => {
          if (a.id !== alertId || a.state === 'Acknowledged (Delivered)') return a;
          if (validatedNet) {
            return {
              ...a,
              state: 'Acknowledged (Delivered)',
              deliveredVia: validatedNet.name,
              retryCount: a.retryCount + 1,
              lastUpdated: ts,
              nextRetryAtMs: null,
              attempts: [
                {
                  timestamp: ts,
                  transportName: validatedNet.name,
                  outcome: 'Manual retry succeeded; server acknowledged payload.',
                },
                ...a.attempts,
              ],
            };
          }
          if (
            sim.satelliteSmsReady &&
            (a.priority === 'Emergency' || a.priority === 'Security Escalation')
          ) {
            return {
              ...a,
              state: 'Acknowledged (Delivered)',
              deliveredVia: 'Satellite Bridge (SMS/911)',
              retryCount: a.retryCount + 1,
              lastUpdated: ts,
              nextRetryAtMs: null,
              attempts: [
                {
                  timestamp: ts,
                  transportName: 'Satellite Bridge (LEO)',
                  outcome: 'Emergency SMS delivered during overhead LEO pass.',
                },
                ...a.attempts,
              ],
            };
          }
          const nextDelay = nextBackoffSec(a.backoffDelaySec);
          return {
            ...a,
            state: 'Queued (Offline)',
            retryCount: a.retryCount + 1,
            lastUpdated: ts,
            backoffDelaySec: nextDelay,
            nextRetryAtMs: now + nextDelay * 1000,
            attempts: [
              {
                timestamp: ts,
                transportName: 'Retry Scheduler',
                outcome: `No validated uplink available. Backoff increased to ${nextDelay}s.`,
              },
              ...a.attempts,
            ],
          };
        }),
      }));
    },
    [sim.transports, sim.satelliteSmsReady]
  );

  const clearDeliveredAlerts = useCallback(() => {
    setState((prev) => ({
      ...prev,
      alerts: prev.alerts.filter((a) => a.state !== 'Acknowledged (Delivered)'),
    }));
  }, []);

  const esimBudgetSummary = useMemo(() => {
    const cycleSpendUsd = Object.entries(state.esimUsageGb).reduce(
      (sum, [id, gb]) => sum + gb * (ESIM_RATE_PER_GB_USD[id] ?? 0),
      0
    );
    const overCapProfiles = ESIM_PROFILES.filter(
      (p) => (state.esimUsageGb[p.id] ?? 0) >= p.roamingCapGb
    ).map((p) => p.name);
    const nearCapProfiles = ESIM_PROFILES.filter((p) => {
      const pct = ((state.esimUsageGb[p.id] ?? 0) / p.roamingCapGb) * 100;
      return pct >= 80 && pct < 100;
    }).map((p) => p.name);
    return {
      cycleSpendUsd: Number(cycleSpendUsd.toFixed(2)),
      budgetUsd: state.roamingBudgetUsd,
      usagePct: Math.min(200, Math.round((cycleSpendUsd / Math.max(1, state.roamingBudgetUsd)) * 100)),
      overCapProfiles,
      nearCapProfiles,
    };
  }, [state.esimUsageGb, state.roamingBudgetUsd]);

  const captureSnapshot = useCallback((): TelemetrySnapshot => {
    const topTransitions = [...state.transitionHistory]
      .filter((r) => r.corridorId === activeCorridor.id)
      .sort(
        (a, b) =>
          b.degradationEvents / Math.max(1, b.totalTraversals) -
          a.degradationEvents / Math.max(1, a.totalTraversals)
      )
      .slice(0, 5)
      .map((r) => ({
        segment: `${r.fromMile} -> ${r.toMile}`,
        passes: r.totalTraversals,
        degradePct: Math.round((r.degradationEvents / Math.max(1, r.totalTraversals)) * 100),
        avgDropDbm: r.avgSignalDropDbm,
        bestEsim: ESIM_PROFILES.find((p) => p.id === r.bestCarrierEsimId)?.name ?? null,
      }));

    const snap: TelemetrySnapshot = {
      id: `snap-${Date.now()}`,
      capturedAt: new Date().toISOString(),
      corridorName: `${activeCorridor.name} (${activeWaypoint.mileLabel})`,
      batteryPct: state.batteryPct,
      skyObstruction: state.skyObstruction,
      activeDisruptions: [...state.activeDisruptions],
      activeTransportName: activeTransport?.name ?? 'None (Offline)',
      activeTransportState: activeTransport?.validationState ?? 'OFFLINE',
      activeEsimName: activeEsim.name,
      transports: sim.transports.map((t) => ({
        name: t.name,
        state: t.validationState,
        signalDbm: t.signalDbm,
        downMbps: t.downMbps,
        latencyMs: t.latencyMs,
        packetLossPct: t.packetLossPct,
        batteryDrainMw: t.batteryDrainMw,
        costPerGbUsd: t.costPerGbUsd,
        score: t.score,
      })),
      queuedAlertsCount: state.alerts.filter((a) => a.state !== 'Acknowledged (Delivered)').length,
      recentEvents: state.eventLog.slice(0, 8).map((e) => ({
        timestamp: e.timestamp,
        callback: e.callback,
        transportName: e.transportName,
        summary: e.summary,
      })),
      internetAvailable: sim.internetAvailable,
      satelliteSmsReady: sim.satelliteSmsReady,
      hysteresis: { ...state.hysteresis },
      handoverMetrics: {
        totalHandovers: state.handoverMetrics.totalHandovers,
        suppressedFlaps: state.handoverMetrics.suppressedFlaps,
        totalDowntimeMs: state.handoverMetrics.totalDowntimeMs,
        lastGapMs: state.handoverMetrics.lastGapMs,
      },
      predictiveSummary: {
        enabled: state.predictiveConfig.enabled,
        targetMile: predictiveForecast.targetMile,
        riskScorePct: predictiveForecast.riskScorePct,
        confidencePct: predictiveForecast.confidencePct,
        predictedDropDbm: predictiveForecast.predictedDropDbm,
        recommendedProfile: predictiveForecast.recommendedProfileName,
        warmHandoversUsed: state.predictiveMetrics.warmHandoversUsed,
        estimatedMsSaved: state.predictiveMetrics.estimatedMsSaved,
        falseAlarms: state.predictiveMetrics.falseAlarms,
      },
      topCorridorTransitions: topTransitions,
      esimBudgetSummary: {
        cycleSpendUsd: esimBudgetSummary.cycleSpendUsd,
        budgetUsd: esimBudgetSummary.budgetUsd,
        usagePct: esimBudgetSummary.usagePct,
        overCapProfiles: esimBudgetSummary.overCapProfiles,
      },
      fleetSummary: {
        totalUnits: state.fleetUnits.length + 1,
        degradedUnits:
          state.fleetUnits.filter((u) => u.validationState === 'DEGRADED').length +
          (activeTransport?.validationState === 'DEGRADED' ? 1 : 0),
        offlineUnits:
          state.fleetUnits.filter((u) => u.validationState === 'OFFLINE').length +
          (!activeTransport || activeTransport.validationState === 'OFFLINE' ? 1 : 0),
        totalPendingAlerts:
          state.fleetUnits.reduce((s, u) => s + u.pendingAlerts, 0) +
          state.alerts.filter((a) => a.state !== 'Acknowledged (Delivered)').length,
      },
    };
    setState((prev) => ({
      ...prev,
      snapshots: [snap, ...prev.snapshots].slice(0, 15),
    }));
    return snap;
  }, [
    activeCorridor.id,
    activeCorridor.name,
    activeWaypoint.mileLabel,
    state,
    activeTransport,
    activeEsim.name,
    sim,
    predictiveForecast,
    esimBudgetSummary,
  ]);

  const saveAiReport = useCallback((report: AiDiagnosticResult) => {
    setState((prev) => ({
      ...prev,
      aiReports: [report, ...prev.aiReports].slice(0, 12),
    }));
  }, []);

  const appendAiChat = useCallback((turns: AiChatTurn[]) => {
    setState((prev) => ({
      ...prev,
      aiChat: [...prev.aiChat, ...turns].slice(-30),
    }));
  }, []);

  const clearAiChat = useCallback(() => {
    setState((prev) => ({ ...prev, aiChat: [] }));
  }, []);

  const resetAllData = useCallback(() => {
    const fresh = createInitialState();
    setState(fresh);
    setHistory([]);
    setTick(0);
    setCommittedTransportId(null);
    setSwitchingToEsimId(null);
    setSwitchRemainingSec(0);
    setTttCount(0);
    setPreAuthSession(null);
    tttChallengerRef.current = { id: null, count: 0, lastTick: -1 };
    switchTimestampsRef.current = [];
    lastSuppressedLogRef.current = '';
    lastAutoPreAuthKeyRef.current = '';
  }, []);

  const hysteresisStatus: HysteresisLiveStatus = useMemo(() => {
    const handoversLastMin = switchTimestampsRef.current.filter((t) => nowMs - t < 60000).length;
    const dwellRemainingSec = state.handoverMetrics.lastSwitchAtMs
      ? Math.max(0, state.hysteresis.minDwellSec - (nowMs - state.handoverMetrics.lastSwitchAtMs) / 1000)
      : 0;
    const current = sim.transports.find((t) => t.id === committedTransportId) ?? null;
    const challenger =
      sim.transports.find((t) => t.id === sim.recommendedId && t.id !== committedTransportId) ?? null;

    const scoreDelta = challenger && current ? challenger.score - current.score : 0;
    const dbmDelta = challenger && current ? challenger.signalDbm - current.signalDbm : 0;

    let gateState: HysteresisLiveStatus['gateState'] = 'stable';
    if (current && current.signalDbm <= state.hysteresis.emergencyFloorDbm) {
      gateState = 'emergency-bypass';
    } else if (challenger) {
      if (handoversLastMin >= state.hysteresis.maxHandoversPerMin) {
        gateState = 'rate-limited';
      } else if (dwellRemainingSec > 0) {
        gateState = 'dwell-blocked';
      } else if (scoreDelta < state.hysteresis.scoreMargin) {
        gateState = 'margin-blocked';
      } else if (dbmDelta < state.hysteresis.dbmHysteresis) {
        gateState = 'dbm-blocked';
      } else if (tttCount < state.hysteresis.recoveryConfirmTicks) {
        gateState = 'ttt-pending';
      }
    }

    return {
      gateState,
      challengerName: challenger?.name ?? null,
      scoreDelta,
      dbmDelta,
      dwellRemainingSec,
      tttCount,
      tttTarget: state.hysteresis.recoveryConfirmTicks,
      handoversLastMin,
    };
  }, [
    nowMs,
    state.handoverMetrics.lastSwitchAtMs,
    state.hysteresis,
    sim.transports,
    sim.recommendedId,
    committedTransportId,
    tttCount,
  ]);

  const pendingAlertCount = useMemo(
    () => state.alerts.filter((a) => a.state !== 'Acknowledged (Delivered)').length,
    [state.alerts]
  );

  const watchdogRemainingSec = useMemo(() => {
    if (state.watchdogIntervalSec <= 0) return null;
    const elapsed = (nowMs - state.lastCheckInAtMs) / 1000;
    return Math.max(0, Math.ceil(state.watchdogIntervalSec - elapsed));
  }, [state.watchdogIntervalSec, state.lastCheckInAtMs, nowMs]);

  return {
    state,
    tick,
    nowMs,
    simPaused,
    setSimPaused,
    transports: sim.transports,
    activeTransport,
    activeCorridor,
    activeWaypoint,
    activeEsim,
    internetAvailable: sim.internetAvailable,
    satelliteSmsReady: sim.satelliteSmsReady,
    history,
    switchingToEsimId,
    switchRemainingSec,
    pendingAlertCount,
    watchdogRemainingSec,
    hysteresisStatus,
    preAuthSession,
    predictiveForecast,
    esimBudgetSummary,
    selectCorridor,
    jumpToWaypoint,
    toggleRoutePlayback,
    toggleDisruption,
    setSkyObstruction,
    setBatteryPct,
    setPolicyWeights,
    setHysteresis,
    setPredictiveConfig,
    triggerManualPreAuth,
    cancelPreAuth,
    clearTransitionHistory,
    setRoamingBudgetUsd,
    resetEsimUsage,
    toggleMeshMotion,
    toggleFleetUnitOutage,
    pingFleetUnit,
    setWatchdogInterval,
    toggleGuardrail,
    toggleInternetOffline,
    switchEsimProfile,
    toggleMeshNode,
    sendMeshDispatch,
    enqueueGuardianAlert,
    checkInSafeNow,
    retryAlertNow,
    clearDeliveredAlerts,
    captureSnapshot,
    saveAiReport,
    appendAiChat,
    clearAiChat,
    resetAllData,
  };
}
