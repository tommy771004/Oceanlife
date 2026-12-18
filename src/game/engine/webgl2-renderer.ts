import { buildOceanGridMesh } from './geometry';
import { getPbrTextureAtlas } from './pbr-textures';
import type {
  FrameUniforms,
  MeshGeometry,
  OceanRenderBackend,
  RenderObject,
} from './render-types';
import type { QualityLevel } from '../survival';

const MAX_PARTICLES = 900;

const SKY_VS = `#version 300 es
precision highp float;
out vec2 vNdc;
void main() {
  vec2 pts[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  vec2 p = pts[gl_VertexID];
  vNdc = p;
  gl_Position = vec4(p, 0.9999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 outColor;

uniform mat4 uView;
uniform mat4 uProj;
uniform vec4 uCameraPos;   // xyz, w=time
uniform vec4 uCameraRight; // xyz, w=storm
uniform vec4 uCameraUp;    // xyz, w=lightning
uniform vec4 uSunDir;      // xyz, w=arTransparent
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec4 uFogColor; // rgb, w=fogIntensity
uniform vec3 uStage3;   // x=altitude, y=cloudDensity, z=acidIntensity

vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 agxToneMap(vec3 val) {
  const mat3 agxMat = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxInv = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  vec3 c = agxMat * max(val, vec3(0.0));
  c = clamp(log2(max(c, vec3(1e-6))), -12.47393, 4.026069);
  c = (c + 12.47393) / 16.5;
  c = clamp(agxInv * agxContrast(c), 0.0, 1.0);
  vec3 luma = vec3(dot(c, vec3(0.2126, 0.7152, 0.0722)));
  c = pow(c, vec3(1.06));
  return clamp(mix(luma, c, 1.10), 0.0, 1.0);
}

float hash21(vec2 p) {
  vec2 q = fract(p * vec2(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

float noise2d(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbmCloud(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * noise2d(p);
    p = rot * p * 2.04 + vec2(4.7, 2.3);
    a *= 0.5;
  }
  return v;
}

void main() {
  if (uSunDir.w > 0.5) {
    outColor = vec4(0.0);
    return;
  }
  float invX = 1.0 / max(abs(uProj[0][0]), 0.001);
  float invY = 1.0 / max(abs(uProj[1][1]), 0.001);
  vec3 viewDir = normalize(vec3(vNdc.x * invX, vNdc.y * invY, -1.0));
  vec3 camFwd = -vec3(uView[0][2], uView[1][2], uView[2][2]);
  vec3 worldDir = normalize(uCameraRight.xyz * viewDir.x + uCameraUp.xyz * viewDir.y + camFwd * (-viewDir.z));

  float elev = clamp(worldDir.y, 0.0, 1.0);
  vec3 col = mix(uSkyZenith, uSkyHorizon, pow(1.0 - elev, 2.35));

  vec3 sunDir = normalize(uSunDir.xyz);
  float sunDot = max(dot(worldDir, sunDir), 0.0);
  float storm = uCameraRight.w;
  // Golden crepuscular sun-break glow piercing moody maritime cloud cover
  float warmBreak = pow(sunDot, 5.0) * 0.42 + pow(sunDot, 22.0) * 0.68;
  float disc = smoothstep(0.9968, 0.9993, sunDot) * (1.0 - storm * 0.82);
  col += uSunColor * (warmBreak * mix(0.85, 0.42, storm) + disc * 2.4);

  // Dramatic 5-octave domain-warped storm cloud canopy with sunlit silver-gold rims
  if (worldDir.y > 0.008) {
    vec2 wind = vec2(uCameraPos.w * 0.016, uCameraPos.w * 0.008);
    vec2 uv = worldDir.xz / (worldDir.y + 0.19) * 1.18 + wind;
    float warp = fbmCloud(uv * 1.25 + vec2(2.1, -1.7));
    float density = fbmCloud(uv * 2.1 + vec2(warp * 1.35, -warp * 0.95));
    float detail = fbmCloud(uv * 4.4 - wind * 1.6);
    float cloud = density * 0.74 + detail * 0.26;
    float cover = mix(0.38, 0.22, storm);
    float cMask = smoothstep(cover, cover + 0.36, cloud) * smoothstep(0.008, 0.16, worldDir.y);

    // Deep charcoal storm cloud bellies + warm silver-gold sunlit cloud rims (high contrast!)
    float edgeLight = clamp((1.0 - smoothstep(0.40, 0.80, cloud)) * 0.62 + pow(sunDot, 2.8) * 0.85, 0.0, 1.0);
    vec3 bellyCol = mix(uSkyZenith * 0.58, vec3(0.028, 0.042, 0.056), 0.62 + storm * 0.30);
    vec3 rimCol = mix(uSkyHorizon * 1.18, uSunColor * 0.52 + vec3(0.14, 0.11, 0.07), 0.60);
    vec3 cloudCol = mix(bellyCol, rimCol, edgeLight * mix(0.90, 0.52, storm));
    cloudCol += uCameraUp.w * vec3(0.75, 0.85, 1.0) * (0.45 + detail * 0.55);
    col = mix(col, cloudCol, cMask * mix(0.88, 0.96, storm));
  }

  // Dramatic Sea of Clouds below when soaring above 88m
  float highAlt = clamp((uStage3.x - 88.0) / 38.0, 0.0, 1.0);
  if (highAlt > 0.02 && worldDir.y < 0.08) {
    float downY = max(-worldDir.y, 0.055);
    vec2 cuv = worldDir.xz / downY * 0.42 + vec2(uCameraPos.w * 0.012, -uCameraPos.w * 0.007);
    float cn = fbmCloud(cuv * 1.9);
    float seaCloud = smoothstep(0.28, 0.76, cn);
    vec3 valleyCol = mix(uSkyZenith * 0.95, vec3(0.10, 0.14, 0.19), 0.65);
    vec3 crestCol = mix(vec3(0.46, 0.52, 0.58), uSunColor * 0.42 + vec3(0.14), clamp(sunDot * 0.65 + 0.25, 0.0, 1.0));
    vec3 cloudFloor = mix(valleyCol, crestCol, seaCloud);
    float belowMask = smoothstep(0.08, -0.16, worldDir.y) * highAlt * 0.88;
    col = mix(col, cloudFloor, belowMask);
  }

  float denseFog = uFogColor.w;
  if (denseFog > 0.01) {
    float fogShroud = smoothstep(0.58, 0.0, worldDir.y) * denseFog * 0.92;
    col = mix(col, uFogColor.rgb, clamp(fogShroud, 0.0, 0.96));
  }

  float cloudPiercing = uStage3.y;
  if (cloudPiercing > 0.01) {
    vec3 cloudWhite = mix(vec3(0.46, 0.52, 0.58), vec3(0.76, 0.78, 0.80), clamp(sunDot, 0.0, 1.0));
    col = mix(col, cloudWhite, clamp(cloudPiercing * 0.86, 0.0, 0.90));
  }

  col = agxToneMap(col * 1.12);
  outColor = vec4(col, 1.0);
}`;

const OCEAN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;

uniform mat4 uViewProj;
uniform vec4 uCameraPos;
uniform vec4 uCameraRight;
uniform vec4 uRaftPos;

out vec3 vWorldPos;
out vec3 vNormal;
out float vFoam;

void main() {
  float wx = aPos.x + uRaftPos.x;
  float wz = aPos.z + uRaftPos.z;
  float time = uCameraPos.w;
  float storm = uCameraRight.w;
  float ampScale = mix(1.0, 2.25, storm);
  float speedScale = mix(1.0, 1.35, storm);

  vec2 dirs[4] = vec2[4](vec2(0.86, 0.51), vec2(-0.42, 0.91), vec2(0.28, -0.96), vec2(-0.93, -0.36));
  float steep[4] = float[4](0.28, 0.24, 0.20, 0.16);
  float wlen[4] = float[4](26.0, 15.5, 9.2, 5.4);
  float spd[4] = float[4](1.05, 1.25, 1.48, 1.75);
  float amp[4] = float[4](0.42, 0.26, 0.14, 0.08);

  float y = 0.0;
  float dYdX = 0.0;
  float dYdZ = 0.0;
  float crest = 0.0;

  for (int i = 0; i < 4; i++) {
    float k = 6.2831853 / wlen[i];
    float c = sqrt(9.81 / k) * spd[i] * speedScale;
    float phase = k * (dirs[i].x * wx + dirs[i].y * wz) - c * time * 0.35;
    float a = amp[i] * ampScale;
    float s = sin(phase);
    float cs = cos(phase);
    y += a * (s + 0.18 * steep[i] * cs * cs);
    float sf = a * k * (cs - 0.36 * steep[i] * s * cs);
    dYdX += sf * dirs[i].x;
    dYdZ += sf * dirs[i].y;
    crest += max(0.0, s) * steep[i];
  }

  vWorldPos = vec3(wx, y, wz);
  vNormal = normalize(vec3(-dYdX, 1.0, -dYdZ));
  vFoam = clamp((crest - 0.42) * 1.8 + storm * 0.22, 0.0, 1.0);

  vec4 clip = uViewProj * vec4(vWorldPos, 1.0);
  clip.z = clip.z * 2.0 - clip.w;
  gl_Position = clip;
}`;

const OCEAN_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in float vFoam;
out vec4 outColor;

uniform vec4 uCameraPos;
uniform vec4 uCameraRight;
uniform vec4 uRaftPos;
uniform vec4 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec4 uFogColor;
uniform vec3 uAmbientColor;
uniform vec3 uCampfirePos;
uniform vec4 uSearchlightPos; // xyz, w=intensity
uniform vec3 uSearchlightDir;
uniform vec3 uStage3; // x=altitude, y=cloudDensity, z=acidIntensity

vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 agxToneMap(vec3 val) {
  const mat3 agxMat = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxInv = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  vec3 c = agxMat * max(val, vec3(0.0));
  c = clamp(log2(max(c, vec3(1e-6))), -12.47393, 4.026069);
  c = (c + 12.47393) / 16.5;
  c = clamp(agxInv * agxContrast(c), 0.0, 1.0);
  vec3 luma = vec3(dot(c, vec3(0.2126, 0.7152, 0.0722)));
  c = pow(c, vec3(1.06));
  return clamp(mix(luma, c, 1.10), 0.0, 1.0);
}

float oHash(vec2 p) {
  vec2 q = fract(p * vec2(127.1, 311.7));
  q += dot(q, q + 34.5);
  return fract(q.x * q.y);
}

float oNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(oHash(i), oHash(i + vec2(1.0, 0.0)), u.x),
    mix(oHash(i + vec2(0.0, 1.0)), oHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float oFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * oNoise(p);
    p = m * p * 2.08 + vec2(3.1, 1.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 V = normalize(uCameraPos.xyz - vWorldPos);
  float dist = length(uCameraPos.xyz - vWorldPos);
  float t = uCameraPos.w;
  float storm = uCameraRight.w;

  // Multi-scale crisp ocean chop + capillary wave normal perturbation
  vec2 p = vWorldPos.xz;
  float f1 = oFbm(p * 0.42 + vec2(t * 0.38, -t * 0.26));
  float f2 = oFbm(p * 1.15 - vec2(t * 0.62, t * 0.48) + vec2(f1 * 1.2, -f1 * 0.9));
  float r1 = sin(p.x * 1.35 + p.y * 0.92 + t * 1.8 + f1 * 2.6);
  float r2 = cos(p.x * 2.75 - p.y * 2.15 - t * 2.3 + f2 * 2.2);
  float rippleFade = 1.0 - smoothstep(14.0, 88.0, dist);
  vec3 microN = vec3(
    (f1 - 0.5) * 0.28 + (f2 - 0.5) * 0.16 + r1 * 0.055,
    0.0,
    (f2 - 0.5) * 0.26 - (f1 - 0.5) * 0.14 + r2 * 0.052
  );
  vec3 N = normalize(vNormal + microN * rippleFade * mix(1.0, 1.35, storm));

  vec3 L = normalize(uSunDir.xyz);
  vec3 H = normalize(L + V);
  float NdotV = max(dot(N, V), 0.02);
  float NdotL = max(dot(N, L), 0.0);
  float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.4);

  // Moody photorealistic deep slate-teal maritime ocean palette (linear PBR!)
  vec3 deepCol = mix(vec3(0.005, 0.022, 0.030), vec3(0.004, 0.014, 0.020), storm);
  vec3 shallowCol = mix(vec3(0.022, 0.095, 0.105), vec3(0.016, 0.058, 0.070), storm);
  float sss = pow(clamp(dot(V, -L + N * 0.65), 0.0, 1.0), 3.2) * (0.35 + vFoam * 0.95);
  vec3 waterCol = mix(deepCol, shallowCol, clamp(vWorldPos.y * 0.38 + 0.30, 0.0, 1.0)) * (uAmbientColor * 1.25 + NdotL * uSunColor * 0.34);
  waterCol += vec3(0.022, 0.125, 0.118) * uSunColor * sss * 0.42;

  // Glossy Fresnel sky & golden sun-break reflection
  vec3 reflDir = reflect(-V, N);
  vec3 skyRefl = mix(uSkyHorizon * 1.08, uSkyZenith * 0.95, clamp(pow(max(reflDir.y, 0.0), 0.72), 0.0, 1.0));
  float reflSun = pow(max(dot(reflDir, L), 0.0), 10.0) * 0.32;
  skyRefl += uSunColor * reflSun * mix(0.62, 0.25, storm);
  waterCol = mix(waterCol, skyRefl, fresnel * 0.76);

  // Dual-lobe crisp shimmering sun-glitter path across wavelets
  float sharpGlint = pow(max(dot(N, H), 0.0), mix(300.0, 86.0, storm)) * mix(1.65, 0.52, storm);
  float broadSheen = pow(max(dot(N, H), 0.0), 28.0) * mix(0.20, 0.09, storm);
  waterCol += uSunColor * (sharpGlint + broadSheen);

  if (uRaftPos.w > 0.01) {
    vec3 toFire = uCampfirePos - vWorldPos;
    float dFire = length(toFire);
    float atten = 1.0 / (1.0 + dFire * dFire * 0.38);
    float fireSpec = pow(max(dot(N, normalize(normalize(toFire) + V)), 0.0), 32.0);
    waterCol += vec3(1.0, 0.48, 0.14) * uRaftPos.w * atten * (0.20 + fireSpec * 1.45);
  }

  if (uSearchlightPos.w > 0.01) {
    vec3 toFrag = vWorldPos - uSearchlightPos.xyz;
    float dLight = length(toFrag);
    vec3 lDir = toFrag / max(dLight, 0.001);
    float spotCos = dot(lDir, normalize(uSearchlightDir));
    float spotCone = smoothstep(0.84, 0.975, spotCos);
    float spotAtten = 1.0 / (1.0 + dLight * 0.028 + dLight * dLight * 0.0009);
    vec3 spotH = normalize(-lDir + V);
    float spotSpec = pow(max(dot(N, spotH), 0.0), 42.0);
    waterCol += vec3(1.0, 0.94, 0.78) * uSearchlightPos.w * spotCone * spotAtten * (0.62 + spotSpec * 2.4);
  }

  // Tight lacy veined whitecaps & subtle hull wake
  float lacy = oFbm(p * 1.95 + vec2(f1 * 1.9, -t * 0.35));
  float vein = smoothstep(0.50, 0.78, lacy) * smoothstep(0.40, 0.72, 1.0 - abs(f2 - 0.5) * 2.0);
  float raftDist = length(vWorldPos.xz - uRaftPos.xz);
  float wakePatch = smoothstep(4.2, 1.9, raftDist) * smoothstep(1.2, 2.0, raftDist) * smoothstep(0.38, 0.76, lacy);
  float crestFoam = smoothstep(0.28, 0.80, vFoam * (0.50 + lacy * 1.05)) * (1.0 - smoothstep(38.0, 125.0, dist));
  float windStreak = smoothstep(0.64, 0.88, oFbm(vec2(p.x * 0.28 + p.y * 0.12, p.y * 1.55 - t * 0.25))) * (0.12 + storm * 0.32) * (1.0 - smoothstep(25.0, 90.0, dist));
  float foamMask = clamp(crestFoam * (0.55 + vein * 0.75) + wakePatch * 0.58 + windStreak * 0.45, 0.0, 1.0);
  vec3 foamCol = vec3(0.76, 0.82, 0.85) * (uAmbientColor * 1.45 + uSunColor * 0.36);
  waterCol = mix(waterCol, foamCol, foamMask * 0.82);

  if (uStage3.z > 0.01) {
    waterCol = mix(waterCol, vec3(0.08, 0.20, 0.09) + foamMask * vec3(0.24, 0.44, 0.12), uStage3.z * 0.52);
  }
  float highAlt = clamp((uStage3.x - 45.0) / 80.0, 0.0, 1.0);
  float baseFogDensity = mix(0.0038, 0.0120, storm) * mix(1.0, 0.20, highAlt);
  float fogDensity = mix(baseFogDensity, 0.064, uFogColor.w);
  float fogAmt = clamp(1.0 - exp(-dist * fogDensity), 0.0, 1.0);
  if (uSearchlightPos.w > 0.01 && uFogColor.w > 0.1) {
    vec3 beamDir = normalize(vWorldPos - uSearchlightPos.xyz);
    float beamAlign = smoothstep(0.88, 0.985, dot(beamDir, normalize(uSearchlightDir)));
    fogAmt *= 1.0 - beamAlign * 0.42 * smoothstep(55.0, 10.0, dist);
  }
  waterCol = mix(waterCol, uFogColor.rgb, fogAmt);
  if (uStage3.y > 0.01) {
    waterCol = mix(waterCol, vec3(0.56, 0.62, 0.68), clamp(uStage3.y * 0.86, 0.0, 0.90));
  }

  waterCol = agxToneMap(waterCol * 1.12);
  outColor = vec4(waterCol, 1.0);
}`;

const MESH_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec3 aMatProps;

uniform mat4 uViewProj;
uniform mat4 uProj;
uniform mat4 uModel;
uniform vec4 uTint;
uniform vec2 uExtra; // x=emissiveBoost, y=isViewModel

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vColor;
out vec3 vMatProps;
out vec3 vLocalPos;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vec4 clip;
  if (uExtra.y > 0.5) {
    clip = uProj * wp;
  } else {
    clip = uViewProj * wp;
  }
  clip.z = clip.z * 2.0 - clip.w;
  gl_Position = clip;
  vWorldPos = wp.xyz;
  vNormal = normalize((uModel * vec4(aNormal, 0.0)).xyz);
  vColor = aColor * uTint.rgb;
  vMatProps = aMatProps;
  vLocalPos = aPos;
}`;

const MESH_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vColor;
in vec3 vMatProps;
in vec3 vLocalPos;
out vec4 outColor;

uniform vec4 uCameraPos;
uniform vec4 uCameraRight;
uniform vec4 uRaftPos;
uniform vec4 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec4 uFogColor;
uniform vec3 uAmbientColor;
uniform vec3 uCampfirePos;
uniform vec4 uSearchlightPos;
uniform vec3 uSearchlightDir;
uniform vec3 uStage3;
uniform vec4 uTint;
uniform vec2 uExtra;
uniform sampler2D uAlbedoTex;
uniform sampler2D uNormalTex;

vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 agxToneMap(vec3 val) {
  const mat3 agxMat = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxInv = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  vec3 c = agxMat * max(val, vec3(0.0));
  c = clamp(log2(max(c, vec3(1e-6))), -12.47393, 4.026069);
  c = (c + 12.47393) / 16.5;
  c = clamp(agxInv * agxContrast(c), 0.0, 1.0);
  vec3 luma = vec3(dot(c, vec3(0.2126, 0.7152, 0.0722)));
  c = pow(c, vec3(1.06));
  return clamp(mix(luma, c, 1.10), 0.0, 1.0);
}

vec2 tileUv(vec2 uv, vec2 tileOrigin) {
  return tileOrigin + fract(uv) * 0.494 + 0.003;
}

float mHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float mNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x),
    mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Lightweight 2-wave approximation matching OCEAN_VS primary Gerstner swell for waterline wetness & foam
float approxWaveHeight(vec2 xz, float time, float storm) {
  float ampScale = mix(1.0, 2.25, storm);
  float spdScale = mix(1.0, 1.35, storm);
  float k0 = 6.2831853 / 26.0;
  float p0 = k0 * (0.86 * xz.x + 0.51 * xz.y) - sqrt(9.81 / k0) * 1.05 * spdScale * time * 0.35;
  float k1 = 6.2831853 / 15.5;
  float p1 = k1 * (-0.42 * xz.x + 0.91 * xz.y) - sqrt(9.81 / k1) * 1.25 * spdScale * time * 0.35;
  return (0.42 * (sin(p0) + 0.05 * cos(p0) * cos(p0)) + 0.26 * (sin(p1) + 0.043 * cos(p1) * cos(p1))) * ampScale;
}

// Two-octave rotated non-harmonic sample breaks repeating UV wallpaper periodicity
vec4 sampleAntiTile(sampler2D tex, vec2 uv, vec2 tileOrigin) {
  vec4 s1 = texture(tex, tileUv(uv, tileOrigin));
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  vec4 s2 = texture(tex, tileUv(rot * uv * 0.41 + vec2(0.37, 0.71), tileOrigin));
  return mix(s1, s2, 0.40);
}

void main() {
  vec3 Ng = normalize(vNormal);
  float patternId = vMatProps.z;
  // Convert vertex sRGB colors to true physical linear space
  vec3 albedo = pow(max(vColor, vec3(0.002)), vec3(2.2));
  float roughness = clamp(vMatProps.x, 0.08, 0.98);
  float metalness = clamp(vMatProps.y, 0.0, 1.0);
  bool isVM = uExtra.y > 0.5;
  float storm = uCameraRight.w;

  float auditMode = uSunDir.w;
  if (auditMode > 0.5) {
    vec3 Lc = isVM ? normalize(vec3(0.45, 0.75, 0.48)) : normalize(uSunDir.xyz);
    vec3 Vc = isVM ? normalize(-vWorldPos) : normalize(uCameraPos.xyz - vWorldPos);
    float ndl = max(dot(Ng, Lc), 0.0);
    float hemiC = Ng.y * 0.5 + 0.5;
    float rimC = pow(1.0 - max(dot(Ng, Vc), 0.02), 3.0) * 0.18;
    vec3 clay = vec3(0.40, 0.41, 0.42) * (mix(vec3(0.16, 0.19, 0.22), vec3(0.42, 0.44, 0.46), hemiC) + vec3(0.95, 0.93, 0.90) * ndl * 0.85) + vec3(rimC);
    if (auditMode > 1.5) {
      float edgeN = length(fwidth(Ng));
      float crease = smoothstep(0.12, 0.52, edgeN);
      clay = mix(clay, vec3(0.035, 0.045, 0.055), crease * 0.78);
    }
    outColor = vec4(agxToneMap(clay * 1.15), 1.0);
    return;
  }

  if (patternId >= 4.5 && patternId < 5.5) {
    float pulse = 0.88 + 0.20 * sin(uCameraPos.w * 9.5 + vLocalPos.y * 14.0);
    vec3 emCol = agxToneMap(albedo * (2.6 + uExtra.x) * pulse);
    outColor = vec4(emCol, 1.0);
    return;
  }

  // Pick atlas tile quadrant + natural non-sticker triplanar scale & gentle bump per material
  vec2 tileOrigin = vec2(0.5, 0.5);
  float uvScale = isVM ? 3.0 : 0.78;
  float bumpStrength = 0.18;
  float texAlbMix = 0.36;
  if (patternId > 0.5 && patternId < 1.5) {
    tileOrigin = vec2(0.0, 0.0); // Natural weathered driftwood
    uvScale = isVM ? 2.1 : 0.58;
    bumpStrength = 0.46;
    texAlbMix = 0.54;
  } else if (patternId >= 1.5 && patternId < 2.5) {
    tileOrigin = vec2(0.5, 0.0); // Brushed marine steel & soft patina
    uvScale = isVM ? 2.6 : 0.62;
    bumpStrength = 0.42;
    texAlbMix = 0.50;
  } else if (patternId >= 2.5 && patternId < 3.5) {
    tileOrigin = vec2(0.0, 0.5); // Fine sailcloth & braided hemp weave
    uvScale = isVM ? 4.5 : 1.15;
    bumpStrength = 0.26;
    texAlbMix = 0.38;
  } else if (patternId >= 3.5 && patternId < 4.5) {
    tileOrigin = vec2(0.5, 0.5); // Smooth organic skin / marine flesh
    uvScale = isVM ? 3.8 : 0.88;
    bumpStrength = 0.15;
    texAlbMix = 0.24;
  }

  // Anti-tiling two-octave triplanar sampling of 1024x1024 PBR Albedo+Roughness and Normal+AO
  vec3 tp = vLocalPos * uvScale;
  vec3 blend = pow(abs(Ng), vec3(4.0));
  blend /= max(blend.x + blend.y + blend.z, 0.0001);

  vec4 arX = sampleAntiTile(uAlbedoTex, tp.zy, tileOrigin);
  vec4 arY = sampleAntiTile(uAlbedoTex, tp.xz, tileOrigin);
  vec4 arZ = sampleAntiTile(uAlbedoTex, tp.xy, tileOrigin);
  vec4 arSample = arX * blend.x + arY * blend.y + arZ * blend.z;

  vec4 noX = sampleAntiTile(uNormalTex, tp.zy, tileOrigin);
  vec4 noY = sampleAntiTile(uNormalTex, tp.xz, tileOrigin);
  vec4 noZ = sampleAntiTile(uNormalTex, tp.xy, tileOrigin);
  vec3 nX = noX.xyz * 2.0 - 1.0;
  vec3 nY = noY.xyz * 2.0 - 1.0;
  vec3 nZ = noZ.xyz * 2.0 - 1.0;
  float texAO = noX.a * blend.x + noY.a * blend.y + noZ.a * blend.z;

  vec3 worldBump = vec3(
    nY.x * blend.y + nZ.x * blend.z,
    nX.y * blend.x + nZ.y * blend.z,
    nX.x * blend.x + nY.y * blend.y
  );
  vec3 N = normalize(Ng + worldBump * bumpStrength);

  // Subtle macro world-space tonal variation eliminates uniform "copy-paste" surfaces
  float macroVar = isVM ? 0.5 : mNoise(vWorldPos.xz * 0.42 + vec2(vWorldPos.y * 0.35));
  vec3 texAlbLin = pow(max(arSample.rgb, vec3(0.01)), vec3(2.2));
  if (patternId >= 5.5) {
    float wx = step(0.32, fract(vLocalPos.x * 0.85));
    float wy = step(0.38, fract(vLocalPos.y * 0.62));
    albedo *= mix(0.30, 1.04, wx * wy) * mix(vec3(1.0), texAlbLin * 1.18, 0.36);
  } else {
    albedo *= mix(vec3(1.0), texAlbLin * 1.16, texAlbMix) * (0.90 + macroVar * 0.20);
    roughness = clamp(mix(roughness, arSample.a, 0.45), 0.08, 0.96);
  }

  // Natural vertical weathering: sun-bleached salt frost on tops + usage wear + hearth soot zoning
  if (!isVM && patternId > 0.5 && patternId < 3.5) {
    float saltTop = smoothstep(0.48, 0.92, Ng.y) * smoothstep(0.20, 0.78, macroVar) * (1.0 - storm * 0.55);
    albedo = mix(albedo, albedo * 1.14 + vec3(0.024, 0.025, 0.023), saltTop * 0.34);
    // Central deck traffic polish (slightly lower roughness where survivor walks)
    float centerDist = length(vWorldPos.xz - uRaftPos.xz);
    float wearMask = smoothstep(1.4, 0.25, centerDist) * smoothstep(0.75, 0.96, Ng.y);
    roughness = mix(roughness, roughness * 0.78, wearMask * 0.5);
    // Soot / char zoning around Lv.2+ campfire grill
    if (uRaftPos.w > 0.01) {
      float sootDist = length(vWorldPos.xz - uCampfirePos.xz);
      float sootMask = smoothstep(0.95, 0.28, sootDist) * smoothstep(0.35, 0.90, Ng.y);
      albedo *= mix(1.0, 0.42, sootMask * 0.72);
      roughness = mix(roughness, 0.92, sootMask * 0.55);
    }
  }

  // Wave-coupled waterline dry-to-wet boundary (real.md §四.4: 0.3-0.8m gradient, Albedo -25..45%, Roughness 0.08..0.22)
  float waterlineFoam = 0.0;
  float wetBand = 0.0;
  if (!isVM && uStage3.x < 8.0) {
    float waterY = approxWaveHeight(vWorldPos.xz, uCameraPos.w, storm);
    float hAbove = vWorldPos.y - waterY;
    float sprayNoise = mNoise(vWorldPos.xz * 2.2 + vec2(uCameraPos.w * 0.22, -uCameraPos.w * 0.16));
    float wetHeight = 0.56 + storm * 0.24 + (sprayNoise - 0.5) * 0.16;
    wetBand = clamp((1.0 - smoothstep(-0.22, wetHeight, hAbove)) * 0.94 + storm * 0.42 * max(N.y, 0.0), 0.0, 1.0);
    albedo *= mix(1.0, 0.56, wetBand);
    roughness = mix(roughness, 0.12, wetBand);

    float foamBand = (1.0 - smoothstep(0.0, 0.20, abs(hAbove - 0.02))) * (1.0 - smoothstep(22.0, 75.0, length(uCameraPos.xyz - vWorldPos)));
    float foamN = mNoise(vWorldPos.xz * 2.8 + vec2(uCameraPos.w * 0.55, -uCameraPos.w * 0.42));
    waterlineFoam = foamBand * smoothstep(0.26, 0.76, foamN) * 0.68;
  }

  vec3 L = isVM ? normalize(vec3(0.42, 0.72, 0.55)) : normalize(uSunDir.xyz);
  vec3 V = isVM ? normalize(-vWorldPos) : normalize(uCameraPos.xyz - vWorldPos);
  vec3 H = normalize(L + V);
  float rawNdotL = dot(N, L);
  float NdotL = max(rawNdotL, 0.0);
  float NdotV = max(dot(N, V), 0.02);

  // Smooth grounded hemisphere bounce + soft crevice AO
  float hemi = N.y * 0.5 + 0.5;
  float ao = mix(0.54, 1.0, pow(clamp(hemi, 0.0, 1.0), 0.68)) * mix(0.74, 1.0, texAO);
  vec3 oceanBounce = mix(vec3(0.022, 0.058, 0.068), vec3(0.015, 0.036, 0.044), storm);
  vec3 fill = mix(oceanBounce, uAmbientColor * 1.28, hemi) * ao;

  // Bidirectional sky + ocean environment reflection (real.md §四.5: no black-hole metals!)
  vec3 R = reflect(-V, N);
  vec3 skyEnv = mix(uSkyHorizon * 0.95, uSkyZenith * 1.15, clamp(pow(max(R.y, 0.0), 0.65), 0.0, 1.0));
  skyEnv += uSunColor * pow(max(dot(R, L), 0.0), 14.0) * (1.0 - roughness * 0.72) * 0.28;
  vec3 seaEnv = mix(oceanBounce * 1.8, uSkyHorizon * 0.46, clamp(1.0 + R.y * 1.2, 0.0, 1.0));
  vec3 biEnv = mix(seaEnv, skyEnv, smoothstep(-0.18, 0.24, R.y));

  // Calibrated GGX-like Fresnel specular + dielectric glass/plastic boost
  float alpha = roughness * roughness;
  float shininess = mix(220.0, 8.0, alpha);
  bool isGlassLike = (patternId < 0.5 && roughness < 0.24);
  float f0 = isGlassLike ? 0.052 : mix(0.04, 0.92, metalness);
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - NdotV, 4.6);
  float specStrength = mix(0.32, 1.18, metalness) * (1.0 - roughness * 0.64);
  float spec = pow(max(dot(N, H), 0.0), shininess) * specStrength;
  float rim = pow(1.0 - NdotV, 3.4) * mix(0.14, 0.42, 1.0 - roughness) * ao;

  vec3 envRefl = biEnv * fresnel * mix(0.22, 1.0, 1.0 - roughness) * mix(0.72, 1.05, metalness) * ao;
  vec3 keyLight = isVM ? max(uSunColor, vec3(0.92, 0.84, 0.74)) * 0.82 : uSunColor * 0.90;

  // Warm subsurface wrap lighting for first-person bare skin (patternId == 4)
  vec3 diffuseLight = fill + keyLight * NdotL * ao;
  if (isVM && patternId >= 3.5 && patternId < 4.5) {
    float wrapNdotL = clamp((rawNdotL + 0.36) / 1.36, 0.0, 1.0);
    float sssBand = smoothstep(-0.25, 0.25, rawNdotL) * (1.0 - smoothstep(0.15, 0.65, rawNdotL));
    diffuseLight = fill + keyLight * wrapNdotL * ao + vec3(0.24, 0.08, 0.04) * keyLight * sssBand * 0.55;
  }

  vec3 diffuse = albedo * (1.0 - metalness * 0.74) * diffuseLight;
  vec3 specular = mix(vec3(1.0), albedo, metalness) * keyLight * spec;
  vec3 col = diffuse + specular + envRefl + uSkyHorizon * rim * 0.40;

  // Dedicated Clearcoat wet-sheen layer on marine creatures (shark/sea monsters) & soaked surfaces
  float coatWeight = (!isVM && patternId >= 3.5 && patternId < 4.5) ? 0.88 : wetBand * 0.55;
  if (coatWeight > 0.02) {
    float coatFresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);
    float coatSpec = pow(max(dot(N, H), 0.0), 160.0) * 0.95;
    col += (keyLight * coatSpec + biEnv * coatFresnel * 0.85) * coatWeight * ao;
  }

  if (waterlineFoam > 0.005) {
    vec3 foamCol = vec3(0.76, 0.83, 0.86) * (uAmbientColor * 1.35 + uSunColor * 0.34);
    col = mix(col, foamCol, waterlineFoam);
  }

  if (!isVM && uRaftPos.w > 0.01) {
    vec3 toFire = uCampfirePos - vWorldPos;
    float dFire = length(toFire);
    float atten = 1.0 / (1.0 + dFire * dFire * 0.20);
    float fDot = max(dot(N, normalize(toFire)), 0.18);
    col += albedo * vec3(1.0, 0.54, 0.16) * uRaftPos.w * atten * fDot * 2.2;
  }

  if (!isVM && uSearchlightPos.w > 0.01) {
    vec3 toFrag = vWorldPos - uSearchlightPos.xyz;
    float dLight = length(toFrag);
    vec3 lDir = toFrag / max(dLight, 0.001);
    float spotCos = dot(lDir, normalize(uSearchlightDir));
    float spotCone = smoothstep(0.84, 0.975, spotCos);
    float spotAtten = 1.0 / (1.0 + dLight * 0.026 + dLight * dLight * 0.0008);
    float sDot = max(dot(N, -lDir), 0.22);
    col += albedo * vec3(1.0, 0.95, 0.80) * uSearchlightPos.w * spotCone * spotAtten * sDot * 2.8;
  }

  col = mix(col, vec3(1.6, 1.45, 1.25), clamp(uTint.w, 0.0, 1.0));

  if (!isVM) {
    float dist = length(uCameraPos.xyz - vWorldPos);
    float highAlt = clamp((uStage3.x - 45.0) / 80.0, 0.0, 1.0);
    float baseFogDensity = mix(0.0038, 0.0120, storm) * mix(1.0, 0.18, highAlt);
    float fogDensity = mix(baseFogDensity, 0.068, uFogColor.w);
    float fogAmt = clamp(1.0 - exp(-dist * fogDensity), 0.0, 1.0);
    if (uSearchlightPos.w > 0.01 && uFogColor.w > 0.1) {
      vec3 beamDir = normalize(vWorldPos - uSearchlightPos.xyz);
      float beamAlign = smoothstep(0.88, 0.985, dot(beamDir, normalize(uSearchlightDir)));
      fogAmt *= 1.0 - beamAlign * 0.45 * smoothstep(55.0, 10.0, dist);
    }
    col = mix(col, uFogColor.rgb, fogAmt);
  }

  col = agxToneMap(col * 1.14);
  outColor = vec4(col, 1.0);
}`;

const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aPosSize;
layout(location = 1) in vec4 aColor;

uniform mat4 uViewProj;
uniform vec4 uCameraRight;
uniform vec4 uCameraUp;

out vec2 vUv;
out vec4 vColor;

void main() {
  vec2 quad[6] = vec2[6](
    vec2(-0.5, -0.5), vec2(0.5, -0.5), vec2(0.5, 0.5),
    vec2(-0.5, -0.5), vec2(0.5, 0.5), vec2(-0.5, 0.5)
  );
  vec2 q = quad[gl_VertexID];
  vec3 wp = aPosSize.xyz + (uCameraRight.xyz * q.x + uCameraUp.xyz * q.y) * aPosSize.w;
  vec4 clip = uViewProj * vec4(wp, 1.0);
  clip.z = clip.z * 2.0 - clip.w;
  gl_Position = clip;
  vUv = q * 2.0;
  vColor = aColor;
}`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColor;
out vec4 outColor;
void main() {
  float d = dot(vUv, vUv);
  if (d > 1.0) discard;
  float soft = (1.0 - d) * (1.0 - d);
  outColor = vec4(vColor.rgb, vColor.a * soft);
}`;

interface GLMeshEntry {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  indexCount: number;
}

export class WebGL2OceanRenderer implements OceanRenderBackend {
  readonly kind = 'webgl2' as const;
  readonly isSoftwareFallback: boolean;

  private gl: WebGL2RenderingContext;
  private canvas: HTMLCanvasElement;
  private skyProg: WebGLProgram;
  private oceanProg: WebGLProgram;
  private meshProg: WebGLProgram;
  private partProg: WebGLProgram;

  private emptyVao: WebGLVertexArrayObject;
  private particleVao: WebGLVertexArrayObject;
  private particleVbo: WebGLBuffer;
  private albedoTex: WebGLTexture;
  private normalTex: WebGLTexture;

  private meshes = new Map<string, GLMeshEntry>();
  private oceanMesh: GLMeshEntry | null = null;
  private quality: QualityLevel = 'high';

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    this.isSoftwareFallback = /SwiftShader|llvmpipe|Software/i.test(rendererName);
    if (this.isSoftwareFallback) {
      this.quality = 'low';
    }

    this.skyProg = this.compileProgram(SKY_VS, SKY_FS);
    this.oceanProg = this.compileProgram(OCEAN_VS, OCEAN_FS);
    this.meshProg = this.compileProgram(MESH_VS, MESH_FS);
    this.partProg = this.compileProgram(PARTICLE_VS, PARTICLE_FS);

    const atlas = getPbrTextureAtlas();
    this.albedoTex = this.uploadAtlasTexture(atlas.size, atlas.albedoRoughness);
    this.normalTex = this.uploadAtlasTexture(atlas.size, atlas.normalAo);

    const emptyVao = gl.createVertexArray();
    const partVao = gl.createVertexArray();
    const partVbo = gl.createBuffer();
    if (!emptyVao || !partVao || !partVbo) {
      throw new Error('Failed to initialize WebGL2 buffers');
    }
    this.emptyVao = emptyVao;
    this.particleVao = partVao;
    this.particleVbo = partVbo;

    gl.bindVertexArray(partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_PARTICLES * 32, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);

    this.rebuildOceanMesh();
  }

  private uploadAtlasTexture(size: number, pixels: Uint8Array): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('Texture alloc failed');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  static tryCreate(canvas: HTMLCanvasElement): WebGL2OceanRenderer | null {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;
    try {
      return new WebGL2OceanRenderer(canvas, gl);
    } catch {
      return null;
    }
  }

  private compileShader(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const s = gl.createShader(type);
    if (!s) throw new Error('Shader alloc failed');
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error(`GLSL error: ${log}`);
    }
    return s;
  }

  private compileProgram(vsSrc: string, fsSrc: string): WebGLProgram {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    if (!prog) throw new Error('Program alloc failed');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`Program link error: ${log}`);
    }
    return prog;
  }

  private createGLMesh(geom: MeshGeometry): GLMeshEntry {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) throw new Error('Mesh VAO alloc failed');

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geom.vertices, gl.STATIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 48, 36);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    return { vao, vbo, ibo, indexCount: geom.indices.length };
  }

  private rebuildOceanMesh(): void {
    const gl = this.gl;
    if (this.oceanMesh) {
      gl.deleteVertexArray(this.oceanMesh.vao);
      gl.deleteBuffer(this.oceanMesh.vbo);
      gl.deleteBuffer(this.oceanMesh.ibo);
    }
    const rings = this.isSoftwareFallback
      ? 24
      : this.quality === 'high'
        ? 58
        : this.quality === 'medium'
          ? 42
          : 28;
    const sectors = this.isSoftwareFallback
      ? 32
      : this.quality === 'high'
        ? 64
        : this.quality === 'medium'
          ? 48
          : 32;
    this.oceanMesh = this.createGLMesh(buildOceanGridMesh(rings, sectors));
  }

  setQuality(quality: QualityLevel): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.rebuildOceanMesh();
  }

  resize(width: number, height: number, dpr: number): void {
    const scale = this.isSoftwareFallback
      ? 1
      : this.quality === 'high'
        ? Math.min(dpr, 2)
        : this.quality === 'medium'
          ? Math.min(dpr, 1.35)
          : 1;
    const pw = Math.max(2, Math.floor(width * scale));
    const ph = Math.max(2, Math.floor(height * scale));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.gl.viewport(0, 0, pw, ph);
  }

  uploadMesh(meshId: string, geom: MeshGeometry): void {
    const prev = this.meshes.get(meshId);
    if (prev) {
      this.gl.deleteVertexArray(prev.vao);
      this.gl.deleteBuffer(prev.vbo);
      this.gl.deleteBuffer(prev.ibo);
    }
    this.meshes.set(meshId, this.createGLMesh(geom));
  }

  renderFrame(
    u: FrameUniforms,
    worldObjects: readonly RenderObject[],
    viewModelObjects: readonly RenderObject[],
    particles: Float32Array,
    particleCount: number,
  ): void {
    const gl = this.gl;
    if (!this.oceanMesh) return;

    gl.clearColor(0.02, 0.05, 0.09, u.arTransparentSky ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Sky
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.skyProg, 'uView'), false, u.viewMatrix);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.skyProg, 'uProj'), false, u.projectionMatrix);
    gl.uniform4f(gl.getUniformLocation(this.skyProg, 'uCameraPos'), u.cameraPos[0], u.cameraPos[1], u.cameraPos[2], u.time);
    gl.uniform4f(gl.getUniformLocation(this.skyProg, 'uCameraRight'), u.cameraRight[0], u.cameraRight[1], u.cameraRight[2], u.stormIntensity);
    gl.uniform4f(gl.getUniformLocation(this.skyProg, 'uCameraUp'), u.cameraUp[0], u.cameraUp[1], u.cameraUp[2], u.lightningFlash);
    gl.uniform4f(gl.getUniformLocation(this.skyProg, 'uSunDir'), u.sunDir[0], u.sunDir[1], u.sunDir[2], u.arTransparentSky ? 1 : 0);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uSunColor'), u.sunColor);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uSkyZenith'), u.skyZenith);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uSkyHorizon'), u.skyHorizon);
    gl.uniform4f(gl.getUniformLocation(this.skyProg, 'uFogColor'), u.fogColor[0], u.fogColor[1], u.fogColor[2], u.fogIntensity);
    gl.uniform3f(gl.getUniformLocation(this.skyProg, 'uStage3'), u.altitude, u.cloudDensity, u.acidIntensity);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Ocean
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.oceanProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.oceanProg, 'uViewProj'), false, u.viewProjection);
    gl.uniform4f(gl.getUniformLocation(this.oceanProg, 'uCameraPos'), u.cameraPos[0], u.cameraPos[1], u.cameraPos[2], u.time);
    gl.uniform4f(gl.getUniformLocation(this.oceanProg, 'uCameraRight'), u.cameraRight[0], u.cameraRight[1], u.cameraRight[2], u.stormIntensity);
    gl.uniform4f(gl.getUniformLocation(this.oceanProg, 'uRaftPos'), u.raftPos[0], u.raftPos[1], u.raftPos[2], u.campfireIntensity);
    gl.uniform4f(gl.getUniformLocation(this.oceanProg, 'uSunDir'), u.sunDir[0], u.sunDir[1], u.sunDir[2], 0);
    gl.uniform3fv(gl.getUniformLocation(this.oceanProg, 'uSunColor'), u.sunColor);
    gl.uniform3fv(gl.getUniformLocation(this.oceanProg, 'uSkyZenith'), u.skyZenith);
    gl.uniform3fv(gl.getUniformLocation(this.oceanProg, 'uSkyHorizon'), u.skyHorizon);
    gl.uniform4f(gl.getUniformLocation(this.oceanProg, 'uFogColor'), u.fogColor[0], u.fogColor[1], u.fogColor[2], u.fogIntensity);
    gl.uniform3fv(gl.getUniformLocation(this.oceanProg, 'uAmbientColor'), u.ambientColor);
    gl.uniform3fv(gl.getUniformLocation(this.oceanProg, 'uCampfirePos'), u.campfirePos);
    gl.uniform4f(gl.getUniformLocation(this.oceanProg, 'uSearchlightPos'), u.searchlightPos[0], u.searchlightPos[1], u.searchlightPos[2], u.searchlightIntensity);
    gl.uniform3fv(gl.getUniformLocation(this.oceanProg, 'uSearchlightDir'), u.searchlightDir);
    gl.uniform3f(gl.getUniformLocation(this.oceanProg, 'uStage3'), u.altitude, u.cloudDensity, u.acidIntensity);
    gl.bindVertexArray(this.oceanMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.oceanMesh.indexCount, gl.UNSIGNED_INT, 0);

    // 3. World Meshes
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(this.meshProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.meshProg, 'uViewProj'), false, u.viewProjection);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.meshProg, 'uProj'), false, u.projectionMatrix);
    gl.uniform4f(gl.getUniformLocation(this.meshProg, 'uCameraPos'), u.cameraPos[0], u.cameraPos[1], u.cameraPos[2], u.time);
    gl.uniform4f(gl.getUniformLocation(this.meshProg, 'uCameraRight'), u.cameraRight[0], u.cameraRight[1], u.cameraRight[2], u.stormIntensity);
    gl.uniform4f(gl.getUniformLocation(this.meshProg, 'uRaftPos'), u.raftPos[0], u.raftPos[1], u.raftPos[2], u.campfireIntensity);
    gl.uniform4f(gl.getUniformLocation(this.meshProg, 'uSunDir'), u.sunDir[0], u.sunDir[1], u.sunDir[2], u.auditMode ?? 0);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uSunColor'), u.sunColor);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uSkyZenith'), u.skyZenith);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uSkyHorizon'), u.skyHorizon);
    gl.uniform4f(gl.getUniformLocation(this.meshProg, 'uFogColor'), u.fogColor[0], u.fogColor[1], u.fogColor[2], u.fogIntensity);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uAmbientColor'), u.ambientColor);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uCampfirePos'), u.campfirePos);
    gl.uniform4f(gl.getUniformLocation(this.meshProg, 'uSearchlightPos'), u.searchlightPos[0], u.searchlightPos[1], u.searchlightPos[2], u.searchlightIntensity);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uSearchlightDir'), u.searchlightDir);
    gl.uniform3f(gl.getUniformLocation(this.meshProg, 'uStage3'), u.altitude, u.cloudDensity, u.acidIntensity);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.albedoTex);
    gl.uniform1i(gl.getUniformLocation(this.meshProg, 'uAlbedoTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.normalTex);
    gl.uniform1i(gl.getUniformLocation(this.meshProg, 'uNormalTex'), 1);

    const locModel = gl.getUniformLocation(this.meshProg, 'uModel');
    const locTint = gl.getUniformLocation(this.meshProg, 'uTint');
    const locExtra = gl.getUniformLocation(this.meshProg, 'uExtra');

    const drawList = (list: readonly RenderObject[]) => {
      for (const ro of list) {
        const entry = this.meshes.get(ro.meshId);
        if (!entry) continue;
        gl.uniformMatrix4fv(locModel, false, ro.modelMatrix);
        gl.uniform4fv(locTint, ro.tint);
        gl.uniform2f(locExtra, ro.emissiveBoost, ro.isViewModel ? 1 : 0);
        gl.bindVertexArray(entry.vao);
        gl.drawElements(gl.TRIANGLES, entry.indexCount, gl.UNSIGNED_INT, 0);
      }
    };

    drawList(worldObjects);

    // 4. Particles
    const clampedP = Math.min(particleCount, MAX_PARTICLES);
    if (clampedP > 0) {
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(this.partProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.partProg, 'uViewProj'), false, u.viewProjection);
      gl.uniform4f(gl.getUniformLocation(this.partProg, 'uCameraRight'), u.cameraRight[0], u.cameraRight[1], u.cameraRight[2], 0);
      gl.uniform4f(gl.getUniformLocation(this.partProg, 'uCameraUp'), u.cameraUp[0], u.cameraUp[1], u.cameraUp[2], 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, particles.subarray(0, clampedP * 8));
      gl.bindVertexArray(this.particleVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, clampedP);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // 5. First-Person Viewmodels (cleared depth pass)
    if (viewModelObjects.length > 0) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.CULL_FACE);
      gl.useProgram(this.meshProg);
      drawList(viewModelObjects);
    }

    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.skyProg);
    gl.deleteProgram(this.oceanProg);
    gl.deleteProgram(this.meshProg);
    gl.deleteProgram(this.partProg);
    gl.deleteTexture(this.albedoTex);
    gl.deleteTexture(this.normalTex);
    gl.deleteVertexArray(this.emptyVao);
    gl.deleteVertexArray(this.particleVao);
    gl.deleteBuffer(this.particleVbo);
    if (this.oceanMesh) {
      gl.deleteVertexArray(this.oceanMesh.vao);
      gl.deleteBuffer(this.oceanMesh.vbo);
      gl.deleteBuffer(this.oceanMesh.ibo);
    }
    for (const m of this.meshes.values()) {
      gl.deleteVertexArray(m.vao);
      gl.deleteBuffer(m.vbo);
      gl.deleteBuffer(m.ibo);
    }
    this.meshes.clear();
  }
}
