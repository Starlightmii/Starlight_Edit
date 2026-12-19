use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn mime_for_ext(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("mp3") => "audio/mpeg",
        Some("wav") => "audio/wav",
        Some("ogg") => "audio/ogg",
        Some("m4a") => "audio/mp4",
        _ => "application/octet-stream",
    }
}

fn collect_files(dir: &Path) -> Vec<(String, String, &'static str)> {
    let mut items = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return items;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let Ok(abs) = fs::canonicalize(&path) else {
            continue;
        };
        // Normalize Windows paths & strip extended-length prefix so include_bytes! compiles everywhere
        let raw_norm = abs.to_string_lossy().replace('\\', "/");
        let norm = if let Some(unc) = raw_norm.strip_prefix("//?/UNC/") {
            format!("//{}", unc)
        } else if let Some(local) = raw_norm.strip_prefix("//?/") {
            local.to_string()
        } else {
            raw_norm
        };
        items.push((file_name.to_string(), norm, mime_for_ext(&path)));
    }
    items.sort_by(|a, b| a.0.cmp(&b.0));
    items
}

fn write_match_fn(out: &mut String, fn_name: &str, items: &[(String, String, &'static str)]) {
    out.push_str(&format!(
        "pub fn {}(name: &str) -> Option<(&'static str, &'static [u8])> {{\n    match name {{\n",
        fn_name
    ));
    for (file_name, abs_path, mime) in items {
        let key_esc = file_name.replace('\\', "\\\\").replace('"', "\\\"");
        let path_esc = abs_path.replace('"', "\\\"");
        out.push_str(&format!(
            "        \"{}\" => Some((\"{}\", include_bytes!(\"{}\"))),\n",
            key_esc, mime, path_esc
        ));
    }
    out.push_str("        _ => None,\n    }\n}\n\n");
}

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let root_dir = manifest_dir.join("..");
    let singlefile_html = root_dir.join("dist-singlefile").join("index.html");
    let portable_dir = root_dir.join("dist-portable");
    let demo_json = portable_dir.join("staredit-intro.json");
    let images_dir = portable_dir.join("images");
    let audio_dir = portable_dir.join("audio");
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());

    println!("cargo:rerun-if-changed={}", singlefile_html.display());
    println!("cargo:rerun-if-changed={}", demo_json.display());
    println!("cargo:rerun-if-changed={}", images_dir.display());
    println!("cargo:rerun-if-changed={}", audio_dir.display());

    // 1. Embedded single-file HTML frontend
    let html_dest = out_dir.join("embedded_editor.html");
    if singlefile_html.exists() {
        let html = fs::read(&singlefile_html).expect("Failed to read dist-singlefile/index.html");
        fs::write(&html_dest, html).expect("Failed to write embedded_editor.html");
    } else {
        let fallback = r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>StarEdit Studio Portable — Build Frontend First</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #0d0e11; color: #f4f4f6; display: grid; place-items: center; min-height: 100vh; }
    .card { max-width: 520px; padding: 28px; border-radius: 12px; background: #16181e; border: 1px solid #2b2f3a; }
    code { background: #0b0c0f; padding: 2px 6px; border-radius: 4px; color: #ff6b35; }
  </style>
</head>
<body>
  <div class="card">
    <h2>StarEdit Studio Portable Rust Server is Running</h2>
    <p>Run <code>npm run build:singlefile</code> and then rebuild with <code>cargo build --release --manifest-path rust-portable/Cargo.toml</code>.</p>
  </div>
</body>
</html>"#;
        fs::write(&html_dest, fallback.as_bytes()).expect("Failed to write fallback embedded_editor.html");
    }

    // 2. Embedded real 7-scene StarEdit Showcase demo project JSON
    let demo_dest = out_dir.join("embedded_demo_project.json");
    if demo_json.exists() {
        let bytes = fs::read(&demo_json).expect("Failed to read dist-portable/staredit-intro.json");
        fs::write(&demo_dest, bytes).expect("Failed to write embedded_demo_project.json");
    } else {
        fs::write(&demo_dest, b"").expect("Failed to write empty embedded_demo_project.json");
    }

    // 3. Embedded UI artwork & demo audio lookup module (for /src/assets/images/* & /assets/aistudio/*)
    let image_items = collect_files(&images_dir);
    let audio_items = collect_files(&audio_dir);
    let mut media_rs = String::new();
    media_rs.push_str(&format!(
        "pub const EMBEDDED_IMAGE_COUNT: usize = {};\npub const EMBEDDED_AUDIO_COUNT: usize = {};\n\n",
        image_items.len(),
        audio_items.len()
    ));
    write_match_fn(&mut media_rs, "lookup_embedded_image", &image_items);
    write_match_fn(&mut media_rs, "lookup_embedded_audio", &audio_items);

    let media_dest = out_dir.join("embedded_media.rs");
    fs::write(&media_dest, media_rs).expect("Failed to write embedded_media.rs");
}
