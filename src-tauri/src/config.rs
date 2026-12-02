//! Persistent user settings (alert thresholds, refresh interval, tray & widget behaviour).
//!
//! Stored as pretty-printed JSON at `<app_config_dir>/settings.json`, e.g.
//! `%APPDATA%\dev.syspulse.desktop\settings.json` on Windows.

use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::error::{AppError, AppResult};

/// Refresh intervals selectable from the UI.
pub const ALLOWED_INTERVALS_MS: [u64; 3] = [500, 1_000, 2_000];
const SETTINGS_FILE: &str = "settings.json";
const MAX_DURATION_SECS: u64 = 3_600;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WindowMode {
    #[default]
    Compact,
    Expanded,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Threshold {
    pub enabled: bool,
    /// Usage percentage (0-100] at or above which the threshold is breached.
    pub percent: f32,
    /// How long the breach must be sustained before an alert fires.
    pub duration_secs: u64,
}

impl Default for Threshold {
    fn default() -> Self {
        Self { enabled: true, percent: 90.0, duration_secs: 5 }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub cpu: Threshold,
    pub memory: Threshold,
    pub disk: Threshold,
    /// Show native OS notifications (in-app banners are always shown).
    pub notifications_enabled: bool,
    /// Minimum seconds between two OS notifications for the same alert.
    pub notification_cooldown_secs: u64,
    /// Closing the window hides it to the system tray instead of quitting.
    pub close_to_tray: bool,
    /// Hide the compact tray widget automatically when clicking outside it.
    pub hide_on_blur: bool,
    /// Keep SysPulse floating above other windows.
    pub always_on_top: bool,
    /// Start SysPulse silently in the system tray when logging into the OS.
    pub launch_at_startup: bool,
    /// Last active layout mode (compact tray widget vs. expanded full dashboard).
    pub window_mode: WindowMode,
    pub refresh_interval_ms: u64,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            cpu: Threshold { enabled: true, percent: 85.0, duration_secs: 5 },
            memory: Threshold { enabled: true, percent: 90.0, duration_secs: 5 },
            disk: Threshold { enabled: true, percent: 90.0, duration_secs: 0 },
            notifications_enabled: true,
            notification_cooldown_secs: 300,
            close_to_tray: true,
            hide_on_blur: true,
            always_on_top: false,
            launch_at_startup: false,
            window_mode: WindowMode::Compact,
            refresh_interval_ms: 1_000,
        }
    }
}

impl Threshold {
    fn validate(&self, name: &str) -> AppResult<()> {
        if !self.percent.is_finite() || self.percent <= 0.0 || self.percent > 100.0 {
            return Err(AppError::InvalidConfig(format!(
                "{name} threshold must be between 1 and 100 %, got {}",
                self.percent
            )));
        }
        if self.duration_secs > MAX_DURATION_SECS {
            return Err(AppError::InvalidConfig(format!(
                "{name} duration must be at most {MAX_DURATION_SECS} s"
            )));
        }
        Ok(())
    }

    fn sanitize(&mut self, fallback: &Threshold) {
        if !self.percent.is_finite() || self.percent <= 0.0 || self.percent > 100.0 {
            self.percent = fallback.percent;
        }
        self.duration_secs = self.duration_secs.min(MAX_DURATION_SECS);
    }
}

impl Settings {
    /// Strict validation for settings coming from the UI.
    pub fn validate(&self) -> AppResult<()> {
        self.cpu.validate("CPU")?;
        self.memory.validate("Memory")?;
        self.disk.validate("Disk")?;
        if !ALLOWED_INTERVALS_MS.contains(&self.refresh_interval_ms) {
            return Err(AppError::InvalidConfig(format!(
                "refresh interval must be one of {ALLOWED_INTERVALS_MS:?} ms"
            )));
        }
        if self.notification_cooldown_secs > 24 * 3_600 {
            return Err(AppError::InvalidConfig("notification cooldown must be at most 24 h".into()));
        }
        Ok(())
    }

    /// Lenient repair for settings loaded from disk (hand-edited files).
    pub fn sanitized(mut self) -> Self {
        let defaults = Settings::default();
        self.cpu.sanitize(&defaults.cpu);
        self.memory.sanitize(&defaults.memory);
        self.disk.sanitize(&defaults.disk);
        if !ALLOWED_INTERVALS_MS.contains(&self.refresh_interval_ms) {
            self.refresh_interval_ms = defaults.refresh_interval_ms;
        }
        self.notification_cooldown_secs = self.notification_cooldown_secs.min(24 * 3_600);
        self
    }
}

pub fn settings_path(app: &AppHandle) -> AppResult<PathBuf> {
    Ok(app.path().app_config_dir()?.join(SETTINGS_FILE))
}

/// Loads settings, falling back to defaults when the file is missing or corrupt.
/// A corrupt file is preserved as `settings.json.bak` so user edits are not lost.
pub fn load(path: &Path) -> Settings {
    match fs::read_to_string(path) {
        Ok(raw) => match serde_json::from_str::<Settings>(&raw) {
            Ok(settings) => settings.sanitized(),
            Err(err) => {
                log::warn!("settings file {} is invalid ({err}); using defaults", path.display());
                let _ = fs::rename(path, path.with_extension("json.bak"));
                Settings::default()
            }
        },
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Settings::default(),
        Err(err) => {
            log::warn!("cannot read settings file {}: {err}; using defaults", path.display());
            Settings::default()
        }
    }
}

/// Atomically writes settings (write temp file, then rename).
pub fn save(path: &Path, settings: &Settings) -> AppResult<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(settings)?)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_and_sanitizes_settings() {
        let mut s = Settings::default();
        assert!(s.validate().is_ok());

        s.cpu.percent = 120.0;
        assert!(s.validate().is_err());

        s.refresh_interval_ms = 750;
        let clean = s.sanitized();
        assert_eq!(clean.cpu.percent, 85.0);
        assert_eq!(clean.refresh_interval_ms, 1_000);
        assert!(clean.validate().is_ok());
    }

    #[test]
    fn saves_and_overwrites_atomically() {
        let dir = std::env::temp_dir().join(format!("syspulse-test-{}", std::process::id()));
        let path = dir.join("settings.json");
        let mut s = Settings::default();
        save(&path, &s).expect("initial save");
        s.cpu.percent = 75.0;
        s.window_mode = WindowMode::Expanded;
        save(&path, &s).expect("overwrite save");
        let loaded = load(&path);
        assert_eq!(loaded.cpu.percent, 75.0);
        assert_eq!(loaded.window_mode, WindowMode::Expanded);
        let _ = fs::remove_dir_all(&dir);
    }
}