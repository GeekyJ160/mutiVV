import type {
  CorridorScenario,
  EsimProfile,
  GuardianAlert,
  MeshDispatch,
  MeshNode,
  PersistedMultiverseState,
  PolicyGuardrails,
  PolicyWeights,
} from '../types/multiverse';

export const CORRIDOR_SCENARIOS: CorridorScenario[] = [
  {
    id: 'mountain-pass',
    name: 'Interstate Mountain Pass',
    region: 'I-80 Donner Corridor, CA/NV',
    mileageNote: 'MM 162–188 · Elevation 2,140 m',
    description: 'Rapid macro-cell dropoffs between ridgelines with brief open-sky plateaus suited for LEO satellite fallback.',
    skyObstruction: 'mountain-canyon',
    batteryPct: 68,
    activeDisruptions: ['rural-deadzone'],
    meshDensity: 3,
  },
  {
    id: 'urban-canyon',
    name: 'Urban Concrete Canyon',
    region: 'Downtown Freight Loop',
    mileageNote: 'District 4 · Night Patrol',
    description: 'Strong primary 5G cells disrupted by steel overpasses, garage tunnels, and intermittent Helium Wi-Fi offload zones.',
    skyObstruction: 'steel-cab',
    batteryPct: 82,
    activeDisruptions: [],
    meshDensity: 4,
  },
  {
    id: 'rural-patrol',
    name: 'Remote Rural Patrol',
    region: 'Highway 50 Perimeter Sector',
    mileageNote: 'Sector B · Unattended Sites',
    description: 'Sparse terrestrial coverage with clear overhead sky view, elevated modem power draw, and nearby security vehicle mesh.',
    skyObstruction: 'open-sky',
    batteryPct: 49,
    activeDisruptions: ['rural-deadzone'],
    meshDensity: 3,
  },
  {
    id: 'warehouse-yard',
    name: 'Warehouse Yard Dock',
    region: 'Inland Logistics Terminal 7',
    mileageNote: 'Gate A–D · Private Core Active',
    description: 'High-stability local private cellular/Wi-Fi core (Open5GS / Magma pattern) with minimal public carrier roaming.',
    skyObstruction: 'open-sky',
    batteryPct: 91,
    activeDisruptions: ['yard-wifi-range'],
    meshDensity: 5,
  },
];

export const DISRUPTION_CATALOG = [
  {
    id: 'tunnel-loss' as const,
    label: 'Tunnel / Underpass',
    note: 'Drops cellular, Wi-Fi, and satellite line-of-sight simultaneously.',
  },
  {
    id: 'carrier-outage' as const,
    label: 'Primary Carrier Outage',
    note: 'Simulates macro tower core failure forcing partner backup failover.',
  },
  {
    id: 'dense-canopy' as const,
    label: 'Dense Canopy',
    note: 'Attenuates terrestrial mid-band and degrades direct-to-cell LEO.',
  },
  {
    id: 'rural-deadzone' as const,
    label: 'Rural Coverage Gap',
    note: 'Weak terrestrial towers; tests Satellite Bridge and Alert Queue holds.',
  },
  {
    id: 'yard-wifi-range' as const,
    label: 'Yard Core / Wi-Fi In Range',
    note: 'Brings Helium offload and Open5GS/Magma private yard core online.',
  },
];

export const ESIM_PROFILES: EsimProfile[] = [
  {
    id: 'mvno-primary',
    name: 'Multiverse Primary MVNO',
    partner: 'Tier-1 Wholesale Partner A',
    architecture: 'Commercial 5G SA/NSA Core',
    role: 'Default macro-highway data and voice route',
    coverageNote: 'Broad interstate corridor coverage; congested near dense urban stadiums and terminals.',
    roamingCapGb: 30,
    usedGb: 11.4,
    costLabel: '$1.80 / GB wholesale',
    switchDelaySec: 3.5,
    requiresCommercialAgreement: true,
    linkedTransportId: 'primary-5g',
  },
  {
    id: 'partner-backup',
    name: 'Backup Roaming Partner',
    partner: 'Tier-1 Wholesale Partner B',
    architecture: 'Multi-Network Fallback (Google Fi pattern)',
    role: 'Automatic secondary cellular profile when Partner A drops',
    coverageNote: 'Stronger low-band rural propagation; higher per-GB roaming surcharge when outside home footprint.',
    roamingCapGb: 12,
    usedGb: 4.8,
    costLabel: '$3.40 / GB roaming',
    switchDelaySec: 4.2,
    requiresCommercialAgreement: true,
    linkedTransportId: 'partner-lte',
  },
  {
    id: 'helium-offload',
    name: 'Community Wi-Fi Offload',
    partner: 'Helium-Style Passpoint Network',
    architecture: 'Hotspot 2.0 / Passpoint Auth',
    role: 'Opportunistic low-cost offload at fuel stops and metro corridors',
    coverageNote: 'Zero macro-tower cost when authorized hotspots are nearby; unsuitable during highway transit.',
    roamingCapGb: 100,
    usedGb: 22.9,
    costLabel: '$0.25 / GB offload',
    switchDelaySec: 1.8,
    requiresCommercialAgreement: true,
    linkedTransportId: 'helium-wifi',
  },
  {
    id: 'private-yard-core',
    name: 'Terminal Private Core',
    partner: 'Open5GS / Magma Private LTE',
    architecture: 'Open-Source Packet Core (CBRS / Band 48)',
    role: 'Fleet yard check-in, gate security cameras, and bulkhead telemetry',
    coverageNote: 'Dedicated campus spectrum managed by the fleet operator; hands back to public eSIM exiting Gate D.',
    roamingCapGb: 250,
    usedGb: 64.2,
    costLabel: 'Operator-owned',
    switchDelaySec: 2.6,
    requiresCommercialAgreement: false,
    linkedTransportId: 'yard-core',
  },
];

export const INITIAL_MESH_NODES: MeshNode[] = [
  {
    id: 'unit-12',
    callsign: 'Unit-12',
    role: 'Tractor',
    x: 34,
    y: 32,
    batteryPct: 76,
    distanceMeters: 210,
    online: true,
    hasInternetUplink: false,
  },
  {
    id: 'sec-07',
    callsign: 'Sec-07',
    role: 'Security',
    x: 68,
    y: 36,
    batteryPct: 58,
    distanceMeters: 340,
    online: true,
    hasInternetUplink: false,
  },
  {
    id: 'esc-03',
    callsign: 'Esc-03',
    role: 'Escort',
    x: 54,
    y: 72,
    batteryPct: 64,
    distanceMeters: 290,
    online: true,
    hasInternetUplink: false,
  },
  {
    id: 'unit-19',
    callsign: 'Unit-19',
    role: 'Tractor',
    x: 24,
    y: 70,
    batteryPct: 41,
    distanceMeters: 480,
    online: true,
    hasInternetUplink: false,
  },
  {
    id: 'yard-gate',
    callsign: 'Yard-Gate-A',
    role: 'Yard Gate',
    x: 82,
    y: 66,
    batteryPct: 100,
    distanceMeters: 690,
    online: true,
    hasInternetUplink: true,
  },
];

export const DEFAULT_POLICY_WEIGHTS: PolicyWeights = {
  speed: 45,
  stability: 85,
  cost: 55,
  battery: 65,
};

export const DEFAULT_GUARDRAILS: PolicyGuardrails = {
  avoidRoamingAboveCap: true,
  batterySaverBelow20: true,
  requireSkyViewForSat: true,
};

export const ECOSYSTEM_REFERENCES = [
  {
    name: 'Google Fi',
    role: 'Multi-network cellular & Wi-Fi switching',
    note: 'Demonstrates automatic switching across partner carriers and Wi-Fi on eligible hardware.',
  },
  {
    name: 'Helium',
    role: 'Community Wi-Fi offload',
    note: 'Adds distributed Passpoint hotspots alongside traditional licensed carrier towers.',
  },
  {
    name: 'Magma & Open5GS',
    role: 'Open-source mobile packet cores',
    note: 'Enables private yard/campus LTE & 5G cores without building a nationwide network from scratch.',
  },
  {
    name: 'T-Satellite (Starlink)',
    role: 'Direct-to-cell LEO satellite bridge',
    note: 'Provides SMS/MMS/GPS/911 and low-bandwidth (~4 Mbps peak) safety connectivity when sky view is clear.',
  },
];

function nowIso() {
  return new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function createInitialState(): PersistedMultiverseState {
  const ts = nowIso();
  const initialAlerts: GuardianAlert[] = [
    {
      id: 'alt-seed-1',
      createdAt: ts,
      priority: 'Check-in',
      message: 'Entered Donner corridor MM 168. Reefer seal intact, fuel 62%.',
      locationLabel: 'I-80 EB · MM 168',
      state: 'Acknowledged (Delivered)',
      deliveredVia: 'Multiverse Primary MVNO',
      retryCount: 1,
      lastUpdated: ts,
      attempts: [
        {
          timestamp: ts,
          transportName: 'Multiverse Primary MVNO',
          outcome: 'HTTP 202 accepted by dispatch endpoint',
        },
      ],
    },
  ];

  const initialDispatches: MeshDispatch[] = [
    {
      id: 'msg-seed-1',
      timestamp: ts,
      category: 'Hazard',
      message: 'Black ice reported eastbound lane 2 past turnoff 174.',
      targetCallsign: 'Yard-Gate-A',
      hopPath: ['Cab-04', 'Sec-07', 'Yard-Gate-A'],
      hops: 2,
      deliveryState: 'Uplink Synced',
      batteryNote: 'Short burst BLE/Wi-Fi Direct (~14 mW)',
    },
  ];

  return {
    version: 1,
    corridorId: 'mountain-pass',
    skyObstruction: 'mountain-canyon',
    activeDisruptions: ['rural-deadzone'],
    batteryPct: 68,
    policyWeights: DEFAULT_POLICY_WEIGHTS,
    guardrails: DEFAULT_GUARDRAILS,
    activeEsimId: 'mvno-primary',
    internetOverrideOffline: false,
    meshNodes: INITIAL_MESH_NODES,
    meshDispatches: initialDispatches,
    alerts: initialAlerts,
    eventLog: [
      {
        id: 'evt-seed-1',
        timestamp: ts,
        callback: 'onAvailable',
        transportName: 'Multiverse Primary MVNO',
        summary: 'Default cellular route attached; awaiting NET_CAPABILITY_VALIDATED.',
        severity: 'info',
      },
      {
        id: 'evt-seed-2',
        timestamp: ts,
        callback: 'onCapabilitiesChanged',
        transportName: 'Multiverse Primary MVNO',
        summary: 'NET_CAPABILITY_VALIDATED confirmed; active corridor telemetry running.',
        severity: 'ok',
      },
    ],
    snapshots: [],
    aiReports: [],
    aiChat: [],
  };
}
