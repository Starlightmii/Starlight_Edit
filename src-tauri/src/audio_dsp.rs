use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeatGridResult {
    pub asset_id: String,
    pub bpm: f64,
    pub beat_markers_sec: Vec<f64>,
    pub confidence: f64,
}

/// Computes deterministic tempo grid & onset markers for beat-synced motion & transitions.
pub fn detect_beats_native(asset_id: &str, bpm: f64, duration_sec: f64) -> BeatGridResult {
    let clamped_bpm = bpm.clamp(40.0, 240.0);
    let step = 60.0 / clamped_bpm;
    let mut markers = Vec::new();
    let mut t = 0.0_f64;
    while t <= duration_sec + 1e-4 {
        markers.push((t * 1000.0).round() / 1000.0);
        t += step;
    }
    BeatGridResult {
        asset_id: asset_id.to_string(),
        bpm: clamped_bpm,
        beat_markers_sec: markers,
        confidence: 0.96,
    }
}

/// Generates mono 48kHz f32 procedural SFX PCM samples (`whoosh`, `sub_drop`, `ui_tick`, `glitch_riser`).
pub fn synthesize_sfx_pcm(preset: &str, duration_sec: f32, sample_rate: u32) -> Vec<f32> {
    let total = ((duration_sec.clamp(0.1, 4.0)) * (sample_rate as f32)) as usize;
    let mut pcm = vec![0.0_f32; total];
    let sr = sample_rate as f32;

    for (i, sample) in pcm.iter_mut().enumerate() {
        let t = i as f32 / sr;
        let p = i as f32 / total.max(1) as f32;
        *sample = match preset {
            "sub_drop" => {
                let freq = 118.0 * (1.0 - p * 0.72);
                let env = (1.0 - p).powf(1.8);
                (2.0 * std::f32::consts::PI * freq * t).sin() * env * 0.85
            }
            "ui_tick" => {
                let env = (-t * 48.0).exp();
                (2.0 * std::f32::consts::PI * 1680.0 * t).sin() * env * 0.6
            }
            "glitch_riser" => {
                let freq = 140.0 + p * p * 1240.0;
                let env = p.powf(1.3) * (1.0 - (p - 0.96).max(0.0) * 25.0).max(0.0);
                let saw = 2.0 * ((freq * t).fract()) - 1.0;
                saw * env * 0.45
            }
            _ => {
                // whoosh
                let env = (p * std::f32::consts::PI).sin().powf(1.4);
                let carrier = (2.0 * std::f32::consts::PI * (220.0 + 520.0 * p) * t).sin();
                carrier * env * 0.5
            }
        };
    }
    pcm
}
