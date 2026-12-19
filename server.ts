import express from 'express';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer as createViteServer } from 'vite';

const execFileAsync = promisify(execFile);
import { parseProjectDocument } from './src/schema/projectSchema';
import { z } from 'zod';
import { dispatchMcpTool, MCP_TOOL_DEFINITIONS } from './src/mcp/mcpTools';
import { runLiveAgentPrompt, type CliProfile } from './server/agentEngine';
import { MultiProjectRegistry, type StarterTemplateId } from './server/projectRegistry';
import { GlobalTerminalEngine } from './server/globalTerminal';
import {
  probeNativeCapabilities,
  resolveConfinedPath,
  runNativeFfmpegExport,
  sanitizeFilename,
  saveUploadedProjectAsset,
} from './server/nativeBackend';
import {
  generateLinuxSingleFileLauncher,
  generateWindowsSingleFileLauncher,
} from './server/portableLauncher';
import { createStarEditIntroProject } from './src/presets/stareditIntroProject';
import {
  AI_VOICE_OPTIONS,
  AiProviderError,
  saveAiAudioToProject,
  synthesizeAiSpeechBuffer,
  testAiProviderConnection,
  transcribeAiAudioBuffer,
} from './server/aiProviderProxy';
import { AiDirectorError, generateAiDirectorPlan } from './server/aiDirector';
import { applyAiDirectorPlan } from './src/engine/aiEditingSkills';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const uploadJsonParser = express.json({ limit: '28mb' });
  const defaultJsonParser = express.json({ limit: '2mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/assets/upload' || req.path === '/api/ai/stt') {
      uploadJsonParser(req, res, next);
    } else {
      defaultJsonParser(req, res, next);
    }
  });

  const projectsRoot = path.resolve(process.cwd(), 'projects');
  const registry = new MultiProjectRegistry(projectsRoot, PORT);
  await registry.bootstrapDefaults();
  const globalTerminal = new GlobalTerminalEngine(projectsRoot, registry, PORT);

  const resolveSession = (req: express.Request) => {
    const projectParam =
      (typeof req.query.project === 'string' && req.query.project) ||
      (typeof req.headers['x-staredit-project'] === 'string' && req.headers['x-staredit-project']) ||
      (req.body && typeof req.body.projectId === 'string' ? req.body.projectId : undefined);
    return registry.getSession(projectParam);
  };

  // List all active projects & connected browser window counts
  app.get('/api/projects', (_req, res) => {
    res.json({
      ok: true,
      projects: registry.listProjects(),
    });
  });

  // Create a brand-new independent project on disk & in live session registry
  const createProjectSchema = z.object({
    title: z.string().trim().min(1).max(80),
    template: z.enum(['neurostar', 'vertical', 'minimal']).default('minimal'),
  });

  app.post('/api/projects', async (req, res) => {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Project title (1–80 chars) is required.' });
      return;
    }
    try {
      const session = await registry.createNewProject(
        parsed.data.title,
        parsed.data.template as StarterTemplateId,
      );
      res.status(201).json({
        ok: true,
        project: {
          id: session.id,
          title: session.store.project.project.title,
          width: session.store.project.project.width,
          height: session.store.project.project.height,
          fps: session.store.project.project.fps,
        },
        projects: registry.listProjects(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create project',
      });
    }
  });

  // Workspace info & file listing (scoped per project)
  app.get('/api/workspace/info', async (req, res) => {
    const session = resolveSession(req);
    const proto = req.headers['x-forwarded-proto']
      ? String(req.headers['x-forwarded-proto']).split(',')[0]
      : req.protocol;
    const host = req.headers['x-forwarded-host']
      ? String(req.headers['x-forwarded-host']).split(',')[0]
      : req.get('host') ?? `localhost:${PORT}`;
    try {
      const files = await session.workspace.listFiles('');
      res.json({
        ok: true,
        projectId: session.id,
        cwd: session.workspace.displayCwd,
        projectFile: session.workspace.projectJsonFilename,
        mcpUrl: `${proto}://${host}/mcp?project=${encodeURIComponent(session.id)}`,
        aiProviderMode: 'user-configured',
        toolCount: MCP_TOOL_DEFINITIONS.length,
        activeWindows: session.sseClients.size,
        files,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to read workspace',
      });
    }
  });

  // Read single workspace-confined file
  app.get('/api/workspace/file', async (req, res) => {
    const session = resolveSession(req);
    const relPath = typeof req.query.path === 'string' ? req.query.path : '';
    if (!relPath) {
      res.status(400).json({ ok: false, error: 'Missing required "path" query parameter.' });
      return;
    }
    try {
      const file = await session.workspace.readFile(relPath);
      res.json({ ok: true, projectId: session.id, ...file });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to read file',
      });
    }
  });

  // Write single workspace-confined file (validates project.staredit.json & hot-syncs all windows on this project)
  const writeFileSchema = z.object({
    path: z.string().trim().min(1).max(240),
    content: z.string().max(512 * 1024),
  });

  app.put('/api/workspace/file', async (req, res) => {
    const session = resolveSession(req);
    const parsed = writeFileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Valid "path" and "content" fields are required.' });
      return;
    }
    try {
      const result = await session.workspace.writeFile(
        parsed.data.path,
        parsed.data.content,
        session.store,
        (updatedProject, summary) => {
          registry.broadcastToProject(session, 'mcp_event', {
            tool: 'file_edit',
            ok: true,
            mutated: true,
            summary,
            data: { file: parsed.data.path, projectId: session.id },
            project: updatedProject,
          });
        },
      );
      res.json({
        ok: true,
        projectId: session.id,
        ...result,
        project: result.mutatedProject ? session.store.project : undefined,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to write file',
      });
    }
  });

  // Sandboxed project terminal command execution
  const execCmdSchema = z.object({
    command: z.string().trim().min(1).max(2000),
  });

  app.post('/api/workspace/exec', async (req, res) => {
    const session = resolveSession(req);
    const parsed = execCmdSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        stderr: 'Command cannot be empty.',
        stdout: '',
        cwd: session.workspace.displayCwd,
      });
      return;
    }
    const result = await session.workspace.executeCommand(
      parsed.data.command,
      session.store,
      (updatedProject, summary, toolRes) => {
        registry.broadcastToProject(session, 'mcp_event', {
          tool: toolRes?.tool ?? 'workspace_terminal',
          ok: true,
          mutated: true,
          summary,
          data: toolRes?.data ?? { projectId: session.id },
          uiAction: toolRes?.uiAction,
          project: updatedProject,
        });
      },
    );
    res.json({
      ...result,
      projectId: session.id,
      project: result.mutatedProject ? session.store.project : undefined,
    });
  });

  // Global Studio OS-style Terminal (cross-project cd, ls, mkdir, code ., opencode, claude, etc.)
  const globalExecSchema = z.object({
    command: z.string().trim().min(1).max(2000),
    relCwd: z.string().max(400).default(''),
    prevRelCwd: z.string().max(400).default(''),
    activeProjectId: z.string().max(80).default('neurostar-showcase'),
  });

  app.post('/api/terminal/exec', async (req, res) => {
    const parsed = globalExecSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, stdout: '', stderr: 'Invalid terminal command payload.' });
      return;
    }
    const result = await globalTerminal.execute(
      parsed.data.command,
      parsed.data.relCwd,
      parsed.data.activeProjectId,
      parsed.data.prevRelCwd,
      (targetSession, summary, toolRes) => {
        registry.broadcastToProject(targetSession, 'mcp_event', {
          tool: toolRes?.tool ?? 'global_terminal',
          ok: true,
          mutated: true,
          summary,
          data: toolRes?.data ?? { projectId: targetSession.id },
          uiAction: toolRes?.uiAction,
          project: targetSession.store.project,
        });
      },
    );
    res.json(result);
  });

  app.get('/api/terminal/ls', async (req, res) => {
    const relCwd = typeof req.query.cwd === 'string' ? req.query.cwd : '';
    try {
      const files = await globalTerminal.listDirectory(relCwd);
      res.json({ ok: true, relCwd, files });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to list directory',
      });
    }
  });

  app.get('/api/terminal/file', async (req, res) => {
    const relPath = typeof req.query.path === 'string' ? req.query.path : '';
    if (!relPath) {
      res.status(400).json({ ok: false, error: 'Missing path query parameter.' });
      return;
    }
    try {
      const file = await globalTerminal.readGlobalFile(relPath);
      res.json({ ok: true, ...file });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to read file',
      });
    }
  });

  app.put('/api/terminal/file', async (req, res) => {
    const parsed = writeFileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Valid path and content are required.' });
      return;
    }
    try {
      const result = await globalTerminal.writeGlobalFile(
        parsed.data.path,
        parsed.data.content,
        (targetSession, summary) => {
          registry.broadcastToProject(targetSession, 'mcp_event', {
            tool: 'file_edit',
            ok: true,
            mutated: true,
            summary,
            data: { file: parsed.data.path, projectId: targetSession.id },
            project: targetSession.store.project,
          });
        },
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save file',
      });
    }
  });

  // Health & MCP discovery info
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'StarEdit Studio v2.0',
      mcpEndpoint: '/mcp',
      toolCount: MCP_TOOL_DEFINITIONS.length,
      projectCount: registry.listProjects().length,
      aiProviderMode: 'user-configured',
    });
  });

  // Native hardware, FFmpeg encoder, and Rust/Tauri workspace capability probe
  app.get('/api/native/capabilities', async (_req, res) => {
    try {
      const capabilities = await probeNativeCapabilities(process.cwd());
      res.json({ ok: true, capabilities });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to probe native capabilities',
      });
    }
  });

  // Real server-side native FFmpeg hardware/software MP4 export
  app.post('/api/native/export', async (req, res) => {
    try {
      const result = await runNativeFfmpegExport(projectsRoot, process.cwd(), req.body);
      res.status(result.ok ? 200 : 422).json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        rendered: false,
        encoderUsed: 'libx264',
        commandPreview: [],
        message: err instanceof Error ? err.message : 'Invalid export parameters',
      });
    }
  });

  // Confined download of server-rendered native MP4 exports
  app.get('/api/native/exports/:projectId/:filename', async (req, res) => {
    try {
      const safeProject = sanitizeFilename(req.params.projectId);
      const safeFile = sanitizeFilename(req.params.filename);
      const targetPath = resolveConfinedPath(projectsRoot, safeProject, 'exports', safeFile);
      await fs.access(targetPath);
      res.download(targetPath, safeFile);
    } catch {
      res.status(404).json({ ok: false, error: 'Export file not found' });
    }
  });

  // Real confined local media / .cube LUT / .glb 3D model upload
  app.post('/api/assets/upload', async (req, res) => {
    try {
      const saved = saveUploadedProjectAsset(projectsRoot, req.body);
      const session = registry.getSession(req.body?.projectId);
      const existingIdx = session.store.project.assets.findIndex((a) => a.id === saved.assetId);
      const nextAsset = {
        id: saved.assetId,
        type: saved.type,
        name: saved.filename,
        path: saved.publicUrl,
        hash: saved.hash,
        lutData: saved.textContent,
      };
      if (existingIdx >= 0) {
        session.store.project.assets[existingIdx] = nextAsset;
      } else {
        session.store.project.assets.push(nextAsset);
      }
      await session.workspace.syncProjectToDisk(session.store.project);
      registry.broadcastToProject(session, 'mcp_event', {
        tool: 'asset_upload',
        ok: true,
        mutated: true,
        summary: `Uploaded ${saved.type} asset "${saved.filename}"`,
        data: { assetId: saved.assetId, type: saved.type, url: saved.publicUrl },
        project: session.store.project,
      });
      res.status(201).json({ ok: true, asset: nextAsset, project: session.store.project });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Asset upload failed',
      });
    }
  });

  // Confined serving of uploaded project assets (video, images, audio, .cube, .glb)
  app.get('/api/assets/file/:projectId/:filename', async (req, res) => {
    try {
      const safeProject = sanitizeFilename(req.params.projectId);
      const safeFile = sanitizeFilename(req.params.filename);
      const targetPath = resolveConfinedPath(projectsRoot, safeProject, 'assets', safeFile);
      await fs.access(targetPath);
      res.sendFile(targetPath);
    } catch {
      res.status(404).json({ ok: false, error: 'Asset not found' });
    }
  });

  // Auto-connect MCP CLI snippets scoped to active project
  app.get('/api/agent/config', (req, res) => {
    const session = resolveSession(req);
    const proto = req.headers['x-forwarded-proto']
      ? String(req.headers['x-forwarded-proto']).split(',')[0]
      : req.protocol;
    const host = req.headers['x-forwarded-host']
      ? String(req.headers['x-forwarded-host']).split(',')[0]
      : req.get('host') ?? `localhost:${PORT}`;
    const mcpUrl = `${proto}://${host}/mcp?project=${encodeURIComponent(session.id)}`;
    res.json({
      ok: true,
      projectId: session.id,
      mcpUrl,
      aiProviderMode: 'user-configured',
      toolCount: MCP_TOOL_DEFINITIONS.length,
      configs: {
        claude: `claude mcp add staredit --transport http ${mcpUrl}`,
        opencode: JSON.stringify(
          {
            mcp: {
              staredit: {
                type: 'remote',
                url: mcpUrl,
                enabled: true,
              },
            },
          },
          null,
          2,
        ),
        gemini: `gemini mcp add staredit --transport http ${mcpUrl}`,
        codex: `codex mcp add staredit --url ${mcpUrl}`,
      },
    });
  });

  const aiProviderConfigSchema = z.object({
    baseUrl: z.string().trim().max(400).optional(),
    endpointUrl: z.string().trim().max(400).optional(),
    apiKey: z.string().trim().max(512).optional(),
    model: z.string().trim().max(120).optional(),
    voice: z.string().trim().max(80).optional(),
    language: z.string().trim().max(24).optional(),
    format: z.enum(['wav', 'mp3']).optional(),
  });

  // Live natural-language Agent Terminal prompt -> User AI Provider Tool Calling -> Live MCP Tools -> Multi-Window SSE sync
  const agentPromptSchema = z.object({
    prompt: z.string().trim().min(1).max(2000),
    cliProfile: z.enum(['claude', 'opencode', 'gemini', 'codex', 'shell']).default('claude'),
    provider: aiProviderConfigSchema.optional(),
  });

  app.post('/api/agent/prompt', async (req, res) => {
    const session = resolveSession(req);
    const parsed = agentPromptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: 'Prompt must be a non-empty string (max 2000 characters).',
      });
      return;
    }

    try {
      const result = await runLiveAgentPrompt(
        session.store,
        parsed.data.prompt,
        parsed.data.cliProfile as CliProfile,
        (toolRes) => {
          registry.broadcastToProject(session, 'mcp_event', {
            tool: toolRes.tool,
            ok: toolRes.ok,
            mutated: toolRes.mutated,
            summary: toolRes.summary,
            data: toolRes.data,
            uiAction: toolRes.uiAction,
            project: toolRes.mutated ? session.store.project : undefined,
          });
        },
        parsed.data.provider,
      );

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }

      if (result.mutated) {
        await session.workspace.syncProjectToDisk(session.store.project);
      }

      res.json({
        ...result,
        projectId: session.id,
        project: result.mutated ? session.store.project : undefined,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Agent execution failed';
      res.status(502).json({
        ok: false,
        cliProfile: parsed.data.cliProfile,
        reply: '',
        toolCalls: [],
        mutated: false,
        error: message,
      });
    }
  });

  // Test user-configured AI Provider URL & API Key
  app.post('/api/ai/test', async (req, res) => {
    const parsed = z.object({ provider: aiProviderConfigSchema }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid AI provider settings.' });
      return;
    }
    try {
      const result = await testAiProviderConnection(parsed.data.provider);
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      if (err instanceof AiProviderError) {
        res.status(err.httpStatus).json({ ok: false, code: err.code, message: err.message });
        return;
      }
      res.status(502).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to reach AI provider.',
      });
    }
  });

  // Provider-agnostic AI Director -> Deterministic TypeScript Editing Skills Plan
  const aiDirectorSchema = z.object({
    instruction: z.string().trim().min(2).max(1200),
    projectId: z.string().optional(),
    provider: aiProviderConfigSchema.optional(),
  });

  app.post('/api/ai/director', async (req, res) => {
    const session = resolveSession(req);
    const parsed = aiDirectorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        error: 'Provide a clear editing instruction (2–1200 characters).',
      });
      return;
    }

    try {
      const { plan, model } = await generateAiDirectorPlan(
        session.store.project,
        parsed.data.instruction,
        parsed.data.provider,
      );
      const { project: nextProject, appliedSteps } = applyAiDirectorPlan(
        session.store.project,
        plan,
      );
      const checked = parseProjectDocument(nextProject);
      if (!checked.ok || !checked.data) {
        res.status(422).json({
          ok: false,
          code: 'SCHEMA_VALIDATION',
          error: 'Generated edit plan failed schema validation.',
        });
        return;
      }

      session.store.past.push(structuredClone(session.store.project));
      if (session.store.past.length > 50) session.store.past.shift();
      session.store.future = [];
      session.store.project = checked.data;
      await session.workspace.syncProjectToDisk(checked.data);

      registry.broadcastToProject(session, 'mcp_event', {
        tool: 'ai_director',
        ok: true,
        mutated: true,
        summary: plan.summary,
        data: { model, appliedSteps },
        project: checked.data,
      });

      res.json({
        ok: true,
        model,
        summary: plan.summary,
        appliedSteps,
        project: checked.data,
      });
    } catch (err) {
      if (err instanceof AiDirectorError) {
        res.status(err.httpStatus).json({ ok: false, code: err.code, error: err.message });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'UPSTREAM_ERROR',
        error: err instanceof Error ? err.message : 'AI Director request failed.',
      });
    }
  });

  // AI TTS voices catalog
  app.get('/api/speech/status', (_req, res) => {
    res.json({
      ok: true,
      voices: AI_VOICE_OPTIONS,
    });
  });

  const aiTtsSchema = z.object({
    projectId: z.string().optional(),
    clipId: z.string().optional(),
    text: z.string().trim().min(1).max(600),
    speaker: z.string().trim().max(48).optional(),
    voiceName: z.string().trim().max(80).optional(),
    style: z.string().trim().max(240).optional(),
    startSec: z.number().min(0).optional(),
    provider: aiProviderConfigSchema.optional(),
  });

  const handleAiTtsRequest: express.RequestHandler = async (req, res) => {
    const session = resolveSession(req);
    const parsed = aiTtsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        error: 'Spoken vocal dialog text (1–600 characters) is required.',
      });
      return;
    }

    try {
      const speakerLabel = parsed.data.speaker?.trim() || 'ALEX · HOST';
      const stemHint = parsed.data.clipId || `vo_${Date.now().toString(36).slice(-5)}`;
      const synthesized = await synthesizeAiSpeechBuffer({
        text: parsed.data.text,
        style: parsed.data.style,
        provider: {
          ...(parsed.data.provider ?? {}),
          voice: parsed.data.voiceName || parsed.data.provider?.voice,
        },
      });

      const saved = await saveAiAudioToProject(
        projectsRoot,
        session.id,
        stemHint,
        synthesized.buffer,
        synthesized.format,
      );

      const nextAsset = {
        id: saved.assetId,
        type: 'audio' as const,
        name: `${speakerLabel} · ${parsed.data.text.slice(0, 26)}`,
        path: saved.publicUrl,
        hash: saved.hash,
        durationSec: saved.durationSec,
      };
      const existingAssetIdx = session.store.project.assets.findIndex((a) => a.id === saved.assetId);
      if (existingAssetIdx >= 0) {
        session.store.project.assets[existingAssetIdx] = nextAsset;
      } else {
        session.store.project.assets.push(nextAsset);
      }

      let voiceTrack =
        session.store.project.tracks.find((t) => t.id === 'track_voice') ??
        session.store.project.tracks.find((t) => t.kind === 'audio' && t.bus === 'dialogue');
      if (!voiceTrack) {
        voiceTrack = {
          id: 'track_voice',
          name: 'Vocal Dialogs (AI TTS)',
          kind: 'audio',
          zIndex: 18,
          bus: 'dialogue',
          muted: false,
          solo: false,
          locked: false,
          gainDb: 1.0,
          clips: [],
        };
        session.store.project.tracks.push(voiceTrack);
      }

      let targetClip = parsed.data.clipId
        ? voiceTrack.clips.find((c) => c.id === parsed.data.clipId)
        : undefined;

      if (targetClip) {
        targetClip.assetId = saved.assetId;
        targetClip.voiceoverText = parsed.data.text;
        targetClip.voiceSpeaker = speakerLabel;
        targetClip.voiceName = synthesized.voice;
        if (parsed.data.style) targetClip.voiceStyle = parsed.data.style;
        targetClip.durationSec = Math.max(0.8, Number(saved.durationSec.toFixed(2)));
        const capTrack = session.store.project.tracks.find((t) => t.id === 'track_captions');
        const capClip = capTrack?.clips.find((c) => c.id === `sub_${targetClip!.id}`);
        if (capClip) {
          capClip.durationSec = targetClip.durationSec;
          capClip.props = {
            ...(capClip.props ?? {}),
            speaker: speakerLabel,
            text: parsed.data.text,
          };
        }
      } else {
        const startSec = Number(Math.max(0, parsed.data.startSec ?? 0).toFixed(2));
        const newId = `vo_${Date.now().toString(36).slice(-5)}`;
        targetClip = {
          id: newId,
          name: `VO · ${parsed.data.text.slice(0, 26)}${parsed.data.text.length > 26 ? '…' : ''}`,
          kind: 'audio',
          labelColor: 'rose',
          assetId: saved.assetId,
          startSec,
          durationSec: Math.max(0.8, Number(saved.durationSec.toFixed(2))),
          gainDb: 0.5,
          voiceoverText: parsed.data.text,
          voiceSpeaker: speakerLabel,
          voiceName: synthesized.voice,
          voiceStyle: parsed.data.style,
        };
        voiceTrack.clips.push(targetClip);

        let captionTrack = session.store.project.tracks.find((t) => t.id === 'track_captions');
        if (!captionTrack) {
          captionTrack = {
            id: 'track_captions',
            name: 'Voice Dialog Captions',
            kind: 'visual',
            zIndex: 12,
            muted: false,
            solo: false,
            locked: false,
            gainDb: 0,
            clips: [],
          };
          session.store.project.tracks.push(captionTrack);
        }
        captionTrack.clips.push({
          id: `sub_${newId}`,
          name: `SUB · ${parsed.data.text.slice(0, 22)}${parsed.data.text.length > 22 ? '…' : ''}`,
          kind: 'template',
          templateId: 'voice_dialog_subtitle',
          labelColor: 'cyan',
          startSec,
          durationSec: targetClip.durationSec,
          props: {
            speaker: speakerLabel,
            text: parsed.data.text,
            accentColor: /nova|design|shimmer/i.test(`${speakerLabel} ${synthesized.voice}`)
              ? '#A78BFA'
              : '#00F2FE',
          },
          transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
        });
      }

      session.store.project.project.durationSec = Number(
        Math.max(
          session.store.project.project.durationSec,
          targetClip.startSec + targetClip.durationSec,
        ).toFixed(3),
      );
      await session.workspace.syncProjectToDisk(session.store.project);
      registry.broadcastToProject(session, 'mcp_event', {
        tool: 'ai_tts',
        ok: true,
        mutated: true,
        summary: `Synthesized AI TTS (${synthesized.voice}, ${saved.durationSec.toFixed(2)}s)`,
        data: { clipId: targetClip.id, assetId: saved.assetId, voiceName: synthesized.voice },
        project: session.store.project,
      });

      res.json({
        ok: true,
        clipId: targetClip.id,
        asset: nextAsset,
        voiceName: synthesized.voice,
        model: synthesized.model,
        durationSec: saved.durationSec,
        project: session.store.project,
      });
    } catch (err) {
      if (err instanceof AiProviderError) {
        res.status(err.httpStatus).json({ ok: false, code: err.code, error: err.message });
        return;
      }
      res.status(500).json({
        ok: false,
        code: 'UPSTREAM_ERROR',
        error: err instanceof Error ? err.message : 'AI TTS synthesis failed',
      });
    }
  };

  app.post('/api/ai/tts', handleAiTtsRequest);
  app.post('/api/speech/generate', handleAiTtsRequest);

  // Batch AI TTS across all vocal dialogue clips in the active project
  const handleAiTtsBatch: express.RequestHandler = async (req, res) => {
    const session = resolveSession(req);
    const forceRegenerate = Boolean(req.body?.forceRegenerate);
    const providerParsed = aiProviderConfigSchema.safeParse(req.body?.provider ?? {});
    const provider = providerParsed.success ? providerParsed.data : {};

    try {
      const dialogueTracks = session.store.project.tracks.filter(
        (t) => t.kind === 'audio' && t.bus === 'dialogue',
      );
      const clipsToSynthesize = dialogueTracks.flatMap((t) =>
        t.clips
          .filter((c) => !c.disabled && Boolean(c.voiceoverText?.trim()))
          .sort((a, b) => a.startSec - b.startSec)
          .map((c, idx, arr) => ({ clip: c, nextStartSec: arr[idx + 1]?.startSec ?? null })),
      );

      if (clipsToSynthesize.length === 0) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_INPUT',
          error: 'No vocal dialogue clips found in this project.',
        });
        return;
      }

      let generatedCount = 0;
      const synthesizedSummary: Array<{ clipId: string; voiceName: string; assetId: string; durationSec: number }> = [];

      for (const { clip, nextStartSec } of clipsToSynthesize) {
        const existingAsset = clip.assetId
          ? session.store.project.assets.find((a) => a.id === clip.assetId)
          : undefined;
        if (
          !forceRegenerate &&
          existingAsset &&
          existingAsset.path.startsWith('/api/assets/file/')
        ) {
          continue;
        }

        const synthesized = await synthesizeAiSpeechBuffer({
          text: clip.voiceoverText!,
          style: clip.voiceStyle,
          provider: {
            ...provider,
            voice: clip.voiceName || provider.voice,
          },
        });

        const saved = await saveAiAudioToProject(
          projectsRoot,
          session.id,
          clip.id,
          synthesized.buffer,
          synthesized.format,
        );

        const nextAsset = {
          id: saved.assetId,
          type: 'audio' as const,
          name: `${clip.voiceSpeaker ?? 'HOST'} · ${clip.name ?? clip.id}`,
          path: saved.publicUrl,
          hash: saved.hash,
          durationSec: saved.durationSec,
        };
        const existingIdx = session.store.project.assets.findIndex((a) => a.id === saved.assetId);
        if (existingIdx >= 0) {
          session.store.project.assets[existingIdx] = nextAsset;
        } else {
          session.store.project.assets.push(nextAsset);
        }

        clip.assetId = saved.assetId;
        clip.voiceName = synthesized.voice;
        const maxNonOverlapDur =
          nextStartSec !== null
            ? Math.max(1.2, Number((nextStartSec - clip.startSec - 0.12).toFixed(2)))
            : saved.durationSec;
        clip.durationSec = Number(Math.min(saved.durationSec + 0.15, maxNonOverlapDur).toFixed(2));

        const capTrack = session.store.project.tracks.find((t) => t.id === 'track_captions');
        const capClip = capTrack?.clips.find((c) => c.id === `sub_${clip.id}`);
        if (capClip) {
          capClip.durationSec = clip.durationSec;
        }

        generatedCount++;
        synthesizedSummary.push({
          clipId: clip.id,
          voiceName: synthesized.voice,
          assetId: saved.assetId,
          durationSec: clip.durationSec,
        });
      }

      await session.workspace.syncProjectToDisk(session.store.project);
      registry.broadcastToProject(session, 'mcp_event', {
        tool: 'ai_tts_batch',
        ok: true,
        mutated: true,
        summary: `Generated ${generatedCount} AI TTS vocal dialog tracks`,
        data: { generatedCount, clips: synthesizedSummary },
        project: session.store.project,
      });

      res.json({
        ok: true,
        generatedCount,
        clips: synthesizedSummary,
        project: session.store.project,
      });
    } catch (err) {
      if (err instanceof AiProviderError) {
        res.status(err.httpStatus).json({ ok: false, code: err.code, error: err.message });
        return;
      }
      res.status(500).json({
        ok: false,
        code: 'UPSTREAM_ERROR',
        error: err instanceof Error ? err.message : 'Batch AI TTS synthesis failed',
      });
    }
  };

  app.post('/api/ai/tts-batch', handleAiTtsBatch);
  app.post('/api/speech/generate-project-dialogs', handleAiTtsBatch);

  // Provider-agnostic AI STT (Transcribe project audio asset or uploaded audio -> Synced Timeline Captions)
  const aiSttSchema = z.object({
    projectId: z.string().optional(),
    assetId: z.string().trim().max(120).optional(),
    filename: z.string().trim().max(160).optional(),
    mimeType: z.string().trim().max(80).optional(),
    audioBase64: z.string().max(26 * 1024 * 1024).optional(),
    startOffsetSec: z.number().min(0).optional(),
    speaker: z.string().trim().max(48).optional(),
    provider: aiProviderConfigSchema.optional(),
  });

  app.post('/api/ai/stt', async (req, res) => {
    const session = resolveSession(req);
    const parsed = aiSttSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        error: 'Provide an audio asset or uploaded audio file to transcribe.',
      });
      return;
    }

    try {
      let audioBuffer: Buffer | null = null;
      let filename = parsed.data.filename || 'audio.mp3';
      let mimeType = parsed.data.mimeType || 'audio/mpeg';
      let fallbackDurationSec = 8;

      if (parsed.data.audioBase64) {
        const cleanB64 = parsed.data.audioBase64.replace(/^data:[^;]+;base64,/, '');
        audioBuffer = Buffer.from(cleanB64, 'base64');
      } else if (parsed.data.assetId) {
        const asset = session.store.project.assets.find((a) => a.id === parsed.data.assetId);
        if (!asset) {
          res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Selected audio asset was not found.' });
          return;
        }
        fallbackDurationSec = asset.durationSec ?? 8;
        filename = path.basename(asset.path) || 'audio.mp3';
        mimeType = filename.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg';

        if (asset.path.startsWith('/api/assets/file/')) {
          const parts = asset.path.replace('/api/assets/file/', '').split('/');
          const safeProj = sanitizeFilename(decodeURIComponent(parts[0] || session.id));
          const safeFile = sanitizeFilename(decodeURIComponent(parts[1] || ''));
          const confined = resolveConfinedPath(projectsRoot, safeProj, 'assets', safeFile);
          audioBuffer = await fs.readFile(confined);
        } else if (asset.path.startsWith('/assets/aistudio/')) {
          const publicAudioRoot = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
          const safeFile = sanitizeFilename(path.basename(asset.path));
          const confined = resolveConfinedPath(publicAudioRoot, safeFile);
          audioBuffer = await fs.readFile(confined);
        } else {
          res.status(400).json({
            ok: false,
            code: 'UNSUPPORTED_ASSET',
            error: 'Upload a local MP3/WAV file or select a project audio file to transcribe.',
          });
          return;
        }
      }

      if (!audioBuffer || audioBuffer.length < 64) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_INPUT',
          error: 'Select a project audio clip or upload an audio file for AI STT.',
        });
        return;
      }

      const result = await transcribeAiAudioBuffer({
        audioBuffer,
        filename,
        mimeType,
        fallbackDurationSec,
        provider: parsed.data.provider ?? {},
      });

      const baseOffset = Number(Math.max(0, parsed.data.startOffsetSec ?? 0).toFixed(2));
      const speakerLabel = parsed.data.speaker?.trim() || 'AI STT';

      let captionTrack = session.store.project.tracks.find((t) => t.id === 'track_captions');
      if (!captionTrack) {
        captionTrack = {
          id: 'track_captions',
          name: 'Voice Dialog Captions',
          kind: 'visual',
          zIndex: 12,
          muted: false,
          solo: false,
          locked: false,
          gainDb: 0,
          clips: [],
        };
        session.store.project.tracks.push(captionTrack);
      }

      let maxEnd = session.store.project.project.durationSec;
      const stamp = Date.now().toString(36).slice(-5);
      result.cues.forEach((cue, i) => {
        const startSec = Number((baseOffset + cue.startSec).toFixed(2));
        const durationSec = Math.max(0.5, Number((cue.endSec - cue.startSec).toFixed(2)));
        maxEnd = Math.max(maxEnd, startSec + durationSec);
        captionTrack!.clips.push({
          id: `stt_${stamp}_${i + 1}`,
          name: `STT · ${cue.text.slice(0, 24)}${cue.text.length > 24 ? '…' : ''}`,
          kind: 'template',
          templateId: 'voice_dialog_subtitle',
          labelColor: 'cyan',
          startSec,
          durationSec,
          props: {
            speaker: speakerLabel,
            text: cue.text,
            accentColor: '#00F2FE',
          },
          transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
        });
      });

      session.store.project.project.durationSec = Number(maxEnd.toFixed(3));
      await session.workspace.syncProjectToDisk(session.store.project);
      registry.broadcastToProject(session, 'mcp_event', {
        tool: 'ai_stt',
        ok: true,
        mutated: true,
        summary: `Transcribed ${result.cues.length} caption cues via AI STT (${result.model})`,
        data: { cueCount: result.cues.length, model: result.model },
        project: session.store.project,
      });

      res.json({
        ok: true,
        cueCount: result.cues.length,
        fullText: result.fullText,
        model: result.model,
        project: session.store.project,
      });
    } catch (err) {
      if (err instanceof AiProviderError) {
        res.status(err.httpStatus).json({ ok: false, code: err.code, error: err.message });
        return;
      }
      res.status(500).json({
        ok: false,
        code: 'UPSTREAM_ERROR',
        error: err instanceof Error ? err.message : 'AI STT transcription failed',
      });
    }
  });

  // Shared declarative .staredit.json state read (per project)
  app.get('/api/state', (req, res) => {
    const session = resolveSession(req);
    res.json({
      projectId: session.id,
      project: session.store.project,
      canUndo: session.store.past.length > 0,
      canRedo: session.store.future.length > 0,
      activeWindows: session.sseClients.size,
    });
  });

  // Shared declarative .staredit.json state update (strict Zod guard + disk sync + multi-window live broadcast!)
  app.put('/api/state', async (req, res) => {
    const session = resolveSession(req);
    const rawProject = req.body?.project;
    const sourceInstanceId =
      typeof req.body?.instanceId === 'string' ? req.body.instanceId : undefined;
    const checked = parseProjectDocument(rawProject);
    if (!checked.ok || !checked.data) {
      res.status(400).json({ ok: false, errors: checked.errors });
      return;
    }
    session.store.past.push(structuredClone(session.store.project));
    if (session.store.past.length > 50) session.store.past.shift();
    session.store.future = [];
    session.store.project = checked.data;
    await session.workspace.syncProjectToDisk(checked.data);

    // Broadcast live state mutation to every other browser window viewing this same project!
    registry.broadcastToProject(session, 'mcp_event', {
      tool: 'window_sync',
      ok: true,
      mutated: true,
      summary: 'Synced from another studio window',
      sourceInstanceId,
      data: { projectId: session.id },
      project: session.store.project,
    });

    res.json({ ok: true, projectId: session.id });
  });

  // Per-project Server-Sent Events stream for real-time MCP, local file, and multi-window sync
  app.get('/api/events', (req, res) => {
    const requestedProject = typeof req.query.project === 'string' ? req.query.project.trim() : '';
    if (requestedProject && !registry.listProjects().some((p) => p.id === requestedProject)) {
      res.status(404).json({ ok: false, error: `Project not found: ${requestedProject}` });
      return;
    }
    const session = resolveSession(req);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    session.sseClients.add(res);
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        ok: true,
        projectId: session.id,
        activeWindows: session.sseClients.size,
        mcpEndpoint: `/mcp?project=${encodeURIComponent(session.id)}`,
      })}\n\n`,
    );

    registry.broadcastToProject(session, 'presence', {
      projectId: session.id,
      activeWindows: session.sseClients.size,
    });

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      session.sseClients.delete(res);
      registry.broadcastToProject(session, 'presence', {
        projectId: session.id,
        activeWindows: session.sseClients.size,
      });
    });
  });

  // Streamable HTTP MCP Endpoint (JSON-RPC 2.0, supports ?project=<id>)
  app.post('/mcp', async (req, res) => {
    const session = resolveSession(req);
    const body = req.body as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };

    if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
      res.status(400).json({
        jsonrpc: '2.0',
        id: body?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
      });
      return;
    }

    const id = body.id ?? null;

    if (body.method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: { name: 'staredit-studio-mcp', version: '2.0.0' },
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
          },
        },
      });
      return;
    }

    if (body.method === 'notifications/initialized') {
      res.status(202).end();
      return;
    }

    if (body.method === 'tools/list') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOL_DEFINITIONS.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        },
      });
      return;
    }

    if (body.method === 'resources/list') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: 'staredit://project/current',
              name: `Current .staredit.json (${session.id})`,
              mimeType: 'application/json',
            },
            {
              uri: 'staredit://skills/staredit-director',
              name: 'StarEdit Director Skill (SKILL.md)',
              mimeType: 'text/markdown',
            },
          ],
        },
      });
      return;
    }

    if (body.method === 'resources/read') {
      const uri = String(body.params?.uri ?? '');
      if (uri === 'staredit://project/current') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(session.store.project, null, 2),
              },
            ],
          },
        });
        return;
      }
      if (uri === 'staredit://skills/staredit-director') {
        try {
          const skillPath = path.resolve(process.cwd(), 'skills', 'staredit-director', 'SKILL.md');
          const text = await fs.readFile(skillPath, 'utf-8');
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              contents: [{ uri, mimeType: 'text/markdown', text }],
            },
          });
          return;
        } catch {
          res.status(404).json({
            jsonrpc: '2.0',
            id,
            error: { code: -32001, message: 'Skill document not found' },
          });
          return;
        }
      }
      res.status(404).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32001, message: `Unknown resource URI: ${uri}` },
      });
      return;
    }

    if (body.method === 'tools/call') {
      const toolName = String(body.params?.name ?? '');
      const toolArgs = body.params?.arguments ?? {};
      const result = dispatchMcpTool(session.store, toolName, toolArgs);

      if (result.mutated) {
        await session.workspace.syncProjectToDisk(session.store.project);
      }

      const isExternalCaller = !String(id ?? '').startsWith('ui-');
      if (isExternalCaller) {
        registry.broadcastToProject(session, 'mcp_event', {
          tool: toolName,
          ok: result.ok,
          mutated: result.mutated,
          summary: result.summary,
          data: result.data,
          uiAction: result.uiAction,
          project: result.mutated ? session.store.project : undefined,
        });
      }

      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          isError: !result.ok,
          structuredContent: {
            ...result,
            project: result.mutated ? session.store.project : undefined,
          },
        },
      });
      return;
    }

    res.status(404).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${body.method}` },
    });
  });

  // ---------------------------------------------------------------------------
  // Portable Single-File HTML + Standalone Rust Binary Packager Endpoints
  // ---------------------------------------------------------------------------
  const singleFileHtmlPath = path.resolve(process.cwd(), 'dist-singlefile', 'index.html');
  const rustPortableCargoPath = path.resolve(process.cwd(), 'rust-portable', 'Cargo.toml');

  app.get('/api/portable/status', async (req, res) => {
    const proto = req.headers['x-forwarded-proto']
      ? String(req.headers['x-forwarded-proto']).split(',')[0]
      : req.protocol;
    const host = req.headers['x-forwarded-host']
      ? String(req.headers['x-forwarded-host']).split(',')[0]
      : req.get('host') ?? `127.0.0.1:${PORT}`;

    let htmlReady = false;
    let htmlBytes = 0;
    let htmlUpdatedAt: string | null = null;
    try {
      const stat = await fs.stat(singleFileHtmlPath);
      htmlReady = stat.isFile() && stat.size > 0;
      htmlBytes = stat.size;
      htmlUpdatedAt = stat.mtime.toISOString();
    } catch {
      htmlReady = false;
    }

    let rustCrateReady = false;
    try {
      await fs.access(rustPortableCargoPath);
      rustCrateReady = true;
    } catch {
      rustCrateReady = false;
    }

    const caps = await probeNativeCapabilities(projectsRoot);
    res.json({
      ok: true,
      runtime: 'node-studio-host',
      singleFileHtmlReady: htmlReady,
      singleFileHtmlBytes: htmlBytes,
      singleFileHtmlUpdatedAt: htmlUpdatedAt,
      rustCrateReady,
      mcpUrl: `${proto}://${host}/mcp`,
      localMcpUrl: 'http://127.0.0.1:3000/mcp',
      ffmpegAvailable: caps.ffmpegAvailable,
      recommendedEncoder: caps.recommendedEncoder,
    });
  });

  app.post('/api/portable/build-html', async (_req, res) => {
    try {
      const viteBin = path.resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
      await execFileAsync(process.execPath, [viteBin, 'build'], {
        cwd: process.cwd(),
        env: { ...process.env, VITE_SINGLEFILE: '1' },
        maxBuffer: 10 * 1024 * 1024,
        timeout: 120_000,
      });
      const stat = await fs.stat(singleFileHtmlPath);
      res.json({
        ok: true,
        singleFileHtmlReady: true,
        singleFileHtmlBytes: stat.size,
        singleFileHtmlUpdatedAt: stat.mtime.toISOString(),
        downloadUrl: '/api/portable/download-html',
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to build single-file HTML bundle',
      });
    }
  });

  app.get('/api/portable/download-html', async (_req, res) => {
    try {
      await fs.access(singleFileHtmlPath);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="StarEdit-Studio-Portable.html"',
      );
      res.sendFile(singleFileHtmlPath);
    } catch {
      res.status(404).json({
        ok: false,
        error: 'Single-file HTML bundle has not been compiled yet. Click "Compile Bundle" first.',
      });
    }
  });

  const loadDemoProjectJson = async (): Promise<string> => {
    const demoJsonPath = path.resolve(process.cwd(), 'dist-portable', 'staredit-intro.json');
    try {
      return await fs.readFile(demoJsonPath, 'utf-8');
    } catch {
      return JSON.stringify(createStarEditIntroProject(), null, 2);
    }
  };

  app.get('/api/portable/download-linux', async (_req, res) => {
    try {
      const [html, demoProjectJson] = await Promise.all([
        fs.readFile(singleFileHtmlPath, 'utf-8'),
        loadDemoProjectJson(),
      ]);
      const script = generateLinuxSingleFileLauncher(html, demoProjectJson);
      res.setHeader('Content-Type', 'application/x-sh; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="staredit-linux.sh"');
      res.send(script);
    } catch {
      res.status(404).json({
        ok: false,
        error: 'Single-file HTML bundle not compiled yet. Click "Compile Bundle" first.',
      });
    }
  });

  app.get('/api/portable/download-windows', async (_req, res) => {
    try {
      const [html, demoProjectJson] = await Promise.all([
        fs.readFile(singleFileHtmlPath, 'utf-8'),
        loadDemoProjectJson(),
      ]);
      const cmd = generateWindowsSingleFileLauncher(html, demoProjectJson);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="StarEdit-Windows.cmd"');
      res.send(cmd);
    } catch {
      res.status(404).json({
        ok: false,
        error: 'Single-file HTML bundle not compiled yet. Click "Compile Bundle" first.',
      });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`StarEdit Studio v2.0 running on http://0.0.0.0:${PORT} (Multi-Project + MCP: POST /mcp)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start StarEdit Studio v2.0 server:', err);
  process.exit(1);
});
