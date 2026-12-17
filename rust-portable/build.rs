use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let singlefile_html = manifest_dir.join("..").join("dist-singlefile").join("index.html");
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let dest = out_dir.join("embedded_editor.html");

    println!("cargo:rerun-if-changed={}", singlefile_html.display());

    if singlefile_html.exists() {
        let html = fs::read(&singlefile_html).expect("Failed to read dist-singlefile/index.html");
        fs::write(&dest, html).expect("Failed to write embedded_editor.html");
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
    <p>The native Rust MCP &amp; video backend is online, but the single-file HTML frontend was not embedded during compilation.</p>
    <p>Run <code>npm run build:singlefile</code> and then rebuild with <code>cargo build --release --manifest-path rust-portable/Cargo.toml</code>.</p>
  </div>
</body>
</html>"#;
        fs::write(&dest, fallback.as_bytes()).expect("Failed to write fallback embedded_editor.html");
    }
}
