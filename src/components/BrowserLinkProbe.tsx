import { useEffect, useState } from 'react';

interface NetworkInfo {
  online: boolean;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  supported: boolean;
}

interface NavigatorWithConnection extends Navigator {
  connection?: {
    effectiveType?: string;
    downlink?: number;
    rtt?: number;
    saveData?: boolean;
    addEventListener?: (type: string, listener: () => void) => void;
    removeEventListener?: (type: string, listener: () => void) => void;
  };
}

function readBrowserNetwork(): NetworkInfo {
  if (typeof navigator === 'undefined') {
    return { online: true, supported: false };
  }
  const conn = (navigator as NavigatorWithConnection).connection;
  return {
    online: navigator.onLine,
    effectiveType: conn?.effectiveType,
    downlink: conn?.downlink,
    rtt: conn?.rtt,
    saveData: conn?.saveData,
    supported: Boolean(conn),
  };
}

export function BrowserLinkProbe() {
  const [info, setInfo] = useState<NetworkInfo>(readBrowserNetwork);

  useEffect(() => {
    const sync = () => setInfo(readBrowserNetwork());
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    const conn = (navigator as NavigatorWithConnection).connection;
    conn?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
      conn?.removeEventListener?.('change', sync);
    };
  }, []);

  return (
    <div className="border border-[#1E293B] bg-[#0B0E17] px-4 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-display font-semibold text-[#EEF2F7]">Your Device Link</span>
        <span aria-hidden="true" className="text-[#627084]">·</span>
        <span className={info.online ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
          {info.online ? '● Online' : '✖ Offline'}
        </span>
        <span aria-hidden="true" className="text-[#627084]">·</span>
        <span className="text-[#8A96A8]">Live browser reading (separate from simulation)</span>
      </div>

      {info.supported ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[11px] text-[#8A96A8]">
          <span>
            Type <strong className="text-[#EEF2F7]">{info.effectiveType ?? 'n/a'}</strong>
          </span>
          <span>
            Est. Down <strong className="text-[#EEF2F7]">{typeof info.downlink === 'number' ? `${info.downlink} Mbps` : 'n/a'}</strong>
          </span>
          <span>
            RTT <strong className="text-[#EEF2F7]">{typeof info.rtt === 'number' ? `${info.rtt} ms` : 'n/a'}</strong>
          </span>
          {info.saveData && <span className="text-amber-400">Data Saver On</span>}
        </div>
      ) : (
        <span className="text-[11px] text-[#627084]">
          Browser reports online/offline only (detailed radio stats hidden by this browser).
        </span>
      )}
    </div>
  );
}
