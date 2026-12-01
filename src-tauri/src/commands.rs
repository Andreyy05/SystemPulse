//! Tauri IPC commands. All return `AppResult<T>`; errors serialize to
//! `{ code, message }` (see `error.rs`).

use std::sync::{atomic::Ordering, Arc};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::{
    config::{self, Settings, ALLOWED_INTERVALS_MS},
    error::{AppError, AppResult},
    state::{AppState, CollectorState, HISTORY_CAPACITY},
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
}

/// Returns the ring buffer (oldest first) so charts are populated immediately.
#[tauri::command]
pub async fn get_initial_history(state: AppStateRef<'_>) -> AppResult<InitialHistory> {
    let history = state.history.read().await.iter().cloned().collect();
    let latest = state.latest.read().await.clone();
    Ok(InitialHistory { history, latest, capacity: HISTORY_CAPACITY, collector: state.collector_state() })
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
pub fn set_paused(app: AppHandle, state: AppStateRef<'_>, paused: bool) -> CollectorState {
    tray::set_paused(&app, &state, paused);
    state.collector_state()
}

/// Changes the polling interval (500 / 1000 / 2000 ms) and persists it.
#[tauri::command]
pub async fn set_refresh_interval(app: AppHandle, state: AppStateRef<'_>, interval_ms: u64) -> AppResult<CollectorState> {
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
pub fn set_process_query(state: AppStateRef<'_>, sort_by: ProcessSort, filter: String) -> AppResult<()> {
    let mut query = state
        .process_query
        .lock()
        .map_err(|_| AppError::Other(anyhow::anyhow!("process query lock poisoned")))?;
    *query = ProcessQuery { sort_by, filter: filter.chars().take(128).collect() };
    drop(query);
    state.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub async fn get_settings(state: AppStateRef<'_>) -> AppResult<Settings> {
    Ok(state.settings.read().await.clone())
}

/// Validates, applies and persists settings. Returns the stored settings.
#[tauri::command]
pub async fn update_settings(app: AppHandle, state: AppStateRef<'_>, settings: Settings) -> AppResult<Settings> {
    settings.validate()?;
    config::save(&state.settings_path, &settings)?;
    apply_settings(&app, &state, settings.clone()).await;
    Ok(settings)
}

#[tauri::command]
pub async fn reset_settings(app: AppHandle, state: AppStateRef<'_>) -> AppResult<Settings> {
    let settings = Settings::default();
    config::save(&state.settings_path, &settings)?;
    apply_settings(&app, &state, settings.clone()).await;
    Ok(settings)
}

#[tauri::command]
pub fn get_settings_path(state: AppStateRef<'_>) -> String {
    state.settings_path.display().to_string()
}

async fn apply_settings(app: &AppHandle, state: &AppState, settings: Settings) {
    let interval_changed = state.interval_ms.swap(settings.refresh_interval_ms, Ordering::Relaxed)
        != settings.refresh_interval_ms;
    state.close_to_tray.store(settings.close_to_tray, Ordering::Relaxed);
    *state.settings.write().await = settings;
    if interval_changed {
        state.wake.notify_one();
        let _ = app.emit(tray::COLLECTOR_STATE_EVENT, state.collector_state());
    }
}