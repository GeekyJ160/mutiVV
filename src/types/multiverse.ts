export type LayerView = 'smart-connect' | 'esim' | 'satellite' | 'mesh' | 'network-ai';

export type TransportId =
  | 'primary-5g'
  | 'partner-lte'
  | 'helium-wifi'
  | 'yard-core'
  | 'satellite-leo'
  | 'local-mesh';

export type LinkValidationState =
  | 'VALIDATED'
  | 'CONNECTING'
  | 'DEGRADED'
  | 'OFFLINE';

export type SkyObstruction =
  | 'open-sky'
  | 'tree-canopy'
  | 'mountain-canyon'
  | 'steel-cab';

export interface TransportLink {
  id: TransportId;
  name: string;
  provider: string;
  category: 'cellular' | 'wifi' | 'private-core' | 'satellite' | 'mesh';
  supportsInternet: boolean;
  supportsSmsEmergency: boolean;
  signalDbm: number; // -50 strong to -125 unusable
  downMbps: number;
  upMbps: number;
  latencyMs: number;
  packetLossPct: number;
  costPerGbUsd: number;
  batteryDrainMw: number; // approximate radio power draw
  roaming: boolean;
  validationState: LinkValidationState;
  score: number;
  statusNote: string;
}

export interface PolicyWeights {
  speed: number; // 0..100
  stability: number; // 0..100
  cost: number; // 0..100
  battery: number; // 0..100
}

export interface PolicyGuardrails {
  avoidRoamingAboveCap: boolean;
  batterySaverBelow20: boolean;
  requireSkyViewForSat: boolean;
}

export type DisruptionId =
  | 'tunnel-loss'
  | 'carrier-outage'
  | 'dense-canopy'
  | 'yard-wifi-range'
  | 'rural-deadzone';

export interface CorridorScenario {
  id: string;
  name: string;
  region: string;
  mileageNote: string;
  description: string;
  skyObstruction: SkyObstruction;
  batteryPct: number;
  activeDisruptions: DisruptionId[];
  meshDensity: number; // 1..5 active neighbor tendency
}

export interface SignalSample {
  tick: number;
  timestamp: string;
  activeTransportId: TransportId | null;
  downMbps: number;
  latencyMs: number;
  signalDbm: number;
  primary5gMbps: number;
  partnerLteMbps: number;
  satMbps: number;
}

export interface NetworkEventLog {
  id: string;
  timestamp: string;
  callback:
    | 'onAvailable'
    | 'onCapabilitiesChanged'
    | 'onLost'
    | 'onUnavailable'
    | 'handover'
    | 'esimSwitch'
    | 'alertQueue';
  transportName: string;
  summary: string;
  severity: 'info' | 'warn' | 'error' | 'ok';
}

export interface EsimProfile {
  id: string;
  name: string;
  partner: string;
  architecture: string;
  role: string;
  coverageNote: string;
  roamingCapGb: number;
  usedGb: number;
  costLabel: string;
  switchDelaySec: number;
  requiresCommercialAgreement: boolean;
  linkedTransportId: TransportId;
}

export interface MeshNode {
  id: string;
  callsign: string;
  role: 'Tractor' | 'Security' | 'Escort' | 'Yard Gate';
  x: number; // 0..100 normalized radar plane
  y: number; // 0..100 normalized radar plane
  batteryPct: number;
  distanceMeters: number;
  online: boolean;
  hasInternetUplink: boolean;
}

export interface MeshDispatch {
  id: string;
  timestamp: string;
  category: 'Hazard' | 'Check-in' | 'Yard Status' | 'Safety';
  message: string;
  targetCallsign: string;
  hopPath: string[];
  hops: number;
  deliveryState: 'Local Relay Only' | 'Uplink Synced' | 'No Route (Held)';
  batteryNote: string;
}

export type AlertPriority = 'Check-in' | 'Maintenance' | 'Security Escalation' | 'Emergency';

export type AlertDeliveryState =
  | 'Queued (Offline)'
  | 'Mesh Relay (Pending Dispatch)'
  | 'Retrying (Validating Link)'
  | 'Acknowledged (Delivered)';

export interface AlertAttempt {
  timestamp: string;
  transportName: string;
  outcome: string;
}

export interface GuardianAlert {
  id: string;
  createdAt: string;
  priority: AlertPriority;
  message: string;
  locationLabel: string;
  state: AlertDeliveryState;
  deliveredVia: string | null;
  retryCount: number;
  attempts: AlertAttempt[];
  lastUpdated: string;
}

export interface TelemetrySnapshot {
  id: string;
  capturedAt: string;
  corridorName: string;
  batteryPct: number;
  skyObstruction: SkyObstruction;
  activeDisruptions: DisruptionId[];
  activeTransportName: string;
  activeTransportState: LinkValidationState;
  activeEsimName: string;
  transports: Array<{
    name: string;
    state: LinkValidationState;
    signalDbm: number;
    downMbps: number;
    latencyMs: number;
    packetLossPct: number;
    batteryDrainMw: number;
    costPerGbUsd: number;
    score: number;
  }>;
  queuedAlertsCount: number;
  recentEvents: Array<{
    timestamp: string;
    callback: string;
    transportName: string;
    summary: string;
  }>;
  internetAvailable: boolean;
  satelliteSmsReady: boolean;
}

export interface AiDiagnosticResult {
  id: string;
  snapshotId: string;
  createdAt: string;
  corridorName: string;
  severity: 'Nominal' | 'Caution' | 'Critical';
  summary: string;
  rootCause: string;
  predictedGap: string;
  recommendedTransport: string;
  suggestedPolicyWeights: PolicyWeights;
  guardianOsGuidance: string;
  hardwareConstraints: string[];
  actionSteps: string[];
}

export interface AiChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface PersistedMultiverseState {
  version: number;
  corridorId: string;
  skyObstruction: SkyObstruction;
  activeDisruptions: DisruptionId[];
  batteryPct: number;
  policyWeights: PolicyWeights;
  guardrails: PolicyGuardrails;
  activeEsimId: string;
  internetOverrideOffline: boolean;
  meshNodes: MeshNode[];
  meshDispatches: MeshDispatch[];
  alerts: GuardianAlert[];
  eventLog: NetworkEventLog[];
  snapshots: TelemetrySnapshot[];
  aiReports: AiDiagnosticResult[];
  aiChat: AiChatTurn[];
}
