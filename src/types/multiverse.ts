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

export interface CorridorWaypoint {
  mileLabel: string;
  landmark: string;
  coverageQuality: 'good' | 'degraded' | 'deadzone';
  disruptions: DisruptionId[];
  skyObstruction: SkyObstruction;
  note: string;
}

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
  waypoints: CorridorWaypoint[];
}

export interface HysteresisConfig {
  scoreMargin: number; // 0..25 pts required for challenger to beat active
  minDwellSec: number; // 0..20s hold before allowing another non-critical switch
  dbmHysteresis: number; // 0..15 dBm minimum signal improvement for non-emergency switch
  emergencyFloorDbm: number; // -120..-90 dBm floor triggering immediate failover bypass
  recoveryConfirmTicks: number; // 1..5 consecutive ticks (TTT) before committing switch
  maxHandoversPerMin: number; // 1..12 max handovers per 60s sliding window
}

export interface HysteresisLiveStatus {
  gateState:
    | 'stable'
    | 'margin-blocked'
    | 'dbm-blocked'
    | 'dwell-blocked'
    | 'ttt-pending'
    | 'rate-limited'
    | 'emergency-bypass';
  challengerName: string | null;
  scoreDelta: number;
  dbmDelta: number;
  dwellRemainingSec: number;
  tttCount: number;
  tttTarget: number;
  handoversLastMin: number;
}

export interface HandoverMetrics {
  totalHandovers: number;
  suppressedFlaps: number;
  totalDowntimeMs: number;
  lastGapMs: number;
  lastSwitchAtMs: number | null;
}

export interface SignalSample {
  tick: number;
  timestamp: string;
  activeTransportId: TransportId | null;
  activeTransportName: string;
  waypointLabel: string;
  downMbps: number;
  latencyMs: number;
  signalDbm: number;
  primary5gMbps: number;
  partnerLteMbps: number;
  satMbps: number;
  primary5gDbm: number;
  partnerLteDbm: number;
  satDbm: number;
  yardCoreDbm: number;
  heliumDbm: number;
  handoverFrom?: string;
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
    | 'alertQueue'
    | 'flapSuppressed'
    | 'routeSegment';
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
  backoffDelaySec: number;
  nextRetryAtMs: number | null;
  escalated?: boolean;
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

export interface AiChatSource {
  url: string;
  title?: string;
}

export interface AiChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  sources?: AiChatSource[];
}

export interface PersistedMultiverseState {
  version: number;
  corridorId: string;
  routeProgressIdx: number;
  routePlaybackActive: boolean;
  skyObstruction: SkyObstruction;
  activeDisruptions: DisruptionId[];
  batteryPct: number;
  policyWeights: PolicyWeights;
  guardrails: PolicyGuardrails;
  hysteresis: HysteresisConfig;
  handoverMetrics: HandoverMetrics;
  activeEsimId: string;
  internetOverrideOffline: boolean;
  watchdogIntervalSec: number; // 0 = off, 15/30/60 demo seconds
  lastCheckInAtMs: number;
  meshNodes: MeshNode[];
  meshDispatches: MeshDispatch[];
  alerts: GuardianAlert[];
  eventLog: NetworkEventLog[];
  snapshots: TelemetrySnapshot[];
  aiReports: AiDiagnosticResult[];
  aiChat: AiChatTurn[];
}
