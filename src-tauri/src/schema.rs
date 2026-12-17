use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineMarker {
    pub id: String,
    pub time_sec: f64,
    pub label: String,
    #[serde(default = "default_marker_color")]
    pub color: String,
}

fn default_marker_color() -> String {
    "#38BDF8".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMeta {
    pub id: String,
    #[serde(default = "default_title")]
    pub title: String,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub duration_sec: f64,
    pub color_space: String,
    pub bpm: f64,
    #[serde(default)]
    pub beat_markers_sec: Vec<f64>,
    #[serde(default)]
    pub markers: Vec<TimelineMarker>,
}

fn default_title() -> String {
    "StarEdit Project".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Clip {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    pub kind: String,
    pub start_sec: f64,
    pub duration_sec: f64,
    #[serde(default)]
    pub preset: Option<String>,
    #[serde(default)]
    pub template_id: Option<String>,
    #[serde(default)]
    pub speed: Option<f64>,
    #[serde(default)]
    pub reversed: Option<bool>,
    #[serde(default)]
    pub blend_mode: Option<String>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    pub kind: String,
    #[serde(default)]
    pub z_index: i32,
    #[serde(default)]
    pub bus: Option<String>,
    #[serde(default)]
    pub muted: bool,
    #[serde(default)]
    pub solo: bool,
    #[serde(default)]
    pub locked: bool,
    #[serde(default)]
    pub gain_db: f64,
    pub clips: Vec<Clip>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MasterGrade {
    #[serde(default)]
    pub lut_asset_id: Option<String>,
    #[serde(default)]
    pub exposure: f64,
    #[serde(default = "default_one")]
    pub contrast: f64,
    #[serde(default = "default_one")]
    pub saturation: f64,
    #[serde(default)]
    pub vignette: f64,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

fn default_one() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StarEditProject {
    pub schema_version: String,
    pub project: ProjectMeta,
    #[serde(default)]
    pub assets: Vec<serde_json::Value>,
    pub tracks: Vec<Track>,
    pub master_grade: MasterGrade,
    pub audio_master: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationIssue {
    pub code: String,
    pub severity: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationReport {
    pub valid: bool,
    pub gap_count: usize,
    pub overlap_count: usize,
    pub issues: Vec<ValidationIssue>,
}

/// Seconds-first quantization invariant: frames are computed strictly at render/export time.
pub fn quantize_seconds_to_frame(time_sec: f64, fps: u32) -> u64 {
    (time_sec.max(0.0) * (fps.max(1) as f64)).round() as u64
}

/// Validates zero-gap & zero-overlap invariants on the primary visual track.
pub fn validate_timeline(project: &StarEditProject) -> ValidationReport {
    let mut issues = Vec::new();
    let mut gap_count = 0usize;
    let mut overlap_count = 0usize;
    let tol = 1.0 / (project.project.fps.max(1) as f64) - 1e-5;

    let primary = project
        .tracks
        .iter()
        .find(|t| t.id == "track_bg")
        .or_else(|| project.tracks.iter().find(|t| t.kind == "visual"));

    if let Some(track) = primary {
        let mut sorted = track.clips.clone();
        sorted.sort_by(|a, b| a.start_sec.total_cmp(&b.start_sec));

        if let Some(first) = sorted.first() {
            if first.start_sec >= tol {
                gap_count += 1;
                issues.push(ValidationIssue {
                    code: "LEADING_GAP".to_string(),
                    severity: "error".to_string(),
                    message: format!("Leading gap of {:.3}s before {}", first.start_sec, first.id),
                });
            }
        }

        for pair in sorted.windows(2) {
            let curr_end = pair[0].start_sec + pair[0].duration_sec;
            let delta = pair[1].start_sec - curr_end;
            if delta >= tol {
                gap_count += 1;
                issues.push(ValidationIssue {
                    code: "PRIMARY_GAP".to_string(),
                    severity: "error".to_string(),
                    message: format!("Gap of {:.3}s between {} and {}", delta, pair[0].id, pair[1].id),
                });
            } else if delta <= -tol {
                overlap_count += 1;
                issues.push(ValidationIssue {
                    code: "PRIMARY_OVERLAP".to_string(),
                    severity: "error".to_string(),
                    message: format!("Overlap of {:.3}s between {} and {}", delta.abs(), pair[0].id, pair[1].id),
                });
            }
        }
    }

    ValidationReport {
        valid: issues.is_empty(),
        gap_count,
        overlap_count,
        issues,
    }
}

/// Snaps primary visual track clips end-to-end starting at 0.00s.
pub fn snap_close_gaps(project: &mut StarEditProject) {
    if let Some(track) = project
        .tracks
        .iter_mut()
        .find(|t| t.id == "track_bg")
        .or_else(|| project.tracks.iter_mut().find(|t| t.kind == "visual"))
    {
        track.clips.sort_by(|a, b| a.start_sec.total_cmp(&b.start_sec));
        let mut cursor = 0.0_f64;
        for clip in &mut track.clips {
            clip.start_sec = (cursor * 10000.0).round() / 10000.0;
            cursor += clip.duration_sec;
        }
        if cursor > 0.5 {
            project.project.duration_sec = (cursor * 10000.0).round() / 10000.0;
        }
    }
}
