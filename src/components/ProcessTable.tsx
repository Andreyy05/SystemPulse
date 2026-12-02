import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Boxes,
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Layers,
  Search,
  X,
} from "lucide-react";
import { Empty, Panel } from "./Panel";
import { ConfirmKillDialog } from "./ConfirmKillDialog";
import { useDebounced } from "../hooks/useDebounced";
import { api, inTauri, toAppError } from "../lib/api";
import type { ProcessInfo, ProcessSort } from "../lib/types";
import { cx, formatBytes, STATUS_STYLES, statusFor } from "../lib/format";
import type { ToastKind } from "./ToastHost";

type SortColumn = "cpu" | "memory" | "pid" | "name";
type SortDir = "asc" | "desc";

interface DisplayRow extends ProcessInfo {
  instanceCount: number;
}

interface Props {
  processes: ProcessInfo[];
  totalCount: number;
  cpuThreshold: number;
  compact?: boolean;
  onNotify: (kind: ToastKind, message: string) => void;
}

export const ProcessTable = memo(function ProcessTable({
  processes,
  totalCount,
  cpuThreshold,
  compact = false,
  onNotify,
}: Props) {
  const [backendSort, setBackendSort] = useState<ProcessSort>("cpu");
  const [sortCol, setSortCol] = useState<SortColumn>("cpu");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [grouped, setGrouped] = useState(false);
  const [filter, setFilter] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<ProcessInfo | null>(null);
  const debouncedFilter = useDebounced(filter, 160);

  useEffect(() => {
    if (!inTauri()) return;
    api.setProcessQuery(backendSort, debouncedFilter).catch((err) => {
      onNotify("error", toAppError(err).message);
    });
  }, [backendSort, debouncedFilter, onNotify]);

  const handleSort = (col: SortColumn) => {
    if (col === "cpu" || col === "memory") {
      setBackendSort(col);
    }
    if (sortCol === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortCol(col);
      setSortDir(col === "name" || col === "pid" ? "asc" : "desc");
    }
  };

  const selectTopMode = (mode: ProcessSort) => {
    setBackendSort(mode);
    setSortCol(mode);
    setSortDir("desc");
  };

  const rows = useMemo<DisplayRow[]>(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? processes.filter(
          (p) => p.name.toLowerCase().includes(q) || String(p.pid).includes(q),
        )
      : processes;

    let base: DisplayRow[];
    if (grouped) {
      const map = new Map<string, DisplayRow>();
      for (const p of filtered) {
        const cur = map.get(p.name);
        if (cur) {
          cur.instanceCount += 1;
          cur.cpuUsage += p.cpuUsage;
          cur.memoryBytes += p.memoryBytes;
        } else {
          map.set(p.name, { ...p, instanceCount: 1 });
        }
      }
      base = [...map.values()];
    } else {
      base = filtered.map((p) => ({ ...p, instanceCount: 1 }));
    }

    const mul = sortDir === "asc" ? 1 : -1;
    return base.sort((a, b) => {
      switch (sortCol) {
        case "cpu":
          return (a.cpuUsage - b.cpuUsage) * mul || b.memoryBytes - a.memoryBytes;
        case "memory":
          return (a.memoryBytes - b.memoryBytes) * mul || b.cpuUsage - a.cpuUsage;
        case "pid":
          return (a.pid - b.pid) * mul;
        case "name":
          return a.name.localeCompare(b.name) * mul;
      }
    });
  }, [processes, filter, grouped, sortCol, sortDir]);

  const handleKill = useCallback(
    async (proc: ProcessInfo) => {
      try {
        await api.killProcess(proc.pid);
        onNotify("ok", `Terminated ${proc.name} (PID ${proc.pid})`);
        setConfirmTarget(null);
      } catch (err) {
        onNotify("error", toAppError(err).message);
        setConfirmTarget(null);
      }
    },
    [onNotify],
  );

  const renderSortIcon = (col: SortColumn) => {
    if (sortCol !== col) return <ChevronsUpDown className="h-3 w-3 text-zinc-600" />;
    return sortDir === "desc" ? (
      <ChevronDown className="h-3 w-3 text-zinc-200" />
    ) : (
      <ChevronUp className="h-3 w-3 text-zinc-200" />
    );
  };

  return (
    <>
      <Panel
        title="Top Processes"
        icon={<Layers />}
        bodyClassName="p-0 flex flex-col"
        actions={
          <div className="flex items-center gap-1.5">
            <span className="metric text-[11px] text-zinc-600">
              {rows.length}/{totalCount}
            </span>
            <button
              type="button"
              onClick={() => setGrouped((g) => !g)}
              title="Group subprocesses with identical executable names"
              className={cx(
                "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] transition-colors",
                grouped
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-line bg-base text-zinc-500 hover:text-zinc-300",
              )}
            >
              <Boxes className="h-3 w-3" />
              {!compact && "Group"}
            </button>
            <div className="flex rounded-lg border border-line bg-base p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => selectTopMode("cpu")}
                className={cx(
                  "rounded px-2 py-0.5 transition-colors",
                  backendSort === "cpu"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300",
                )}
              >
                CPU
              </button>
              <button
                type="button"
                onClick={() => selectTopMode("memory")}
                className={cx(
                  "rounded px-2 py-0.5 transition-colors",
                  backendSort === "memory"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300",
                )}
              >
                RAM
              </button>
            </div>
          </div>
        }
      >
        <div className={cx("border-b border-line", compact ? "px-3 py-2" : "px-4 py-2.5")}>
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter all processes by name or PID..."
              aria-label="Filter processes by name or PID"
              className="h-7 w-full rounded-lg border border-line bg-base pr-7 pl-8 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
            />
            {filter && (
              <button
                type="button"
                onClick={() => setFilter("")}
                aria-label="Clear filter"
                className="absolute right-2 rounded p-0.5 text-zinc-500 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-6">
            <Empty>
              {filter ? `No processes matching "${filter}"` : "Collecting process telemetry..."}
            </Empty>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[10.5px] font-medium text-zinc-500">
                  {!compact && (
                    <th className="w-20 py-2 pl-4 pr-2">
                      <button
                        type="button"
                        onClick={() => handleSort("pid")}
                        className="inline-flex items-center gap-1 hover:text-zinc-300"
                      >
                        PID {renderSortIcon("pid")}
                      </button>
                    </th>
                  )}
                  <th className={cx("py-2", compact ? "pl-3 pr-1.5" : "px-2")}>
                    <button
                      type="button"
                      onClick={() => handleSort("name")}
                      className="inline-flex items-center gap-1 hover:text-zinc-300"
                    >
                      Process {renderSortIcon("name")}
                    </button>
                  </th>
                  <th className={cx("py-2 px-1.5 text-right", compact ? "w-16" : "w-32")}>
                    <button
                      type="button"
                      onClick={() => handleSort("cpu")}
                      className="ml-auto inline-flex items-center gap-1 hover:text-zinc-300"
                    >
                      CPU {renderSortIcon("cpu")}
                    </button>
                  </th>
                  <th className={cx("py-2 px-1.5 text-right", compact ? "w-20" : "w-28")}>
                    <button
                      type="button"
                      onClick={() => handleSort("memory")}
                      className="ml-auto inline-flex items-center gap-1 hover:text-zinc-300"
                    >
                      RAM {renderSortIcon("memory")}
                    </button>
                  </th>
                  {!compact && <th className="hidden w-24 py-2 px-2 sm:table-cell">Status</th>}
                  <th className={cx("py-2 pl-1.5 text-right", compact ? "w-12 pr-3" : "w-20 pr-4")}>
                    {compact ? "" : "Action"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {rows.map((proc) => {
                  const cpuStyle = STATUS_STYLES[statusFor(proc.cpuUsage, cpuThreshold, 25)];
                  const memMb = proc.memoryBytes / (1024 * 1024);
                  return (
                    <tr key={proc.pid} className="group transition-colors hover:bg-white/[0.02]">
                      {!compact && (
                        <td className="metric py-2 pl-4 pr-2 text-zinc-500">
                          {proc.instanceCount > 1 ? `×${proc.instanceCount}` : proc.pid}
                        </td>
                      )}
                      <td
                        className={cx(
                          "py-2",
                          compact ? "max-w-[138px] pl-3 pr-1.5" : "max-w-[200px] px-2",
                        )}
                        title={`${proc.name} (PID ${proc.pid})`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-zinc-200">{proc.name}</span>
                          {proc.instanceCount > 1 && (
                            <span className="metric shrink-0 rounded border border-line bg-base px-1 text-[9.5px] text-zinc-400">
                              ×{proc.instanceCount}
                            </span>
                          )}
                        </div>
                        {compact && (
                          <div className="metric text-[10px] leading-tight text-zinc-600">
                            {proc.instanceCount > 1 ? `${proc.instanceCount} instances` : `PID ${proc.pid}`}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {!compact && (
                            <div className="hidden h-1 w-12 overflow-hidden rounded-full bg-zinc-800 md:block">
                              <div
                                className={cx("h-full rounded-full", cpuStyle.bg)}
                                style={{ width: `${Math.min(proc.cpuUsage, 100)}%` }}
                              />
                            </div>
                          )}
                          <span
                            className={cx(
                              "metric font-medium",
                              proc.cpuUsage >= 50 ? cpuStyle.text : "text-zinc-200",
                            )}
                          >
                            {proc.cpuUsage.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td
                        className="metric py-2 px-1.5 text-right text-zinc-300"
                        title={formatBytes(proc.memoryBytes)}
                      >
                        {memMb >= 1024
                          ? `${(memMb / 1024).toFixed(1)}G`
                          : `${memMb.toFixed(0)}M`}
                      </td>
                      {!compact && (
                        <td className="hidden py-2 px-2 sm:table-cell">
                          <span className="inline-flex items-center rounded border border-line bg-base px-1.5 py-0.5 text-[10px] text-zinc-400">
                            {proc.status}
                          </span>
                        </td>
                      )}
                      <td className={cx("py-2 pl-1.5 text-right", compact ? "pr-3" : "pr-4")}>
                        <button
                          type="button"
                          disabled={proc.instanceCount > 1}
                          onClick={() => setConfirmTarget(proc)}
                          title={
                            proc.instanceCount > 1
                              ? "Ungroup processes to terminate a specific PID"
                              : `Terminate ${proc.name} (PID ${proc.pid})`
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-line bg-base px-1.5 py-1 text-[10.5px] text-zinc-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 disabled:pointer-events-none disabled:opacity-35"
                        >
                          <Ban className="h-3 w-3" />
                          {!compact && "End"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ConfirmKillDialog
        process={confirmTarget}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleKill}
      />
    </>
  );
});