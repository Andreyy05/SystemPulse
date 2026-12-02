//! Procedural 32x32 anti-aliased RGBA system tray icon renderer.
//!
//! Renders a dark rounded squircle (`#0F0F12`) with a 1px hairline border,
//! a soft-glowing ECG waveform in the active status color, and a live 20px
//! horizontal utilization gauge along the bottom edge.

use tauri::image::Image;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrayTone {
    Nominal,
    Elevated,
    Critical,
    Paused,
}

impl TrayTone {
    pub const fn rgb(self) -> [u8; 3] {
        match self {
            TrayTone::Nominal => [52, 211, 153],   // #34D399 emerald-400
            TrayTone::Elevated => [251, 191, 36],  // #FBBF24 amber-400
            TrayTone::Critical => [251, 113, 133], // #FB7185 rose-400
            TrayTone::Paused => [161, 161, 170],   // #A1A1AA zinc-400
        }
    }
}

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
        [159, 18, 57]
    } else {
        [46, 46, 52]
    };
    let fill_px = 6.0 + (load_bucket.min(10) as f32) * 2.0;

    let mut rgba = vec![0u8; SIZE * SIZE * 4];

    for y in 0..SIZE {
        for x in 0..SIZE {
            let px = x as f32 + 0.5;
            let py = y as f32 + 0.5;
            let cell = &mut rgba[(y * SIZE + x) * 4..(y * SIZE + x + 1) * 4];

            let d_box = rounded_rect_sdf(px, py, 16.0, 16.0, 14.5, 14.5, 7.0);
            let bg_alpha = (0.5 - d_box).clamp(0.0, 1.0);
            if bg_alpha <= 0.0 {
                continue;
            }
            blend(cell, [15, 15, 18], bg_alpha);

            let border_alpha = (1.1 - (d_box + 0.6).abs()).clamp(0.0, 1.0) * bg_alpha;
            blend(cell, border_rgb, border_alpha);

            if (25.2..=27.3).contains(&py) && (6.0..=26.0).contains(&px) {
                blend(cell, [39, 39, 42], 0.9);
                if px <= fill_px {
                    blend(cell, accent, 0.95);
                }
            }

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
    fn renders_valid_32x32_rgba_icons_for_all_tones() {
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
            // Outer corner (0, 0) lies outside rounded squircle -> transparent.
            assert_eq!(icon.rgba()[3], 0);
            // Center pixel (16, 16) lies inside squircle -> fully opaque.
            assert_eq!(icon.rgba()[(16 * 32 + 16) * 4 + 3], 255);
        }
    }

    #[test]
    fn load_gauge_bar_reflects_bucket_level() {
        let low = render_tray_icon(TrayTone::Nominal, 0);
        let high = render_tray_icon(TrayTone::Nominal, 10);
        // Gauge pixel near right end (x = 24, y = 26): dark track on bucket 0, bright green on bucket 10.
        let idx = (26 * 32 + 24) * 4;
        assert!(high.rgba()[idx + 1] > low.rgba()[idx + 1] + 100);
    }
}