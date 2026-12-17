import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import { parseProjectDocument } from '../schema/projectSchema';
import {
  applyAiDirectorPlan,
  applyAutoSidechainMaster,
  applyBeatAnalysisToProject,
  applyBeatSyncedTransitions,
  applyCaptionStylePreset,
  applyCinemaGradePreset,
  applySmartAutoReframe,
  applyViralShortsPreset,
  buildUnGradedReferenceProject,
  detectAudioBeatsFromSamples,
  extractTranscriptLines,
  generateTypeScriptCompositionCode,
  removeTranscriptLineAndRipple,
  tightenDialoguePacingSkill,
  updateTranscriptLineText,
} from './aiEditingSkills';

describe('TypeScript AI Editing Skills Engine', () => {
  it('detectAudioBeatsFromSamples accurately detects synthetic 120 BPM kick track and peak drop', () => {
    const sampleRate = 22050;
    const durationSec = 10;
    const samples = new Float32Array(sampleRate * durationSec);
    const beatPeriod = 0.5; // 120 BPM

    for (let t = 0; t < durationSec; t += beatPeriod) {
      const startIdx = Math.floor(t * sampleRate);
      // Make second half louder to simulate a real musical drop at t=5.0s
      const amp = t >= 5.0 ? 0.95 : 0.35;
      for (let i = 0; i < Math.floor(sampleRate * 0.08); i++) {
        if (startIdx + i < samples.length) {
          const env = Math.exp(-i / (sampleRate * 0.02));
          samples[startIdx + i] += amp * env * Math.sin((2 * Math.PI * 65 * i) / sampleRate);
        }
      }
    }

    const analysis = detectAudioBeatsFromSamples(samples, sampleRate);
    assert.ok(analysis.bpm >= 118 && analysis.bpm <= 122, `Expected ~120 BPM, got ${analysis.bpm}`);
    assert.ok(analysis.beatMarkersSec.length >= 16, 'Expected at least 16 beat markers');
    assert.ok(
      analysis.dropSec >= 4.2 && analysis.dropSec <= 7.0,
      `Expected drop around 5.0s, got ${analysis.dropSec}s`,
    );

    const project = createStarEditIntroProject();
    const applied = applyBeatAnalysisToProject(project, analysis, true);
    assert.equal(applied.project.project.bpm, analysis.bpm);
    assert.ok(applied.project.project.markers?.some((m) => m.id === 'm_ai_audio_drop'));
    assert.equal(parseProjectDocument(applied.project).ok, true);
  });

  it('applySmartAutoReframe adapts canvas dimensions, visual plates, and 3D cameras cleanly', () => {
    const project = createStarEditIntroProject();
    const vertical = applySmartAutoReframe(project, '9:16');
    assert.equal(vertical.project.project.width, 1080);
    assert.equal(vertical.project.project.height, 1920);
    assert.equal(parseProjectDocument(vertical.project).ok, true);

    const plateTrack = vertical.project.tracks.find((t) => t.clips.some((c) => c.kind === 'video'));
    assert.ok(plateTrack && plateTrack.clips.length > 0);
    assert.ok((plateTrack.clips[0].transform?.scale ?? 0) >= 1.48);

    const scene3dTrack = vertical.project.tracks.find((t) => t.id === 'track_3d');
    assert.ok(scene3dTrack && scene3dTrack.clips[0].camera);
    assert.equal(scene3dTrack.clips[0].camera?.fovDeg, 58);
  });

  it('extracts, edits, and ripple-deletes synced transcript lines across A2 and V5', () => {
    const project = createStarEditIntroProject();
    const lines = extractTranscriptLines(project);
    assert.equal(lines.length, 7, 'Demo project must expose all 7 studio MP3 voiceover lines');
    assert.equal(lines[0].clipId, 'vo_1_intro');
    assert.equal(lines[0].captionClipId, 'sub_vo_1_intro');

    const edited = updateTranscriptLineText(
      project,
      'vo_1_intro',
      'Welcome to StarEdit Studio — powered by TypeScript AI skills.',
    );
    assert.equal(edited.updated, true);
    const updatedCap = edited.project.tracks
      .find((t) => t.id === 'track_captions')
      ?.clips.find((c) => c.id === 'sub_vo_1_intro');
    assert.equal(
      updatedCap?.props?.text,
      'Welcome to StarEdit Studio — powered by TypeScript AI skills.',
    );
    assert.ok(Array.isArray(updatedCap?.props?.wordTimings));
    assert.equal((updatedCap?.props?.wordTimings as number[]).length, 10);

    const removed = removeTranscriptLineAndRipple(edited.project, 'vo_2_workspace', true);
    assert.equal(removed.removed, true);
    const afterLines = extractTranscriptLines(removed.project);
    assert.equal(afterLines.length, 6);
    assert.ok(afterLines[1].startSec < lines[2].startSec, 'Downstream VO clips should ripple earlier');
    assert.equal(parseProjectDocument(removed.project).ok, true);
  });

  it('applies cinema color grades, audio mastering profiles, and beat-synced transitions cleanly', () => {
    const project = createStarEditIntroProject();
    const graded = applyCinemaGradePreset(project, 'teal_amber');
    assert.equal(graded.project.masterGrade.contrast, 1.16);

    const mastered = applyAutoSidechainMaster(graded.project, 'podcast_voice');
    assert.equal(mastered.project.audioMaster.targetLufs, -16);
    assert.equal(mastered.project.audioMaster.sidechainDuckBgmFromDialogue.duckDb, -13);

    const synced = applyBeatSyncedTransitions(mastered.project);
    const bgClip = synced.project.tracks.find((t) => t.id === 'track_bg')?.clips[0];
    assert.ok(bgClip?.transitionOut);
    assert.equal(bgClip?.transitionOut?.durationSec, 0.73);
    assert.equal(parseProjectDocument(synced.project).ok, true);
  });

  it('generates valid programmatic TypeScript/Remotion composition code and executes AI Director plans', () => {
    const project = createStarEditIntroProject();
    const tsCode = generateTypeScriptCompositionCode(project);
    assert.ok(tsCode.includes('export const COMPOSITION_CONFIG'));
    assert.ok(tsCode.includes('export const VOICEOVER_CUES'));
    assert.ok(tsCode.includes('export const SHADER_SCENES'));
    assert.ok(tsCode.includes('useCurrentFrame'));
    assert.ok(tsCode.includes('Welcome to StarEdit Studio'));

    const directed = applyAiDirectorPlan(project, {
      summary: 'Reframed for Shorts with Noir grade and new intro headline.',
      reframeAspect: '9:16',
      gradePreset: 'obsidian_noir',
      audioProfile: 'social_punch',
      syncTransitionsToBeat: true,
      healGaps: true,
      headlineUpdate: {
        line1: 'AI Studio Cut.',
        line2: 'Ready for Shorts.',
      },
      addMarkers: [{ timeSec: 12.5, label: 'AI Highlight Peak', color: '#F59E0B' }],
    });
    assert.equal(directed.project.project.width, 1080);
    assert.equal(directed.project.masterGrade.saturation, 0.22);
    assert.equal(directed.project.audioMaster.targetLufs, -11);
    assert.ok(directed.appliedSteps.length >= 6);
    assert.equal(parseProjectDocument(directed.project).ok, true);
  });

  it('applies broadcast caption styles and builds clean un-graded A/B compare reference', () => {
    const project = createStarEditIntroProject();
    const styled = applyCaptionStylePreset(project, 'kinetic_bold');
    assert.equal(styled.count, 7);
    const capTrack = styled.project.tracks.find((t) => t.id === 'track_captions');
    assert.equal(capTrack?.clips[0].props?.captionStyle, 'kinetic_bold');

    const graded = applyCinemaGradePreset(styled.project, 'obsidian_noir').project;
    const rawRef = buildUnGradedReferenceProject(graded);
    assert.equal(rawRef.masterGrade.contrast, 1);
    assert.equal(rawRef.masterGrade.saturation, 1);
    assert.equal(rawRef.masterGrade.vignette, 0);
    assert.equal(rawRef.masterGrade.lutAssetId, null);
    assert.equal(parseProjectDocument(rawRef).ok, true);
  });

  it('tightens dialogue pauses cleanly and builds 1-click 9:16 Viral Shorts highlight cut', () => {
    const project = createStarEditIntroProject();
    const tightened = tightenDialoguePacingSkill(project, 0.2);
    assert.ok(tightened.tightenedCount > 0, 'Demo project has chapter breaths to tighten');
    assert.ok(tightened.savedSec > 0);
    assert.equal(parseProjectDocument(tightened.project).ok, true);

    const shorts = applyViralShortsPreset(project);
    assert.equal(shorts.project.project.width, 1080);
    assert.equal(shorts.project.project.height, 1920);
    assert.equal(shorts.project.audioMaster.targetLufs, -11);
    assert.ok(shorts.workArea.outSec > shorts.workArea.inSec);
    assert.equal(shorts.workArea.inSec, 50);
    assert.equal(parseProjectDocument(shorts.project).ok, true);
  });
});
