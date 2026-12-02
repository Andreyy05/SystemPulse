//! System tray & frameless popover window orchestration.

use std::sync::{atomic::Ordering, Arc, Mutex};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Size, WebviewWindow, Wry,
};

use crate::{
    config::{Settings, WindowMode},
    state::{epoch_ms, AppState, GLOBAL_SHORTCUT_DISPLAY},
    telemetry::TelemetrySnapshot,
    tray_icon::{render_tray_icon, TrayTone},
};

pub const TRAY_ID: &str = "syspulse-tray";
pub const MAIN_WINDOW: &str = "main";
pub const COLLECTOR_STATE_EVENT: &str = "collector-state";
pub const WINDOW_STATE_EVENT: &str = "window-state";

pub const COMPACT_WIDTH: f64 = 420.0;
pub const COMPACT_HEIGHT: f64 = 620.0;
pub const EXPANDED_WIDTH: f64 = 1280.0;
pub const EXPANDED_HEIGHT: f64 = 860.0;
const TRAY_MARGIN_LOGICAL: f64 = 12.0;

pub struct TrayHandles {
    readout: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
    mode: MenuItem<Wry>,
    pause: MenuItem<Wry>,
    icon_state: Mutex<(TrayTone, u8)>,
}

pub fn init(app: &AppHandle, state: &AppState) -> tauri::Result<()> {
    let readout = MenuItem::with_id(app, "readout", "CPU --  |  RAM --", false, None::<&str>)?;
    let toggle_label = format!("Open / Hide Widget ({GLOBAL_SHORTCUT_DISPLAY})");
    let toggle = MenuItem::with_id(app, "toggle", toggle_label, true, None::<&str>)?;
    let mode_label = match state.window_mode() {
        WindowMode::Compact => "Expand to Full Dashboard",
        WindowMode::Expanded => "Switch to Compact Tray Widget",
    };
    let mode = MenuItem::with_id(app, "mode", mode_label, true, None::<&str>)?;
    let snap = MenuItem::with_id(app, "snap", "Snap Widget to Tray Corner", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", "Pause Monitoring", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit SysPulse", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &readout,
            &PredefinedMenuItem::separator(app)?,
            &toggle,
            &mode,
            &snap,
            &pause,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;

    let initial_icon = render_tray_icon(TrayTone::Nominal, 2);

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(initial_icon)
        .tooltip("SysPulse — starting telemetry...")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => toggle_window(app),
            "mode" => {
                let st = app.state::<Arc<AppState>>();
                let next = match st.window_mode() {
                    WindowMode::Compact => WindowMode::Expanded,
                    WindowMode::Expanded => WindowMode::Compact,
                };
                apply_window_mode(app, &st, next, true);
            }
            "snap" => snap_window_to_tray(app),
            "pause" => toggle_pause(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_window(tray.app_handle());
            }
        })
        .build(app)?;

    app.manage(TrayHandles {
        readout,
        toggle,
        mode,
        pause,
        icon_state: Mutex::new((TrayTone::Nominal, 2)),
    });
    Ok(())
}

fn tone_for(snap: &TelemetrySnapshot, settings: &Settings, paused: bool) -> (TrayTone, u8) {
    let peak = snap.cpu.usage.max(snap.memory.usage_percent);
    let bucket = ((peak / 10.0).round() as u8).min(10);
    if paused {
        return (TrayTone::Paused, bucket);
    }
    if !snap.active_alerts.is_empty()
        || (settings.cpu.enabled && snap.cpu.usage >= settings.cpu.percent)
        || (settings.memory.enabled && snap.memory.usage_percent >= settings.memory.percent)
    {
        return (TrayTone::Critical, bucket);
    }
    if snap.cpu.usage >= (settings.cpu.percent - 20.0).max(50.0)
        || snap.memory.usage_percent >= (settings.memory.percent - 20.0).max(60.0)
    {
        return (TrayTone::Elevated, bucket);
    }
    (TrayTone::Nominal, bucket)
}

pub fn update_readout(app: &AppHandle, snap: &TelemetrySnapshot, settings: &Settings) {
    let paused = app
        .try_state::<Arc<AppState>>()
        .is_some_and(|s| s.paused.load(Ordering::Relaxed));
    let line = format!(
        "CPU {:.0}%  |  RAM {:.0}%",
        snap.cpu.usage, snap.memory.usage_percent
    );

    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let alerts = if snap.active_alerts.is_empty() {
            String::new()
        } else {
            format!("\n⚠ {} active alert(s)", snap.active_alerts.len())
        };
        let _ = tray.set_tooltip(Some(format!(
            "SysPulse — {}\n{line}{alerts}",
            snap.system.hostname
        )));

        if let Some(handles) = app.try_state::<TrayHandles>() {
            let _ = handles.readout.set_text(&line);
            let next_visual = tone_for(snap, settings, paused);
            if let Ok(mut prev) = handles.icon_state.lock() {
                if *prev != next_visual {
                    *prev = next_visual;
                    let _ = tray.set_icon(Some(render_tray_icon(next_visual.0, next_visual.1)));
                }
            }
        }
    }
}

pub fn sync_window_label(app: &AppHandle, visible: bool) {
    if let Some(h) = app.try_state::<TrayHandles>() {
        let verb = if visible { "Hide Widget" } else { "Open Widget" };
        let _ = h.toggle.set_text(format!("{verb} ({GLOBAL_SHORTCUT_DISPLAY})"));
    }
}

pub fn sync_mode_label(app: &AppHandle, mode: WindowMode) {
    if let Some(h) = app.try_state::<TrayHandles>() {
        let text = match mode {
            WindowMode::Compact => "Expand to Full Dashboard",
            WindowMode::Expanded => "Switch to Compact Tray Widget",
        };
        let _ = h.mode.set_text(text);
    }
}

pub fn sync_pause_label(app: &AppHandle, paused: bool) {
    if let Some(h) = app.try_state::<TrayHandles>() {
        let _ = h
            .pause
            .set_text(if paused { "Resume Monitoring" } else { "Pause Monitoring" });
        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            if let Ok(mut prev) = h.icon_state.lock() {
                let next_tone = if paused { TrayTone::Paused } else { TrayTone::Nominal };
                if prev.0 != next_tone {
                    prev.0 = next_tone;
                    let _ = tray.set_icon(Some(render_tray_icon(prev.0, prev.1)));
                }
            }
        }
    }
}

pub fn position_near_tray(window: &WebviewWindow) {
    let monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten());
    let Some(mon) = monitor else {
        let _ = window.center();
        return;
    };

    let scale = mon.scale_factor();
    let work = mon.work_area();
    let outer = window.outer_size().unwrap_or(tauri::PhysicalSize {
        width: (COMPACT_WIDTH * scale) as u32,
        height: (COMPACT_HEIGHT * scale) as u32,
    });
    let margin = (TRAY_MARGIN_LOGICAL * scale).round() as i32;

    let x = work.position.x + work.size.width as i32 - outer.width as i32 - margin;
    #[cfg(target_os = "macos")]
    let y = work.position.y + margin;
    #[cfg(not(target_os = "macos"))]
    let y = work.position.y + work.size.height as i32 - outer.height as i32 - margin;

    let _ = window.set_position(PhysicalPosition::new(
        x.max(work.position.x),
        y.max(work.position.y),
    ));
}

pub fn snap_window_to_tray(app: &AppHandle) {
    let state = app.state::<Arc<AppState>>();
    apply_window_mode(app, &state, WindowMode::Compact, true);
}

pub fn apply_window_mode(app: &AppHandle, state: &AppState, mode: WindowMode, focus_after: bool) {
    state
        .is_expanded
        .store(mode == WindowMode::Expanded, Ordering::Relaxed);
    sync_mode_label(app, mode);

    if let Some(w) = app.get_webview_window(MAIN_WINDOW) {
        let _ = w.unminimize();
        match mode {
            WindowMode::Compact => {
                let _ = w.set_min_size(Some(Size::Logical(LogicalSize::new(380.0, 500.0))));
                let _ = w.set_size(Size::Logical(LogicalSize::new(COMPACT_WIDTH, COMPACT_HEIGHT)));
                position_near_tray(&w);
            }
            WindowMode::Expanded => {
                let _ = w.set_min_size(Some(Size::Logical(LogicalSize::new(940.0, 620.0))));
                let _ = w.set_size(Size::Logical(LogicalSize::new(EXPANDED_WIDTH, EXPANDED_HEIGHT)));
                let _ = w.center();
            }
        }
        if focus_after {
            state.mark_shown();
            let _ = w.show();
            let _ = w.set_focus();
            sync_window_label(app, true);
        }
    }

    let _ = app.emit(WINDOW_STATE_EVENT, state.window_state());
}

pub fn summon_window(app: &AppHandle) {
    let state = app.state::<Arc<AppState>>();
    if let Some(w) = app.get_webview_window(MAIN_WINDOW) {
        let was_visible = w.is_visible().unwrap_or(false);
        let _ = w.unminimize();
        if !was_visible && state.window_mode() == WindowMode::Compact {
            position_near_tray(&w);
        }
        state.mark_shown();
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

pub fn toggle_window(app: &AppHandle) {
    let state = app.state::<Arc<AppState>>();
    if let Some(w) = app.get_webview_window(MAIN_WINDOW) {
        let is_min = w.is_minimized().unwrap_or(false);
        let is_vis = w.is_visible().unwrap_or(false);
        let is_foc = w.is_focused().unwrap_or(false);
        let recently_shown =
            epoch_ms().saturating_sub(state.last_shown_ms.load(Ordering::Relaxed)) < 220;

        if is_vis && !is_min && (is_foc || recently_shown) {
            hide_window(app);
        } else {
            summon_window(app);
        }
    }
}

fn toggle_pause(app: &AppHandle) {
    let state = app.state::<Arc<AppState>>();
    let paused = !state.paused.load(Ordering::Relaxed);
    set_paused(app, &state, paused);
}

pub fn set_paused(app: &AppHandle, state: &AppState, paused: bool) {
    state.paused.store(paused, Ordering::Relaxed);
    state.wake.notify_one();
    sync_pause_label(app, paused);
    let _ = app.emit(COLLECTOR_STATE_EVENT, state.collector_state());
}