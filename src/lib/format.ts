const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  const v = bytes / 1024 ** i;
  return `${v.toFixed(i === 0 ? 0 : v >= 100 ? 0 : digits)} ${UNITS[i]}`;
}

export function formatRate(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatPercent(v: number, digits = 1): string {
  return `${(Number.isFinite(v) ? v : 0).toFixed(digits)}%`;
}

export function formatUptime(totalSecs: number): string {
  const d = Math.floor(totalSecs / 86400);
  const h = Math.floor((totalSecs % 86400) / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = Math.floor(totalSecs % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function formatMhz(mhz: number): string {
  return mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${mhz} MHz`;
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export type Status = "ok" | "warn" | "crit";

/** emerald -> amber -> rose. `crit` at the configured alert threshold. */
export function statusFor(value: number, critAt = 85, warnGap = 20): Status {
  if (value >= critAt) return "crit";
  if (value >= Math.max(critAt - warnGap, 0)) return "warn";
  return "ok";
}

export const STATUS_STYLES: Record<Status, { text: string; bg: string; stroke: string; fill: string; dot: string }> = {
  ok: { text: "text-emerald-400", bg: "bg-emerald-400", stroke: "#34D399", fill: "rgba(52,211,153,0.14)", dot: "bg-emerald-400" },
  warn: { text: "text-amber-400", bg: "bg-amber-400", stroke: "#FBBF24", fill: "rgba(251,191,36,0.14)", dot: "bg-amber-400" },
  crit: { text: "text-rose-400", bg: "bg-rose-500", stroke: "#FB7185", fill: "rgba(251,113,133,0.16)", dot: "bg-rose-400" },
};

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function formatCompactBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0B";
  const units = ["B", "K", "M", "G", "T"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const v = bytes / 1024 ** i;
  return `${v.toFixed(i <= 1 || v >= 100 ? 0 : 1)}${units[i]}`;
}

export function formatShortUptime(totalSecs: number): string {
  const d = Math.floor(totalSecs / 86400);
  const h = Math.floor((totalSecs % 86400) / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}