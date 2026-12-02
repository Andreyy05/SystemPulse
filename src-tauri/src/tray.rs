//! System tray & frameless popover window orchestration:
//! - Procedural anti-aliased 32x32 RGBA tray icon (Emerald / Amber / Rose / Zinc)
//!   with a live bottom utilization bar
//! - Left-click toggle & bottom-right tray-corner docking (`work_area` aware)
//! - Seamless switching between Compact Tray Widget (420x620) and Expanded
//!   Full Dashboard (1280x860)

use std::sync::{
    atomic::Ordering,
    Arc, Mutex,
};

use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Size, WebviewWindow, Wry,
};

use crate::{
    config::{Settings, WindowMode},
    state::{epoch_ms, AppState, GLOBAL_SHORTCUT_DISPLAY},
    telemetry::TelemetrySnapshot,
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrayTone {
    Nominal,
    Elevated,
    Critical,
    Paused,
}

impl TrayTone {
    fn rgb(self) -> [u8; 3] {
        match self {
            TrayTone::Nominal => [52, 211, 153],  // #34D399 emerald-400
            TrayTone::Elevated => [251, 191, 36], // #FBBF24 amber-400
            TrayTone::Critical => [251, 113, 133], // #FB7185 rose-400
            TrayTone::Paused => [161, 161, 170],  // #A1A1AA zinc-400
        }
    }
}

/// Menu items and last rendered icon state.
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
    let pause = MenuItem::with_id(app, "pause", "Pause Monitoring", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit SysPulse", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &readout,
            &PredefinedMenuItem::separator(app)?,
            &toggle,
            &mode,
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

/// Refreshes the tooltip, readout menu item and dynamic tray icon. Called every tick.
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

/// Docks the compact widget into the bottom-right corner of the monitor's usable work area
/// (immediately above the Windows system tray / taskbar).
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
    let y = work.position.y + margin; // Top-right under macOS menu bar
    #[cfg(not(target_os = "macos"))]
    let y = work.position.y + work.size.height as i32 - outer.height as i32 - margin;

    let _ = window.set_position(PhysicalPosition::new(x.max(work.position.x), y.max(work.position.y)));
}

/// Applies Compact (420x620 tray flyout) or Expanded (1280x860 centered dashboard) geometry.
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
        let recently_shown = epoch_ms().saturating_sub(state.last_shown_ms.load(Ordering::Relaxed)) < 220;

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

/// Single source of truth for pausing (used by tray and IPC command).
pub fn set_paused(app: &AppHandle, state: &AppState, paused: bool) {
    state.paused.store(paused, Ordering::Relaxed);
    state.wake.notify_one();
    sync_pause_label(app, paused);
    let _ = app.emit(COLLECTOR_STATE_EVENT, state.collector_state());
}

// ---------------------------------------------------------------------------
// Procedural 32x32 anti-aliased RGBA icon generator
// ---------------------------------------------------------------------------

fn dist_to_segment(px: f32, py: f32, ax: f32, ay: f32, bx: f32, by: f32) -> f32 {
    let vx = bx - ax;
    let vy = by - ay;
    let wx = px - ax;
    let wy = py - ay;
    let len_sq = vx * vx + vy * vy;
    let t = if len_sq > 0.0 {
        ((wx * vx + wy * vy) / len_sq).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let dx = px - (ax + t * vx);
    let dy = py - (ay + t * vy);
    (dx * dx + dy * dy).sqrt()
}

fn rounded_rect_sdf(px: f32, py: f32, cx: f32, cy: f32, half_w: f32, half_h: f32, r: f32) -> f32 {
    let qx = (px - cx).abs() - (half_w - r);
    let qy = (py - cy).abs() - (half_h - r);
    let out = (qx.max(0.0).powi(2) + qy.max(0.0).powi(2)).sqrt();
    out + qx.max(qy).min(0.0) - r
}

fn blend(dst: &mut [u8], src: [u8; 3], alpha: f32) {
    let a = alpha.clamp(0.0, 1.0);
    if a <= 0.0 {
        return;
    }
    let inv = 1.0 - a;
    dst[0] = (src[0] as f32 * a + dst[0] as f32 * inv).round() as u8;
    dst[1] = (src[1] as f32 * a + dst[1] as f32 * inv).round() as u8;
    dst[2] = (src[2] as f32 * a + dst[2] as f32 * inv).round() as u8;
    dst[3] = ((a + (dst[3] as f32 / 255.0) * inv) * 255.0).round() as u8;
}

pub fn render_tray_icon(tone: TrayTone, load_bucket: u8) -> Image<'static> {
    const SIZE: usize = 32;
    const PTS: &[(f32, f32)] = &[
        (5.5, 15.5),
        (10.5, 15.5),
        (13.5, 7.5),
        (17.5, 22.0),
        (20.8, 12.0),
        (23.2, 15.5),
        (26.5, 15.5),
    ];

    let accent = tone.rgb();
    let border_rgb = if tone == TrayTone::Critical {
        [159, 18, 57] // rose-tinted border on alert
    } else {
        [46, 46, 52] // #2E2E34
    };
    let fill_px = 6.0 + (load_bucket.min(10) as f32) * 2.0; // 6..=26

    let mut rgba = vec![0u8; SIZE * SIZE * 4];

    for y in 0..SIZE {
        for x in 0..SIZE {
            let px = x as f32 + 0.5;
            let py = y as f32 + 0.5;
            let cell = &mut rgba[(y * SIZE + x) * 4..(y * SIZE + x + 1) * 4];

            // 1. Rounded squircle badge
            let d_box = rounded_rect_sdf(px, py, 16.0, 16.0, 14.5, 14.5, 7.0);
            let bg_alpha = (0.5 - d_box).clamp(0.0, 1.0);
            if bg_alpha <= 0.0 {
                continue;
            }
            blend(cell, [15, 15, 18], bg_alpha);

            // 1px inner border
            let border_alpha = (1.1 - (d_box + 0.6).abs()).clamp(0.0, 1.0) * bg_alpha;
            blend(cell, border_rgb, border_alpha);

            // 2. Bottom mini load gauge (y in 25.5..27.5, x in 6..26)
            if (25.2..=27.3).contains(&py) && (6.0..=26.0).contains(&px) {
                blend(cell, [39, 39, 42], 0.9);
                if px <= fill_px {
                    blend(cell, accent, 0.95);
                }
            }

            // 3. Anti-aliased ECG pulse waveform + soft glow
            let mut min_d = f32::MAX;
            for seg in PTS.windows(2) {
                let d = dist_to_segment(px, py, seg[0].0, seg[0].1, seg[1].0, seg[1].1);
                if d < min_d {
                    min_d = d;
                }
            }
            let glow = ((3.2 - min_d) / 3.2).clamp(0.0, 1.0) * 0.22;
            blend(cell, accent, glow);
            let stroke = (1.65 - min_d).clamp(0.0, 1.0);
            blend(cell, accent, stroke);
        }
    }

    Image::new_owned(rgba, SIZE as u32, SIZE as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_valid_32x32_rgba_tray_icons_for_all_tones() {
        for tone in [
            TrayTone::Nominal,
            TrayTone::Elevated,
            TrayTone::Critical,
            TrayTone::Paused,
        ] {
            let icon = render_tray_icon(tone, 5);
            assert_eq!(icon.width(), 32);
            assert_eq!(icon.height(), 32);
            assert_eq!(icon.rgba().len(), 32 * 32 * 4);
            // Center pixel inside squircle must be opaque.
            let center_alpha = icon.rgba()[(16 * 32 + 16) * 4 + 3];
            assert_eq!(center_alpha, 255);
        }
    }
}