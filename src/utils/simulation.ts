import type {
  DisruptionId,
  LinkValidationState,
  MeshNode,
  PolicyGuardrails,
  PolicyWeights,
  SkyObstruction,
  TransportId,
  TransportLink,
} from '../types/multiverse';

export interface SimInputs {
  tick: number;
  skyObstruction: SkyObstruction;
  disruptions: DisruptionId[];
  batteryPct: number;
  activeEsimId: string;
  internetOverrideOffline: boolean;
  weights: PolicyWeights;
  guardrails: PolicyGuardrails;
  meshNodes: MeshNode[];
  switchingToEsimId: string | null;
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function wave(tick: number, phase: number, amp: number) {
  return Math.sin(tick * 0.48 + phase) * amp + Math.cos(tick * 0.21 + phase * 1.3) * (amp * 0.45);
}

export function getSkyMetrics(obstruction: SkyObstruction, inTunnel: boolean) {
  if (inTunnel) {
    return {
      losPct: 0,
      label: 'Blocked (Tunnel)',
      satState: 'OFFLINE' as LinkValidationState,
      smsReady: false,
      dataReady: false,
      maxMbps: 0,
      batteryMultiplier: 2.3,
      note: 'Zero overhead sky view. Modem searching increases battery draw sharply.',
    };
  }
  switch (obstruction) {
    case 'open-sky':
      return {
        losPct: 96,
        label: 'Clear Horizon',
        satState: 'VALIDATED' as LinkValidationState,
        smsReady: true,
        dataReady: true,
        maxMbps: 3.8,
        batteryMultiplier: 1.45,
        note: 'Direct-to-cell LEO lock stable. SMS/MMS/GPS/911 ready plus constrained ~4 Mbps data.',
      };
    case 'tree-canopy':
      return {
        losPct: 52,
        label: 'Partial Canopy',
        satState: 'DEGRADED' as LinkValidationState,
        smsReady: true,
        dataReady: false,
        maxMbps: 0.4,
        batteryMultiplier: 1.9,
        note: 'Foliage interrupts continuous data packets. Queued SMS/location bursts can still slip through.',
      };
    case 'mountain-canyon':
      return {
        losPct: 38,
        label: 'Narrow Ridge Window',
        satState: 'DEGRADED' as LinkValidationState,
        smsReady: true,
        dataReady: false,
        maxMbps: 0.25,
        batteryMultiplier: 2.05,
        note: 'Brief pass windows between terrain ridges. Expect queued delays on emergency texts.',
      };
    case 'steel-cab':
      return {
        losPct: 14,
        label: 'Obstructed (Roof / Urban)',
        satState: 'OFFLINE' as LinkValidationState,
        smsReady: false,
        dataReady: false,
        maxMbps: 0,
        batteryMultiplier: 2.2,
        note: 'Direct-to-cell degrades or disconnects inside steel roofs, garages, or concrete canyons.',
      };
  }
}

export function computeTransports(inputs: SimInputs): {
  transports: TransportLink[];
  recommendedId: TransportId | null;
  internetAvailable: boolean;
  satelliteSmsReady: boolean;
} {
  const {
    tick,
    skyObstruction,
    disruptions,
    batteryPct,
    activeEsimId,
    internetOverrideOffline,
    weights,
    guardrails,
    meshNodes,
    switchingToEsimId,
  } = inputs;

  const has = (d: DisruptionId) => disruptions.includes(d);
  const inTunnel = has('tunnel-loss');
  const carrierOutage = has('carrier-outage');
  const canopy = has('dense-canopy');
  const deadzone = has('rural-deadzone');
  const yardRange = has('yard-wifi-range');
  const sky = getSkyMetrics(skyObstruction, inTunnel);
  const onlineMeshCount = meshNodes.filter((n) => n.online).length;
  const meshHasGateway = meshNodes.some((n) => n.online && n.hasInternetUplink);

  // 1. Primary 5G MVNO
  let p5Signal = -78 + wave(tick, 0.2, 4);
  let p5Down = 84 + wave(tick, 0.6, 12);
  let p5Up = 22 + wave(tick, 1.1, 4);
  let p5Latency = 32 + wave(tick, 0.4, 5);
  let p5Loss = 0.4;
  let p5State: LinkValidationState = 'VALIDATED';
  let p5Note = 'Validated terrestrial macro link.';

  if (deadzone) {
    p5Signal -= 28;
    p5Down = Math.max(0.8, p5Down * 0.08 + wave(tick, 0.3, 1.2));
    p5Up = Math.max(0.2, p5Up * 0.1);
    p5Latency += 128;
    p5Loss = 14.5;
    p5State = 'DEGRADED';
    p5Note = 'Fringe tower reception; frequent packet retries.';
  }
  if (canopy) {
    p5Signal -= 12;
    p5Down *= 0.45;
    p5Latency += 38;
    p5Loss += 5;
    if (p5State === 'VALIDATED') {
      p5State = 'DEGRADED';
      p5Note = 'Dense foliage attenuation on mid-band 5G.';
    }
  }
  if (inTunnel || carrierOutage || internetOverrideOffline) {
    p5Signal = -124;
    p5Down = 0;
    p5Up = 0;
    p5Latency = 0;
    p5Loss = 100;
    p5State = 'OFFLINE';
    p5Note = inTunnel
      ? 'No tower line-of-sight inside tunnel.'
      : carrierOutage
      ? 'Primary carrier core outage detected.'
      : 'Manual offline test mode active.';
  } else if (switchingToEsimId === 'mvno-primary') {
    p5State = 'CONNECTING';
    p5Down = 0;
    p5Up = 0;
    p5Note = 'Modem tearing down old profile & negotiating eSIM attach.';
  } else if (activeEsimId === 'mvno-primary' && p5State === 'VALIDATED') {
    p5Down *= 1.08;
    p5Note = 'Active primary eSIM profile (NET_CAPABILITY_VALIDATED).';
  }

  // 2. Partner Backup LTE (Low-band fallback)
  let lteSignal = -84 + wave(tick, 1.9, 3.5);
  let lteDown = 26 + wave(tick, 2.2, 5);
  let lteUp = 8.5 + wave(tick, 2.6, 2);
  let lteLatency = 54 + wave(tick, 1.7, 7);
  let lteLoss = 0.9;
  let lteState: LinkValidationState = 'VALIDATED';
  let lteNote = 'Low-band partner roaming ready.';

  if (deadzone) {
    lteSignal -= 14;
    lteDown = Math.max(2.1, lteDown * 0.34);
    lteUp = Math.max(0.8, lteUp * 0.3);
    lteLatency += 58;
    lteLoss = 4.2;
    lteNote = 'Low-band 700 MHz reaches farther across corridor gap.';
  }
  if (canopy) {
    lteSignal -= 7;
    lteDown *= 0.72;
    lteLatency += 18;
    lteLoss += 1.8;
    if (deadzone) {
      lteState = 'DEGRADED';
    }
  }
  if (inTunnel || internetOverrideOffline) {
    lteSignal = -124;
    lteDown = 0;
    lteUp = 0;
    lteLatency = 0;
    lteLoss = 100;
    lteState = 'OFFLINE';
    lteNote = inTunnel ? 'Lost in tunnel bore.' : 'Manual offline test mode active.';
  } else if (switchingToEsimId === 'partner-backup') {
    lteState = 'CONNECTING';
    lteDown = 0;
    lteUp = 0;
    lteNote = 'Switching active data SIM; transient socket reset expected.';
  } else if (activeEsimId === 'partner-backup' && lteState === 'VALIDATED') {
    lteNote = 'Active backup eSIM profile (Google Fi-style fallback).';
  }

  // 3. Helium Community Wi-Fi
  let hwSignal = yardRange && !inTunnel && !internetOverrideOffline ? -63 + wave(tick, 0.8, 3) : -118;
  let hwDown = yardRange && !inTunnel && !internetOverrideOffline ? 62 + wave(tick, 1.2, 8) : 0;
  let hwUp = yardRange && !inTunnel && !internetOverrideOffline ? 18 + wave(tick, 1.4, 3) : 0;
  let hwLatency = yardRange && !inTunnel && !internetOverrideOffline ? 24 + wave(tick, 0.5, 4) : 0;
  let hwState: LinkValidationState = yardRange && !inTunnel && !internetOverrideOffline ? 'VALIDATED' : 'OFFLINE';
  let hwNote =
    hwState === 'VALIDATED'
      ? 'Authorized Passpoint hotspot in range; low-cost offload.'
      : 'No participating community hotspot within Wi-Fi range.';
  if (switchingToEsimId === 'helium-offload' && hwState === 'VALIDATED') {
    hwState = 'CONNECTING';
    hwDown = 0;
    hwNote = 'Authenticating Passpoint Hotspot 2.0 session.';
  }

  // 4. Open5GS / Magma Private Yard Core
  let ycSignal = yardRange && !inTunnel && !internetOverrideOffline ? -59 + wave(tick, 3.1, 2) : -122;
  let ycDown = yardRange && !inTunnel && !internetOverrideOffline ? 112 + wave(tick, 3.3, 9) : 0;
  let ycUp = yardRange && !inTunnel && !internetOverrideOffline ? 42 + wave(tick, 3.0, 5) : 0;
  let ycLatency = yardRange && !inTunnel && !internetOverrideOffline ? 16 + wave(tick, 2.8, 2) : 0;
  let ycState: LinkValidationState = yardRange && !inTunnel && !internetOverrideOffline ? 'VALIDATED' : 'OFFLINE';
  let ycNote =
    ycState === 'VALIDATED'
      ? 'Private Open5GS/Magma campus LTE active inside terminal perimeter.'
      : 'Outside terminal CBRS perimeter.';
  if (switchingToEsimId === 'private-yard-core' && ycState === 'VALIDATED') {
    ycState = 'CONNECTING';
    ycDown = 0;
    ycNote = 'Handing session into private packet core.';
  }

  // 5. T-Satellite LEO Direct-to-Cell
  const satAllowed = !internetOverrideOffline && !inTunnel;
  let satSignal = satAllowed ? -112 + sky.losPct * 0.16 + wave(tick, 4.2, 2.2) : -125;
  let satDown = satAllowed && sky.dataReady ? Math.max(0.4, sky.maxMbps + wave(tick, 4.0, 0.5)) : 0;
  let satUp = satAllowed && sky.dataReady ? 0.9 + wave(tick, 4.5, 0.2) : 0;
  let satLatency = satAllowed && sky.smsReady ? 620 + Math.round(wave(tick, 4.1, 80)) : 0;
  let satState: LinkValidationState = internetOverrideOffline ? 'OFFLINE' : sky.satState;
  let satNote = internetOverrideOffline ? 'Manual offline test mode active.' : sky.note;
  if (satAllowed && canopy && satState === 'VALIDATED') {
    satState = 'DEGRADED';
    satDown *= 0.2;
    satNote = 'Overhead canopy weakens LEO direct-to-cell signal; SMS prioritized.';
  }

  // 6. Local Community Mesh
  const meshOnline = onlineMeshCount > 0;
  const meshState: LinkValidationState = meshOnline
    ? meshHasGateway && !internetOverrideOffline && !inTunnel
      ? 'VALIDATED'
      : 'DEGRADED'
    : 'OFFLINE';
  const meshNote = !meshOnline
    ? 'No participating devices within local radio range.'
    : meshHasGateway && !internetOverrideOffline && !inTunnel
    ? `${onlineMeshCount} peers active · Yard-Gate uplink reachable for store-and-forward.`
    : `${onlineMeshCount} peers active · Local offline relay only (no internet uplink).`;

  const transports: TransportLink[] = [
    {
      id: 'primary-5g',
      name: 'Multiverse Primary MVNO',
      provider: 'Partner A · 5G SA/NSA',
      category: 'cellular',
      supportsInternet: true,
      supportsSmsEmergency: true,
      signalDbm: Math.round(clamp(p5Signal, -125, -50)),
      downMbps: Number(Math.max(0, p5Down).toFixed(1)),
      upMbps: Number(Math.max(0, p5Up).toFixed(1)),
      latencyMs: Math.round(Math.max(0, p5Latency)),
      packetLossPct: Number(clamp(p5Loss, 0, 100).toFixed(1)),
      costPerGbUsd: 1.8,
      batteryDrainMw: p5State === 'OFFLINE' ? 420 : p5State === 'DEGRADED' ? 680 : 390,
      roaming: false,
      validationState: p5State,
      score: 0,
      statusNote: p5Note,
    },
    {
      id: 'partner-lte',
      name: 'Backup Roaming Partner',
      provider: 'Partner B · Low-Band LTE',
      category: 'cellular',
      supportsInternet: true,
      supportsSmsEmergency: true,
      signalDbm: Math.round(clamp(lteSignal, -125, -50)),
      downMbps: Number(Math.max(0, lteDown).toFixed(1)),
      upMbps: Number(Math.max(0, lteUp).toFixed(1)),
      latencyMs: Math.round(Math.max(0, lteLatency)),
      packetLossPct: Number(clamp(lteLoss, 0, 100).toFixed(1)),
      costPerGbUsd: 3.4,
      batteryDrainMw: lteState === 'OFFLINE' ? 360 : lteState === 'DEGRADED' ? 540 : 310,
      roaming: true,
      validationState: lteState,
      score: 0,
      statusNote: lteNote,
    },
    {
      id: 'helium-wifi',
      name: 'Helium Community Wi-Fi',
      provider: 'Passpoint Offload',
      category: 'wifi',
      supportsInternet: true,
      supportsSmsEmergency: false,
      signalDbm: Math.round(clamp(hwSignal, -125, -45)),
      downMbps: Number(Math.max(0, hwDown).toFixed(1)),
      upMbps: Number(Math.max(0, hwUp).toFixed(1)),
      latencyMs: Math.round(Math.max(0, hwLatency)),
      packetLossPct: hwState === 'VALIDATED' ? 0.3 : 100,
      costPerGbUsd: 0.25,
      batteryDrainMw: hwState === 'VALIDATED' ? 185 : 95,
      roaming: false,
      validationState: hwState,
      score: 0,
      statusNote: hwNote,
    },
    {
      id: 'yard-core',
      name: 'Terminal Private Core',
      provider: 'Open5GS / Magma · CBRS',
      category: 'private-core',
      supportsInternet: true,
      supportsSmsEmergency: false,
      signalDbm: Math.round(clamp(ycSignal, -125, -45)),
      downMbps: Number(Math.max(0, ycDown).toFixed(1)),
      upMbps: Number(Math.max(0, ycUp).toFixed(1)),
      latencyMs: Math.round(Math.max(0, ycLatency)),
      packetLossPct: ycState === 'VALIDATED' ? 0.1 : 100,
      costPerGbUsd: 0,
      batteryDrainMw: ycState === 'VALIDATED' ? 240 : 60,
      roaming: false,
      validationState: ycState,
      score: 0,
      statusNote: ycNote,
    },
    {
      id: 'satellite-leo',
      name: 'Satellite Bridge (LEO)',
      provider: 'T-Satellite · Direct-to-Cell',
      category: 'satellite',
      supportsInternet: satAllowed && sky.dataReady && !canopy,
      supportsSmsEmergency: satAllowed && sky.smsReady,
      signalDbm: Math.round(clamp(satSignal, -125, -85)),
      downMbps: Number(Math.max(0, satDown).toFixed(2)),
      upMbps: Number(Math.max(0, satUp).toFixed(2)),
      latencyMs: Math.round(Math.max(0, satLatency)),
      packetLossPct: satState === 'VALIDATED' ? 4.5 : satState === 'DEGRADED' ? 28 : 100,
      costPerGbUsd: 9.5,
      batteryDrainMw: Math.round(480 * sky.batteryMultiplier),
      roaming: false,
      validationState: satState,
      score: 0,
      statusNote: satNote,
    },
    {
      id: 'local-mesh',
      name: 'Community Mesh Relay',
      provider: 'BLE / Wi-Fi Direct Peer Hops',
      category: 'mesh',
      supportsInternet: meshHasGateway && !internetOverrideOffline && !inTunnel,
      supportsSmsEmergency: false,
      signalDbm: meshOnline ? -74 : -125,
      downMbps: meshOnline ? 0.6 : 0,
      upMbps: meshOnline ? 0.4 : 0,
      latencyMs: meshOnline ? 145 : 0,
      packetLossPct: meshOnline ? 8.2 : 100,
      costPerGbUsd: 0,
      batteryDrainMw: meshOnline ? 140 : 40,
      roaming: false,
      validationState: meshState,
      score: 0,
      statusNote: meshNote,
    },
  ];

  // Score transports according to Smart Connect policy weights + guardrails
  const totalW = Math.max(1, weights.speed + weights.stability + weights.cost + weights.battery);
  for (const t of transports) {
    if (t.validationState === 'OFFLINE' || t.validationState === 'CONNECTING') {
      t.score = 0;
      continue;
    }
    const speedNorm = clamp(t.downMbps / 100, 0, 1) * 100;
    const stabBase = t.validationState === 'VALIDATED' ? 92 : 42;
    const stabilityNorm = clamp(stabBase - t.packetLossPct * 1.4 - t.latencyMs / 25, 0, 100);
    const costNorm = clamp(100 - t.costPerGbUsd * 10, 0, 100);
    const batteryNorm = clamp(100 - (t.batteryDrainMw / 1200) * 100, 0, 100);

    let score =
      (speedNorm * weights.speed +
        stabilityNorm * weights.stability +
        costNorm * weights.cost +
        batteryNorm * weights.battery) /
      totalW;

    // Bonus for actively selected eSIM profile so Smart Connect respects user preference slightly (hysteresis)
    if (
      (activeEsimId === 'mvno-primary' && t.id === 'primary-5g') ||
      (activeEsimId === 'partner-backup' && t.id === 'partner-lte') ||
      (activeEsimId === 'helium-offload' && t.id === 'helium-wifi') ||
      (activeEsimId === 'private-yard-core' && t.id === 'yard-core')
    ) {
      score += 5;
    }

    // Apply guardrails
    if (guardrails.avoidRoamingAboveCap && t.roaming) {
      score *= 0.72;
    }
    if (guardrails.batterySaverBelow20 && batteryPct <= 20 && t.batteryDrainMw > 450) {
      score *= 0.5;
    }
    if (guardrails.requireSkyViewForSat && t.id === 'satellite-leo' && sky.losPct < 40) {
      score *= 0.35;
    }
    // Keep mesh as a fallback relay rather than replacing validated broadband
    if (t.id === 'local-mesh') {
      score *= t.supportsInternet ? 0.45 : 0.25;
    }
    // Satellite is emergency fallback rather than replacing validated cellular
    if (t.id === 'satellite-leo' && (p5State === 'VALIDATED' || lteState === 'VALIDATED' || ycState === 'VALIDATED')) {
      score *= 0.32;
    }

    t.score = Math.round(clamp(score, 0, 100));
  }

  const candidates = [...transports]
    .filter((t) => t.score > 0)
    .sort((a, b) => b.score - a.score);

  const recommendedId = candidates[0]?.id ?? null;
  const internetAvailable = transports.some(
    (t) => t.supportsInternet && t.validationState === 'VALIDATED'
  );
  const satelliteSmsReady = satAllowed && sky.smsReady;

  return { transports, recommendedId, internetAvailable, satelliteSmsReady };
}

// Compute BFS shortest hop path from Cab-04 (origin) to target node
export function findMeshRoute(nodes: MeshNode[], targetCallsign: string): string[] {
  const origin = { id: 'cab-04', callsign: 'Cab-04', x: 16, y: 46 };
  const online = nodes.filter((n) => n.online);
  const target = online.find((n) => n.callsign === targetCallsign);
  if (!target) return [];

  const maxHopDist = 42; // normalized SVG radius ~ 420m radio link
  const allPoints = [origin, ...online.map((n) => ({ id: n.id, callsign: n.callsign, x: n.x, y: n.y }))];

  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  const queue: string[][] = [['Cab-04']];
  const visited = new Set<string>(['Cab-04']);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const currentName = path[path.length - 1];
    if (currentName === targetCallsign) return path;

    const currentPt = allPoints.find((p) => p.callsign === currentName);
    if (!currentPt) continue;

    for (const next of allPoints) {
      if (visited.has(next.callsign)) continue;
      if (dist(currentPt, next) <= maxHopDist) {
        visited.add(next.callsign);
        queue.push([...path, next.callsign]);
      }
    }
  }
  return [];
}

export function getMeshEdges(nodes: MeshNode[]): Array<{ from: string; to: string; x1: number; y1: number; x2: number; y2: number }> {
  const origin = { callsign: 'Cab-04', x: 16, y: 46 };
  const online = nodes.filter((n) => n.online).map((n) => ({ callsign: n.callsign, x: n.x, y: n.y }));
  const pts = [origin, ...online];
  const edges: Array<{ from: string; to: string; x1: number; y1: number; x2: number; y2: number }> = [];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) <= 42) {
        edges.push({
          from: pts[i].callsign,
          to: pts[j].callsign,
          x1: pts[i].x,
          y1: pts[i].y,
          x2: pts[j].x,
          y2: pts[j].y,
        });
      }
    }
  }
  return edges;
}
