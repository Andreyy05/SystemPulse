//! System tray: icon, live CPU/RAM tooltip and quick context menu.

use std::sync::{atomic::Ordering, Arc};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Wry,
};

use crate::{state::AppState, telemetry::TelemetrySnapshot};

pub const TRAY_ID: &str = "syspulse-tray";
pub const MAIN_WINDOW: &str = "main";
pub const COLLECTOR_STATE_EVENT: &str = "collector-state";

/// Menu items whose labels change at runtime.
pub struct TrayHandles {
    readout: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
    pause: MenuItem<Wry>,
}

pub fn init(app: &AppHandle) -> tauri::Result<()> {
    let readout = MenuItem::with_id(app, "readout", "CPU --  |  RAM --", false, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Hide Window", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", "Pause Monitoring", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit SysPulse", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &readout,
            &PredefinedMenuItem::separator(app)?,
            &toggle,
            &pause,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("SysPulse - starting...")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => toggle_window(app),
            "pause" => toggle_pause(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    builder.build(app)?;

    app.manage(TrayHandles { readout, toggle, pause });
    Ok(())
}

/// Refreshes the tooltip and the disabled readout menu item. Called every tick.
pub fn update_readout(app: &AppHandle, snap: &TelemetrySnapshot) {
    let line = format!("CPU {:.0}%  |  RAM {:.0}%", snap.cpu.usage, snap.memory.usage_percent);
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let alerts = if snap.active_alerts.is_empty() {
            String::new()
        } else {
            format!("\n{} active alert(s)", snap.active_alerts.len())
        };
        let _ = tray.set_tooltip(Some(format!("SysPulse - {}\n{line}{alerts}", snap.system.hostname)));
    }
    if let Some(h) = app.try_state::<TrayHandles>() {
        let _ = h.readout.set_text(&line);
    }
}

pub fn sync_window_label(app: &AppHandle, visible: bool) {
    if let Some(h) = app.try_state::<TrayHandles>() {
        let _ = h.toggle.set_text(if visible { "Hide Window" } else { "Show Window" });
    }
}

pub fn sync_pause_label(app: &AppHandle, paused: bool) {
    if let Some(h) = app.try_state::<TrayHandles>() {
        let _ = h.pause.set_text(if paused { "Resume Monitoring" } else { "Pause Monitoring" });
    }
}

pub fn show_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN_WINDOW) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        sync_window_label(app, true);
    }
}

pub fn hide_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN_WINDOW) {
        let _ = w.hide();
        sync_window_label(app, false);
    }
}

fn toggle_window(app: &AppHandle) {
    let visible = app
        .get_webview_window(MAIN_WINDOW)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    if visible { hide_window(app) } else { show_window(app) }
}

fn toggle_pause(app: &AppHandle) {
    let state = app.state::<Arc<AppState>>();
    let paused = !state.paused.load(Ordering::Relaxed);
    set_paused(app, &state, paused);
}

/// Single source of truth for pausing (used by tray and IPC command).
pub fn set_paused(app: &AppHandle, state: &AppState, paused: bool) {
    state.paused.store(paused, Ordering::Relaxed);
    state.wake.notify_one();
    sync_pause_label(app, paused);
    let _ = app.emit(COLLECTOR_STATE_EVENT, state.collector_state());
}