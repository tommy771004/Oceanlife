import type { Mat4 } from '../math';
import type { QualityLevel } from '../survival';

export interface MeshGeometry {
  /** Interleaved float32: pos(3), normal(3), color(3), matProps(3) = 12 floats/vertex */
  vertices: Float32Array;
  indices: Uint32Array;
  boundingRadius: number;
}

export interface RenderObject {
  meshId: string;
  modelMatrix: Mat4;
  tint: [number, number, number, number]; // rgb multiplier + hitFlash (w in 0..1)
  emissiveBoost: number;
  isViewModel?: boolean;
}

export interface ParticleInstance {
  x: number;
  y: number;
  z: number;
  size: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
}

export interface FrameUniforms {
  viewProjection: Mat4;
  viewMatrix: Mat4;
  projectionMatrix: Mat4;
  cameraPos: [number, number, number];
  cameraRight: [number, number, number];
  cameraUp: [number, number, number];
  raftPos: [number, number, number];
  time: number;
  stormIntensity: number;
  lightningFlash: number;
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  skyZenith: [number, number, number];
  skyHorizon: [number, number, number];
  fogColor: [number, number, number];
  ambientColor: [number, number, number];
  campfirePos: [number, number, number];
  campfireIntensity: number;
  fogIntensity: number;
  searchlightPos: [number, number, number];
  searchlightDir: [number, number, number];
  searchlightIntensity: number;
  altitude: number;
  cloudDensity: number;
  acidIntensity: number;
  arTransparentSky: boolean;
  /** 0 = Standard AgX PBR, 1 = Clay Geometry Audit, 2 = Clay + Crease/Edge Wireframe Audit */
  auditMode?: 0 | 1 | 2;
}

export type RendererBackendKind = 'webgpu' | 'webgl2';

export interface OceanRenderBackend {
  readonly kind: RendererBackendKind;
  readonly isSoftwareFallback: boolean;
  setQuality(quality: QualityLevel): void;
  resize(width: number, height: number, dpr: number): void;
  uploadMesh(meshId: string, geom: MeshGeometry): void;
  renderFrame(
    uniforms: FrameUniforms,
    worldObjects: readonly RenderObject[],
    viewModelObjects: readonly RenderObject[],
    particles: Float32Array,
    particleCount: number,
  ): void;
  dispose(): void;
}
