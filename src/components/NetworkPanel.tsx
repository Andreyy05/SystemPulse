import { memo } from "react";
import { ArrowDown, ArrowUp, Network } from "lucide-react";
import { Empty, Panel } from "./Panel";
import type { NetworkMetrics } from "../lib/types";
import { formatBytes, formatRate } from "../lib/format";

export const NetworkPanel = memo(function NetworkPanel({ network }: { network: NetworkMetrics }) {
  const { interfaces } = network;
  return (
    <Panel
      title="Network Interfaces"
      icon={<Network />}
      actions={<span className="metric text-[11px] text-zinc-600">{interfaces.length} active</span>}
    >
      {interfaces.length === 0 ? (
        <Empty>No active network interfaces with traffic</Empty>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {interfaces.map((iface) => (
            <li
              key={iface.name}
              className="flex flex-col gap-1.5 rounded-lg border border-line bg-base/60 px-3 py-2.5"
            >
              <div className="flex items-center gap-2 text-xs">
                <span className="truncate font-medium text-zinc-200" title={iface.name}>
                  {iface.name}
                </span>
                {iface.mac && iface.mac !== "00:00:00:00:00:00" && (
                  <span className="metric ml-auto text-[10px] text-zinc-600">{iface.mac}</span>
                )}
              </div>
              <div className="metric flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <ArrowDown className="h-3 w-3" />
                  {formatRate(iface.rxPerSec)}
                </span>
                <span className="inline-flex items-center gap-1 text-cyan-400">
                  <ArrowUp className="h-3 w-3" />
                  {formatRate(iface.txPerSec)}
                </span>
                <span className="ml-auto text-[11px] text-zinc-600">
                  Σ ↓ {formatBytes(iface.totalRx)} · ↑ {formatBytes(iface.totalTx)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
});