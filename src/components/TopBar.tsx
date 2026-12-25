import type { LayerView } from '../types/multiverse';

interface TopBarProps {
  activeView: LayerView;
  onSelectView: (view: LayerView) => void;
  pendingAlertCount: number;
  onOpenAlerts: () => void;
}

const NAV_ITEMS: Array<{ id: LayerView; label: string }> = [
  { id: 'smart-connect', label: 'Smart Connect' },
  { id: 'esim', label: 'eSIM' },
  { id: 'satellite', label: 'Satellite' },
  { id: 'mesh', label: 'Mesh' },
  { id: 'network-ai', label: 'Network AI' },
];

export function TopBar({
  activeView,
  onSelectView,
  pendingAlertCount,
  onOpenAlerts,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#1E293B] bg-[#07090E]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 md:gap-8 px-3 py-3 md:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('smart-connect')}
          className="font-display text-lg font-bold tracking-tight text-[#EEF2F7] whitespace-nowrap shrink-0 cursor-pointer hover:text-amber-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-sm"
        >
          Multiverse AI
        </button>

        {/* Zone 2: 5 concise single-line layer links */}
        <nav aria-label="Network layers" className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-sm ${
                  isActive
                    ? 'text-[#EEF2F7]'
                    : 'text-[#8A96A8] hover:text-[#EEF2F7]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[13px] h-[2px] bg-amber-500" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <button
          type="button"
          onClick={onOpenAlerts}
          className={`px-4 py-2 text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
            pendingAlertCount > 0
              ? 'bg-amber-500 text-[#07090E] hover:bg-amber-400'
              : 'bg-[#161D2B] text-[#EEF2F7] border border-[#2C3B52] hover:border-amber-500/70'
          }`}
        >
          Demo Alerts
          {pendingAlertCount > 0 && (
            <span className="ml-2 font-mono tabular-nums">{pendingAlertCount}</span>
          )}
        </button>
      </div>

      {/* Compact mobile layer bar */}
      <nav
        aria-label="Network layers mobile"
        className="flex md:hidden items-center gap-1 overflow-x-auto border-t border-[#1E293B] px-3 py-1.5"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 rounded-sm cursor-pointer transition-colors ${
                isActive
                  ? 'bg-[#161D2B] text-amber-400 border border-[#2C3B52]'
                  : 'text-[#8A96A8] hover:text-[#EEF2F7]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
