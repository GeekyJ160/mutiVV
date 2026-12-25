import { useState, useEffect } from 'react';
type Bridge = { deviceSummary?:()=>string };
type Summary = { route:string, status:string, battery?:number };
export function ObservedDevice(){
 const bridge=(window as Window & {MultiverseConsole?:Bridge}).MultiverseConsole;
 const [summary,setSummary]=useState<Summary|null>(null);
 useEffect(()=>{
  if(!bridge?.deviceSummary)return;
  const sample=()=>{try{const s=JSON.parse(bridge.deviceSummary!());setSummary(typeof s.route==='string'&&typeof s.status==='string'?s:null);}catch{setSummary(null);}};
  sample(); const t=window.setInterval(sample,3000); return ()=>window.clearInterval(t);
 },[bridge]);
 return <aside className="border-b border-cyan-900 bg-[#081f29] px-4 py-2 text-xs text-cyan-100" aria-label="Observed device connection">
  <b>OBSERVED PHONE · </b>{summary?summary.route+' · '+summary.status+(typeof summary.battery==='number'?' · Battery '+summary.battery+'%':''):'Not available in browser preview'}
  <span className="block text-[10px] text-cyan-300/75">Independent of demo scenarios. Open LIVE DEVICE for diagnostics and paired messages.</span>
 </aside>;
}
