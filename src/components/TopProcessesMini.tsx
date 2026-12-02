import { memo, useMemo } from "react";
import type { ProcessInfo } from "../lib/types";
import { formatBytes } from "../lib/format";

interface GroupedEntry {
  key: string;
  name: string;
  count: number;
  cpuUsage: number;
  memoryBytes: number;
}

interface Props {
  processes: ProcessInfo[];
  totalCount: number;
  onOpenProcesses: () => void;
}

export const TopProcessesMini = memo(function TopProcessesMini({
  processes,
  totalCount,
  onOpenProcesses,
}: Props) {
  const entries = useMemo<GroupedEntry[]>(() => {
    const map = new Map<string, GroupedEntry>();
    for (const p of processes) {
      const existing = map.get(p.name);
      if (existing) {
        existing.count += 1;
        existing.cpuUsage += p.cpuUsage;
        existing.memoryBytes += p.memoryBytes;
      } else {
        map.set(p.name, {
          key: `${p.name}-${p.pid}`,
          name: p.name,
          count: 1,
          cpuUsage: p.cpuUsage,
          memoryBytes: p.memoryBytes,
        });
      }
    }
    return [...map.values()]
      .sort((a, b) => b.cpuUsage - a.cpuUsage || b.memoryBytes - a.memoryBytes)
      .slice(0, 4);
  }, [processes]);

  return (
    <div className="rounded-xl border border-line bg-card">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="text-[11.5px] font-medium text-zinc-300">Top Active Processes</span>
        <button
          type="button"
          onClick={onOpenProcesses}
          className="text-[11px] text-emerald-400 hover:text-emerald-300"
        >
          Manage ({totalCount}) →
        </button>
      </div>
      <ul className="divide-y divide-line/60 text-xs">
        {entries.map((p) => (
          <li key={p.key} className="flex items-center gap-2 px-3 py-1.5">
            <span className="truncate font-medium text-zinc-200" title={p.name}>
              {p.name}
            </span>
            {p.count > 1 && (
              <span className="metric rounded border border-line bg-base px-1 text-[9.5px] text-zinc-500">
                ×{p.count}
              </span>
            )}
            <span className="metric ml-auto shrink-0 text-[11px] text-zinc-400">
              {p.cpuUsage.toFixed(1)}%
            </span>
            <span className="metric w-16 shrink-0 text-right text-[11px] text-zinc-500">
              {formatBytes(p.memoryBytes)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
});