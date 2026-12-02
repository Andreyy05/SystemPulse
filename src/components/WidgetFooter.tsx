import { memo } from "react";
import { CornerDownRight, Keyboard, Thermometer } from "lucide-react";
import { api, inTauri } from "../lib/api";
import type { TemperatureSensor } from "../lib/types";

interface Props {
  topSensor: TemperatureSensor | null;
  cpuBrand: string;
  shortcut: string;
}

export const WidgetFooter = memo(function WidgetFooter({
  topSensor,
  cpuBrand,
  shortcut,
}: Props) {
  const handleSnap = () => {
    if (!inTauri()) return;
    api.snapToTray().catch(() => {});
  };

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-line bg-base/90 px-3 text-[10.5px] text-zinc-500">
      <div className="flex min-w-0 items-center gap-2">
        {topSensor ? (
          <span className="metric inline-flex items-center gap-1 text-zinc-400">
            <Thermometer className="h-3 w-3 text-emerald-400" />
            {topSensor.celsius.toFixed(0)}°C
          </span>
        ) : null}
        <span className="truncate text-zinc-500">{cpuBrand || "Tray Resident"}</span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={handleSnap}
          title="Snap widget back to bottom-right tray corner"
          className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-300"
        >
          <CornerDownRight className="h-3 w-3" />
          <span className="hidden sm:inline">Dock</span>
        </button>
        <span className="metric inline-flex items-center gap-1 text-zinc-400">
          <Keyboard className="h-3 w-3 text-zinc-500" />
          {shortcut}
        </span>
      </div>
    </footer>
  );
});