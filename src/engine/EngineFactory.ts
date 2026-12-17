import type { EngineAdapter, GpuBackendPreference } from './EngineAdapter';
import { TauriRustAdapter } from './TauriRustAdapter';
import { WebEngineAdapter } from './WebEngineAdapter';

export function isTauriDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Factory isolating engine instantiation behind EngineAdapter.
 * Supports live switching between Auto, WebGPU (WGSL), WebGL2 (GLSL), and Native Tauri Rust wgpu.
 */
export function createEngineAdapter(preference: GpuBackendPreference = 'auto'): EngineAdapter {
  if (preference === 'tauri-rust') {
    return new TauriRustAdapter();
  }
  if (preference === 'webgl2') {
    return new WebEngineAdapter({ preferWebGpu: false });
  }
  if (preference === 'webgpu') {
    return new WebEngineAdapter({ preferWebGpu: true });
  }
  // 'auto': prefer native Tauri Rust wgpu when running inside desktop bundle, else WebGPU -> WebGL2 -> Canvas2D
  if (isTauriDesktopRuntime()) {
    return new TauriRustAdapter();
  }
  return new WebEngineAdapter({ preferWebGpu: true });
}
