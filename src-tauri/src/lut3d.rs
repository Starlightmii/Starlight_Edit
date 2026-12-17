use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedLut3D {
    pub title: String,
    pub size: usize,
    pub domain_min: [f32; 3],
    pub domain_max: [f32; 3],
    pub table: Vec<f32>,
}

/// Parses an Adobe .cube 3D LUT file into a validated RGB table for Pass 5 wgpu color grading.
pub fn parse_cube_lut(cube_text: &str) -> Result<ParsedLut3D, String> {
    let mut title = "Custom 3D LUT".to_string();
    let mut size: usize = 0;
    let mut domain_min = [0.0_f32; 3];
    let mut domain_max = [1.0_f32; 3];
    let mut table = Vec::new();

    for raw in cube_text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some(rest) = line.strip_prefix("TITLE") {
            title = rest.trim().trim_matches('"').to_string();
            continue;
        }
        if let Some(rest) = line.strip_prefix("LUT_3D_SIZE") {
            size = rest
                .trim()
                .parse::<usize>()
                .map_err(|_| "Invalid LUT_3D_SIZE integer".to_string())?;
            continue;
        }
        if let Some(rest) = line.strip_prefix("DOMAIN_MIN") {
            let nums: Vec<f32> = rest
                .split_whitespace()
                .filter_map(|s| s.parse::<f32>().ok())
                .collect();
            if nums.len() == 3 {
                domain_min = [nums[0], nums[1], nums[2]];
            }
            continue;
        }
        if let Some(rest) = line.strip_prefix("DOMAIN_MAX") {
            let nums: Vec<f32> = rest
                .split_whitespace()
                .filter_map(|s| s.parse::<f32>().ok())
                .collect();
            if nums.len() == 3 {
                domain_max = [nums[0], nums[1], nums[2]];
            }
            continue;
        }
        let nums: Vec<f32> = line
            .split_whitespace()
            .filter_map(|s| s.parse::<f32>().ok())
            .collect();
        if nums.len() >= 3 {
            table.extend_from_slice(&nums[..3]);
        }
    }

    if !(2..=65).contains(&size) {
        return Err(format!("Unsupported LUT_3D_SIZE: {}", size));
    }
    let expected = size * size * size * 3;
    if table.len() < expected {
        return Err(format!(
            "Incomplete .cube LUT table: expected {} floats, got {}",
            expected,
            table.len()
        ));
    }
    table.truncate(expected);

    Ok(ParsedLut3D {
        title,
        size,
        domain_min,
        domain_max,
        table,
    })
}

/// Trilinear RGB interpolation matching Adobe .cube Red-major ordering.
pub fn sample_lut_trilinear(lut: &ParsedLut3D, rgb: [f32; 3]) -> [f32; 3] {
    let s = lut.size;
    let max_i = (s - 1) as f32;
    let norm = |v: f32, lo: f32, hi: f32| -> f32 {
        ((v - lo) / (hi - lo).max(1e-5)).clamp(0.0, 1.0) * max_i
    };
    let rn = norm(rgb[0], lut.domain_min[0], lut.domain_max[0]);
    let gn = norm(rgb[1], lut.domain_min[1], lut.domain_max[1]);
    let bn = norm(rgb[2], lut.domain_min[2], lut.domain_max[2]);

    let r0 = rn.floor() as usize;
    let g0 = gn.floor() as usize;
    let b0 = bn.floor() as usize;
    let r1 = (r0 + 1).min(s - 1);
    let g1 = (g0 + 1).min(s - 1);
    let b1 = (b0 + 1).min(s - 1);

    let fr = rn - r0 as f32;
    let fg = gn - g0 as f32;
    let fb = bn - b0 as f32;

    let idx = |ri: usize, gi: usize, bi: usize| (bi * s * s + gi * s + ri) * 3;
    let mut out = [0.0_f32; 3];
    for c in 0..3 {
        let c000 = lut.table[idx(r0, g0, b0) + c];
        let c100 = lut.table[idx(r1, g0, b0) + c];
        let c010 = lut.table[idx(r0, g1, b0) + c];
        let c110 = lut.table[idx(r1, g1, b0) + c];
        let c001 = lut.table[idx(r0, g0, b1) + c];
        let c101 = lut.table[idx(r1, g0, b1) + c];
        let c011 = lut.table[idx(r0, g1, b1) + c];
        let c111 = lut.table[idx(r1, g1, b1) + c];

        let c00 = c000 * (1.0 - fr) + c100 * fr;
        let c10 = c010 * (1.0 - fr) + c110 * fr;
        let c01 = c001 * (1.0 - fr) + c101 * fr;
        let c11 = c011 * (1.0 - fr) + c111 * fr;

        let c0 = c00 * (1.0 - fg) + c10 * fg;
        let c1 = c01 * (1.0 - fg) + c11 * fg;
        out[c] = (c0 * (1.0 - fb) + c1 * fb).clamp(0.0, 1.0);
    }
    out
}
