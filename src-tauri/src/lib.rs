//! SysPulse Desktop - native real-time system monitor.

mod alerts;
mod commands;
mod config;
mod error;
mod state;
mod telemetry;
mod tray;

use std::sync::{atomic::Ordering, Arc};

use tauri::{Manager, WindowEvent};

use crate::state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(if cfg!(debug_assertions) { log::LevelFilter::Debug } else { log::LevelFilter::Info })
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let settings_path = config::settings_path(&handle)?;
            let settings = config::load(&settings_path);
            let state = Arc::new(AppState::new(settings, settings_path));
            app.manage(state.clone());

            tray::init(&handle)?;
            telemetry::spawn_collector(handle, state);
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != tray::MAIN_WINDOW {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<Arc<AppState>>();
                if state.close_to_tray.load(Ordering::Relaxed) {
                    api.prevent_close();
                    tray::hide_window(window.app_handle());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_initial_history,
            commands::kill_process,
            commands::get_collector_state,
            commands::set_paused,
            commands::set_refresh_interval,
            commands::set_process_query,
            commands::get_settings,
            commands::update_settings,
            commands::reset_settings,
            commands::get_settings_path,
        ])
        .run(tauri::generate_context!())
        .expect("error while running SysPulse");
}