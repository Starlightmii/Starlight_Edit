use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeExportOptions {
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub duration_sec: f64,
    pub encoder: String, // "auto" | "h264_nvenc" | "h264_vaapi" | "h264_amf" | "libx264"
    pub target_lufs: f64,
    pub output_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedEncoders {
    pub ffmpeg_available: bool,
    pub available_encoders: Vec<String>,
    pub recommended_encoder: String,
}

/// Probes local FFmpeg binary safely using direct process invocation (never shell interpolation).
pub fn probe_ffmpeg_encoders() -> DetectedEncoders {
    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-hide_banner", "-encoders"]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    let output = cmd.output();

    let Ok(out) = output else {
        return DetectedEncoders {
            ffmpeg_available: false,
            available_encoders: vec![],
            recommended_encoder: "libx264".to_string(),
        };
    };

    let stdout = String::from_utf8_lossy(&out.stdout);
    let candidates = [
        "h264_nvenc",
        "hevc_nvenc",
        "h264_vaapi",
        "h264_amf",
        "h264_videotoolbox",
        "libx264",
    ];
    let available: Vec<String> = candidates
        .iter()
        .filter(|enc| stdout.contains(**enc))
        .map(|s| s.to_string())
        .collect();

    let recommended = available
        .first()
        .cloned()
        .unwrap_or_else(|| "libx264".to_string());

    DetectedEncoders {
        ffmpeg_available: out.status.success(),
        available_encoders: available,
        recommended_encoder: recommended,
    }
}

/// Builds deterministic FFmpeg sidecar arguments for raw RGBAstdin -> H.264/MP4 + EBU R128 loudnorm.
pub fn build_ffmpeg_args(opts: &NativeExportOptions, resolved_encoder: &str) -> Result<Vec<String>, String> {
    let w = opts.width.clamp(320, 3840);
    let h = opts.height.clamp(240, 2160);
    let fps = opts.fps.clamp(12, 120);
    let lufs = opts.target_lufs.clamp(-24.0, -9.0);

    let allowed_encoders = ["h264_nvenc", "hevc_nvenc", "h264_vaapi", "h264_amf", "h264_videotoolbox", "libx264"];
    if !allowed_encoders.contains(&resolved_encoder) {
        return Err(format!("Unsupported video encoder: {}", resolved_encoder));
    }

    let out_path = Path::new(&opts.output_path);
    if out_path.file_name().is_none() {
        return Err("Invalid output file path".to_string());
    }

    let mut args = vec![
        "-y".to_string(),
        "-f".to_string(),
        "rawvideo".to_string(),
        "-pix_fmt".to_string(),
        "rgba".to_string(),
        "-s".to_string(),
        format!("{}x{}", w, h),
        "-r".to_string(),
        fps.to_string(),
        "-i".to_string(),
        "pipe:0".to_string(),
        "-c:v".to_string(),
        resolved_encoder.to_string(),
        "-pix_fmt".to_string(),
        "yuv420p".to_string(),
    ];

    if resolved_encoder == "libx264" {
        args.extend(["-preset".to_string(), "medium".to_string(), "-crf".to_string(), "18".to_string()]);
    } else if resolved_encoder.contains("nvenc") {
        args.extend(["-preset".to_string(), "p5".to_string(), "-cq".to_string(), "19".to_string()]);
    }

    args.extend([
        "-af".to_string(),
        format!("loudnorm=I={:.1}:TP=-1.5:LRA=11", lufs),
        "-movflags".to_string(),
        "+faststart".to_string(),
        opts.output_path.clone(),
    ]);

    Ok(args)
}
