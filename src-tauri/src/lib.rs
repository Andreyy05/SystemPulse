//! SysPulse Desktop - native tray-first real-time system monitor.

mod alerts;
mod commands;
mod config;
mod error;
mod state;
mod telemetry;
mod tray;
mod tray_icon;

use std::sync::{atomic::Ordering, Arc};

use tauri::{Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::{
    config::WindowMode,
    state::{epoch_ms, AppState},
};

const GLOBAL_SHORTCUT: &str = "CommandOrControl+Shift+S";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::summon_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(if cfg!(debug_assertions) {
                    log::LevelFilter::Debug
                } else {
                    log::LevelFilter::Info
                })
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let settings_path = config::settings_path(&handle)?;
            let settings = config::load(&settings_path);
            let initial_mode = settings.window_mode;
            let initial_aot = settings.always_on_top;

            let state = Arc::new(AppState::new(settings, settings_path));
            app.manage(state.clone());

            tray::init(&handle, &state)?;

            // Register global accelerator (Ctrl+Shift+S / Cmd+Shift+S) to summon/dismiss widget.
            let shortcut_handle = handle.clone();
            if let Err(err) = app.global_shortcut().on_shortcut(
                GLOBAL_SHORTCUT,
                move |_app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        tray::toggle_window(&shortcut_handle);
                    }
                },
            ) {
                log::warn!("could not register global shortcut {GLOBAL_SHORTCUT}: {err}");
            }

            let silent_autostart = std::env::args()
                .any(|arg| arg == "--autostart" || arg == "--minimized" || arg == "--silent");

            if let Some(window) = handle.get_webview_window(tray::MAIN_WINDOW) {
                let _ = window.set_icon(tray_icon::render_tray_icon(tray_icon::TrayTone::Nominal, 2));
                let _ = window.set_always_on_top(initial_aot);
            }

            tray::apply_window_mode(&handle, &state, initial_mode, !silent_autostart);
            if silent_autostart {
                tray::sync_window_label(&handle, false);
            }

            telemetry::spawn_collector(handle, state);
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != tray::MAIN_WINDOW {
                return;
            }
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let state = window.state::<Arc<AppState>>();
                    if state.close_to_tray.load(Ordering::Relaxed) {
                        api.prevent_close();
                        tray::hide_window(window.app_handle());
                    }
                }
                WindowEvent::Focused(false) => {
                    let state = window.state::<Arc<AppState>>();
                    let flyout_hide = state.hide_on_blur.load(Ordering::Relaxed)
                        && state.window_mode() == WindowMode::Compact
                        && !state.always_on_top.load(Ordering::Relaxed)
                        && epoch_ms().saturating_sub(state.last_shown_ms.load(Ordering::Relaxed)) > 300;
                    if flyout_hide {
                        tray::hide_window(window.app_handle());
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_initial_history,
            commands::kill_process,
            commands::get_collector_state,
            commands::get_window_state,
            commands::hide_to_tray,
            commands::snap_to_tray,
            commands::set_window_mode,
            commands::set_always_on_top,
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