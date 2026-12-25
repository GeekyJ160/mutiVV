/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AlertQueueDrawer } from './components/AlertQueueDrawer';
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

  const store = useMultiverseStore();
  const inTunnel = store.state.activeDisruptions.includes('tunnel-loss');
  const satTransport = store.transports.find((t) => t.id === 'satellite-leo');

  return (
    <div className="min-h-screen flex flex-col bg-[#07090E] text-[#EEF2F7]">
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
            activeDisruptions={store.state.activeDisruptions}
            batteryPct={store.state.batteryPct}
            internetOverrideOffline={store.state.internetOverrideOffline}
            policyWeights={store.state.policyWeights}
            guardrails={store.state.guardrails}
            transports={store.transports}
            activeTransport={store.activeTransport}
            history={store.history}
            eventLog={store.state.eventLog}
            simPaused={store.simPaused}
            onTogglePause={() => store.setSimPaused((p) => !p)}
            onSelectCorridor={store.selectCorridor}
            onToggleDisruption={store.toggleDisruption}
            onSetBatteryPct={store.setBatteryPct}
            onSetPolicyWeights={store.setPolicyWeights}
            onToggleGuardrail={store.toggleGuardrail}
            onToggleInternetOffline={store.toggleInternetOffline}
          />
        )}

        {activeView === 'esim' && (
          <EsimView
            activeEsimId={store.state.activeEsimId}
            switchingToEsimId={store.switchingToEsimId}
            switchRemainingSec={store.switchRemainingSec}
            transports={store.transports}
            onSwitchProfile={store.switchEsimProfile}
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
            onToggleInternetOffline={store.toggleInternetOffline}
            onToggleNode={store.toggleMeshNode}
            onSendDispatch={store.sendMeshDispatch}
          />
        )}

        {activeView === 'network-ai' && (
          <NetworkAiView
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
          <button
            type="button"
            onClick={store.resetAllData}
            className="text-[#8A96A8] hover:text-[#EEF2F7] underline underline-offset-4 cursor-pointer transition-colors"
          >
            Reset local data
          </button>
        </div>
      </footer>

      <AlertQueueDrawer
        open={alertDrawerOpen}
        onClose={() => setAlertDrawerOpen(false)}
        alerts={store.state.alerts}
        internetAvailable={store.internetAvailable}
        satelliteSmsReady={store.satelliteSmsReady}
        activeCorridorNote={store.activeCorridor.mileageNote}
        onEnqueueAlert={store.enqueueGuardianAlert}
        onRetryAlert={store.retryAlertNow}
        onClearDelivered={store.clearDeliveredAlerts}
      />
    </div>
  );
}
