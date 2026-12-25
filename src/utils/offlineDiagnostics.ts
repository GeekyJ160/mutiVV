import type { AiDiagnosticResult, PolicyWeights, TelemetrySnapshot } from '../types/multiverse';
type Diagnosis=Omit<AiDiagnosticResult,'id'|'snapshotId'|'createdAt'|'corridorName'>;
export function diagnoseOffline(s:TelemetrySnapshot,weights:PolicyWeights):Diagnosis {
 const ready=s.transports.filter(t=>t.state==='VALIDATED'&&t.name.toLowerCase().indexOf('mesh')===-1).sort((a,b)=>b.score-a.score);
 const offline=!s.internetAvailable;
 const caution=s.activeTransportState!=='VALIDATED'||s.batteryPct<20||s.queuedAlertsCount>0;
 const budget=s.esimBudgetSummary;
 const forecast=s.predictiveSummary;
 return {
  severity:offline?'Critical':caution?'Caution':'Nominal',
  summary:'Simulated corridor '+s.corridorName+': '+(offline?'no validated internet in this scenario.':'a modeled internet link is available.')+' This is offline rules-based analysis, not live AI.',
  rootCause:s.activeDisruptions.length?'Scenario disruptions: '+s.activeDisruptions.join(', '):'No scripted disruption selected.',
  predictedGap:forecast?.enabled?'Model score '+forecast.riskScorePct+'% at '+forecast.targetMile+'; not actual coverage or measured confidence.':'No modeled forecast selected.',
  recommendedTransport:ready[0]?.name??'None validated in simulation',
  suggestedPolicyWeights:{...weights},
  guardianOsGuidance:'All simulator alerts are fictional, not delivered to anyone. Real continuity drafts remain unsent until you manually share them; peer acknowledgment is not human receipt.',
  hardwareConstraints:['Carrier/eSIM/satellite service requires authorized accounts and compatible hardware.','Simulated modem timing, RF, fleet data and prices are not measured phone telemetry.','No live cloud model, search, or remote fleet service in this APK.'],
  actionSteps:[offline?'Use Live Device to check actual Android default connection.':'Compare with Live Device before making any real network decision.',s.batteryPct<20?'Review actual battery level before traveling.':'Keep connectivity preferences conservative.',budget&&budget.usagePct>=80?'Modeled budget is near or above cap; verify actual bill separately.':'Demo spending is not a carrier bill.','Configure and test any real safety communication separately.']
 };
}
export function answerOffline(q:string,s:TelemetrySnapshot|null):string {
 const t=q.toLowerCase();const lead='Offline rules assistant — no live web search, carrier pricing, or coverage lookup. ';
 if(/alert|guardian|delivery|emergency/.test(t))return lead+'The simulation does not send alerts. Live Device lets you save an encrypted draft, manually share it or message a paired Bluetooth peer. Peer ACK only confirms receipt by that app.';
 if(/satellite|esim|eSIM|carrier|switch|coverage|network|roam/i.test(t))return lead+'Android cannot grant unauthorized tower access. Provisioning or automatic SIM switching requires compatible carrier services and privileges. Check Live Device for the actual default route; the route model is illustrative.';
 if(/mesh|bluetooth/.test(t))return lead+'Live Device Mesh connects one consenting paired peer. It is not multi-hop routing or internet access. Keep both apps open.';
 if(s&&/diagnos|snapshot|outage|status/.test(t))return lead+'Last simulated snapshot: '+s.corridorName+', '+s.activeTransportName+' / '+s.activeTransportState+'. '+s.queuedAlertsCount+' fictional alerts queued.';
 return lead+'I can explain the simulator, connectivity limitations, paired mesh and unsent drafts. I cannot answer live or arbitrary research questions.';
}
