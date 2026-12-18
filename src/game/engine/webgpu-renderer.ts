import { buildOceanGridMesh } from './geometry';
import { getPbrTextureAtlas } from './pbr-textures';
import type {
  FrameUniforms,
  MeshGeometry,
  OceanRenderBackend,
  RenderObject,
} from './render-types';
import type { QualityLevel } from '../survival';

// Minimal structural WebGPU types so TypeScript compiles cleanly with zero external @webgpu/types dependency
interface GPUDeviceLike {
  createShaderModule(desc: { code: string }): unknown;
  createBindGroupLayout(desc: unknown): unknown;
  createPipelineLayout(desc: unknown): unknown;
  createRenderPipeline(desc: unknown): unknown;
  createBuffer(desc: { size: number; usage: number }): GPUBufferLike;
  createTexture(desc: unknown): GPUTextureLike;
  createSampler(desc?: unknown): unknown;
  createBindGroup(desc: unknown): unknown;
  createCommandEncoder(): GPUCommandEncoderLike;
  queue: {
    writeBuffer(buffer: GPUBufferLike, bufferOffset: number, data: ArrayBufferView, dataOffset?: number, size?: number): void;
    writeTexture(
      destination: { texture: GPUTextureLike },
      data: ArrayBufferView,
      dataLayout: { bytesPerRow: number; rowsPerImage?: number },
      size: { width: number; height: number },
    ): void;
    submit(commandBuffers: unknown[]): void;
  };
  destroy?(): void;
}
interface GPUBufferLike {
  destroy(): void;
}
interface GPUTextureLike {
  createView(): unknown;
  destroy(): void;
}
interface GPUCanvasContextLike {
  configure(config: unknown): void;
  getCurrentTexture(): GPUTextureLike;
}
interface GPUCommandEncoderLike {
  beginRenderPass(desc: unknown): GPURenderPassEncoderLike;
  finish(): unknown;
}
interface GPURenderPassEncoderLike {
  setPipeline(pipeline: unknown): void;
  setBindGroup(index: number, bindGroup: unknown, dynamicOffsets?: number[]): void;
  setVertexBuffer(slot: number, buffer: GPUBufferLike): void;
  setIndexBuffer(buffer: GPUBufferLike, format: string): void;
  draw(vertexCount: number, instanceCount?: number): void;
  drawIndexed(indexCount: number, instanceCount?: number): void;
  end(): void;
}

const GPU_USAGE_VERTEX = 0x0020;
const GPU_USAGE_INDEX = 0x0010;
const GPU_USAGE_UNIFORM = 0x0040;
const GPU_USAGE_COPY_DST = 0x0008;
const GPU_TEXTURE_COPY_DST = 0x02;
const GPU_TEXTURE_BINDING = 0x04;
const GPU_TEXTURE_RENDER_ATTACHMENT = 0x10;
const GPU_STAGE_VERTEX = 0x1;
const GPU_STAGE_FRAGMENT = 0x2;

const MAX_DRAW_OBJECTS = 256;
const MAX_PARTICLES = 900;
const OBJECT_UNIFORM_STRIDE = 256; // WebGPU minUniformBufferOffsetAlignment = 256 bytes

const SHARED_UNIFORM_WGSL = /* wgsl */ `
struct FrameUniforms {
  viewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  proj: mat4x4<f32>,
  cameraPos: vec4<f32>,      // xyz, w = time
  cameraRight: vec4<f32>,    // xyz, w = stormIntensity
  cameraUp: vec4<f32>,       // xyz, w = lightningFlash
  raftPos: vec4<f32>,        // xyz, w = campfireIntensity
  sunDir: vec4<f32>,         // xyz, w = arTransparentSky
  sunColor: vec4<f32>,
  skyZenith: vec4<f32>,
  skyHorizon: vec4<f32>,
  fogColor: vec4<f32>,       // rgb, w = fogIntensity (dense fog disaster)
  ambientColor: vec4<f32>,   // rgb, w = altitude (0..165m)
  campfirePos: vec4<f32>,    // xyz, w = acidIntensity (0..1)
  searchlightPos: vec4<f32>, // xyz, w = searchlightIntensity
  searchlightDir: vec4<f32>, // xyz, w = cloudDensity (0..1)
};

fn agxContrast(x: vec3<f32>) -> vec3<f32> {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - vec3<f32>(0.00232);
}

fn agxToneMap(val: vec3<f32>) -> vec3<f32> {
  let agxMat = mat3x3<f32>(
    vec3<f32>(0.842479062253094, 0.0423282422610123, 0.0423756549057051),
    vec3<f32>(0.0784335999999992, 0.878468636469772, 0.0784336),
    vec3<f32>(0.0792237451477643, 0.0791661274605434, 0.879142973793104)
  );
  let agxInv = mat3x3<f32>(
    vec3<f32>(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
    vec3<f32>(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
    vec3<f32>(-0.0990297440797205, -0.0989611768448433, 1.15107367264116)
  );
  var c = agxMat * max(val, vec3<f32>(0.0));
  c = clamp(log2(max(c, vec3<f32>(1e-6))), vec3<f32>(-12.47393), vec3<f32>(4.026069));
  c = (c + vec3<f32>(12.47393)) / 16.5;
  c = clamp(agxInv * agxContrast(c), vec3<f32>(0.0), vec3<f32>(1.0));
  let luma = vec3<f32>(dot(c, vec3<f32>(0.2126, 0.7152, 0.0722)));
  c = pow(c, vec3<f32>(1.06));
  return clamp(mix(luma, c, 1.10), vec3<f32>(0.0), vec3<f32>(1.0));
}
`;

const SKY_WGSL = /* wgsl */ `
${SHARED_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;

struct SkyOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) ndc: vec2<f32>,
};

@vertex
fn vs_sky(@builtin(vertex_index) vid: u32) -> SkyOut {
  var pts = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var out: SkyOut;
  let p = pts[vid];
  out.pos = vec4<f32>(p, 0.9999, 1.0);
  out.ndc = p;
  return out;
}

fn hash21(p: vec2<f32>) -> f32 {
  var q = fract(p * vec2<f32>(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

fn noise2d(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbmCloud(pIn: vec2<f32>) -> f32 {
  var p = pIn;
  var v = 0.0;
  var a = 0.52;
  for (var i = 0u; i < 5u; i = i + 1u) {
    v += a * noise2d(p);
    let nx = 0.80 * p.x - 0.60 * p.y;
    let ny = 0.60 * p.x + 0.80 * p.y;
    p = vec2<f32>(nx, ny) * 2.04 + vec2<f32>(4.7, 2.3);
    a *= 0.5;
  }
  return v;
}

@fragment
fn fs_sky(in: SkyOut) -> @location(0) vec4<f32> {
  if (frame.sunDir.w > 0.5) {
    return vec4<f32>(0.0, 0.0, 0.0, 0.0);
  }
  let invProjX = 1.0 / max(abs(frame.proj[0][0]), 0.001);
  let invProjY = 1.0 / max(abs(frame.proj[1][1]), 0.001);
  let viewDir = normalize(vec3<f32>(in.ndc.x * invProjX, in.ndc.y * invProjY, -1.0));
  let worldDir = normalize(
    frame.cameraRight.xyz * viewDir.x +
    frame.cameraUp.xyz * viewDir.y +
    (-vec3<f32>(frame.view[0][2], frame.view[1][2], frame.view[2][2])) * (-viewDir.z)
  );

  let elev = clamp(worldDir.y, 0.0, 1.0);
  let horizonCurve = pow(1.0 - elev, 2.35);
  var col = mix(frame.skyZenith.rgb, frame.skyHorizon.rgb, horizonCurve);

  // Golden crepuscular sun-break glow piercing maritime clouds
  let sunDir = normalize(frame.sunDir.xyz);
  let sunDot = max(dot(worldDir, sunDir), 0.0);
  let storm = frame.cameraRight.w;
  let warmBreak = pow(sunDot, 5.0) * 0.42 + pow(sunDot, 22.0) * 0.68;
  let disc = smoothstep(0.9968, 0.9993, sunDot) * (1.0 - storm * 0.82);
  col += frame.sunColor.rgb * (warmBreak * mix(0.85, 0.42, storm) + disc * 2.4);

  // Dramatic 5-octave domain-warped storm cloud canopy with sunlit silver-gold rims
  if (worldDir.y > 0.008) {
    let wind = vec2<f32>(frame.cameraPos.w * 0.016, frame.cameraPos.w * 0.008);
    let uv = worldDir.xz / (worldDir.y + 0.19) * 1.18 + wind;
    let warp = fbmCloud(uv * 1.25 + vec2<f32>(2.1, -1.7));
    let density = fbmCloud(uv * 2.1 + vec2<f32>(warp * 1.35, -warp * 0.95));
    let detail = fbmCloud(uv * 4.4 - wind * 1.6);
    let cloud = density * 0.74 + detail * 0.26;
    let cover = mix(0.38, 0.22, storm);
    let cMask = smoothstep(cover, cover + 0.36, cloud) * smoothstep(0.008, 0.16, worldDir.y);

    let edgeLight = clamp((1.0 - smoothstep(0.40, 0.80, cloud)) * 0.62 + pow(sunDot, 2.8) * 0.85, 0.0, 1.0);
    let bellyCol = mix(frame.skyZenith.rgb * 0.58, vec3<f32>(0.028, 0.042, 0.056), 0.62 + storm * 0.30);
    let rimCol = mix(frame.skyHorizon.rgb * 1.18, frame.sunColor.rgb * 0.52 + vec3<f32>(0.14, 0.11, 0.07), 0.60);
    var cloudCol = mix(bellyCol, rimCol, edgeLight * mix(0.90, 0.52, storm));
    cloudCol += frame.cameraUp.w * vec3<f32>(0.75, 0.85, 1.0) * (0.45 + detail * 0.55);
    col = mix(col, cloudCol, cMask * mix(0.88, 0.96, storm));
  }

  // Dramatic Sea of Clouds below when soaring above 88m
  let altitude = frame.ambientColor.w;
  let highAlt = clamp((altitude - 88.0) / 38.0, 0.0, 1.0);
  if (highAlt > 0.02 && worldDir.y < 0.08) {
    let downY = max(-worldDir.y, 0.055);
    let cuv = worldDir.xz / downY * 0.42 + vec2<f32>(frame.cameraPos.w * 0.012, -frame.cameraPos.w * 0.007);
    let cn = fbmCloud(cuv * 1.9);
    let seaCloud = smoothstep(0.28, 0.76, cn);
    let valleyCol = mix(frame.skyZenith.rgb * 0.95, vec3<f32>(0.10, 0.14, 0.19), 0.65);
    let crestCol = mix(vec3<f32>(0.46, 0.52, 0.58), frame.sunColor.rgb * 0.42 + vec3<f32>(0.14), clamp(sunDot * 0.65 + 0.25, 0.0, 1.0));
    let cloudFloor = mix(valleyCol, crestCol, seaCloud);
    let belowMask = smoothstep(0.08, -0.16, worldDir.y) * highAlt * 0.88;
    col = mix(col, cloudFloor, belowMask);
  }

  let denseFog = frame.fogColor.w;
  if (denseFog > 0.01) {
    let fogShroud = smoothstep(0.58, 0.0, worldDir.y) * denseFog * 0.92;
    col = mix(col, frame.fogColor.rgb, clamp(fogShroud, 0.0, 0.96));
  }

  let cloudPiercing = frame.searchlightDir.w;
  if (cloudPiercing > 0.01) {
    let cloudWhite = mix(vec3<f32>(0.46, 0.52, 0.58), vec3<f32>(0.76, 0.78, 0.80), clamp(sunDot, 0.0, 1.0));
    col = mix(col, cloudWhite, clamp(cloudPiercing * 0.86, 0.0, 0.90));
  }

  col = agxToneMap(col * 1.12);
  return vec4<f32>(col, 1.0);
}
`;

const OCEAN_WGSL = /* wgsl */ `
${SHARED_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;

struct OceanOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) foam: f32,
};

struct WaveEval {
  y: f32,
  normal: vec3<f32>,
  foam: f32,
};

fn evalGerstner(x: f32, z: f32, time: f32, storm: f32) -> WaveEval {
  let ampScale = mix(1.0, 2.25, storm);
  let speedScale = mix(1.0, 1.35, storm);

  var dirs = array<vec2<f32>, 4>(
    vec2<f32>(0.86, 0.51),
    vec2<f32>(-0.42, 0.91),
    vec2<f32>(0.28, -0.96),
    vec2<f32>(-0.93, -0.36)
  );
  var steep = array<f32, 4>(0.28, 0.24, 0.20, 0.16);
  var wlen = array<f32, 4>(26.0, 15.5, 9.2, 5.4);
  var spd = array<f32, 4>(1.05, 1.25, 1.48, 1.75);
  var amp = array<f32, 4>(0.42, 0.26, 0.14, 0.08);

  var y = 0.0;
  var dYdX = 0.0;
  var dYdZ = 0.0;
  var crest = 0.0;

  for (var i = 0u; i < 4u; i = i + 1u) {
    let k = 6.2831853 / wlen[i];
    let c = sqrt(9.81 / k) * spd[i] * speedScale;
    let phase = k * (dirs[i].x * x + dirs[i].y * z) - c * time * 0.35;
    let a = amp[i] * ampScale;
    let s = sin(phase);
    let cs = cos(phase);

    y += a * (s + 0.18 * steep[i] * cs * cs);
    let sf = a * k * (cs - 0.36 * steep[i] * s * cs);
    dYdX += sf * dirs[i].x;
    dYdZ += sf * dirs[i].y;
    crest += max(0.0, s) * steep[i];
  }

  var out: WaveEval;
  out.y = y;
  out.normal = normalize(vec3<f32>(-dYdX, 1.0, -dYdZ));
  out.foam = clamp((crest - 0.42) * 1.8 + storm * 0.22, 0.0, 1.0);
  return out;
}

@vertex
fn vs_ocean(
  @location(0) pos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec3<f32>,
  @location(3) matProps: vec3<f32>
) -> OceanOut {
  let wx = pos.x + frame.raftPos.x;
  let wz = pos.z + frame.raftPos.z;
  let w = evalGerstner(wx, wz, frame.cameraPos.w, frame.cameraRight.w);
  let wp = vec3<f32>(wx, w.y, wz);

  var out: OceanOut;
  out.pos = frame.viewProj * vec4<f32>(wp, 1.0);
  out.worldPos = wp;
  out.normal = w.normal;
  out.foam = w.foam;
  return out;
}

fn oHash(p: vec2<f32>) -> f32 {
  var q = fract(p * vec2<f32>(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

fn oNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(oHash(i), oHash(i + vec2<f32>(1.0, 0.0)), u.x),
    mix(oHash(i + vec2<f32>(0.0, 1.0)), oHash(i + vec2<f32>(1.0, 1.0)), u.x),
    u.y
  );
}

fn oFbm(pIn: vec2<f32>) -> f32 {
  var p = pIn;
  var v = 0.0;
  var a = 0.52;
  let rot = mat2x2<f32>(0.80, -0.60, 0.60, 0.80);
  for (var i = 0; i < 4; i++) {
    v += a * oNoise(p);
    p = rot * p * 2.07 + vec2<f32>(17.3, -11.4);
    a *= 0.48;
  }
  return v;
}

@fragment
fn fs_ocean(in: OceanOut) -> @location(0) vec4<f32> {
  let V = normalize(frame.cameraPos.xyz - in.worldPos);
  let dist = length(frame.cameraPos.xyz - in.worldPos);
  let t = frame.cameraPos.w;
  let storm = frame.cameraRight.w;

  // Multi-scale realistic ocean chop + capillary normal perturbation
  let p = in.worldPos.xz;
  let nA = oFbm(p * 0.42 + vec2<f32>(t * 0.28, -t * 0.21));
  let nB = oFbm(p * 1.18 + vec2<f32>(-t * 0.48, t * 0.36));
  let nC = oNoise(p * 3.15 + vec2<f32>(t * 0.92, t * 0.64));
  let nAx = oFbm((p + vec2<f32>(0.22, 0.0)) * 0.42 + vec2<f32>(t * 0.28, -t * 0.21)) - nA;
  let nAz = oFbm((p + vec2<f32>(0.0, 0.22)) * 0.42 + vec2<f32>(t * 0.28, -t * 0.21)) - nA;
  let nBx = oFbm((p + vec2<f32>(0.12, 0.0)) * 1.18 + vec2<f32>(-t * 0.48, t * 0.36)) - nB;
  let nBz = oFbm((p + vec2<f32>(0.0, 0.12)) * 1.18 + vec2<f32>(-t * 0.48, t * 0.36)) - nB;

  let rippleFade = 1.0 - smoothstep(14.0, 108.0, dist);
  let chopAmp = mix(0.68, 1.08, storm) * rippleFade;
  let N = normalize(
    in.normal +
    vec3<f32>(
      (nAx * 1.45 + nBx * 0.85 + (nC - 0.5) * 0.045) * chopAmp,
      0.0,
      (nAz * 1.45 + nBz * 0.85 - (nC - 0.5) * 0.045) * chopAmp
    )
  );

  let L = normalize(frame.sunDir.xyz);
  let H = normalize(L + V);
  let NdotV = max(dot(N, V), 0.02);
  let NdotL = max(dot(N, L), 0.0);

  // Realistic Schlick Fresnel for wet dark sea surface
  let fresnel = 0.035 + 0.965 * pow(1.0 - NdotV, 4.4);

  // Deep photoreal slate-teal ocean body + translucent jade wave crest scatter (linear PBR)
  let deepCol = mix(vec3<f32>(0.005, 0.022, 0.030), vec3<f32>(0.004, 0.014, 0.020), storm);
  let shallowCol = mix(vec3<f32>(0.022, 0.095, 0.105), vec3<f32>(0.016, 0.058, 0.070), storm);
  let crestLift = clamp(in.worldPos.y * 0.38 + 0.30, 0.0, 1.0);
  let sss = pow(clamp(dot(V, -L + N * 0.65), 0.0, 1.0), 3.2) * (0.35 + in.foam * 0.95) * (0.45 + crestLift * 0.55);
  var waterCol = mix(deepCol, shallowCol, crestLift) * (frame.ambientColor.rgb * 1.25 + NdotL * frame.sunColor.rgb * 0.34);
  waterCol += vec3<f32>(0.022, 0.125, 0.118) * frame.sunColor.rgb * sss * 0.42;

  // Glossy sky + sun-break reflection
  let R = reflect(-V, N);
  let rSun = max(dot(R, L), 0.0);
  var skyRefl = mix(frame.skyHorizon.rgb * 1.08, frame.skyZenith.rgb * 0.95, clamp(pow(max(R.y, 0.0), 0.72), 0.0, 1.0));
  skyRefl += frame.sunColor.rgb * pow(rSun, 10.0) * 0.32 * mix(0.62, 0.25, storm);
  waterCol = mix(waterCol, skyRefl, fresnel * 0.76);

  // Dual-lobe crisp sun-path glitter + soft wet highlight
  let specSharp = pow(max(dot(N, H), 0.0), mix(300.0, 86.0, storm)) * mix(1.65, 0.52, storm);
  let specBroad = pow(max(dot(N, H), 0.0), 28.0) * mix(0.20, 0.09, storm);
  waterCol += frame.sunColor.rgb * (specSharp + specBroad);

  // Warm campfire reflection on nearby water at night
  if (frame.raftPos.w > 0.01) {
    let toFire = frame.campfirePos.xyz - in.worldPos;
    let dFire = length(toFire);
    let atten = 1.0 / (1.0 + dFire * dFire * 0.38);
    let fireSpec = pow(max(dot(N, normalize(normalize(toFire) + V)), 0.0), 32.0);
    waterCol += vec3<f32>(1.0, 0.48, 0.14) * frame.raftPos.w * atten * (0.20 + fireSpec * 1.45);
  }

  // Lv.5+ Bow Marine Searchlight cone slicing across ocean waves
  if (frame.searchlightPos.w > 0.01) {
    let toFrag = in.worldPos - frame.searchlightPos.xyz;
    let dLight = length(toFrag);
    let lDir = toFrag / max(dLight, 0.001);
    let spotCos = dot(lDir, normalize(frame.searchlightDir.xyz));
    let spotCone = smoothstep(0.84, 0.975, spotCos);
    let spotAtten = 1.0 / (1.0 + dLight * 0.032 + dLight * dLight * 0.0011);
    let spotH = normalize(-lDir + V);
    let spotSpec = pow(max(dot(N, spotH), 0.0), 36.0);
    waterCol += vec3<f32>(1.0, 0.95, 0.80) * frame.searchlightPos.w * spotCone * spotAtten * (0.55 + spotSpec * 2.1);
  }

  // Lacy veined whitecap foam + wind-streaked sea spray + hull wake
  let foamTex = oFbm(p * 1.65 + vec2<f32>(nA * 1.8 + t * 0.25, nB * 1.8 - t * 0.18));
  let foamVeins = smoothstep(0.46, 0.78, foamTex);
  let windStreak = smoothstep(0.60, 0.86, oFbm(vec2<f32>(p.x * 0.42 + t * 0.30, p.y * 1.85))) * (0.14 + storm * 0.32);
  let raftDist = length(in.worldPos.xz - frame.raftPos.xz);
  let wakePatch = smoothstep(4.2, 2.0, raftDist) * smoothstep(1.15, 1.85, raftDist) * smoothstep(0.32, 0.74, foamTex);
  let crestFoam = smoothstep(0.26, 0.78, in.foam * (0.52 + foamVeins * 0.95)) * (1.0 - smoothstep(40.0, 140.0, dist));
  let foamMask = clamp(crestFoam * 0.90 + wakePatch * 0.56 + windStreak * in.foam * 0.46, 0.0, 1.0);
  let foamCol = vec3<f32>(0.76, 0.82, 0.85) * (frame.ambientColor.rgb * 1.45 + frame.sunColor.rgb * 0.36);
  waterCol = mix(waterCol, foamCol, foamMask * 0.82);

  // Toxic Acid Rain sea-surface greenish hue
  let acid = frame.campfirePos.w;
  if (acid > 0.01) {
    waterCol = mix(waterCol, vec3<f32>(0.08, 0.20, 0.09) + foamMask * vec3<f32>(0.24, 0.44, 0.12), acid * 0.52);
  }

  // Seamless atmospheric horizon fog + Dense Fog disaster + high-altitude visibility stretch
  let altitude = frame.ambientColor.w;
  let highAlt = clamp((altitude - 45.0) / 80.0, 0.0, 1.0);
  let baseFogDensity = mix(0.0038, 0.0120, storm) * mix(1.0, 0.20, highAlt);
  let fogDensity = mix(baseFogDensity, 0.064, frame.fogColor.w);
  let fogFactor = 1.0 - exp(-dist * fogDensity);
  var fogAmt = clamp(fogFactor, 0.0, 1.0);
  if (frame.searchlightPos.w > 0.01 && frame.fogColor.w > 0.1) {
    let beamDir = normalize(in.worldPos - frame.searchlightPos.xyz);
    let beamAlign = smoothstep(0.88, 0.985, dot(beamDir, normalize(frame.searchlightDir.xyz)));
    fogAmt *= 1.0 - beamAlign * 0.42 * smoothstep(55.0, 10.0, dist);
  }
  waterCol = mix(waterCol, frame.fogColor.rgb, fogAmt);

  // Volumetric cloud-layer veil over distant ocean when piercing or flying above clouds
  let cloudPiercing = frame.searchlightDir.w;
  if (cloudPiercing > 0.01) {
    waterCol = mix(waterCol, vec3<f32>(0.56, 0.62, 0.68), clamp(cloudPiercing * 0.86, 0.0, 0.90));
  }

  waterCol = agxToneMap(waterCol * 1.12);
  return vec4<f32>(waterCol, 1.0);
}
`;

const MESH_WGSL = /* wgsl */ `
${SHARED_UNIFORM_WGSL}

struct ObjectUniforms {
  model: mat4x4<f32>,
  tint: vec4<f32>,   // rgb tint, w = hitFlash
  extra: vec4<f32>,  // x = emissiveBoost, y = isViewModel
};

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(1) @binding(0) var<uniform> obj: ObjectUniforms;
@group(2) @binding(0) var pbrSampler: sampler;
@group(2) @binding(1) var uAlbedoTex: texture_2d<f32>;
@group(2) @binding(2) var uNormalTex: texture_2d<f32>;

struct MeshOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNormal: vec3<f32>,
  @location(2) color: vec3<f32>,
  @location(3) matProps: vec3<f32>,
  @location(4) localPos: vec3<f32>,
};

@vertex
fn vs_mesh(
  @location(0) pos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec3<f32>,
  @location(3) matProps: vec3<f32>
) -> MeshOut {
  var out: MeshOut;
  let wp = obj.model * vec4<f32>(pos, 1.0);
  if (obj.extra.y > 0.5) {
    out.pos = frame.proj * wp;
    out.worldPos = wp.xyz;
    out.worldNormal = normalize((obj.model * vec4<f32>(normal, 0.0)).xyz);
  } else {
    out.pos = frame.viewProj * wp;
    out.worldPos = wp.xyz;
    out.worldNormal = normalize((obj.model * vec4<f32>(normal, 0.0)).xyz);
  }
  out.color = color * obj.tint.rgb;
  out.matProps = matProps;
  out.localPos = pos;
  return out;
}

fn tileUv(uv: vec2<f32>, tileOrigin: vec2<f32>) -> vec2<f32> {
  return tileOrigin + fract(uv) * 0.494 + vec2<f32>(0.003);
}

fn mHash(pIn: vec2<f32>) -> f32 {
  var p = fract(pIn * vec2<f32>(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

fn mNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mHash(i), mHash(i + vec2<f32>(1.0, 0.0)), u.x),
    mix(mHash(i + vec2<f32>(0.0, 1.0)), mHash(i + vec2<f32>(1.0, 1.0)), u.x),
    u.y
  );
}

fn approxWaveHeight(xz: vec2<f32>, time: f32, storm: f32) -> f32 {
  let ampScale = mix(1.0, 2.25, storm);
  let spdScale = mix(1.0, 1.35, storm);
  let k0 = 6.2831853 / 26.0;
  let p0 = k0 * (0.86 * xz.x + 0.51 * xz.y) - sqrt(9.81 / k0) * 1.05 * spdScale * time * 0.35;
  let k1 = 6.2831853 / 15.5;
  let p1 = k1 * (-0.42 * xz.x + 0.91 * xz.y) - sqrt(9.81 / k1) * 1.25 * spdScale * time * 0.35;
  return (0.42 * (sin(p0) + 0.05 * cos(p0) * cos(p0)) + 0.26 * (sin(p1) + 0.043 * cos(p1) * cos(p1))) * ampScale;
}

fn sampleAntiTile(tex: texture_2d<f32>, uv: vec2<f32>, tileOrigin: vec2<f32>) -> vec4<f32> {
  let s1 = textureSampleLevel(tex, pbrSampler, tileUv(uv, tileOrigin), 0.0);
  let rot = mat2x2<f32>(0.80, -0.60, 0.60, 0.80);
  let s2 = textureSampleLevel(tex, pbrSampler, tileUv(rot * uv * 0.41 + vec2<f32>(0.37, 0.71), tileOrigin), 0.0);
  return mix(s1, s2, 0.40);
}

@fragment
fn fs_mesh(in: MeshOut) -> @location(0) vec4<f32> {
  let Ng = normalize(in.worldNormal);
  let patternId = in.matProps.z;
  var albedo = pow(max(in.color, vec3<f32>(0.002)), vec3<f32>(2.2));
  var roughness = clamp(in.matProps.x, 0.08, 0.98);
  let metalness = clamp(in.matProps.y, 0.0, 1.0);
  let isVM = obj.extra.y > 0.5;
  let storm = frame.cameraRight.w;

  let auditMode = frame.sunColor.w;
  if (auditMode > 0.5) {
    var Lc = normalize(frame.sunDir.xyz);
    var Vc = normalize(frame.cameraPos.xyz - in.worldPos);
    if (isVM) {
      Lc = normalize(vec3<f32>(0.45, 0.75, 0.48));
      Vc = normalize(-in.worldPos);
    }
    let ndl = max(dot(Ng, Lc), 0.0);
    let hemiC = Ng.y * 0.5 + 0.5;
    let rimC = pow(1.0 - max(dot(Ng, Vc), 0.02), 3.0) * 0.18;
    var clay = vec3<f32>(0.40, 0.41, 0.42) * (mix(vec3<f32>(0.16, 0.19, 0.22), vec3<f32>(0.42, 0.44, 0.46), hemiC) + vec3<f32>(0.95, 0.93, 0.90) * ndl * 0.85) + vec3<f32>(rimC);
    if (auditMode > 1.5) {
      let edgeN = length(fwidth(Ng));
      let crease = smoothstep(0.12, 0.52, edgeN);
      clay = mix(clay, vec3<f32>(0.035, 0.045, 0.055), crease * 0.78);
    }
    return vec4<f32>(agxToneMap(clay * 1.15), 1.0);
  }

  if (patternId >= 4.5 && patternId < 5.5) {
    let pulse = 0.88 + 0.20 * sin(frame.cameraPos.w * 9.5 + in.localPos.y * 14.0);
    let emCol = agxToneMap(albedo * (2.6 + obj.extra.x) * pulse);
    return vec4<f32>(emCol, 1.0);
  }

  var tileOrigin = vec2<f32>(0.5, 0.5);
  var uvScale = select(0.78, 3.0, isVM);
  var bumpStrength = 0.18;
  var texAlbMix = 0.36;
  if (patternId > 0.5 && patternId < 1.5) {
    tileOrigin = vec2<f32>(0.0, 0.0);
    uvScale = select(0.58, 2.1, isVM);
    bumpStrength = 0.46;
    texAlbMix = 0.54;
  } else if (patternId >= 1.5 && patternId < 2.5) {
    tileOrigin = vec2<f32>(0.5, 0.0);
    uvScale = select(0.62, 2.6, isVM);
    bumpStrength = 0.42;
    texAlbMix = 0.50;
  } else if (patternId >= 2.5 && patternId < 3.5) {
    tileOrigin = vec2<f32>(0.0, 0.5);
    uvScale = select(1.15, 4.5, isVM);
    bumpStrength = 0.26;
    texAlbMix = 0.38;
  } else if (patternId >= 3.5 && patternId < 4.5) {
    tileOrigin = vec2<f32>(0.5, 0.5);
    uvScale = select(0.88, 3.8, isVM);
    bumpStrength = 0.15;
    texAlbMix = 0.24;
  }

  // Two-octave anti-tiling triplanar sampling of 1024x1024 PBR atlases
  let tp = in.localPos * uvScale;
  var blend = pow(abs(Ng), vec3<f32>(4.0));
  blend /= max(blend.x + blend.y + blend.z, 0.0001);

  let arX = sampleAntiTile(uAlbedoTex, tp.zy, tileOrigin);
  let arY = sampleAntiTile(uAlbedoTex, tp.xz, tileOrigin);
  let arZ = sampleAntiTile(uAlbedoTex, tp.xy, tileOrigin);
  let arSample = arX * blend.x + arY * blend.y + arZ * blend.z;

  let noX = sampleAntiTile(uNormalTex, tp.zy, tileOrigin);
  let noY = sampleAntiTile(uNormalTex, tp.xz, tileOrigin);
  let noZ = sampleAntiTile(uNormalTex, tp.xy, tileOrigin);
  let nX = noX.xyz * 2.0 - vec3<f32>(1.0);
  let nY = noY.xyz * 2.0 - vec3<f32>(1.0);
  let nZ = noZ.xyz * 2.0 - vec3<f32>(1.0);
  let texAO = noX.a * blend.x + noY.a * blend.y + noZ.a * blend.z;

  let worldBump = vec3<f32>(
    nY.x * blend.y + nZ.x * blend.z,
    nX.y * blend.x + nZ.y * blend.z,
    nX.x * blend.x + nY.y * blend.y
  );
  let N = normalize(Ng + worldBump * bumpStrength);

  let macroVar = select(mNoise(in.worldPos.xz * 0.42 + vec2<f32>(in.worldPos.y * 0.35)), 0.5, isVM);
  let texAlbLin = pow(max(arSample.rgb, vec3<f32>(0.01)), vec3<f32>(2.2));
  if (patternId >= 5.5) {
    let wx = step(0.32, fract(in.localPos.x * 0.85));
    let wy = step(0.38, fract(in.localPos.y * 0.62));
    albedo *= mix(0.30, 1.04, wx * wy) * mix(vec3<f32>(1.0), texAlbLin * 1.18, 0.36);
  } else {
    albedo *= mix(vec3<f32>(1.0), texAlbLin * 1.16, texAlbMix) * (0.90 + macroVar * 0.20);
    roughness = clamp(mix(roughness, arSample.a, 0.45), 0.08, 0.96);
  }

  // Natural vertical weathering: salt-bleached tops + traffic wear + campfire hearth soot
  if (!isVM && patternId > 0.5 && patternId < 3.5) {
    let saltTop = smoothstep(0.48, 0.92, Ng.y) * smoothstep(0.20, 0.78, macroVar) * (1.0 - storm * 0.55);
    albedo = mix(albedo, albedo * 1.14 + vec3<f32>(0.024, 0.025, 0.023), saltTop * 0.34);
    let centerDist = length(in.worldPos.xz - frame.raftPos.xz);
    let wearMask = smoothstep(1.4, 0.25, centerDist) * smoothstep(0.75, 0.96, Ng.y);
    roughness = mix(roughness, roughness * 0.78, wearMask * 0.5);
    if (frame.raftPos.w > 0.01) {
      let sootDist = length(in.worldPos.xz - frame.campfirePos.xz);
      let sootMask = smoothstep(0.95, 0.28, sootDist) * smoothstep(0.35, 0.90, Ng.y);
      albedo *= mix(1.0, 0.42, sootMask * 0.72);
      roughness = mix(roughness, 0.92, sootMask * 0.55);
    }
  }

  // Wave-coupled waterline dry-to-wet boundary & contact sea-foam meniscus
  var waterlineFoam = 0.0;
  var wetBand = 0.0;
  if (!isVM && frame.ambientColor.w < 8.0) {
    let waterY = approxWaveHeight(in.worldPos.xz, frame.cameraPos.w, storm);
    let hAbove = in.worldPos.y - waterY;
    let sprayNoise = mNoise(in.worldPos.xz * 2.2 + vec2<f32>(frame.cameraPos.w * 0.22, -frame.cameraPos.w * 0.16));
    let wetHeight = 0.56 + storm * 0.24 + (sprayNoise - 0.5) * 0.16;
    wetBand = clamp((1.0 - smoothstep(-0.22, wetHeight, hAbove)) * 0.94 + storm * 0.42 * max(N.y, 0.0), 0.0, 1.0);
    albedo *= mix(1.0, 0.56, wetBand);
    roughness = mix(roughness, 0.12, wetBand);

    let foamBand = (1.0 - smoothstep(0.0, 0.20, abs(hAbove - 0.02))) * (1.0 - smoothstep(22.0, 75.0, length(frame.cameraPos.xyz - in.worldPos)));
    let foamN = mNoise(in.worldPos.xz * 2.8 + vec2<f32>(frame.cameraPos.w * 0.55, -frame.cameraPos.w * 0.42));
    waterlineFoam = foamBand * smoothstep(0.26, 0.76, foamN) * 0.68;
  }

  var L = normalize(frame.sunDir.xyz);
  var V = normalize(frame.cameraPos.xyz - in.worldPos);
  if (isVM) {
    L = normalize(vec3<f32>(0.42, 0.72, 0.55));
    V = normalize(-in.worldPos);
  }
  let H = normalize(L + V);
  let rawNdotL = dot(N, L);
  let NdotL = max(rawNdotL, 0.0);
  let NdotV = max(dot(N, V), 0.02);

  let hemi = N.y * 0.5 + 0.5;
  let ao = mix(0.54, 1.0, pow(clamp(hemi, 0.0, 1.0), 0.68)) * mix(0.74, 1.0, texAO);
  let oceanBounce = mix(vec3<f32>(0.022, 0.058, 0.068), vec3<f32>(0.015, 0.036, 0.044), storm);
  let fill = mix(oceanBounce, frame.ambientColor.rgb * 1.28, hemi) * ao;

  // Bidirectional sky + ocean environment reflection (no black-hole metals!)
  let R = reflect(-V, N);
  var skyEnv = mix(frame.skyHorizon.rgb * 0.95, frame.skyZenith.rgb * 1.15, clamp(pow(max(R.y, 0.0), 0.65), 0.0, 1.0));
  skyEnv += frame.sunColor.rgb * pow(max(dot(R, L), 0.0), 14.0) * (1.0 - roughness * 0.72) * 0.28;
  let seaEnv = mix(oceanBounce * 1.8, frame.skyHorizon.rgb * 0.46, clamp(1.0 + R.y * 1.2, 0.0, 1.0));
  let biEnv = mix(seaEnv, skyEnv, smoothstep(-0.18, 0.24, R.y));

  let alpha = roughness * roughness;
  let shininess = mix(220.0, 8.0, alpha);
  let isGlassLike = (patternId < 0.5 && roughness < 0.24);
  let f0 = select(mix(0.04, 0.92, metalness), 0.052, isGlassLike);
  let fresnel = f0 + (1.0 - f0) * pow(1.0 - NdotV, 4.6);
  let specStrength = mix(0.32, 1.18, metalness) * (1.0 - roughness * 0.64);
  let spec = pow(max(dot(N, H), 0.0), shininess) * specStrength;
  let rim = pow(1.0 - NdotV, 3.4) * mix(0.14, 0.42, 1.0 - roughness) * ao;

  let envRefl = biEnv * fresnel * mix(0.22, 1.0, 1.0 - roughness) * mix(0.72, 1.05, metalness) * ao;
  let keyLight = select(frame.sunColor.rgb * 0.90, max(frame.sunColor.rgb, vec3<f32>(0.92, 0.84, 0.74)) * 0.82, isVM);

  var diffuseLight = fill + keyLight * NdotL * ao;
  if (isVM && patternId >= 3.5 && patternId < 4.5) {
    let wrapNdotL = clamp((rawNdotL + 0.36) / 1.36, 0.0, 1.0);
    let sssBand = smoothstep(-0.25, 0.25, rawNdotL) * (1.0 - smoothstep(0.15, 0.65, rawNdotL));
    diffuseLight = fill + keyLight * wrapNdotL * ao + vec3<f32>(0.24, 0.08, 0.04) * keyLight * sssBand * 0.55;
  }

  let diffuse = albedo * (1.0 - metalness * 0.74) * diffuseLight;
  let specular = mix(vec3<f32>(1.0), albedo, metalness) * keyLight * spec;
  var col = diffuse + specular + envRefl + frame.skyHorizon.rgb * rim * 0.40;

  let coatWeight = select(wetBand * 0.55, 0.88, !isVM && patternId >= 3.5 && patternId < 4.5);
  if (coatWeight > 0.02) {
    let coatFresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);
    let coatSpec = pow(max(dot(N, H), 0.0), 160.0) * 0.95;
    col += (keyLight * coatSpec + biEnv * coatFresnel * 0.85) * coatWeight * ao;
  }

  if (waterlineFoam > 0.005) {
    let foamCol = vec3<f32>(0.76, 0.83, 0.86) * (frame.ambientColor.rgb * 1.35 + frame.sunColor.rgb * 0.34);
    col = mix(col, foamCol, waterlineFoam);
  }

  if (!isVM && frame.raftPos.w > 0.01) {
    let toFire = frame.campfirePos.xyz - in.worldPos;
    let dFire = length(toFire);
    let atten = 1.0 / (1.0 + dFire * dFire * 0.20);
    let fDot = max(dot(N, normalize(toFire)), 0.18);
    col += albedo * vec3<f32>(1.0, 0.54, 0.16) * frame.raftPos.w * atten * fDot * 2.2;
  }

  if (!isVM && frame.searchlightPos.w > 0.01) {
    let toFrag = in.worldPos - frame.searchlightPos.xyz;
    let dLight = length(toFrag);
    let lDir = toFrag / max(dLight, 0.001);
    let spotCos = dot(lDir, normalize(frame.searchlightDir.xyz));
    let spotCone = smoothstep(0.84, 0.975, spotCos);
    let spotAtten = 1.0 / (1.0 + dLight * 0.026 + dLight * dLight * 0.0008);
    let sDot = max(dot(N, -lDir), 0.22);
    col += albedo * vec3<f32>(1.0, 0.95, 0.80) * frame.searchlightPos.w * spotCone * spotAtten * sDot * 2.8;
  }

  col = mix(col, vec3<f32>(1.6, 1.45, 1.25), clamp(obj.tint.w, 0.0, 1.0));

  if (!isVM) {
    let dist = length(frame.cameraPos.xyz - in.worldPos);
    let highAlt = clamp((frame.ambientColor.w - 45.0) / 80.0, 0.0, 1.0);
    let baseFogDensity = mix(0.0038, 0.0120, storm) * mix(1.0, 0.18, highAlt);
    let fogDensity = mix(baseFogDensity, 0.068, frame.fogColor.w);
    let fogFactor = 1.0 - exp(-dist * fogDensity);
    var fogAmt = clamp(fogFactor, 0.0, 1.0);
    if (frame.searchlightPos.w > 0.01 && frame.fogColor.w > 0.1) {
      let beamDir = normalize(in.worldPos - frame.searchlightPos.xyz);
      let beamAlign = smoothstep(0.88, 0.985, dot(beamDir, normalize(frame.searchlightDir.xyz)));
      fogAmt *= 1.0 - beamAlign * 0.45 * smoothstep(55.0, 10.0, dist);
    }
    col = mix(col, frame.fogColor.rgb, fogAmt);
  }

  col = agxToneMap(col * 1.14);
  return vec4<f32>(col, 1.0);
}
`;

const PARTICLE_WGSL = /* wgsl */ `
${SHARED_UNIFORM_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;

struct PartOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) color: vec4<f32>,
};

@vertex
fn vs_particle(
  @builtin(vertex_index) vid: u32,
  @location(0) pPosSize: vec4<f32>,
  @location(1) pColor: vec4<f32>
) -> PartOut {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-0.5, -0.5), vec2<f32>(0.5, -0.5), vec2<f32>(0.5, 0.5),
    vec2<f32>(-0.5, -0.5), vec2<f32>(0.5, 0.5), vec2<f32>(-0.5, 0.5)
  );
  let q = quad[vid];
  let worldPos = pPosSize.xyz + (frame.cameraRight.xyz * q.x + frame.cameraUp.xyz * q.y) * pPosSize.w;

  var out: PartOut;
  out.pos = frame.viewProj * vec4<f32>(worldPos, 1.0);
  out.uv = q * 2.0;
  out.color = pColor;
  return out;
}

@fragment
fn fs_particle(in: PartOut) -> @location(0) vec4<f32> {
  let d = dot(in.uv, in.uv);
  if (d > 1.0) { discard; }
  let soft = (1.0 - d) * (1.0 - d);
  return vec4<f32>(in.color.rgb, in.color.a * soft);
}
`;

interface GPUMeshEntry {
  vertexBuffer: GPUBufferLike;
  indexBuffer: GPUBufferLike;
  indexCount: number;
}

export class WebGPUOceanRenderer implements OceanRenderBackend {
  readonly kind = 'webgpu' as const;
  readonly isSoftwareFallback = false;

  private device: GPUDeviceLike;
  private context: GPUCanvasContextLike;
  private format: string;
  private depthTexture: GPUTextureLike | null = null;
  private depthView: unknown = null;

  private frameUniformBuffer: GPUBufferLike;
  private objectUniformBuffer: GPUBufferLike;
  private particleInstanceBuffer: GPUBufferLike;
  private albedoTexture: GPUTextureLike;
  private normalTexture: GPUTextureLike;
  private frameBindGroup: unknown;
  private objectBindGroup: unknown;
  private materialBindGroup: unknown;

  private skyPipeline: unknown;
  private oceanPipeline: unknown;
  private meshPipeline: unknown;
  private particlePipeline: unknown;

  private meshes = new Map<string, GPUMeshEntry>();
  private oceanMesh: GPUMeshEntry | null = null;
  private quality: QualityLevel = 'high';
  private canvas: HTMLCanvasElement;

  private frameScratch = new Float32Array(104); // 416 bytes (16-byte aligned)
  private objScratch = new Float32Array(64); // 256 bytes

  private constructor(
    canvas: HTMLCanvasElement,
    device: GPUDeviceLike,
    context: GPUCanvasContextLike,
    format: string,
  ) {
    this.canvas = canvas;
    this.device = device;
    this.context = context;
    this.format = format;

    const frameLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPU_STAGE_VERTEX | GPU_STAGE_FRAGMENT,
          buffer: { type: 'uniform' },
        },
      ],
    });

    const objectLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPU_STAGE_VERTEX | GPU_STAGE_FRAGMENT,
          buffer: { type: 'uniform', hasDynamicOffset: true },
        },
      ],
    });

    const materialLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPU_STAGE_FRAGMENT,
          sampler: { type: 'filtering' },
        },
        {
          binding: 1,
          visibility: GPU_STAGE_FRAGMENT,
          texture: { sampleType: 'float' },
        },
        {
          binding: 2,
          visibility: GPU_STAGE_FRAGMENT,
          texture: { sampleType: 'float' },
        },
      ],
    });

    this.frameUniformBuffer = device.createBuffer({
      size: 416,
      usage: GPU_USAGE_UNIFORM | GPU_USAGE_COPY_DST,
    });
    this.objectUniformBuffer = device.createBuffer({
      size: OBJECT_UNIFORM_STRIDE * MAX_DRAW_OBJECTS,
      usage: GPU_USAGE_UNIFORM | GPU_USAGE_COPY_DST,
    });
    this.particleInstanceBuffer = device.createBuffer({
      size: MAX_PARTICLES * 32,
      usage: GPU_USAGE_VERTEX | GPU_USAGE_COPY_DST,
    });

    const atlas = getPbrTextureAtlas();
    const createAtlasTexture = (pixels: Uint8Array): GPUTextureLike => {
      const tex = device.createTexture({
        size: { width: atlas.size, height: atlas.size },
        format: 'rgba8unorm',
        usage: GPU_TEXTURE_BINDING | GPU_TEXTURE_COPY_DST,
      });
      device.queue.writeTexture(
        { texture: tex },
        pixels,
        { bytesPerRow: atlas.size * 4, rowsPerImage: atlas.size },
        { width: atlas.size, height: atlas.size },
      );
      return tex;
    };
    this.albedoTexture = createAtlasTexture(atlas.albedoRoughness);
    this.normalTexture = createAtlasTexture(atlas.normalAo);
    const pbrSampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });

    this.frameBindGroup = device.createBindGroup({
      layout: frameLayout,
      entries: [{ binding: 0, resource: { buffer: this.frameUniformBuffer } }],
    });

    this.objectBindGroup = device.createBindGroup({
      layout: objectLayout,
      entries: [
        {
          binding: 0,
          resource: {
            buffer: this.objectUniformBuffer,
            offset: 0,
            size: OBJECT_UNIFORM_STRIDE,
          },
        },
      ],
    });

    this.materialBindGroup = device.createBindGroup({
      layout: materialLayout,
      entries: [
        { binding: 0, resource: pbrSampler },
        { binding: 1, resource: this.albedoTexture.createView() },
        { binding: 2, resource: this.normalTexture.createView() },
      ],
    });

    const meshVertexLayout = {
      arrayStride: 48,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x3' },
        { shaderLocation: 3, offset: 36, format: 'float32x3' },
      ],
    };

    const skyModule = device.createShaderModule({ code: SKY_WGSL });
    this.skyPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout] }),
      vertex: { module: skyModule, entryPoint: 'vs_sky' },
      fragment: {
        module: skyModule,
        entryPoint: 'fs_sky',
        targets: [{ format }],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: {
        format: 'depth24plus',
        depthWriteEnabled: false,
        depthCompare: 'always',
      },
    });

    const oceanModule = device.createShaderModule({ code: OCEAN_WGSL });
    this.oceanPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout] }),
      vertex: {
        module: oceanModule,
        entryPoint: 'vs_ocean',
        buffers: [meshVertexLayout],
      },
      fragment: {
        module: oceanModule,
        entryPoint: 'fs_ocean',
        targets: [{ format }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        format: 'depth24plus',
        depthWriteEnabled: true,
        depthCompare: 'less',
      },
    });

    const meshModule = device.createShaderModule({ code: MESH_WGSL });
    this.meshPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({
        bindGroupLayouts: [frameLayout, objectLayout, materialLayout],
      }),
      vertex: {
        module: meshModule,
        entryPoint: 'vs_mesh',
        buffers: [meshVertexLayout],
      },
      fragment: {
        module: meshModule,
        entryPoint: 'fs_mesh',
        targets: [{ format }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: {
        format: 'depth24plus',
        depthWriteEnabled: true,
        depthCompare: 'less',
      },
    });

    const particleModule = device.createShaderModule({ code: PARTICLE_WGSL });
    this.particlePipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout] }),
      vertex: {
        module: particleModule,
        entryPoint: 'vs_particle',
        buffers: [
          {
            arrayStride: 32,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x4' },
              { shaderLocation: 1, offset: 16, format: 'float32x4' },
            ],
          },
        ],
      },
      fragment: {
        module: particleModule,
        entryPoint: 'fs_particle',
        targets: [
          {
            format,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: {
        format: 'depth24plus',
        depthWriteEnabled: false,
        depthCompare: 'less',
      },
    });

    this.rebuildOceanMesh();
  }

  static async tryCreate(canvas: HTMLCanvasElement): Promise<WebGPUOceanRenderer | null> {
    const gpu = (navigator as unknown as {
      gpu?: {
        requestAdapter(opts?: unknown): Promise<{
          requestDevice(): Promise<GPUDeviceLike>;
        } | null>;
        getPreferredCanvasFormat(): string;
      };
    }).gpu;
    if (!gpu) return null;

    try {
      const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return null;
      const device = await adapter.requestDevice();
      const context = canvas.getContext('webgpu') as unknown as GPUCanvasContextLike | null;
      if (!context) return null;

      const format = gpu.getPreferredCanvasFormat();
      context.configure({
        device,
        format,
        alphaMode: 'premultiplied',
      });
      return new WebGPUOceanRenderer(canvas, device, context, format);
    } catch {
      return null;
    }
  }

  private rebuildOceanMesh(): void {
    if (this.oceanMesh) {
      this.oceanMesh.vertexBuffer.destroy();
      this.oceanMesh.indexBuffer.destroy();
    }
    const rings = this.quality === 'high' ? 68 : this.quality === 'medium' ? 46 : 30;
    const sectors = this.quality === 'high' ? 72 : this.quality === 'medium' ? 52 : 36;
    const geom = buildOceanGridMesh(rings, sectors);
    this.oceanMesh = this.createGPUMesh(geom);
  }

  private createGPUMesh(geom: MeshGeometry): GPUMeshEntry {
    const vSize = Math.ceil(geom.vertices.byteLength / 4) * 4;
    const iSize = Math.ceil(geom.indices.byteLength / 4) * 4;
    const vertexBuffer = this.device.createBuffer({
      size: Math.max(vSize, 4),
      usage: GPU_USAGE_VERTEX | GPU_USAGE_COPY_DST,
    });
    const indexBuffer = this.device.createBuffer({
      size: Math.max(iSize, 4),
      usage: GPU_USAGE_INDEX | GPU_USAGE_COPY_DST,
    });
    this.device.queue.writeBuffer(vertexBuffer, 0, geom.vertices);
    this.device.queue.writeBuffer(indexBuffer, 0, geom.indices);
    return { vertexBuffer, indexBuffer, indexCount: geom.indices.length };
  }

  setQuality(quality: QualityLevel): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.rebuildOceanMesh();
  }

  resize(width: number, height: number, dpr: number): void {
    const scale =
      this.quality === 'high'
        ? Math.min(dpr, 2)
        : this.quality === 'medium'
          ? Math.min(dpr, 1.35)
          : 1;
    const pw = Math.max(2, Math.floor(width * scale));
    const ph = Math.max(2, Math.floor(height * scale));
    if (this.canvas.width !== pw || this.canvas.height !== ph || !this.depthTexture) {
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.depthTexture?.destroy();
      this.depthTexture = this.device.createTexture({
        size: [pw, ph],
        format: 'depth24plus',
        usage: GPU_TEXTURE_RENDER_ATTACHMENT,
      });
      this.depthView = this.depthTexture.createView();
    }
  }

  uploadMesh(meshId: string, geom: MeshGeometry): void {
    const prev = this.meshes.get(meshId);
    if (prev) {
      prev.vertexBuffer.destroy();
      prev.indexBuffer.destroy();
    }
    this.meshes.set(meshId, this.createGPUMesh(geom));
  }

  private writeFrameUniforms(u: FrameUniforms): void {
    const f = this.frameScratch;
    f.set(u.viewProjection, 0);
    f.set(u.viewMatrix, 16);
    f.set(u.projectionMatrix, 32);

    f[48] = u.cameraPos[0]; f[49] = u.cameraPos[1]; f[50] = u.cameraPos[2]; f[51] = u.time;
    f[52] = u.cameraRight[0]; f[53] = u.cameraRight[1]; f[54] = u.cameraRight[2]; f[55] = u.stormIntensity;
    f[56] = u.cameraUp[0]; f[57] = u.cameraUp[1]; f[58] = u.cameraUp[2]; f[59] = u.lightningFlash;
    f[60] = u.raftPos[0]; f[61] = u.raftPos[1]; f[62] = u.raftPos[2]; f[63] = u.campfireIntensity;
    f[64] = u.sunDir[0]; f[65] = u.sunDir[1]; f[66] = u.sunDir[2]; f[67] = u.arTransparentSky ? 1 : 0;
    f[68] = u.sunColor[0]; f[69] = u.sunColor[1]; f[70] = u.sunColor[2]; f[71] = u.auditMode ?? 0;
    f[72] = u.skyZenith[0]; f[73] = u.skyZenith[1]; f[74] = u.skyZenith[2]; f[75] = 1;
    f[76] = u.skyHorizon[0]; f[77] = u.skyHorizon[1]; f[78] = u.skyHorizon[2]; f[79] = 1;
    f[80] = u.fogColor[0]; f[81] = u.fogColor[1]; f[82] = u.fogColor[2]; f[83] = u.fogIntensity;
    f[84] = u.ambientColor[0]; f[85] = u.ambientColor[1]; f[86] = u.ambientColor[2]; f[87] = u.altitude;
    f[88] = u.campfirePos[0]; f[89] = u.campfirePos[1]; f[90] = u.campfirePos[2]; f[91] = u.acidIntensity;
    f[92] = u.searchlightPos[0]; f[93] = u.searchlightPos[1]; f[94] = u.searchlightPos[2]; f[95] = u.searchlightIntensity;
    f[96] = u.searchlightDir[0]; f[97] = u.searchlightDir[1]; f[98] = u.searchlightDir[2]; f[99] = u.cloudDensity;

    this.device.queue.writeBuffer(this.frameUniformBuffer, 0, f);
  }

  renderFrame(
    uniforms: FrameUniforms,
    worldObjects: readonly RenderObject[],
    viewModelObjects: readonly RenderObject[],
    particles: Float32Array,
    particleCount: number,
  ): void {
    if (!this.depthView || !this.oceanMesh) return;

    this.writeFrameUniforms(uniforms);

    // Upload per-object dynamic uniforms upfront
    let slot = 0;
    const uploadObj = (ro: RenderObject): number => {
      if (slot >= MAX_DRAW_OBJECTS) return -1;
      const o = this.objScratch;
      o.set(ro.modelMatrix, 0);
      o[16] = ro.tint[0];
      o[17] = ro.tint[1];
      o[18] = ro.tint[2];
      o[19] = ro.tint[3];
      o[20] = ro.emissiveBoost;
      o[21] = ro.isViewModel ? 1 : 0;
      o[22] = 0;
      o[23] = 0;
      const byteOffset = slot * OBJECT_UNIFORM_STRIDE;
      this.device.queue.writeBuffer(this.objectUniformBuffer, byteOffset, o, 0, 24);
      slot++;
      return byteOffset;
    };

    const worldOffsets: { entry: GPUMeshEntry; offset: number }[] = [];
    for (const ro of worldObjects) {
      const entry = this.meshes.get(ro.meshId);
      if (!entry) continue;
      const off = uploadObj(ro);
      if (off >= 0) worldOffsets.push({ entry, offset: off });
    }

    const vmOffsets: { entry: GPUMeshEntry; offset: number }[] = [];
    for (const ro of viewModelObjects) {
      const entry = this.meshes.get(ro.meshId);
      if (!entry) continue;
      const off = uploadObj(ro);
      if (off >= 0) vmOffsets.push({ entry, offset: off });
    }

    const clampedParticles = Math.min(particleCount, MAX_PARTICLES);
    if (clampedParticles > 0) {
      this.device.queue.writeBuffer(
        this.particleInstanceBuffer,
        0,
        particles,
        0,
        clampedParticles * 8,
      );
    }

    const colorView = this.context.getCurrentTexture().createView();
    const encoder = this.device.createCommandEncoder();

    // Pass 1: Sky + Gerstner Ocean + World Objects + Particles
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: colorView,
          clearValue: { r: 0.02, g: 0.05, b: 0.09, a: uniforms.arTransparentSky ? 0 : 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
      depthStencilAttachment: {
        view: this.depthView,
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });

    // Sky
    pass.setPipeline(this.skyPipeline);
    pass.setBindGroup(0, this.frameBindGroup);
    pass.draw(3);

    // Gerstner Ocean
    pass.setPipeline(this.oceanPipeline);
    pass.setBindGroup(0, this.frameBindGroup);
    pass.setVertexBuffer(0, this.oceanMesh.vertexBuffer);
    pass.setIndexBuffer(this.oceanMesh.indexBuffer, 'uint32');
    pass.drawIndexed(this.oceanMesh.indexCount);

    // World meshes
    pass.setPipeline(this.meshPipeline);
    pass.setBindGroup(0, this.frameBindGroup);
    pass.setBindGroup(2, this.materialBindGroup);
    for (const item of worldOffsets) {
      pass.setBindGroup(1, this.objectBindGroup, [item.offset]);
      pass.setVertexBuffer(0, item.entry.vertexBuffer);
      pass.setIndexBuffer(item.entry.indexBuffer, 'uint32');
      pass.drawIndexed(item.entry.indexCount);
    }

    // Particles
    if (clampedParticles > 0) {
      pass.setPipeline(this.particlePipeline);
      pass.setBindGroup(0, this.frameBindGroup);
      pass.setVertexBuffer(0, this.particleInstanceBuffer);
      pass.draw(6, clampedParticles);
    }

    pass.end();

    // Pass 2: First-person viewmodels with cleared depth buffer so tools never clip into raft
    if (vmOffsets.length > 0) {
      const vmPass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: colorView,
            loadOp: 'load',
            storeOp: 'store',
          },
        ],
        depthStencilAttachment: {
          view: this.depthView,
          depthClearValue: 1.0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      vmPass.setPipeline(this.meshPipeline);
      vmPass.setBindGroup(0, this.frameBindGroup);
      vmPass.setBindGroup(2, this.materialBindGroup);
      for (const item of vmOffsets) {
        vmPass.setBindGroup(1, this.objectBindGroup, [item.offset]);
        vmPass.setVertexBuffer(0, item.entry.vertexBuffer);
        vmPass.setIndexBuffer(item.entry.indexBuffer, 'uint32');
        vmPass.drawIndexed(item.entry.indexCount);
      }
      vmPass.end();
    }

    this.device.queue.submit([encoder.finish()]);
  }

  dispose(): void {
    this.depthTexture?.destroy();
    this.albedoTexture.destroy();
    this.normalTexture.destroy();
    this.frameUniformBuffer.destroy();
    this.objectUniformBuffer.destroy();
    this.particleInstanceBuffer.destroy();
    if (this.oceanMesh) {
      this.oceanMesh.vertexBuffer.destroy();
      this.oceanMesh.indexBuffer.destroy();
    }
    for (const m of this.meshes.values()) {
      m.vertexBuffer.destroy();
      m.indexBuffer.destroy();
    }
    this.meshes.clear();
    this.device.destroy?.();
  }
}
