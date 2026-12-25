import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseOffline, answerOffline } from '../src/utils/offlineDiagnostics';
import { evaluatePredictiveForecast, DEFAULT_PREDICTIVE_CONFIG, seedInitialTransitionHistory } from '../src/utils/predictiveRoaming';
import { CORRIDOR_SCENARIOS } from '../src/data/presets';
import type { TelemetrySnapshot, TransportLink } from '../src/types/multiverse';
const weights={speed:40,stability:40,cost:10,battery:10};
const snap={id:'test',capturedAt:'now',corridorName:'Fictional route',batteryPct:15,skyObstruction:'steel-cab',activeDisruptions:['tunnel-loss'],activeTransportName:'None',activeTransportState:'OFFLINE',activeEsimName:'Demo',transports:[],queuedAlertsCount:1,recentEvents:[],internetAvailable:false,satelliteSmsReady:false} as TelemetrySnapshot;
test('offline diagnosis labels simulation, queues not delivered, and does not invent real carrier',()=>{
 const d=diagnoseOffline(snap,weights);
 assert.equal(d.severity,'Critical'); assert.match(d.summary,/simulated/i); assert.match(d.guardianOsGuidance,/not delivered/i); assert.equal(d.recommendedTransport,'None validated in simulation'); assert.deepEqual(d.suggestedPolicyWeights,weights);
});
test('unrecognized current coverage question does not invent live data',()=>assert.match(answerOffline('latest satellite prices',null),/no live/i));
test('predictive roaming never recommends an explicitly offline link for warm attach',()=>{
 const corridor=CORRIDOR_SCENARIOS.find(x=>x.id==='mountain-pass')!;
 const profile=(id:string,state:string)=>({id,validationState:state}) as TransportLink;
 const f=evaluatePredictiveForecast({corridor,routeProgressIdx:0,activeEsimId:'mvno-primary',transports:[profile('partner-lte','OFFLINE'),profile('helium-wifi','VALIDATED')],transitionHistory:seedInitialTransitionHistory(),signalHistory:[],config:DEFAULT_PREDICTIVE_CONFIG,preAuthSession:null});
 assert.notEqual(f.recommendedTransportId,'partner-lte');
});
