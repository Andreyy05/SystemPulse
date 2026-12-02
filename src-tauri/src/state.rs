//! Shared application state.
//!
//! The background collector writes, IPC commands read. Locking strategy:
//! * `tokio::sync::RwLock` for data touched from async code (history, latest
//!   snapshot, settings) - many concurrent readers, one writer per tick.
//! * atomics for hot flags read on every tick or from synchronous window-event
//!   callbacks (interval, paused, close-to-tray, blur-hide, window mode).
//! * `std::sync::Mutex` for the tiny process query, which is cloned and handed
//!   to the blocking collection thread.
//!
//! Locks are never held across an `.await` on another lock.

use std::{
    collections::VecDeque,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Mutex,
    },
    time::{SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use tokio::sync::{Notify, RwLock};

use crate::{
    config::{Settings, WindowMode},
    telemetry::{HistoryPoint, ProcessQuery, TelemetrySnapshot},
};

/// Ring buffer capacity: 60 samples (= 60 s at the default 1 s interval).
pub const HISTORY_CAPACITY: usize = 60;

pub const GLOBAL_SHORTCUT_DISPLAY: &str = if cfg!(target_os = "macos") {
    "Cmd+Shift+S"
} else {
    "Ctrl+Shift+S"
};

pub struct AppState {
    pub history: RwLock<VecDeque<HistoryPoint>>,
    pub latest: RwLock<Option<TelemetrySnapshot>>,
    pub settings: RwLock<Settings>,
    pub settings_path: PathBuf,
    pub interval_ms: AtomicU64,
    pub paused: AtomicBool,
    pub close_to_tray: AtomicBool,
    pub hide_on_blur: AtomicBool,
    pub always_on_top: AtomicBool,
    pub is_expanded: AtomicBool,
    pub last_shown_ms: AtomicU64,
    pub process_query: Mutex<ProcessQuery>,
    /// Wakes the collector early (interval change, resume) instead of waiting
    /// for the current sleep to elapse.
    pub wake: Notify,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectorState {
    pub paused: bool,
    pub interval_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub mode: WindowMode,
    pub always_on_top: bool,
    pub hide_on_blur: bool,
    pub shortcut: &'static str,
}

pub fn epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

impl AppState {
    pub fn new(settings: Settings, settings_path: PathBuf) -> Self {
        Self {
            history: RwLock::new(VecDeque::with_capacity(HISTORY_CAPACITY)),
            latest: RwLock::new(None),
            interval_ms: AtomicU64::new(settings.refresh_interval_ms),
            close_to_tray: AtomicBool::new(settings.close_to_tray),
            hide_on_blur: AtomicBool::new(settings.hide_on_blur),
            always_on_top: AtomicBool::new(settings.always_on_top),
            is_expanded: AtomicBool::new(settings.window_mode == WindowMode::Expanded),
            last_shown_ms: AtomicU64::new(0),
            paused: AtomicBool::new(false),
            settings: RwLock::new(settings),
            settings_path,
            process_query: Mutex::new(ProcessQuery::default()),
            wake: Notify::new(),
        }
    }

    pub fn collector_state(&self) -> CollectorState {
        CollectorState {
            paused: self.paused.load(Ordering::Relaxed),
            interval_ms: self.interval_ms.load(Ordering::Relaxed),
        }
    }

    pub fn window_mode(&self) -> WindowMode {
        if self.is_expanded.load(Ordering::Relaxed) {
            WindowMode::Expanded
        } else {
            WindowMode::Compact
        }
    }

    pub fn window_state(&self) -> WindowState {
        WindowState {
            mode: self.window_mode(),
            always_on_top: self.always_on_top.load(Ordering::Relaxed),
            hide_on_blur: self.hide_on_blur.load(Ordering::Relaxed),
            shortcut: GLOBAL_SHORTCUT_DISPLAY,
        }
    }

    pub fn mark_shown(&self) {
        self.last_shown_ms.store(epoch_ms(), Ordering::Relaxed);
    }

    /// Appends a point, evicting the oldest once the buffer is full.
    pub async fn push_history(&self, point: HistoryPoint) {
        let mut history = self.history.write().await;
        if history.len() == HISTORY_CAPACITY {
            history.pop_front();
        }
        history.push_back(point);
    }

    pub fn process_query(&self) -> ProcessQuery {
        self.process_query.lock().map(|q| q.clone()).unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[tokio::test]
    async fn ring_buffer_caps_at_sixty_entries() {
        let state = AppState::new(Settings::default(), PathBuf::from("settings.json"));
        for i in 0..(HISTORY_CAPACITY + 15) {
            state
                .push_history(HistoryPoint {
                    timestamp: i as u64,
                    cpu: i as f32,
                    memory: 50.0,
                    swap: 0.0,
                    primary_disk: 40.0,
                    rx_per_sec: 0.0,
                    tx_per_sec: 0.0,
                })
                .await;
        }
        let history = state.history.read().await;
        assert_eq!(history.len(), HISTORY_CAPACITY);
        assert_eq!(history.front().unwrap().timestamp, 15);
        assert_eq!(history.back().unwrap().timestamp, (HISTORY_CAPACITY + 14) as u64);
    }
}