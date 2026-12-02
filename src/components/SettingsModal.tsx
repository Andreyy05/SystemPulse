import { useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  EyeOff,
  Keyboard,
  Pin,
  Power,
  RotateCcw,
  Settings as SettingsIcon,
  X,
} from "lucide-react";
import { api, inTauri, toAppError } from "../lib/api";
import { REFRESH_INTERVALS, type Settings, type Threshold } from "../lib/types";
import { cx } from "../lib/format";

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}

function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors",
        checked ? "border-emerald-500/50 bg-emerald-500/25" : "border-line bg-zinc-900",
      )}
    >
      <span
        className={cx(
          "inline-block h-3.5 w-3.5 rounded-full transition-transform",
          checked ? "translate-x-4 bg-emerald-400" : "translate-x-0.5 bg-zinc-500",
        )}
      />
    </button>
  );
}

interface ThresholdRowProps {
  label: string;
  hint: string;
  value: Threshold;
  onChange: (next: Threshold) => void;
}

function ThresholdRow({ label, hint, value, onChange }: ThresholdRowProps) {
  return (
    <div className="rounded-lg border border-line bg-base/70 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-zinc-200">{label}</div>
          <div className="text-[10.5px] text-zinc-500">{hint}</div>
        </div>
        <Toggle
          checked={value.enabled}
          onChange={(enabled) => onChange({ ...value, enabled })}
          label={`Enable ${label} alert`}
        />
      </div>

      <div
        className={cx(
          "mt-2.5 grid grid-cols-2 gap-2.5 transition-opacity",
          !value.enabled && "pointer-events-none opacity-45",
        )}
      >
        <label className="block">
          <span className="text-[10.5px] text-zinc-500">Threshold (%)</span>
          <input
            type="number"
            min={1}
            max={100}
            step={1}
            value={value.percent}
            onChange={(e) => onChange({ ...value, percent: Number(e.target.value) })}
            className="metric mt-1 h-7 w-full rounded-md border border-line bg-card px-2 text-xs text-zinc-100 focus:border-zinc-500 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-[10.5px] text-zinc-500">Sustained (s)</span>
          <input
            type="number"
            min={0}
            max={3600}
            step={1}
            value={value.durationSecs}
            onChange={(e) =>
              onChange({ ...value, durationSecs: Math.max(0, Number(e.target.value)) })
            }
            className="metric mt-1 h-7 w-full rounded-md border border-line bg-card px-2 text-xs text-zinc-100 focus:border-zinc-500 focus:outline-none"
          />
        </label>
      </div>
    </div>
  );
}

interface Props {
  open: boolean;
  settings: Settings | null;
  shortcut: string;
  onClose: () => void;
  onSave: (s: Settings) => Promise<Settings>;
  onReset: () => Promise<Settings>;
}

export function SettingsModal({ open, settings, shortcut, onClose, onSave, onReset }: Props) {
  const [draft, setDraft] = useState<Settings | null>(settings);
  const [configPath, setConfigPath] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(settings);
    setErrMsg(null);
    if (inTauri()) {
      api.getSettingsPath().then(setConfigPath).catch(() => {});
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, settings, onClose]);

  if (!open || !draft) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrMsg(null);
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      setErrMsg(toAppError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setErrMsg(null);
    try {
      const fresh = await onReset();
      setDraft(fresh);
    } catch (err) {
      setErrMsg(toAppError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2.5 backdrop-blur-sm"
      onMouseDown={onClose}
    >
      <form
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="animate-slide-in flex max-h-[94vh] w-full max-w-lg flex-col rounded-xl border border-line bg-card shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <SettingsIcon className="h-4 w-4 text-zinc-400" />
          <h2 id="settings-title" className="text-xs font-semibold text-zinc-100">
            Tray, Alerts & Preferences
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="ml-auto rounded p-1 text-zinc-500 hover:bg-white/5 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 overflow-y-auto p-3.5">
          <div className="space-y-2">
            <div className="text-[10.5px] font-medium tracking-wider text-zinc-500 uppercase">
              System Tray & Background
            </div>

            <div className="space-y-2.5 rounded-lg border border-line bg-base/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Power className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      Start Silently with Windows
                    </div>
                    <div className="text-[10.5px] text-zinc-500">
                      Launch straight into the system tray on OS login
                    </div>
                  </div>
                </div>
                <Toggle
                  checked={draft.launchAtStartup}
                  onChange={(launchAtStartup) => setDraft({ ...draft, launchAtStartup })}
                  label="Start silently with Windows"
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                <div className="flex items-center gap-2">
                  <EyeOff className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      Auto-Hide Widget on Blur
                    </div>
                    <div className="text-[10.5px] text-zinc-500">
                      Dismiss compact popover when clicking outside
                    </div>
                  </div>
                </div>
                <Toggle
                  checked={draft.hideOnBlur}
                  onChange={(hideOnBlur) => setDraft({ ...draft, hideOnBlur })}
                  label="Auto-hide widget on focus loss"
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                <div className="flex items-center gap-2">
                  <Pin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <div>
                    <div className="text-xs font-medium text-zinc-200">Pin Always-on-Top</div>
                    <div className="text-[10.5px] text-zinc-500">
                      Float above other apps and keep widget open
                    </div>
                  </div>
                </div>
                <Toggle
                  checked={draft.alwaysOnTop}
                  onChange={(alwaysOnTop) => setDraft({ ...draft, alwaysOnTop })}
                  label="Pin always on top"
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                <div>
                  <div className="text-xs font-medium text-zinc-200">
                    Close Button Hides to Tray
                  </div>
                  <div className="text-[10.5px] text-zinc-500">
                    Keep background monitoring & alerts alive
                  </div>
                </div>
                <Toggle
                  checked={draft.closeToTray}
                  onChange={(closeToTray) => setDraft({ ...draft, closeToTray })}
                  label="Minimize to system tray on window close"
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                <div className="flex items-center gap-2">
                  <Keyboard className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span className="text-xs text-zinc-300">Global Toggle Shortcut</span>
                </div>
                <kbd className="metric rounded border border-line bg-card px-2 py-0.5 text-[11px] text-emerald-400">
                  {shortcut}
                </kbd>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[10.5px] font-medium tracking-wider text-zinc-500 uppercase">
              Alert Thresholds
            </div>
            <ThresholdRow
              label="CPU Usage"
              hint="Alert when total processor load stays elevated"
              value={draft.cpu}
              onChange={(cpu) => setDraft({ ...draft, cpu })}
            />
            <ThresholdRow
              label="Memory Usage"
              hint="Alert when physical RAM usage stays above limit"
              value={draft.memory}
              onChange={(memory) => setDraft({ ...draft, memory })}
            />
            <ThresholdRow
              label="Disk Capacity"
              hint="Evaluated across all writable mounted volumes"
              value={draft.disk}
              onChange={(disk) => setDraft({ ...draft, disk })}
            />
          </div>

          <div className="space-y-2">
            <div className="text-[10.5px] font-medium tracking-wider text-zinc-500 uppercase">
              Notifications & Sampling
            </div>

            <div className="space-y-2.5 rounded-lg border border-line bg-base/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {draft.notificationsEnabled ? (
                    <Bell className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <BellOff className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  )}
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      Native OS Notifications
                    </div>
                    <div className="text-[10.5px] text-zinc-500">
                      System toast alerts when thresholds breach
                    </div>
                  </div>
                </div>
                <Toggle
                  checked={draft.notificationsEnabled}
                  onChange={(notificationsEnabled) =>
                    setDraft({ ...draft, notificationsEnabled })
                  }
                  label="Enable native OS notifications"
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                <div>
                  <div className="text-xs font-medium text-zinc-200">Cooldown (seconds)</div>
                  <div className="text-[10.5px] text-zinc-500">Pause between repeat OS alerts</div>
                </div>
                <input
                  type="number"
                  min={0}
                  max={86400}
                  step={10}
                  value={draft.notificationCooldownSecs}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notificationCooldownSecs: Math.max(0, Number(e.target.value)),
                    })
                  }
                  className="metric h-7 w-20 rounded-md border border-line bg-card px-2 text-right text-xs text-zinc-100 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                <div>
                  <div className="text-xs font-medium text-zinc-200">Refresh Interval</div>
                  <div className="text-[10.5px] text-zinc-500">Collector cadence</div>
                </div>
                <div className="flex rounded-lg border border-line bg-card p-0.5">
                  {REFRESH_INTERVALS.map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => setDraft({ ...draft, refreshIntervalMs: ms })}
                      className={cx(
                        "metric rounded px-2 py-0.5 text-[10.5px] transition-colors",
                        draft.refreshIntervalMs === ms
                          ? "bg-zinc-800 text-zinc-100"
                          : "text-zinc-500 hover:text-zinc-300",
                      )}
                    >
                      {ms < 1000 ? `${ms}ms` : `${ms / 1000}s`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[10.5px] font-medium tracking-wider text-zinc-500 uppercase">
              Keyboard Shortcuts
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-line bg-base/70 p-2.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Toggle Widget</span>
                <kbd className="metric rounded border border-line bg-card px-1.5 py-0.5 text-[10px] text-emerald-400">{shortcut}</kbd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Switch Tabs</span>
                <kbd className="metric rounded border border-line bg-card px-1.5 py-0.5 text-[10px] text-zinc-300">1 – 4</kbd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Pause / Resume</span>
                <kbd className="metric rounded border border-line bg-card px-1.5 py-0.5 text-[10px] text-zinc-300">Space</kbd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Compact / Full</span>
                <kbd className="metric rounded border border-line bg-card px-1.5 py-0.5 text-[10px] text-zinc-300">Ctrl+M</kbd>
              </div>
            </div>
          </div>

          {configPath && (
            <div className="rounded-lg border border-line/70 bg-base/40 px-2.5 py-1.5 text-[10px] text-zinc-500">
              <span className="text-zinc-600">Config: </span>
              <span className="selectable font-mono break-all text-zinc-400">{configPath}</span>
            </div>
          )}

          {errMsg && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errMsg}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line px-4 py-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={handleReset}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-line px-2.5 text-[11px] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200 disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            Defaults
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-7 rounded-lg border border-line px-2.5 text-[11px] text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-7 rounded-lg bg-emerald-500 px-3 text-[11px] font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}