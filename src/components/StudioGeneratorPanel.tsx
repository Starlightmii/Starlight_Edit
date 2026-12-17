import React, { useState } from 'react';
import {
  Check,
  Film,
  Image as ImageIcon,
  Music,
  Play,
  Plus,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { Asset } from '../schema/projectSchema';
import type { SfxPreset } from '../engine/EngineAdapter';
import type { MusicThemePreset } from '../engine/audioEngine';
import {
  generateStudioImagePlate,
  generateStudioMusicAsset,
  generateStudioSfxAsset,
  generateStudioVideoClip,
  IMAGE_STYLE_OPTIONS,
  type ImageStylePreset,
  MUSIC_THEME_OPTIONS,
  VIDEO_MOTION_OPTIONS,
  type VideoMotionPreset,
} from '../engine/studioMediaGenerator';
import { useEditorStore } from '../store/editorStore';

type GeneratorTab = 'image' | 'video' | 'music';

const SFX_QUICK_BUTTONS: Array<{ id: SfxPreset; label: string }> = [
  { id: 'sub_drop', label: 'Sub-Drop' },
  { id: 'whoosh', label: 'Prism Whoosh' },
  { id: 'ui_tick', label: 'Crystal Tick' },
  { id: 'glitch_riser', label: 'Tension Riser' },
];

export const StudioGeneratorPanel: React.FC = () => {
  const addUploadedAssetClip = useEditorStore((s) => s.addUploadedAssetClip);
  const previewSfx = useEditorStore((s) => s.previewSfx);

  const [tab, setTab] = useState<GeneratorTab>('image');

  // Image generator state
  const [imgPrompt, setImgPrompt] = useState('Bioluminescent optical prism in obsidian studio');
  const [imgStyle, setImgStyle] = useState<ImageStylePreset>('optical_prism');
  const [generatedImg, setGeneratedImg] = useState<{ asset: Asset; dataUrl: string } | null>(null);

  // Video generator state
  const [vidPrompt, setVidPrompt] = useState('Refractive cyan light ribbons');
  const [vidPreset, setVidPreset] = useState<VideoMotionPreset>('caustic_waves');
  const [vidDuration, setVidDuration] = useState<number>(3);
  const [vidBusy, setVidBusy] = useState(false);
  const [generatedVid, setGeneratedVid] = useState<{
    asset: Asset;
    previewUrl: string;
    isVideo: boolean;
  } | null>(null);

  // Music & SFX generator state
  const [musicTheme, setMusicTheme] = useState<MusicThemePreset>('optical_synthwave');
  const [musicBpm, setMusicBpm] = useState<number>(120);
  const [musicDuration, setMusicDuration] = useState<number>(8);
  const [generatedMusic, setGeneratedMusic] = useState<{ asset: Asset; dataUrl: string } | null>(
    null,
  );

  const [addedNotice, setAddedNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setAddedNotice(msg);
    setTimeout(() => setAddedNotice(null), 2200);
  };

  const handleGenerateImage = () => {
    const res = generateStudioImagePlate(imgPrompt, imgStyle);
    setGeneratedImg(res);
  };

  const handleGenerateVideo = async () => {
    if (vidBusy) return;
    setVidBusy(true);
    try {
      const res = await generateStudioVideoClip(vidPrompt, vidPreset, vidDuration);
      setGeneratedVid(res);
    } finally {
      setVidBusy(false);
    }
  };

  const handleGenerateMusic = () => {
    const res = generateStudioMusicAsset(musicTheme, musicDuration, musicBpm);
    setGeneratedMusic(res);
  };

  const handleAddSfxWav = (preset: SfxPreset) => {
    previewSfx(preset);
    const res = generateStudioSfxAsset(preset, preset === 'ui_tick' ? 0.45 : 1.0);
    addUploadedAssetClip(res.asset);
    showNotice(`Added ${res.asset.name}`);
  };

  return (
    <div className="p-2.5 space-y-2.5 flex-1 min-h-0 overflow-y-auto" data-testid="studio-generator-panel">
      {/* Sub-mode tabs: Image / Video / Music & SFX */}
      <div className="grid grid-cols-3 gap-1 glass-well p-0.5 rounded-md">
        {(
          [
            { id: 'image', label: 'Image', icon: ImageIcon },
            { id: 'video', label: 'Video', icon: Film },
            { id: 'music', label: 'Music', icon: Music },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`gen-tab-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`py-1.5 rounded text-[11px] font-medium flex items-center justify-center gap-1 border transition-all ${
                active ? 'studio-accent-active' : 'border-transparent studio-ghost'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {addedNotice && (
        <div className="px-2 py-1.5 rounded-md studio-accent-active border text-[11px] flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{addedNotice}</span>
        </div>
      )}

      {/* 1. Local 1280x720 Cinema Image Plate Generator */}
      {tab === 'image' && (
        <div className="space-y-2.5">
          <div className="space-y-1">
            <label htmlFor="gen-img-prompt" className="text-[11px] studio-text-muted block">
              Visual Scene Prompt
            </label>
            <textarea
              id="gen-img-prompt"
              rows={2}
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              placeholder="Describe colors, mood, or geometry..."
              className="w-full glass-well rounded-md p-2 text-[11px] studio-text focus:outline-none resize-none"
            />
          </div>

          <div className="space-y-1">
            <span className="text-[11px] studio-text-muted block">Cinema Look Style</span>
            <div className="grid grid-cols-1 gap-1">
              {IMAGE_STYLE_OPTIONS.map((opt) => {
                const active = imgStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setImgStyle(opt.id)}
                    className={`px-2 py-1.5 rounded-md border text-left flex items-center justify-between gap-2 transition-all ${
                      active ? 'studio-accent-active' : 'studio-btn'
                    }`}
                  >
                    <span className="text-[11px] font-medium studio-text truncate">{opt.name}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {opt.palette.slice(1).map((hex, i) => (
                        <span
                          key={i}
                          className="w-2.5 h-2.5 rounded-full border border-white/25"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            data-testid="gen-image-btn"
            onClick={handleGenerateImage}
            className="w-full py-1.5 rounded-md btn-luminous text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generate 16:9 Image Plate</span>
          </button>

          {generatedImg && (
            <div className="glass-well rounded-lg overflow-hidden p-1.5 space-y-2" data-testid="gen-image-result">
              <img
                src={generatedImg.dataUrl}
                alt={generatedImg.asset.name}
                className="w-full aspect-video object-cover rounded"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] studio-text-secondary truncate">
                  {generatedImg.asset.name}
                </span>
                <button
                  type="button"
                  data-testid="gen-image-add-btn"
                  onClick={() => {
                    addUploadedAssetClip(generatedImg.asset);
                    showNotice(`Added ${generatedImg.asset.name}`);
                  }}
                  className="px-2 py-1 rounded btn-luminous text-[10.5px] font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Local Animated Video Loop Generator (WebM) */}
      {tab === 'video' && (
        <div className="space-y-2.5">
          <div className="space-y-1">
            <label htmlFor="gen-vid-prompt" className="text-[11px] studio-text-muted block">
              Motion Seed Label
            </label>
            <input
              id="gen-vid-prompt"
              type="text"
              value={vidPrompt}
              onChange={(e) => setVidPrompt(e.target.value)}
              className="w-full h-7 glass-well rounded-md px-2 text-[11px] studio-text focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <span className="text-[11px] studio-text-muted block">Procedural Video Motion</span>
            <div className="space-y-1">
              {VIDEO_MOTION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setVidPreset(opt.id)}
                  className={`w-full px-2 py-1.5 rounded-md border text-left transition-all ${
                    vidPreset === opt.id ? 'studio-accent-active' : 'studio-btn'
                  }`}
                >
                  <div className="text-[11px] font-medium studio-text">{opt.name}</div>
                  <div className="text-[10px] studio-text-muted">{opt.detail}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="studio-text-muted">Clip Duration</span>
              <span className="font-mono studio-accent-text">{vidDuration}s</span>
            </div>
            <div className="grid grid-cols-3 gap-1 glass-well p-0.5 rounded-md">
              {[2, 3, 4].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setVidDuration(sec)}
                  className={`py-1 rounded text-[11px] font-mono border ${
                    vidDuration === sec ? 'studio-accent-active' : 'border-transparent studio-ghost'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={vidBusy}
            data-testid="gen-video-btn"
            onClick={() => void handleGenerateVideo()}
            className="w-full py-1.5 rounded-md btn-luminous disabled:opacity-50 text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Film className="w-3.5 h-3.5" />
            <span>{vidBusy ? 'Rendering WebM Clip...' : 'Render Video Loop'}</span>
          </button>

          {generatedVid && (
            <div className="glass-well rounded-lg overflow-hidden p-1.5 space-y-2" data-testid="gen-video-result">
              {generatedVid.isVideo ? (
                <video
                  src={generatedVid.previewUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full aspect-video object-cover rounded"
                />
              ) : (
                <img
                  src={generatedVid.previewUrl}
                  alt={generatedVid.asset.name}
                  className="w-full aspect-video object-cover rounded"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] studio-text-secondary truncate">
                  {generatedVid.asset.name}
                </span>
                <button
                  type="button"
                  data-testid="gen-video-add-btn"
                  onClick={() => {
                    addUploadedAssetClip(generatedVid.asset);
                    showNotice(`Added ${generatedVid.asset.name}`);
                  }}
                  className="px-2 py-1 rounded btn-luminous text-[10.5px] font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Local WAV Music Soundtrack & SFX Synthesizer */}
      {tab === 'music' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <span className="text-[11px] studio-text-muted block">Soundtrack Theme (.WAV)</span>
            <div className="space-y-1">
              {MUSIC_THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMusicTheme(opt.id);
                    setMusicBpm(opt.defaultBpm);
                  }}
                  className={`w-full px-2 py-1.5 rounded-md border text-left transition-all ${
                    musicTheme === opt.id ? 'studio-accent-active' : 'studio-btn'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium studio-text">{opt.name}</span>
                    <span className="text-[10px] font-mono studio-accent-text">
                      {opt.defaultBpm} BPM
                    </span>
                  </div>
                  <div className="text-[10px] studio-text-muted">{opt.detail}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="studio-text-muted">Tempo</span>
                <span className="font-mono studio-accent-text">{musicBpm}</span>
              </div>
              <input
                aria-label="Music BPM"
                type="range"
                min={80}
                max={150}
                step={2}
                value={musicBpm}
                onChange={(e) => setMusicBpm(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="space-y-1">
              <span className="text-[10.5px] studio-text-muted block">Length</span>
              <div className="grid grid-cols-3 gap-0.5 glass-well p-0.5 rounded-md">
                {[4, 8, 12].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setMusicDuration(sec)}
                    className={`py-0.5 rounded text-[10px] font-mono border ${
                      musicDuration === sec
                        ? 'studio-accent-active'
                        : 'border-transparent studio-ghost'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="gen-music-btn"
            onClick={handleGenerateMusic}
            className="w-full py-1.5 rounded-md btn-luminous text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Music className="w-3.5 h-3.5" />
            <span>Synthesize WAV Soundtrack</span>
          </button>

          {generatedMusic && (
            <div className="glass-well rounded-lg p-2 space-y-2" data-testid="gen-music-result">
              <div className="text-[11px] font-medium studio-text truncate">
                {generatedMusic.asset.name}
              </div>
              <audio
                controls
                src={generatedMusic.dataUrl}
                className="w-full h-8"
              />
              <button
                type="button"
                data-testid="gen-music-add-btn"
                onClick={() => {
                  addUploadedAssetClip(generatedMusic.asset);
                  showNotice(`Added ${generatedMusic.asset.name}`);
                }}
                className="w-full py-1 rounded btn-luminous text-[11px] font-semibold flex items-center justify-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Add Soundtrack to Timeline</span>
              </button>
            </div>
          )}

          {/* Quick WAV SFX Generator */}
          <div className="pt-2.5 border-t studio-border space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium studio-text-secondary flex items-center gap-1">
                <Volume2 className="w-3 h-3 studio-accent-text" />
                <span>Quick WAV Sound Effects</span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SFX_QUICK_BUTTONS.map((sfx) => (
                <button
                  key={sfx.id}
                  type="button"
                  onClick={() => handleAddSfxWav(sfx.id)}
                  className="px-2 py-1.5 rounded-md studio-btn text-[10.5px] font-medium flex items-center justify-between gap-1"
                >
                  <span className="truncate">{sfx.label}</span>
                  <Play className="w-2.5 h-2.5 studio-accent-text shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
