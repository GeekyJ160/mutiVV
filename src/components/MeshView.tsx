import { useState } from 'react';
import { Pause, Play, Send, WifiOff } from 'lucide-react';
import type { AlertPriority, MeshDispatch, MeshNode } from '../types/multiverse';
import { findMeshRoute, getMeshEdges } from '../utils/simulation';

interface MeshViewProps {
  nodes: MeshNode[];
  dispatches: MeshDispatch[];
  internetOverrideOffline: boolean;
  meshMotionActive: boolean;
  heldMeshAlertCount: number;
  onToggleMotion: () => void;
  onToggleInternetOffline: () => void;
  onToggleNode: (nodeId: string) => void;
  onQueueMeshAlert: (payload: { priority: AlertPriority; message: string; viaMesh?: boolean }) => void;
  onSendDispatch: (payload: {
    category: MeshDispatch['category'];
    message: string;
    targetCallsign: string;
  }) => void;
}

export function MeshView({
  nodes,
  dispatches,
  internetOverrideOffline,
  meshMotionActive,
  heldMeshAlertCount,
  onToggleMotion,
  onToggleInternetOffline,
  onToggleNode,
  onQueueMeshAlert,
  onSendDispatch,
}: MeshViewProps) {
  const [targetCallsign, setTargetCallsign] = useState('Yard-Gate-A');
  const [category, setCategory] = useState<MeshDispatch['category']>('Hazard');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const edges = getMeshEdges(nodes);
  const activeRoute = findMeshRoute(nodes, targetCallsign);
  const onlineCount = nodes.filter((n) => n.online).length;

  const isEdgeInRoute = (a: string, b: string) => {
    for (let i = 0; i < activeRoute.length - 1; i++) {
      const u = activeRoute[i];
      const v = activeRoute[i + 1];
      if ((u === a && v === b) || (u === b && v === a)) return true;
    }
    return false;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      setError('Enter a short local dispatch message.');
      return;
    }
    setError(null);
    onSendDispatch({ category, message, targetCallsign });
    setMessage('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-[#1E293B] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs text-[#8A96A8]">
            Community Mesh · Offline peer-to-peer relay
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#EEF2F7] md:text-3xl">
            Nearby Vehicle &amp; Officer Relay
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#8A96A8]">
            When internet access disappears, participating nearby cabs and patrol units pass short local messages hop-by-hop. Click any node on the radar to take it offline and watch routes recalculate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start md:self-auto">
          <button
            type="button"
            onClick={onToggleMotion}
            className={`inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              meshMotionActive
                ? 'bg-cyan-500 text-[#07090E] hover:bg-cyan-400'
                : 'border border-[#2C3B52] bg-[#161D2B] text-[#EEF2F7] hover:border-amber-500'
            }`}
          >
            {meshMotionActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {meshMotionActive ? 'Pause Peer Drift' : 'Start Peer Drift'}
          </button>
          <button
            type="button"
            onClick={onToggleInternetOffline}
            className={`inline-flex items-center gap-2 rounded-sm px-3.5 py-2 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              internetOverrideOffline
                ? 'bg-red-500/20 text-red-300 border border-red-500/60'
                : 'bg-[#101520] text-[#EEF2F7] border border-[#1E293B] hover:border-amber-500/60'
            }`}
          >
            <WifiOff className="h-3.5 w-3.5" />
            {internetOverrideOffline ? 'Internet Off · Restore' : 'Drop Internet (Test Mesh)'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Interactive SVG topology */}
        <section className="border border-[#1E293B] bg-[#0B0E17] p-4 lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-display font-semibold text-[#EEF2F7]">
              Active Local Topology
            </span>
            <span className="text-[#8A96A8] font-mono tabular-nums">
              {onlineCount} / {nodes.length} peers online
              {' · '}
              {activeRoute.length > 0
                ? `${activeRoute.length - 1} hop path to ${targetCallsign}`
                : `No route to ${targetCallsign}`}
            </span>
          </div>

          <svg viewBox="0 0 100 100" className="h-[310px] w-full select-none bg-[#07090E] border border-[#1E293B]/70">
            {/* Subtle coordinate grid */}
            {[20, 40, 60, 80].map((v) => (
              <g key={v}>
                <line x1={v} x2={v} y1={0} y2={100} stroke="#1E293B" strokeOpacity={0.35} strokeWidth={0.25} />
                <line x1={0} x2={100} y1={v} y2={v} stroke="#1E293B" strokeOpacity={0.35} strokeWidth={0.25} />
              </g>
            ))}

            {/* Edges */}
            {edges.map((e) => {
              const highlighted = isEdgeInRoute(e.from, e.to);
              return (
                <line
                  key={`${e.from}-${e.to}`}
                  x1={e.x1}
                  y1={e.y1}
                  x2={e.x2}
                  y2={e.y2}
                  stroke={highlighted ? '#06B6D4' : '#2C3B52'}
                  strokeWidth={highlighted ? 0.9 : 0.45}
                  strokeDasharray={highlighted ? undefined : '1.5 1.5'}
                />
              );
            })}

            {/* Origin Cab-04 */}
            <g>
              <circle cx={16} cy={46} r={3.6} fill="#F59E0B" />
              <circle cx={16} cy={46} r={6} fill="none" stroke="#F59E0B" strokeOpacity={0.35} strokeWidth={0.35} />
              <text x={16} y={39} textAnchor="middle" fill="#EEF2F7" fontSize="3.2" fontFamily="JetBrains Mono, monospace">
                Cab-04 (You)
              </text>
            </g>

            {/* Peer nodes */}
            {nodes.map((node) => {
              const isTarget = node.callsign === targetCallsign;
              const inPath = activeRoute.includes(node.callsign);
              const fill = !node.online
                ? '#334155'
                : node.hasInternetUplink && !internetOverrideOffline
                ? '#10B981'
                : inPath
                ? '#06B6D4'
                : '#8A96A8';

              return (
                <g
                  key={node.id}
                  className="cursor-pointer"
                  onClick={() => onToggleNode(node.id)}
                >
                  <title>Click to toggle {node.callsign} {node.online ? 'offline' : 'online'}</title>
                  {isTarget && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={5.8}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth={0.45}
                      strokeDasharray="1.2 1"
                    />
                  )}
                  {node.online && (node.carriedAlertIds?.length ?? 0) > 0 && (
                    <g>
                      <circle cx={node.x + 3.4} cy={node.y - 3.0} r={2.2} fill="#F59E0B" />
                      <text
                        x={node.x + 3.4}
                        y={node.y - 2.1}
                        textAnchor="middle"
                        fill="#07090E"
                        fontSize="2.2"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {node.carriedAlertIds?.length}
                      </text>
                    </g>
                  )}
                  <circle cx={node.x} cy={node.y} r={3.2} fill={fill} />
                  <text
                    x={node.x}
                    y={node.y - 5.2}
                    textAnchor="middle"
                    fill={node.online ? '#EEF2F7' : '#627084'}
                    fontSize="3"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {node.callsign}
                  </text>
                  <text
                    x={node.x}
                    y={node.y + 6.6}
                    textAnchor="middle"
                    fill="#627084"
                    fontSize="2.3"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {node.online ? `${node.distanceMeters}m` : 'offline'}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#8A96A8]">
            <div className="flex flex-wrap items-center gap-4">
              <span>● Amber: Cab-04 / alert mule badge</span>
              <span>● Emerald: Uplink gateway</span>
              <span>● Cyan: Active hop route</span>
            </div>
            <span>Click any peer node to simulate dropout</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E293B] pt-2.5 text-xs">
            <span className="font-mono text-cyan-300">
              {activeRoute.length > 0
                ? `Route: ${activeRoute.join(' → ')}`
                : 'No multi-hop path active'}
            </span>
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums text-[#8A96A8]">
                Held relay alerts: <strong className={heldMeshAlertCount > 0 ? 'text-amber-400' : 'text-[#EEF2F7]'}>{heldMeshAlertCount}</strong>
              </span>
              <button
                type="button"
                onClick={() =>
                  onQueueMeshAlert({
                    priority: 'Security Escalation',
                    message: 'Store-and-forward test alert relayed via nearby moving peer.',
                    viaMesh: true,
                  })
                }
                className="rounded-sm border border-[#2C3B52] bg-[#161D2B] px-2.5 py-1 text-[11px] text-[#EEF2F7] hover:border-amber-500 cursor-pointer whitespace-nowrap"
              >
                Queue Relay Alert
              </button>
            </div>
          </div>

          {/* Peer mule carrier strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 border-t border-[#1E293B] pt-2.5 text-[11px]">
            {nodes
              .filter((n) => n.role !== 'Yard Gate')
              .map((n) => {
                const count = n.carriedAlertIds?.length ?? 0;
                return (
                  <div key={n.id} className="border border-[#1E293B] bg-[#07090E] px-2.5 py-1.5 flex items-center justify-between gap-1">
                    <span className={n.online ? 'text-[#EEF2F7] font-medium' : 'text-[#627084]'}>
                      {n.callsign}
                    </span>
                    <span className={`font-mono tabular-nums ${count > 0 ? 'text-amber-400' : 'text-[#627084]'}`}>
                      {!n.online ? 'off' : count > 0 ? `carrying ${count}` : 'empty'}
                    </span>
                  </div>
                );
              })}
          </div>
        </section>

        {/* Right composer & node list */}
        <section className="space-y-5 lg:col-span-5">
          <form onSubmit={handleSubmit} className="border border-[#1E293B] bg-[#101520] p-4 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#EEF2F7]">
              Dispatch Local Mesh Packet
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-[11px] text-[#8A96A8] mb-1">Destination</span>
                <select
                  value={targetCallsign}
                  onChange={(e) => setTargetCallsign(e.target.value)}
                  className="w-full rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-xs text-[#EEF2F7] focus:border-amber-500 focus:outline-none"
                >
                  {nodes.map((n) => (
                    <option key={n.id} value={n.callsign}>
                      {n.callsign} ({n.role})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-[11px] text-[#8A96A8] mb-1">Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MeshDispatch['category'])}
                  className="w-full rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-xs text-[#EEF2F7] focus:border-amber-500 focus:outline-none"
                >
                  <option value="Hazard">Hazard</option>
                  <option value="Check-in">Check-in</option>
                  <option value="Yard Status">Yard Status</option>
                  <option value="Safety">Safety</option>
                </select>
              </label>
            </div>

            <label className="block">
              <span className="block text-[11px] text-[#8A96A8] mb-1">Message</span>
              <textarea
                rows={2}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Example: Gate B blocked by stalled flatbed, reroute via Gate C..."
                className="w-full rounded-sm border border-[#1E293B] bg-[#0B0E17] px-3 py-2 text-sm text-[#EEF2F7] placeholder:text-[#627084] focus:border-amber-500 focus:outline-none resize-none"
              />
            </label>
            {error && <p className="text-xs text-red-400">{error}</p>}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-sm bg-amber-500 px-4 py-2 text-xs font-semibold text-[#07090E] hover:bg-amber-400 cursor-pointer transition-colors"
            >
              <Send className="h-3.5 w-3.5" />
              Send Local Mesh Message
            </button>
          </form>

          {/* Dispatch Log */}
          <div className="border border-[#1E293B] bg-[#101520]">
            <div className="border-b border-[#1E293B] px-4 py-2.5 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#EEF2F7]">
                Mesh Dispatch Log
              </h3>
              <span className="font-mono text-[11px] text-[#627084] tabular-nums">
                {dispatches.length} packets
              </span>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-[#1E293B]">
              {dispatches.map((d) => (
                <article key={d.id} className="px-4 py-3 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px]">
                    <span
                      className={`font-medium ${
                        d.deliveryState === 'Uplink Synced'
                          ? 'text-emerald-400'
                          : d.deliveryState === 'Local Relay Only'
                          ? 'text-cyan-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {d.deliveryState === 'Uplink Synced' ? '●' : d.deliveryState === 'Local Relay Only' ? '▲' : '✖'} {d.deliveryState}
                    </span>
                    <span aria-hidden="true" className="text-[#627084]">·</span>
                    <span className="text-[#EEF2F7]">{d.category}</span>
                    <span aria-hidden="true" className="text-[#627084]">·</span>
                    <span className="font-mono tabular-nums text-[#8A96A8]">{d.timestamp}</span>
                  </div>
                  <p className="text-xs text-[#EEF2F7] leading-relaxed">{d.message}</p>
                  <p className="text-[11px] font-mono text-[#627084]">
                    {d.hopPath.length > 0 ? d.hopPath.join(' → ') : `No route to ${d.targetCallsign}`} · {d.batteryNote}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
