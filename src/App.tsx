import { ObservedDevice } from './components/ObservedDevice';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AlertQueueDrawer } from './components/AlertQueueDrawer';
import { DriveModeOverlay } from './components/DriveModeOverlay';
import { EsimView } from './components/EsimView';
import { MeshView } from './components/MeshView';
import { NetworkAiView } from './components/NetworkAiView';
import { SatelliteView } from './components/SatelliteView';
import { SmartConnectView } from './components/SmartConnectView';
import { TopBar } from './components/TopBar';
import { useMultiverseStore } from './hooks/useMultiverseStore';
import type { LayerView } from './types/multiverse';

export default function App() {
  const [activeView, setActiveView] = useState<LayerView>('smart-connect');
  const [alertDrawerOpen, setAlertDrawerOpen] = useState(false);
  const [driveModeOpen, setDriveModeOpen] = useState(false);

  const store = useMultiverseStore();
  const inTunnel = store.state.activeDisruptions.includes('tunnel-loss');
  const satTransport = store.transports.find((t) => t.id === 'satellite-leo');
  const routeProgressPct = Math.round(
    (store.state.routeProgressIdx / Math.max(1, store.activeCorridor.waypoints.length - 1)) * 100
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#07090E] text-[#EEF2F7]">
      <div role="status" className="px-4 py-2 text-center bg-amber-950 text-amber-100 text-xs font-bold">SIMULATION LAB · fictional routes, fleet, budgets, switches and alerts · no real dispatch · use only while parked</div>
      <ObservedDevice />
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        pendingAlertCount={store.pendingAlertCount}
        onOpenAlerts={() => setAlertDrawerOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-6 md:py-8">
        {activeView === 'smart-connect' && (
          <SmartConnectView
            activeCorridor={store.activeCorridor}
            activeWaypoint={store.activeWaypoint}
            routeProgressIdx={store.state.routeProgressIdx}
            routePlaybackActive={store.state.routePlaybackActive}
            activeDisruptions={store.state.activeDisruptions}
            batteryPct={store.state.batteryPct}
            internetOverrideOffline={store.state.internetOverrideOffline}
            policyWeights={store.state.policyWeights}
            guardrails={store.state.guardrails}
            hysteresis={store.state.hysteresis}
            hysteresisStatus={store.hysteresisStatus}
            handoverMetrics={store.state.handoverMetrics}
            activeEsimId={store.state.activeEsimId}
            activeEsimName={store.activeEsim.name}
            predictiveConfig={store.state.predictiveConfig}
            predictiveForecast={store.predictiveForecast}
            predictiveMetrics={store.state.predictiveMetrics}
            preAuthSession={store.preAuthSession}
            transitionHistory={store.state.transitionHistory}
            fleetUnits={store.state.fleetUnits}
            pendingAlertCount={store.pendingAlertCount}
            cycleSpendUsd={store.esimBudgetSummary.cycleSpendUsd}
            budgetUsd={store.esimBudgetSummary.budgetUsd}
            transports={store.transports}
            activeTransport={store.activeTransport}
            history={store.history}
            eventLog={store.state.eventLog}
            simPaused={store.simPaused}
            onTogglePause={() => store.setSimPaused((p) => !p)}
            onToggleRoutePlayback={store.toggleRoutePlayback}
            onJumpToWaypoint={store.jumpToWaypoint}
            onSelectCorridor={store.selectCorridor}
            onToggleDisruption={store.toggleDisruption}
            onSetBatteryPct={store.setBatteryPct}
            onSetPolicyWeights={store.setPolicyWeights}
            onSetHysteresis={store.setHysteresis}
            onSetPredictiveConfig={store.setPredictiveConfig}
            onManualPreAuth={store.triggerManualPreAuth}
            onCancelPreAuth={store.cancelPreAuth}
            onClearTransitionHistory={store.clearTransitionHistory}
            onToggleFleetUnitOutage={store.toggleFleetUnitOutage}
            onPingFleetUnit={store.pingFleetUnit}
            onToggleGuardrail={store.toggleGuardrail}
            onToggleInternetOffline={store.toggleInternetOffline}
            onEnterDriveMode={() => setDriveModeOpen(true)}
          />
        )}

        {activeView === 'esim' && (
          <EsimView
            activeEsimId={store.state.activeEsimId}
            switchingToEsimId={store.switchingToEsimId}
            switchRemainingSec={store.switchRemainingSec}
            transports={store.transports}
            esimUsageGb={store.state.esimUsageGb}
            roamingBudgetUsd={store.state.roamingBudgetUsd}
            esimBudgetSummary={store.esimBudgetSummary}
            preAuthSession={store.preAuthSession}
            onSwitchProfile={store.switchEsimProfile}
            onSetBudgetUsd={store.setRoamingBudgetUsd}
            onResetUsage={store.resetEsimUsage}
          />
        )}

        {activeView === 'satellite' && (
          <SatelliteView
            tick={store.tick}
            skyObstruction={store.state.skyObstruction}
            inTunnel={inTunnel}
            satTransport={satTransport}
            onSetSkyObstruction={store.setSkyObstruction}
            onEnqueueAlert={store.enqueueGuardianAlert}
          />
        )}

        {activeView === 'mesh' && (
          <MeshView
            nodes={store.state.meshNodes}
            dispatches={store.state.meshDispatches}
            internetOverrideOffline={store.state.internetOverrideOffline}
            meshMotionActive={store.state.meshMotionActive}
            heldMeshAlertCount={
              store.state.alerts.filter((a) => a.state === 'Mesh Relay (Pending Dispatch)').length
            }
            onToggleMotion={store.toggleMeshMotion}
            onToggleInternetOffline={store.toggleInternetOffline}
            onToggleNode={store.toggleMeshNode}
            onQueueMeshAlert={store.enqueueGuardianAlert}
            onSendDispatch={store.sendMeshDispatch}
          />
        )}

        {activeView === 'network-ai' && (
          <NetworkAiView
            corridorName={store.activeCorridor.name}
            routeProgressPct={routeProgressPct}
            hysteresis={store.state.hysteresis}
            handoverMetrics={store.state.handoverMetrics}
            eventLog={store.state.eventLog}
            alerts={store.state.alerts}
            snapshots={store.state.snapshots}
            aiReports={store.state.aiReports}
            aiChat={store.state.aiChat}
            currentPolicyWeights={store.state.policyWeights}
            onCaptureSnapshot={store.captureSnapshot}
            onSaveReport={store.saveAiReport}
            onApplyPolicy={(weights) => store.setPolicyWeights(weights)}
            onAppendChat={store.appendAiChat}
            onClearChat={store.clearAiChat}
          />
        )}
      </main>

      {/* Minimal quiet footer — no telemetry ticker */}
      <footer className="border-t border-[#1E293B] bg-[#07090E]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-[#627084] md:px-6">
          <p>
            Multiverse AI · Simulated carrier telemetry saved locally in your browser.
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setDriveModeOpen(true)}
              className="text-[#8A96A8] hover:text-[#EEF2F7] underline underline-offset-4 cursor-pointer transition-colors"
            >
              Drive Mode
            </button>
            <button
              type="button"
              onClick={store.resetAllData}
              className="text-[#8A96A8] hover:text-[#EEF2F7] underline underline-offset-4 cursor-pointer transition-colors"
            >
              Reset local data
            </button>
          </div>
        </div>
      </footer>

      <AlertQueueDrawer
        open={alertDrawerOpen}
        onClose={() => setAlertDrawerOpen(false)}
        alerts={store.state.alerts}
        nowMs={store.nowMs}
        internetAvailable={store.internetAvailable}
        satelliteSmsReady={store.satelliteSmsReady}
        activeCorridorNote={`${store.activeWaypoint.mileLabel} · ${store.activeWaypoint.landmark}`}
        watchdogIntervalSec={store.state.watchdogIntervalSec}
        watchdogRemainingSec={store.watchdogRemainingSec}
        onSetWatchdogInterval={store.setWatchdogInterval}
        onCheckInSafe={store.checkInSafeNow}
        onEnqueueAlert={store.enqueueGuardianAlert}
        onRetryAlert={store.retryAlertNow}
        onClearDelivered={store.clearDeliveredAlerts}
      />

      <DriveModeOverlay
        open={driveModeOpen}
        onClose={() => setDriveModeOpen(false)}
        activeCorridor={store.activeCorridor}
        activeWaypoint={store.activeWaypoint}
        routeProgressIdx={store.state.routeProgressIdx}
        routePlaybackActive={store.state.routePlaybackActive}
        activeTransport={store.activeTransport}
        internetAvailable={store.internetAvailable}
        satelliteSmsReady={store.satelliteSmsReady}
        batteryPct={store.state.batteryPct}
        pendingAlertCount={store.pendingAlertCount}
        watchdogRemainingSec={store.watchdogRemainingSec}
        onToggleRoutePlayback={store.toggleRoutePlayback}
        onCheckInSafe={store.checkInSafeNow}
        onEnqueueAlert={store.enqueueGuardianAlert}
      />
    </div>
  );
}
