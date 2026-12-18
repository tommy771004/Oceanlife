import type { OceanRenderBackend } from './render-types';
import { WebGPUOceanRenderer } from './webgpu-renderer';
import { WebGL2OceanRenderer } from './webgl2-renderer';

/**
 * Attempts pure native WebGPU first (WGSL pipelines).
 * Falls back cleanly to raw WebGL2 (zero Three.js) only when the browser/hardware
 * does not expose a working GPUAdapter (e.g. older iOS Safari or headless SwiftShader).
 */
export async function createOceanRenderer(
  canvas: HTMLCanvasElement,
): Promise<OceanRenderBackend | null> {
  const gpuRenderer = await WebGPUOceanRenderer.tryCreate(canvas);
  if (gpuRenderer) {
    return gpuRenderer;
  }
  return WebGL2OceanRenderer.tryCreate(canvas);
}
