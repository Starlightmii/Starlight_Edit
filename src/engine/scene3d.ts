import type { Clip } from '../schema/projectSchema';

export interface Scene3DPresetMeta {
  id: 'orbital_torus' | 'crystalline_monolith' | 'particle_nebula' | 'extruded_title_3d';
  name: string;
  description: string;
}

export const SCENE3D_PRESETS: Scene3DPresetMeta[] = [
  {
    id: 'orbital_torus',
    name: 'Orbital Torus Core',
    description: 'Sculpted obsidian-titanium parametric torus with studio Fresnel rim lighting.',
  },
  {
    id: 'crystalline_monolith',
    name: 'Crystalline Monolith',
    description: 'Smoked-glass faceted architectural prism with crisp specular edge glints.',
  },
  {
    id: 'particle_nebula',
    name: 'GPU Particle Swarm',
    description: 'Depth-of-field luminous bokeh spiral reacting smoothly to camera orbit.',
  },
  {
    id: 'extruded_title_3d',
    name: '3D Gyroscopic Aperture',
    description: 'Precision anodized titanium gyroscopic rings with orbital light beads.',
  },
];

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function rotateY(p: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c };
}

function rotateX(p: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
}

function project(p: Vec3, width: number, height: number, dist: number, fovDeg: number) {
  const f = (height * 0.5) / Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
  const z = p.z + dist;
  if (z <= 0.25) return null;
  return {
    x: width * 0.5 + (p.x * f) / z,
    y: height * 0.5 - (p.y * f) / z,
    z,
    scale: f / z,
  };
}

let bokehSprites: { cool: HTMLCanvasElement; warm: HTMLCanvasElement } | null = null;

function getBokehSprites(): { cool: HTMLCanvasElement; warm: HTMLCanvasElement } | null {
  if (bokehSprites) return bokehSprites;
  if (typeof document === 'undefined') return null;
  const makeSprite = (inner: string, mid: string): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const gctx = c.getContext('2d');
    if (gctx) {
      const g = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, inner);
      g.addColorStop(0.45, mid);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 64, 64);
    }
    return c;
  };
  bokehSprites = {
    cool: makeSprite('rgba(224, 242, 254, 1)', 'rgba(56, 189, 248, 0.42)'),
    warm: makeSprite('rgba(241, 245, 249, 0.85)', 'rgba(129, 140, 248, 0.35)'),
  };
  return bokehSprites;
}

function drawAmbientHalo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  innerRgba: string,
  midRgba: string,
): void {
  const halo = ctx.createRadialGradient(cx, cy, radius * 0.05, cx, cy, radius);
  halo.addColorStop(0, innerRgba);
  halo.addColorStop(0.5, midRgba);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
}

/**
 * Deterministic 3D Stage Pass (Pass 2 in EngineAdapter).
 * Renders smooth, back-face culled, cinema-lit obsidian glass & metallic 3D geometry
 * reproducibly for any (timeSec, camera) without GPU race conditions.
 */
export function renderScene3DPass(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  clip: Clip,
  localTimeSec: number,
  scaleMultiplier: number,
  opacity: number,
  beatPulse: number,
  offsetX = 0,
  offsetY = 0,
): void {
  const preset = clip.scene3dPreset ?? 'orbital_torus';
  const cam = clip.camera ?? { distance: 5.4, orbitSpeed: 0.5, elevation: 0.35, fovDeg: 50 };
  const angleY = localTimeSec * cam.orbitSpeed;
  const angleX = cam.elevation + Math.sin(localTimeSec * 0.42) * 0.12;
  const dist = cam.distance / Math.max(0.25, scaleMultiplier);
  const scale = Math.min(width / 1920, height / 1080);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  if (offsetX !== 0 || offsetY !== 0) {
    ctx.translate(offsetX, offsetY);
  }

  if (preset === 'orbital_torus') {
    // Soft volumetric sapphire-cyan studio backlight
    drawAmbientHalo(
      ctx,
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.46,
      `rgba(56, 189, 248, ${0.18 + beatPulse * 0.08})`,
      'rgba(30, 58, 138, 0.09)',
    );

    const rings = 40;
    const segs = 14;
    const majorR = 1.72 + beatPulse * 0.05;
    const minorR = 0.44;
    const quads: Array<{
      pts: Array<{ x: number; y: number }>;
      z: number;
      diffuse: number;
      spec: number;
      fresnel: number;
    }> = [];

    const torusPt = (u: number, v: number): Vec3 => ({
      x: (majorR + minorR * Math.cos(v)) * Math.cos(u),
      y: minorR * Math.sin(v),
      z: (majorR + minorR * Math.cos(v)) * Math.sin(u),
    });

    for (let i = 0; i < rings; i++) {
      const u0 = (i / rings) * Math.PI * 2;
      const u1 = ((i + 1) / rings) * Math.PI * 2;
      const uMid = (u0 + u1) * 0.5;
      for (let j = 0; j < segs; j++) {
        const v0 = (j / segs) * Math.PI * 2;
        const v1 = ((j + 1) / segs) * Math.PI * 2;
        const vMid = (v0 + v1) * 0.5;

        const raw = [torusPt(u0, v0), torusPt(u1, v0), torusPt(u1, v1), torusPt(u0, v1)].map((p) =>
          rotateX(rotateY(p, angleY), angleX),
        );

        // Exact analytical outward unit normal at quad center (eliminates edge cross-product seam flips)
        const rawNormal: Vec3 = {
          x: Math.cos(vMid) * Math.cos(uMid),
          y: Math.sin(vMid),
          z: Math.cos(vMid) * Math.sin(uMid),
        };
        const norm = rotateX(rotateY(rawNormal, angleY), angleX);
        const nnx = norm.x;
        const nny = norm.y;
        const nnz = norm.z;

        const midX = (raw[0].x + raw[1].x + raw[2].x + raw[3].x) * 0.25;
        const midY = (raw[0].y + raw[1].y + raw[2].y + raw[3].y) * 0.25;
        const midZ = (raw[0].z + raw[1].z + raw[2].z + raw[3].z) * 0.25;

        // True perspective view vector from surface point to camera at (0, 0, -dist)
        const vx = -midX;
        const vy = -midY;
        const vz = -dist - midZ;
        const vLen = Math.hypot(vx, vy, vz) || 1;
        const viewDot = (nnx * vx + nny * vy + nnz * vz) / vLen;

        // Clean perspective back-face cull with zero grazing wing artifacts
        if (viewDot <= -0.02) continue;

        const projected = raw.map((p) => project(p, width, height, dist, cam.fovDeg));
        if (projected.some((p) => p === null)) continue;

        // Studio key light (top-right-front) + cool sapphire rim light
        const keyDot = Math.max(0, nnx * 0.42 + nny * 0.68 - nnz * 0.6);
        const rimDot = Math.max(0, -nnx * 0.65 + nny * 0.35 - nnz * 0.2);
        const clampedView = Math.max(0, Math.min(1, viewDot));
        const fresnel = Math.pow(1 - clampedView, 2.5);
        const spec = Math.pow(keyDot, 6.5);

        quads.push({
          pts: projected.map((p) => ({ x: p!.x, y: p!.y })),
          z: midZ,
          diffuse: keyDot * 0.62 + rimDot * 0.26,
          spec,
          fresnel,
        });
      }
    }

    quads.sort((a, b) => b.z - a.z);
    for (const q of quads) {
      ctx.beginPath();
      ctx.moveTo(q.pts[0].x, q.pts[0].y);
      ctx.lineTo(q.pts[1].x, q.pts[1].y);
      ctx.lineTo(q.pts[2].x, q.pts[2].y);
      ctx.lineTo(q.pts[3].x, q.pts[3].y);
      ctx.closePath();

      // Deep smoked obsidian-titanium shading with luminous ice-cyan Fresnel rim
      const r = Math.min(255, Math.round(9 + q.diffuse * 24 + q.fresnel * 44 + q.spec * 195));
      const g = Math.min(255, Math.round(15 + q.diffuse * 52 + q.fresnel * 136 + q.spec * 218));
      const b = Math.min(255, Math.round(26 + q.diffuse * 84 + q.fresnel * 184 + q.spec * 232));
      const fill = `rgba(${r}, ${g}, ${b}, 0.94)`;
      ctx.fillStyle = fill;
      ctx.fill();
      // Sub-pixel matching seam seal (no wireframe artifacts)
      ctx.strokeStyle = fill;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }

    // Subtle razor-thin outer orbital halo ring + 12 optical degree calibration ticks + traveling light bead
    ctx.beginPath();
    let started = false;
    const haloRadius = majorR + minorR * 1.68;
    for (let s = 0; s <= 96; s++) {
      const a = (s / 96) * Math.PI * 2;
      const p = rotateX(
        rotateY({ x: Math.cos(a) * haloRadius, y: 0, z: Math.sin(a) * haloRadius }, angleY * 0.4),
        angleX + 0.32,
      );
      const pr = project(p, width, height, dist, cam.fovDeg);
      if (!pr) continue;
      if (!started) {
        ctx.moveTo(pr.x, pr.y);
        started = true;
      } else {
        ctx.lineTo(pr.x, pr.y);
      }
    }
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
    ctx.lineWidth = 1.2 * scale;
    ctx.stroke();

    // 12 precision lens calibration ticks along the outer halo ring (single batched path)
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.32)';
    ctx.lineWidth = 1.1 * scale;
    ctx.beginPath();
    for (let tk = 0; tk < 12; tk++) {
      const a = (tk / 12) * Math.PI * 2;
      const pIn = rotateX(
        rotateY({ x: Math.cos(a) * (haloRadius - 0.08), y: 0, z: Math.sin(a) * (haloRadius - 0.08) }, angleY * 0.4),
        angleX + 0.32,
      );
      const pOut = rotateX(
        rotateY({ x: Math.cos(a) * (haloRadius + 0.08), y: 0, z: Math.sin(a) * (haloRadius + 0.08) }, angleY * 0.4),
        angleX + 0.32,
      );
      const pr1 = project(pIn, width, height, dist, cam.fovDeg);
      const pr2 = project(pOut, width, height, dist, cam.fovDeg);
      if (pr1 && pr2) {
        ctx.moveTo(pr1.x, pr1.y);
        ctx.lineTo(pr2.x, pr2.y);
      }
    }
    ctx.stroke();

    // Counter-rotating inner precision titanium gimbal ring
    ctx.beginPath();
    started = false;
    const innerRingR = majorR * 0.62;
    for (let s = 0; s <= 72; s++) {
      const a = (s / 72) * Math.PI * 2;
      const p = rotateX(
        rotateY({ x: Math.cos(a) * innerRingR, y: Math.sin(a) * innerRingR * 0.35, z: Math.sin(a) * innerRingR }, -angleY * 0.85),
        angleX - 0.48,
      );
      const pr = project(p, width, height, dist, cam.fovDeg);
      if (!pr) continue;
      if (!started) {
        ctx.moveTo(pr.x, pr.y);
        started = true;
      } else {
        ctx.lineTo(pr.x, pr.y);
      }
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 1.4 * scale;
    ctx.stroke();

    // Luminous specular bead gliding smoothly on outer orbital track
    const beadA = localTimeSec * 1.15;
    const beadP = rotateX(
      rotateY({ x: Math.cos(beadA) * haloRadius, y: 0, z: Math.sin(beadA) * haloRadius }, angleY * 0.4),
      angleX + 0.32,
    );
    const beadPr = project(beadP, width, height, dist, cam.fovDeg);
    if (beadPr) {
      const bg = ctx.createRadialGradient(beadPr.x, beadPr.y, 0, beadPr.x, beadPr.y, 14 * scale);
      bg.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      bg.addColorStop(0.35, 'rgba(56, 189, 248, 0.55)');
      bg.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(beadPr.x, beadPr.y, 14 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preset === 'crystalline_monolith') {
    // Deep sapphire-emerald ambient glow
    drawAmbientHalo(
      ctx,
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.44,
      `rgba(52, 211, 153, ${0.14 + beatPulse * 0.08})`,
      'rgba(56, 189, 248, 0.08)',
    );

    // Sculpted 16-facet elongated luxury crystal monolith (hexagonal bipyramid with chamfered waist)
    const sides = 6;
    const waistR = 1.25 + beatPulse * 0.05;
    const waistH = 0.48;
    const tipH = 2.15;

    const topTip: Vec3 = { x: 0, y: tipH, z: 0 };
    const botTip: Vec3 = { x: 0, y: -tipH, z: 0 };
    const upperRing: Vec3[] = [];
    const lowerRing: Vec3[] = [];

    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      upperRing.push({ x: Math.cos(a) * waistR, y: waistH, z: Math.sin(a) * waistR });
      lowerRing.push({ x: Math.cos(a) * waistR * 0.92, y: -waistH, z: Math.sin(a) * waistR * 0.92 });
    }

    const xform = (p: Vec3) => rotateX(rotateY(p, angleY), angleX);
    const tTip = xform(topTip);
    const bTip = xform(botTip);
    const uRing = upperRing.map(xform);
    const lRing = lowerRing.map(xform);

    const polys: Array<{ pts3: Vec3[] }> = [];
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides;
      polys.push({ pts3: [tTip, uRing[n], uRing[i]] });
      polys.push({ pts3: [uRing[i], uRing[n], lRing[n], lRing[i]] });
      polys.push({ pts3: [bTip, lRing[i], lRing[n]] });
    }

    const renderList = polys
      .map((poly) => {
        const p = poly.pts3;
        const ux = p[1].x - p[0].x;
        const uy = p[1].y - p[0].y;
        const uz = p[1].z - p[0].z;
        const vx = p[2].x - p[0].x;
        const vy = p[2].y - p[0].y;
        const vz = p[2].z - p[0].z;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const nnx = nx / nLen;
        const nny = ny / nLen;
        const nnz = nz / nLen;
        const avgZ = p.reduce((acc, v) => acc + v.z, 0) / p.length;
        return { pts3: p, nnx, nny, nnz, avgZ };
      })
      .filter((f) => -f.nnz > -0.15)
      .sort((a, b) => b.avgZ - a.avgZ);

    for (const face of renderList) {
      const proj = face.pts3.map((p) => project(p, width, height, dist, cam.fovDeg));
      if (proj.some((p) => p === null)) continue;

      ctx.beginPath();
      ctx.moveTo(proj[0]!.x, proj[0]!.y);
      for (let k = 1; k < proj.length; k++) ctx.lineTo(proj[k]!.x, proj[k]!.y);
      ctx.closePath();

      const key = Math.max(0, face.nnx * 0.45 + face.nny * 0.65 - face.nnz * 0.6);
      const spec = Math.pow(key, 4.5);
      const fresnel = Math.pow(1 - Math.max(0, Math.min(1, -face.nnz)), 2.2);

      // Dark smoked-obsidian crystal body with refined specular emerald-cyan reflections
      const r = Math.min(255, Math.round(8 + key * 22 + fresnel * 34 + spec * 175));
      const g = Math.min(255, Math.round(18 + key * 54 + fresnel * 110 + spec * 215));
      const b = Math.min(255, Math.round(30 + key * 74 + fresnel * 135 + spec * 225));
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.78)`;
      ctx.fill();

      // Razor-thin specular facet edge glint
      ctx.strokeStyle = `rgba(224, 242, 254, ${0.14 + fresnel * 0.24 + spec * 0.35})`;
      ctx.lineWidth = 1.1 * scale;
      ctx.stroke();
    }

    // Precision nested inner refracting prism wireframe core (counter-rotating)
    const coreScale = 0.54;
    const cXform = (p: Vec3) => rotateX(rotateY({ x: p.x * coreScale, y: p.y * coreScale, z: p.z * coreScale }, -angleY * 1.35), angleX * 0.8);
    const cTop = project(cXform(topTip), width, height, dist, cam.fovDeg);
    const cBot = project(cXform(botTip), width, height, dist, cam.fovDeg);
    const cRing = upperRing.map((p) => project(cXform({ x: p.x, y: 0, z: p.z }), width, height, dist, cam.fovDeg));
    if (cTop && cBot && cRing.every((p) => p !== null)) {
      ctx.strokeStyle = `rgba(110, 231, 183, ${0.28 + beatPulse * 0.16})`;
      ctx.lineWidth = 1.1 * scale;
      for (let i = 0; i < sides; i++) {
        const cur = cRing[i]!;
        const nxt = cRing[(i + 1) % sides]!;
        ctx.beginPath();
        ctx.moveTo(cTop.x, cTop.y);
        ctx.lineTo(cur.x, cur.y);
        ctx.lineTo(cBot.x, cBot.y);
        ctx.moveTo(cur.x, cur.y);
        ctx.lineTo(nxt.x, nxt.y);
        ctx.stroke();
      }
    }

    // Dual sculpted equatorial optical light rings orbiting the monolith
    const eqRings = [
      { r: waistR * 1.65, tiltX: 0.42, speed: 0.55, col: 'rgba(52, 211, 153, 0.32)' },
      { r: waistR * 2.02, tiltX: -0.58, speed: -0.38, col: 'rgba(56, 189, 248, 0.22)' },
    ];
    for (const eq of eqRings) {
      ctx.beginPath();
      let st = false;
      for (let s = 0; s <= 72; s++) {
        const a = (s / 72) * Math.PI * 2;
        const p = rotateX(
          rotateY({ x: Math.cos(a) * eq.r, y: 0, z: Math.sin(a) * eq.r }, angleY * eq.speed),
          angleX + eq.tiltX,
        );
        const pr = project(p, width, height, dist, cam.fovDeg);
        if (!pr) continue;
        if (!st) {
          ctx.moveTo(pr.x, pr.y);
          st = true;
        } else {
          ctx.lineTo(pr.x, pr.y);
        }
      }
      ctx.strokeStyle = eq.col;
      ctx.lineWidth = 1.25 * scale;
      ctx.stroke();
    }
  } else if (preset === 'particle_nebula') {
    const count = 88;
    const pts: Array<{ x: number; y: number; z: number; size: number; cool: number }> = [];
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const spiral = t * Math.PI * 8 + localTimeSec * 0.32;
      const radius = 0.6 + t * 2.85;
      const p: Vec3 = {
        x: Math.cos(spiral) * radius,
        y: Math.sin(t * Math.PI * 3.5 + localTimeSec * 0.4) * 0.95,
        z: Math.sin(spiral) * radius,
      };
      const rot = rotateX(rotateY(p, angleY), angleX);
      const pr = project(rot, width, height, dist, cam.fovDeg);
      if (pr) {
        pts.push({
          x: pr.x,
          y: pr.y,
          z: rot.z,
          size: Math.max(1.4 * scale, pr.scale * 0.022 * (1 + beatPulse * 0.22)),
          cool: i % 3 === 0 ? 1 : 0,
        });
      }
    }
    pts.sort((a, b) => b.z - a.z);
    const sprites = getBokehSprites();
    const baseAlpha = ctx.globalAlpha;
    for (const pt of pts) {
      const depthAlpha = Math.max(0.08, Math.min(0.75, 0.56 - pt.z * 0.13));
      const rad = pt.size * 2.6;
      if (sprites) {
        ctx.globalAlpha = baseAlpha * depthAlpha;
        ctx.drawImage(
          pt.cool ? sprites.cool : sprites.warm,
          pt.x - rad,
          pt.y - rad,
          rad * 2,
          rad * 2,
        );
      } else {
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, rad);
        if (pt.cool) {
          g.addColorStop(0, `rgba(224, 242, 254, ${depthAlpha})`);
          g.addColorStop(0.45, `rgba(56, 189, 248, ${depthAlpha * 0.42})`);
        } else {
          g.addColorStop(0, `rgba(241, 245, 249, ${depthAlpha * 0.85})`);
          g.addColorStop(0.45, `rgba(129, 140, 248, ${depthAlpha * 0.35})`);
        }
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = baseAlpha;
  } else {
    // extruded_title_3d: precision anodized titanium gyroscopic aperture rings
    drawAmbientHalo(
      ctx,
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.42,
      'rgba(56, 189, 248, 0.12)',
      'rgba(99, 102, 241, 0.06)',
    );

    const ringSpecs = [
      { radius: 1.45, color: 'rgba(186, 230, 253, 0.42)', width: 1.8 * scale, speedMul: 1.0, tilt: 0.25 },
      { radius: 1.98, color: 'rgba(148, 163, 184, 0.28)', width: 1.3 * scale, speedMul: -0.72, tilt: 1.05 },
      { radius: 2.48, color: 'rgba(56, 189, 248, 0.22)', width: 1.1 * scale, speedMul: 0.48, tilt: -0.65 },
    ];

    ringSpecs.forEach((spec, ringIdx) => {
      const steps = 84;
      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= steps; s++) {
        const a = (s / steps) * Math.PI * 2;
        let p: Vec3 = { x: Math.cos(a) * spec.radius, y: Math.sin(a) * spec.radius, z: 0 };
        p = rotateX(p, angleX + spec.tilt);
        p = rotateY(p, angleY * spec.speedMul);
        const pr = project(p, width, height, dist, cam.fovDeg);
        if (!pr) continue;
        if (!started) {
          ctx.moveTo(pr.x, pr.y);
          started = true;
        } else {
          ctx.lineTo(pr.x, pr.y);
        }
      }
      ctx.strokeStyle = spec.color;
      ctx.lineWidth = spec.width;
      ctx.stroke();

      // Single crisp orbital light bead on each gyroscopic ring
      const beadAngle = localTimeSec * (0.9 + ringIdx * 0.35) * (ringIdx % 2 === 0 ? 1 : -1);
      let bp: Vec3 = { x: Math.cos(beadAngle) * spec.radius, y: Math.sin(beadAngle) * spec.radius, z: 0 };
      bp = rotateX(bp, angleX + spec.tilt);
      bp = rotateY(bp, angleY * spec.speedMul);
      const bpr = project(bp, width, height, dist, cam.fovDeg);
      if (bpr) {
        const bg = ctx.createRadialGradient(bpr.x, bpr.y, 0, bpr.x, bpr.y, 12 * scale);
        bg.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
        bg.addColorStop(0.35, 'rgba(56, 189, 248, 0.5)');
        bg.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bpr.x, bpr.y, 12 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  ctx.restore();
}
