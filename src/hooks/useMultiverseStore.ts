import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CORRIDOR_SCENARIOS,
  createInitialState,
  ESIM_PROFILES,
} from '../data/presets';
import type {
  AiChatTurn,
  AiDiagnosticResult,
  AlertPriority,
  DisruptionId,
  GuardianAlert,
  MeshDispatch,
  NetworkEventLog,
  PersistedMultiverseState,
  PolicyGuardrails,
  PolicyWeights,
  SignalSample,
  SkyObstruction,
  TelemetrySnapshot,
  TransportId,
} from '../types/multiverse';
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

function loadState(): PersistedMultiverseState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as PersistedMultiverseState;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return createInitialState();
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

export function useMultiverseStore() {
  const [state, setState] = useState<PersistedMultiverseState>(loadState);
  const [tick, setTick] = useState(0);
  const [simPaused, setSimPaused] = useState(false);
  const [switchingToEsimId, setSwitchingToEsimId] = useState<string | null>(null);
  const [switchRemainingSec, setSwitchRemainingSec] = useState(0);
  const [history, setHistory] = useState<SignalSample[]>([]);
  const prevRecommendedRef = useRef<TransportId | null>(null);
  const prevInternetRef = useRef<boolean | null>(null);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors safely
    }
  }, [state]);

  // Tick timer for simulated telemetry
  useEffect(() => {
    if (simPaused) return;
    const timer = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [simPaused]);

  // eSIM realistic switch countdown timer
  useEffect(() => {
    if (!switchingToEsimId) return;
    if (switchRemainingSec <= 0) {
      const targetProfile = ESIM_PROFILES.find((p) => p.id === switchingToEsimId);
      setSwitchingToEsimId(null);
      if (targetProfile) {
        setState((prev) => ({
          ...prev,
          activeEsimId: targetProfile.id,
          eventLog: [
            {
              id: `evt-${Date.now()}`,
              timestamp: timeStampNow(),
              callback: 'onCapabilitiesChanged' as const,
              transportName: targetProfile.name,
              summary: `NET_CAPABILITY_VALIDATED after modem attach (${targetProfile.switchDelaySec}s transition).`,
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

  const activeTransport = useMemo(
    () => sim.transports.find((t) => t.id === sim.recommendedId) ?? null,
    [sim.transports, sim.recommendedId]
  );

  const activeCorridor = useMemo(
    () =>
      CORRIDOR_SCENARIOS.find((c) => c.id === state.corridorId) ?? CORRIDOR_SCENARIOS[0],
    [state.corridorId]
  );

  const activeEsim = useMemo(
    () => ESIM_PROFILES.find((p) => p.id === state.activeEsimId) ?? ESIM_PROFILES[0],
    [state.activeEsimId]
  );

  // Append live oscilloscope sample on each tick
  useEffect(() => {
    const p5 = sim.transports.find((t) => t.id === 'primary-5g');
    const lte = sim.transports.find((t) => t.id === 'partner-lte');
    const sat = sim.transports.find((t) => t.id === 'satellite-leo');

    const sample: SignalSample = {
      tick,
      timestamp: timeStampNow(),
      activeTransportId: sim.recommendedId,
      downMbps: activeTransport?.downMbps ?? 0,
      latencyMs: activeTransport?.latencyMs ?? 0,
      signalDbm: activeTransport?.signalDbm ?? -125,
      primary5gMbps: p5?.downMbps ?? 0,
      partnerLteMbps: lte?.downMbps ?? 0,
      satMbps: sat?.downMbps ?? 0,
    };

    setHistory((prev) => [...prev.slice(-29), sample]);
  }, [tick]); // intentionally track per-tick snapshot

  // Log Smart Connect handovers & ConnectivityManager callbacks
  useEffect(() => {
    const prevRec = prevRecommendedRef.current;
    const currRec = sim.recommendedId;
    if (prevRec !== null && prevRec !== currRec) {
      const nextT = sim.transports.find((t) => t.id === currRec);
      const prevT = sim.transports.find((t) => t.id === prevRec);
      const newEvent: NetworkEventLog = currRec
        ? {
            id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: timeStampNow(),
            callback: 'handover',
            transportName: nextT?.name ?? 'Unknown',
            summary: `Switched default route from ${prevT?.name ?? 'None'} -> ${nextT?.name ?? 'Unknown'} (score ${nextT?.score ?? 0}).`,
            severity: nextT?.validationState === 'VALIDATED' ? 'ok' : 'warn',
          }
        : {
            id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: timeStampNow(),
            callback: 'onLost',
            transportName: prevT?.name ?? 'Default Route',
            summary: 'All validated links lost. Holding outgoing GuardianOS alerts offline.',
            severity: 'error',
          };

      setState((prev) => ({
        ...prev,
        eventLog: [newEvent, ...prev.eventLog].slice(0, 60),
      }));
    }
    prevRecommendedRef.current = currRec;
  }, [sim.recommendedId, sim.transports]);

  // Automatic GuardianOS Alert Retry Loop when validated connectivity returns
  useEffect(() => {
    const hadInternet = prevInternetRef.current;
    prevInternetRef.current = sim.internetAvailable;

    const canSendData = sim.internetAvailable;
    const canSendSatEmergency = sim.satelliteSmsReady;

    if (!canSendData && !canSendSatEmergency) return;

    const hasPending = state.alerts.some(
      (a) =>
        a.state === 'Queued (Offline)' ||
        a.state === 'Mesh Relay (Pending Dispatch)' ||
        a.state === 'Retrying (Validating Link)'
    );
    if (!hasPending) return;

    // Auto-flush shortly after a link returns (never silently pretending offline delivered)
    if (hadInternet === false || canSendData || canSendSatEmergency) {
      const ts = timeStampNow();
      const validatedTransport = sim.transports.find(
        (t) => t.supportsInternet && t.validationState === 'VALIDATED'
      );

      const timer = window.setTimeout(() => {
        setState((prev) => {
          let flushed = 0;
          const updatedAlerts = prev.alerts.map((alert) => {
            const isPending =
              alert.state === 'Queued (Offline)' ||
              alert.state === 'Mesh Relay (Pending Dispatch)' ||
              alert.state === 'Retrying (Validating Link)';
            if (!isPending) return alert;

            if (validatedTransport) {
              flushed += 1;
              return {
                ...alert,
                state: 'Acknowledged (Delivered)' as const,
                deliveredVia: validatedTransport.name,
                retryCount: alert.retryCount + 1,
                lastUpdated: ts,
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
              canSendSatEmergency &&
              (alert.priority === 'Emergency' || alert.priority === 'Security Escalation')
            ) {
              flushed += 1;
              return {
                ...alert,
                state: 'Acknowledged (Delivered)' as const,
                deliveredVia: 'Satellite Bridge (SMS/911)',
                retryCount: alert.retryCount + 1,
                lastUpdated: ts,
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

            return alert;
          });

          if (flushed === 0) return prev;
          return {
            ...prev,
            alerts: updatedAlerts,
            eventLog: [
              {
                id: `evt-flush-${Date.now()}`,
                timestamp: ts,
                callback: 'alertQueue' as const,
                transportName: validatedTransport?.name ?? 'Satellite Bridge (LEO)',
                summary: `Auto-retried and acknowledged ${flushed} queued GuardianOS alert${flushed > 1 ? 's' : ''}.`,
                severity: 'ok' as const,
              },
              ...prev.eventLog,
            ].slice(0, 60),
          };
        });
      }, 900);

      return () => window.clearTimeout(timer);
    }
  }, [sim.internetAvailable, sim.satelliteSmsReady, state.alerts, sim.transports]);

  const appendEvent = useCallback((evt: Omit<NetworkEventLog, 'id' | 'timestamp'>) => {
    setState((prev) => ({
      ...prev,
      eventLog: [
        { ...evt, id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: timeStampNow() },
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
      skyObstruction: scenario.skyObstruction,
      activeDisruptions: scenario.activeDisruptions,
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

  const setSkyObstruction = useCallback((skyObstruction: SkyObstruction) => {
    setState((prev) => ({ ...prev, skyObstruction }));
    appendEvent({
      callback: 'onCapabilitiesChanged',
      transportName: 'Satellite Bridge (LEO)',
      summary: `Sky obstruction changed to ${skyObstruction.replace(/-/g, ' ')}.`,
      severity: skyObstruction === 'open-sky' ? 'ok' : 'warn',
    });
  }, [appendEvent]);

  const setBatteryPct = useCallback((batteryPct: number) => {
    setState((prev) => ({ ...prev, batteryPct: Math.max(5, Math.min(100, batteryPct)) }));
  }, []);

  const setPolicyWeights = useCallback((weights: Partial<PolicyWeights>) => {
    setState((prev) => ({
      ...prev,
      policyWeights: { ...prev.policyWeights, ...weights },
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

  const switchEsimProfile = useCallback(
    (profileId: string) => {
      if (profileId === state.activeEsimId || switchingToEsimId) return;
      const profile = ESIM_PROFILES.find((p) => p.id === profileId);
      if (!profile) return;
      setSwitchingToEsimId(profileId);
      setSwitchRemainingSec(profile.switchDelaySec);
      appendEvent({
        callback: 'esimSwitch',
        transportName: profile.name,
        summary: `Tearing down prior data socket; attaching ${profile.name} (~${profile.switchDelaySec}s modem window).`,
        severity: 'warn',
      });
    },
    [state.activeEsimId, switchingToEsimId, appendEvent]
  );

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
        batteryNote: hopPath.length > 0 ? `Relayed via ${hopPath.length - 1} hop${hopPath.length - 1 === 1 ? '' : 's'} (~14 mW)` : 'Held in local flash buffer',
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
      const validatedNet = sim.transports.find(
        (t) => t.supportsInternet && t.validationState === 'VALIDATED'
      );
      const meshRoute = findMeshRoute(state.meshNodes, 'Yard-Gate-A');

      let initialState: GuardianAlert['state'] = 'Queued (Offline)';
      let deliveredVia: string | null = null;
      let outcome = 'No validated terrestrial or satellite uplink. Stored locally for automatic retry.';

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
        outcome = `Relayed locally via ${meshRoute.join(' -> ')}. Still awaiting internet uplink acknowledgment.`;
      }

      const newAlert: GuardianAlert = {
        id: `alt-${Date.now()}`,
        createdAt: ts,
        priority: payload.priority,
        message: payload.message.trim(),
        locationLabel: payload.locationLabel?.trim() || activeCorridor.mileageNote,
        state: initialState,
        deliveredVia,
        retryCount: 1,
        lastUpdated: ts,
        attempts: [
          {
            timestamp: ts,
            transportName: deliveredVia ?? (payload.viaMesh && meshRoute.length > 0 ? 'Community Mesh' : 'Offline Buffer'),
            outcome,
          },
        ],
      };

      setState((prev) => ({
        ...prev,
        alerts: [newAlert, ...prev.alerts].slice(0, 50),
        eventLog: [
          {
            id: `evt-alt-${Date.now()}`,
            timestamp: ts,
            callback: 'alertQueue' as const,
            transportName: 'GuardianOS',
            summary: `${payload.priority} alert ${initialState}.`,
            severity: initialState === 'Acknowledged (Delivered)' ? ('ok' as const) : ('warn' as const),
          },
          ...prev.eventLog,
        ].slice(0, 60),
      }));

      return newAlert;
    },
    [sim.transports, sim.satelliteSmsReady, state.meshNodes, activeCorridor.mileageNote]
  );

  const retryAlertNow = useCallback(
    (alertId: string) => {
      const ts = timeStampNow();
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
          return {
            ...a,
            state: 'Queued (Offline)',
            retryCount: a.retryCount + 1,
            lastUpdated: ts,
            attempts: [
              {
                timestamp: ts,
                transportName: 'Retry Scheduler',
                outcome: 'No validated uplink available. Alert remains queued safely offline.',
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

  const captureSnapshot = useCallback((): TelemetrySnapshot => {
    const snap: TelemetrySnapshot = {
      id: `snap-${Date.now()}`,
      capturedAt: new Date().toISOString(),
      corridorName: activeCorridor.name,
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
    };
    setState((prev) => ({
      ...prev,
      snapshots: [snap, ...prev.snapshots].slice(0, 15),
    }));
    return snap;
  }, [activeCorridor.name, state, activeTransport, activeEsim.name, sim]);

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
    setSwitchingToEsimId(null);
    setSwitchRemainingSec(0);
  }, []);

  const pendingAlertCount = useMemo(
    () => state.alerts.filter((a) => a.state !== 'Acknowledged (Delivered)').length,
    [state.alerts]
  );

  return {
    state,
    tick,
    simPaused,
    setSimPaused,
    transports: sim.transports,
    activeTransport,
    activeCorridor,
    activeEsim,
    internetAvailable: sim.internetAvailable,
    satelliteSmsReady: sim.satelliteSmsReady,
    history,
    switchingToEsimId,
    switchRemainingSec,
    pendingAlertCount,
    selectCorridor,
    toggleDisruption,
    setSkyObstruction,
    setBatteryPct,
    setPolicyWeights,
    toggleGuardrail,
    toggleInternetOffline,
    switchEsimProfile,
    toggleMeshNode,
    sendMeshDispatch,
    enqueueGuardianAlert,
    retryAlertNow,
    clearDeliveredAlerts,
    captureSnapshot,
    saveAiReport,
    appendAiChat,
    clearAiChat,
    resetAllData,
  };
}
