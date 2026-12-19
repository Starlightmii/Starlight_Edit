import fs from 'node:fs/promises';
import path from 'node:path';
import type express from 'express';
import { createNeurostarDemoProject } from '../src/presets/neurostarDemo';
import { createStarEditIntroProject } from '../src/presets/stareditIntroProject';
import { parseProjectDocument, type StarEditProject } from '../src/schema/projectSchema';
import type { ProjectHistoryStore } from '../src/mcp/mcpTools';
import { ProjectWorkspaceManager } from './workspaceManager';

export type StarterTemplateId = 'intro' | 'neurostar' | 'vertical' | 'minimal';

export interface ProjectSummary {
  id: string;
  title: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  trackCount: number;
  activeWindows: number;
  updatedAt: string;
}

export interface ProjectSession {
  id: string;
  store: ProjectHistoryStore;
  workspace: ProjectWorkspaceManager;
  sseClients: Set<express.Response>;
  updatedAt: string;
}

export function sanitizeProjectId(raw: unknown, fallback = 'staredit-intro'): string {
  if (typeof raw !== 'string') return fallback;
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || fallback;
}

export function createStarterProject(
  id: string,
  title: string,
  template: StarterTemplateId,
): StarEditProject {
  if (template === 'intro') {
    const intro = createStarEditIntroProject();
    intro.project.id = id;
    intro.project.title = title;
    return intro;
  }

  const base = createNeurostarDemoProject();
  if (template === 'neurostar') {
    base.project.id = id;
    base.project.title = title;
    return base;
  }

  if (template === 'vertical') {
    const vertical = structuredClone(base);
    vertical.project.id = id;
    vertical.project.title = title;
    vertical.project.width = 1080;
    vertical.project.height = 1920;
    vertical.project.fps = 60;
    vertical.project.durationSec = 15;
    vertical.project.bpm = 124;

    // Trim to 3 high-impact vertical scenes (0-5s, 5-10s, 10-15s)
    vertical.tracks = vertical.tracks.map((track) => {
      if (track.id === 'track_bg') {
        return {
          ...track,
          clips: [
            {
              id: 'v_bg_1',
              name: '01 Aurora Veil',
              kind: 'shader' as const,
              preset: 'aurora_veil',
              startSec: 0,
              durationSec: 5,
              uniforms: { speed: 1.3, intensity: 1.15, beatReactive: true },
              transitionOut: { type: 'liquid_prism_sweep' as const, durationSec: 0.7 },
            },
            {
              id: 'v_bg_2',
              name: '02 Liquid Glass',
              kind: 'shader' as const,
              preset: 'liquid_glass',
              startSec: 5,
              durationSec: 5,
              uniforms: { speed: 1.2, intensity: 1.1, beatReactive: true },
              transitionOut: { type: 'starlight_supernova_iris' as const, durationSec: 0.75 },
            },
            {
              id: 'v_bg_3',
              name: '03 Prism Refract',
              kind: 'shader' as const,
              preset: 'prism_refract',
              startSec: 10,
              durationSec: 5,
              uniforms: { speed: 1.4, intensity: 1.2, beatReactive: true },
            },
          ],
        };
      }
      if (track.id === 'track_3d') {
        return {
          ...track,
          clips: [
            {
              id: 'v_3d_1',
              name: 'Particle Swarm',
              kind: 'scene3d' as const,
              preset: 'particle_nebula',
              startSec: 0,
              durationSec: 8,
              camera: { distance: 5.0, orbitSpeed: 0.65, elevation: 0.3, fovDeg: 52 },
            },
            {
              id: 'v_3d_2',
              name: 'Crystalline Monolith',
              kind: 'scene3d' as const,
              preset: 'crystalline_monolith',
              startSec: 8,
              durationSec: 7,
              camera: { distance: 4.8, orbitSpeed: 0.55, elevation: 0.25, fovDeg: 48 },
            },
          ],
        };
      }
      if (track.id === 'track_mograph') {
        return {
          ...track,
          clips: [
            {
              id: 'v_title_1',
              name: 'Vertical Hook Slam',
              kind: 'template' as const,
              templateId: 'kinetic_headline_slam',
              startSec: 0,
              durationSec: 5,
              props: {
                eyebrow: 'VERTICAL REEL · 60 FPS GPU',
                line1: 'EDIT AT LIGHTSPEED.',
                line2: 'SHIP EVERYWHERE.',
                slamAtSec: 2.0,
                accentColor: '#34d399',
              },
            },
            {
              id: 'v_title_2',
              name: 'Voice Captions',
              kind: 'template' as const,
              templateId: 'capcut_word_captions',
              startSec: 5,
              durationSec: 5,
              props: {
                eyebrow: 'AGENTIC WORKFLOW',
                line1: 'ONE JSON GRAPH',
                line2: 'ZERO TIMELINE GAPS',
                accentColor: '#38bdf8',
              },
            },
            {
              id: 'v_title_3',
              name: 'Launch CTA Card',
              kind: 'template' as const,
              templateId: 'kpi_benchmark_cards',
              startSec: 10,
              durationSec: 5,
              props: {
                eyebrow: 'STAREDIT STUDIO',
                line1: 'MULTI-WINDOW SYNC',
                line2: 'LIVE MCP + LOCAL FILES',
                accentColor: '#fbbf24',
              },
            },
          ],
        };
      }
      return {
        ...track,
        clips: track.clips
          .filter((c) => c.startSec < 15)
          .map((c) => ({
            ...c,
            durationSec: Math.min(c.durationSec, Math.max(0.5, 15 - c.startSec)),
          })),
      };
    });
    return vertical;
  }

  // Minimal clean 16:9 starter
  const minimal = structuredClone(base);
  minimal.project.id = id;
  minimal.project.title = title;
  minimal.project.durationSec = 10;
  minimal.tracks = minimal.tracks.map((track) => {
    if (track.id === 'track_bg') {
      return {
        ...track,
        clips: [
          {
            id: 'm_bg_1',
            name: '01 Obsidian Void',
            kind: 'shader' as const,
            preset: 'obsidian_void',
            startSec: 0,
            durationSec: 10,
            uniforms: { speed: 1.0, intensity: 1.0, beatReactive: true },
          },
        ],
      };
    }
    if (track.id === 'track_mograph') {
      return {
        ...track,
        clips: [
          {
            id: 'm_title_1',
            name: 'Opening Title',
            kind: 'template' as const,
            templateId: 'kinetic_headline_slam',
            startSec: 0,
            durationSec: 6,
            props: {
              eyebrow: 'NEW PROJECT',
              line1: title.toUpperCase(),
              line2: 'BUILT WITH STAREDIT',
              slamAtSec: 2.2,
              accentColor: '#38bdf8',
            },
          },
        ],
      };
    }
    return { ...track, clips: [] };
  });
  return minimal;
}

export class MultiProjectRegistry {
  private readonly sessions = new Map<string, ProjectSession>();
  private readonly baseProjectsDir: string;
  private readonly basePort: number;

  constructor(baseProjectsDir: string, basePort: number) {
    this.baseProjectsDir = path.resolve(baseProjectsDir);
    this.basePort = basePort;
  }

  private async tryLoadProjectFromDisk(id: string): Promise<StarEditProject | null> {
    const projectPath = path.join(this.baseProjectsDir, id, 'project.staredit.json');
    try {
      const raw = await fs.readFile(projectPath, 'utf8');
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
      const checked = parseProjectDocument(parsed);
      if (!checked.ok || !checked.data) return null;
      return {
        ...checked.data,
        project: {
          ...checked.data.project,
          id,
        },
      };
    } catch {
      return null;
    }
  }

  public async bootstrapDefaults(): Promise<void> {
    const entries = await fs.readdir(this.baseProjectsDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (sanitizeProjectId(entry.name, '') !== entry.name) continue;
      const onDisk = await this.tryLoadProjectFromDisk(entry.name);
      if (onDisk) {
        await this.ensureSession(entry.name, onDisk.project.title);
      }
    }

    await this.ensureSession('staredit-intro', 'StarEdit Studio Intro', 'intro');
    await this.ensureSession('neurostar-showcase', 'Neurostar Showcase', 'neurostar');
    await this.ensureSession('vertical-reel', 'Neon Launch Reel', 'vertical');
  }

  public async ensureSession(
    rawId: string,
    title?: string,
    template: StarterTemplateId = 'minimal',
  ): Promise<ProjectSession> {
    const id = sanitizeProjectId(rawId);
    const existing = this.sessions.get(id);
    if (existing) return existing;

    const diskProject = await this.tryLoadProjectFromDisk(id);
    const project = diskProject ?? createStarterProject(id, title || id, template);
    const mcpUrl = `http://localhost:${this.basePort}/mcp?project=${encodeURIComponent(id)}`;
    const workspace = new ProjectWorkspaceManager(this.baseProjectsDir, id, mcpUrl);
    await workspace.initialize(project, { preserveExisting: Boolean(diskProject) });

    const session: ProjectSession = {
      id,
      store: { project, past: [], future: [] },
      workspace,
      sseClients: new Set(),
      updatedAt: new Date().toISOString(),
    };

    workspace.startWatching((updatedProject, filename) => {
      session.store.past.push(structuredClone(session.store.project));
      if (session.store.past.length > 50) session.store.past.shift();
      session.store.future = [];
      session.store.project = updatedProject;
      session.updatedAt = new Date().toISOString();
      this.broadcastToProject(session, 'mcp_event', {
        tool: 'file_sync',
        ok: true,
        mutated: true,
        summary: `Reloaded live from ${filename}`,
        data: { file: filename, projectId: session.id },
        project: session.store.project,
      });
    });

    this.sessions.set(id, session);
    return session;
  }

  public async createNewProject(
    title: string,
    template: StarterTemplateId = 'minimal',
  ): Promise<ProjectSession> {
    const baseSlug = sanitizeProjectId(title, 'untitled-film');
    let candidate = baseSlug;
    let suffix = 2;
    while (this.sessions.has(candidate)) {
      candidate = `${baseSlug.slice(0, 42)}-${suffix++}`;
    }
    return this.ensureSession(candidate, title.trim() || 'Untitled Film', template);
  }

  public getSession(rawId?: unknown): ProjectSession {
    const id = sanitizeProjectId(rawId);
    const found = this.sessions.get(id);
    if (found) return found;
    return this.sessions.get('staredit-intro') ?? Array.from(this.sessions.values())[0];
  }

  public listProjects(): ProjectSummary[] {
    return Array.from(this.sessions.values()).map((s) => ({
      id: s.id,
      title: s.store.project.project.title,
      width: s.store.project.project.width,
      height: s.store.project.project.height,
      fps: s.store.project.project.fps,
      durationSec: s.store.project.project.durationSec,
      trackCount: s.store.project.tracks.length,
      activeWindows: s.sseClients.size,
      updatedAt: s.updatedAt,
    }));
  }

  public broadcastToProject(session: ProjectSession, event: string, payload: unknown): void {
    session.updatedAt = new Date().toISOString();
    const serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of session.sseClients) {
      try {
        res.write(serialized);
      } catch {
        session.sseClients.delete(res);
      }
    }
  }
}
