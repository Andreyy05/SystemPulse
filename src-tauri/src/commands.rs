//! Tauri IPC commands. All return `AppResult<T>`; errors serialize to
//! `{ code, message }` (see `error.rs`).

use std::sync::{atomic::Ordering, Arc};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt as AutostartExt;

use crate::{
    config::{self, Settings, WindowMode, ALLOWED_INTERVALS_MS},
    error::{AppError, AppResult},
    state::{AppState, CollectorState, WindowState, HISTORY_CAPACITY},
    telemetry::{self, HistoryPoint, ProcessQuery, ProcessSort, TelemetrySnapshot},
    tray,
};

type AppStateRef<'a> = State<'a, Arc<AppState>>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InitialHistory {
    pub history: Vec<HistoryPoint>,
    pub latest: Option<TelemetrySnapshot>,
    pub capacity: usize,
    pub collector: CollectorState,
    pub window: WindowState,
}

/// Returns the ring buffer (oldest first) so charts are populated immediately.
#[tauri::command]
pub async fn get_initial_history(state: AppStateRef<'_>) -> AppResult<InitialHistory> {
    let history = state.history.read().await.iter().cloned().collect();
    let latest = state.latest.read().await.clone();
    Ok(InitialHistory {
        history,
        latest,
        capacity: HISTORY_CAPACITY,
        collector: state.collector_state(),
        window: state.window_state(),
    })
}

/// Terminates a process (SIGTERM on Unix, TerminateProcess on Windows).
#[tauri::command]
pub async fn kill_process(pid: u32) -> AppResult<()> {
    let own_pid = std::process::id();
    // 0 = idle/kernel, 4 = Windows "System", 1 = init/launchd.
    let protected: &[u32] = if cfg!(windows) { &[0, 4] } else { &[0, 1] };
    if pid == own_pid || protected.contains(&pid) {
        return Err(AppError::ProtectedProcess(pid));
    }
    tauri::async_runtime::spawn_blocking(move || telemetry::terminate_process(pid))
        .await
        .map_err(|e| AppError::Other(anyhow::anyhow!("kill task failed: {e}")))?
}

#[tauri::command]
pub fn get_collector_state(state: AppStateRef<'_>) -> CollectorState {
    state.collector_state()
}

#[tauri::command]
pub fn get_window_state(state: AppStateRef<'_>) -> WindowState {
    state.window_state()
}

#[tauri::command]
pub fn hide_to_tray(app: AppHandle) {
    tray::hide_window(&app);
}

#[tauri::command]
pub fn snap_to_tray(app: AppHandle) {
    tray::snap_window_to_tray(&app);
}

#[tauri::command]
pub async fn set_window_mode(
    app: AppHandle,
    state: AppStateRef<'_>,
    mode: WindowMode,
) -> AppResult<WindowState> {
    tray::apply_window_mode(&app, &state, mode, true);
    let snapshot = {
        let mut settings = state.settings.write().await;
        settings.window_mode = mode;
        settings.clone()
    };
    config::save(&state.settings_path, &snapshot)?;
    Ok(state.window_state())
}

#[tauri::command]
pub async fn set_always_on_top(
    app: AppHandle,
    state: AppStateRef<'_>,
    always_on_top: bool,
) -> AppResult<WindowState> {
    state.always_on_top.store(always_on_top, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window(tray::MAIN_WINDOW) {
        let _ = w.set_always_on_top(always_on_top);
    }
    let snapshot = {
        let mut settings = state.settings.write().await;
        settings.always_on_top = always_on_top;
        settings.clone()
    };
    config::save(&state.settings_path, &snapshot)?;
    let ws = state.window_state();
    let _ = app.emit(tray::WINDOW_STATE_EVENT, &ws);
    Ok(ws)
}

#[tauri::command]
pub fn set_paused(app: AppHandle, state: AppStateRef<'_>, paused: bool) -> CollectorState {
    tray::set_paused(&app, &state, paused);
    state.collector_state()
}

/// Changes the polling interval (500 / 1000 / 2000 ms) and persists it.
#[tauri::command]
pub async fn set_refresh_interval(
    app: AppHandle,
    state: AppStateRef<'_>,
    interval_ms: u64,
) -> AppResult<CollectorState> {
    if !ALLOWED_INTERVALS_MS.contains(&interval_ms) {
        return Err(AppError::InvalidConfig(format!(
            "refresh interval must be one of {ALLOWED_INTERVALS_MS:?} ms"
        )));
    }
    let snapshot = {
        let mut settings = state.settings.write().await;
        settings.refresh_interval_ms = interval_ms;
        settings.clone()
    };
    state.interval_ms.store(interval_ms, Ordering::Relaxed);
    state.wake.notify_one();
    config::save(&state.settings_path, &snapshot)?;
    let collector = state.collector_state();
    let _ = app.emit(tray::COLLECTOR_STATE_EVENT, collector);
    Ok(collector)
}

/// Sets how the top-N process list is selected (sort key + name/PID filter).
#[tauri::command]
pub fn set_process_query(
    state: AppStateRef<'_>,
    sort_by: ProcessSort,
    filter: String,
) -> AppResult<()> {
    let mut query = state
        .process_query
        .lock()
        .map_err(|_| AppError::Other(anyhow::anyhow!("process query lock poisoned")))?;
    *query = ProcessQuery {
        sort_by,
        filter: filter.chars().take(128).collect(),
    };
    drop(query);
    state.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub async fn get_settings(app: AppHandle, state: AppStateRef<'_>) -> AppResult<Settings> {
    let mut current = state.settings.read().await.clone();
    if let Ok(enabled) = app.autolaunch().is_enabled() {
        current.launch_at_startup = enabled;
    }
    Ok(current)
}

/// Validates, applies and persists settings. Returns the stored settings.
#[tauri::command]
pub async fn update_settings(
    app: AppHandle,
    state: AppStateRef<'_>,
    settings: Settings,
) -> AppResult<Settings> {
    settings.validate()?;
    sync_os_autostart(&app, settings.launch_at_startup);
    config::save(&state.settings_path, &settings)?;
    apply_settings(&app, &state, settings.clone()).await;
    Ok(settings)
}

#[tauri::command]
pub async fn reset_settings(app: AppHandle, state: AppStateRef<'_>) -> AppResult<Settings> {
    let settings = Settings::default();
    sync_os_autostart(&app, settings.launch_at_startup);
    config::save(&state.settings_path, &settings)?;
    apply_settings(&app, &state, settings.clone()).await;
    Ok(settings)
}

#[tauri::command]
pub fn get_settings_path(state: AppStateRef<'_>) -> String {
    state.settings_path.display().to_string()
}

pub fn sync_os_autostart(app: &AppHandle, enable: bool) {
    let launcher = app.autolaunch();
    let res = if enable {
        launcher.enable()
    } else {
        launcher.disable()
    };
    if let Err(err) = res {
        log::warn!("failed to sync OS autostart ({enable}): {err}");
    }
}

async fn apply_settings(app: &AppHandle, state: &AppState, settings: Settings) {
    let interval_changed = state
        .interval_ms
        .swap(settings.refresh_interval_ms, Ordering::Relaxed)
        != settings.refresh_interval_ms;
    let mode_changed = state.window_mode() != settings.window_mode;

    state
        .close_to_tray
        .store(settings.close_to_tray, Ordering::Relaxed);
    state
        .hide_on_blur
        .store(settings.hide_on_blur, Ordering::Relaxed);
    state
        .always_on_top
        .store(settings.always_on_top, Ordering::Relaxed);

    if let Some(w) = app.get_webview_window(tray::MAIN_WINDOW) {
        let _ = w.set_always_on_top(settings.always_on_top);
    }

    if mode_changed {
        tray::apply_window_mode(app, state, settings.window_mode, false);
    } else {
        let _ = app.emit(tray::WINDOW_STATE_EVENT, state.window_state());
    }

    *state.settings.write().await = settings;
    if interval_changed {
        state.wake.notify_one();
        let _ = app.emit(tray::COLLECTOR_STATE_EVENT, state.collector_state());
    }
}