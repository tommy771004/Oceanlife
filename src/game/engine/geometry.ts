import type { MeshGeometry } from './render-types';

/**
 * Pattern IDs interpreted by WGSL & GLSL fragment shaders:
 * 0 = smooth / plain
 * 1 = weathered wood grain
 * 2 = pitted sea-rusted metal
 * 3 = woven canvas / rope
 * 4 = mottled shark / organic skin
 * 5 = warm glowing ember / flame / eye
 * 6 = ruined concrete / glass skyline
 */
class MeshBuilder {
  private verts: number[] = [];
  private indices: number[] = [];
  private maxRadiusSq = 0;

  private pushVertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    r: number,
    g: number,
    b: number,
    roughness: number,
    metalness: number,
    patternId: number,
  ): number {
    const idx = this.verts.length / 12;
    this.verts.push(x, y, z, nx, ny, nz, r, g, b, roughness, metalness, patternId);
    const rSq = x * x + y * y + z * z;
    if (rSq > this.maxRadiusSq) this.maxRadiusSq = rSq;
    return idx;
  }

  addBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    color: [number, number, number],
    roughness = 0.78,
    metalness = 0.05,
    patternId = 0,
    rotY = 0,
    rotX = 0,
    rotZ = 0,
  ): void {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;

    const cY = Math.cos(rotY), sY = Math.sin(rotY);
    const cX = Math.cos(rotX), sX = Math.sin(rotX);
    const cZ = Math.cos(rotZ), sZ = Math.sin(rotZ);

    const xform = (px: number, py: number, pz: number): [number, number, number] => {
      // Z then X then Y
      const x1 = px * cZ - py * sZ;
      const y1 = px * sZ + py * cZ;
      const z1 = pz;

      const y2 = y1 * cX - z1 * sX;
      const z2 = y1 * sX + z1 * cX;
      const x2 = x1;

      const x3 = x2 * cY + z2 * sY;
      const z3 = -x2 * sY + z2 * cY;
      return [x3, y2, z3];
    };

    const faces: { n: [number, number, number]; pts: [number, number, number][] }[] = [
      { n: [0, 1, 0], pts: [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]] },
      { n: [0, -1, 0], pts: [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]] },
      { n: [0, 0, 1], pts: [[-hx, hy, hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz]] },
      { n: [0, 0, -1], pts: [[hx, hy, -hz], [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz]] },
      { n: [1, 0, 0], pts: [[hx, hy, hz], [hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz]] },
      { n: [-1, 0, 0], pts: [[-hx, hy, -hz], [-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz]] },
    ];

    for (const f of faces) {
      const [nx, ny, nz] = xform(f.n[0], f.n[1], f.n[2]);
      const base = this.verts.length / 12;
      for (const p of f.pts) {
        const [rx, ry, rz] = xform(p[0], p[1], p[2]);
        this.pushVertex(
          cx + rx,
          cy + ry,
          cz + rz,
          nx,
          ny,
          nz,
          color[0],
          color[1],
          color[2],
          roughness,
          metalness,
          patternId,
        );
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  /** Chamfered box with beveled edge catchlights — eliminates harsh 90-degree toy-block corners */
  addBeveledBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    color: [number, number, number],
    roughness = 0.78,
    metalness = 0.05,
    patternId = 0,
    bevel = 0.025,
    rotY = 0,
    rotX = 0,
    rotZ = 0,
  ): void {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const bv = Math.min(bevel, hx * 0.34, hy * 0.34, hz * 0.34);
    if (bv < 0.002) {
      this.addBox(cx, cy, cz, sx, sy, sz, color, roughness, metalness, patternId, rotY, rotX, rotZ);
      return;
    }

    const ix = hx - bv;
    const iy = hy - bv;
    const iz = hz - bv;

    const cY = Math.cos(rotY), sY = Math.sin(rotY);
    const cX = Math.cos(rotX), sX = Math.sin(rotX);
    const cZ = Math.cos(rotZ), sZ = Math.sin(rotZ);

    const xform = (px: number, py: number, pz: number): [number, number, number] => {
      const x1 = px * cZ - py * sZ;
      const y1 = px * sZ + py * cZ;
      const y2 = y1 * cX - pz * sX;
      const z2 = y1 * sX + pz * cX;
      return [x1 * cY + z2 * sY, y2, -x1 * sY + z2 * cY];
    };

    const pushQuad = (pts: [number, number, number][], n: [number, number, number]): void => {
      const nLen = Math.hypot(n[0], n[1], n[2]) || 1;
      const [nx, ny, nz] = xform(n[0] / nLen, n[1] / nLen, n[2] / nLen);
      const base = this.verts.length / 12;
      for (const p of pts) {
        const [rx, ry, rz] = xform(p[0], p[1], p[2]);
        this.pushVertex(
          cx + rx, cy + ry, cz + rz,
          nx, ny, nz,
          color[0], color[1], color[2],
          roughness, metalness, patternId,
        );
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    const pushTri = (pts: [number, number, number][], n: [number, number, number]): void => {
      const nLen = Math.hypot(n[0], n[1], n[2]) || 1;
      const [nx, ny, nz] = xform(n[0] / nLen, n[1] / nLen, n[2] / nLen);
      const base = this.verts.length / 12;
      for (const p of pts) {
        const [rx, ry, rz] = xform(p[0], p[1], p[2]);
        this.pushVertex(
          cx + rx, cy + ry, cz + rz,
          nx, ny, nz,
          color[0], color[1], color[2],
          roughness, metalness, patternId,
        );
      }
      this.indices.push(base, base + 1, base + 2);
    };

    // 6 main inset faces
    pushQuad([[-ix, hy, -iz], [-ix, hy, iz], [ix, hy, iz], [ix, hy, -iz]], [0, 1, 0]);
    pushQuad([[-ix, -hy, iz], [-ix, -hy, -iz], [ix, -hy, -iz], [ix, -hy, iz]], [0, -1, 0]);
    pushQuad([[-ix, iy, hz], [-ix, -iy, hz], [ix, -iy, hz], [ix, iy, hz]], [0, 0, 1]);
    pushQuad([[ix, iy, -hz], [ix, -iy, -hz], [-ix, -iy, -hz], [-ix, iy, -hz]], [0, 0, -1]);
    pushQuad([[hx, iy, iz], [hx, -iy, iz], [hx, -iy, -iz], [hx, iy, -iz]], [1, 0, 0]);
    pushQuad([[-hx, iy, -iz], [-hx, -iy, -iz], [-hx, -iy, iz], [-hx, iy, iz]], [-1, 0, 0]);

    // 12 chamfered edge strips (45-degree normals catch subtle natural rim highlights)
    // Top 4 bevels
    pushQuad([[-ix, hy, iz], [-ix, iy, hz], [ix, iy, hz], [ix, hy, iz]], [0, 1, 1]);
    pushQuad([[ix, hy, -iz], [ix, iy, -hz], [-ix, iy, -hz], [-ix, hy, -iz]], [0, 1, -1]);
    pushQuad([[ix, hy, iz], [hx, iy, iz], [hx, iy, -iz], [ix, hy, -iz]], [1, 1, 0]);
    pushQuad([[-ix, hy, -iz], [-hx, iy, -iz], [-hx, iy, iz], [-ix, hy, iz]], [-1, 1, 0]);
    // Bottom 4 bevels
    pushQuad([[-ix, -iy, hz], [-ix, -hy, iz], [ix, -hy, iz], [ix, -iy, hz]], [0, -1, 1]);
    pushQuad([[ix, -iy, -hz], [ix, -hy, -iz], [-ix, -hy, -iz], [-ix, -iy, -hz]], [0, -1, -1]);
    pushQuad([[hx, -iy, iz], [ix, -hy, iz], [ix, -hy, -iz], [hx, -iy, -iz]], [1, -1, 0]);
    pushQuad([[-hx, -iy, -iz], [-ix, -hy, -iz], [-ix, -hy, iz], [-hx, -iy, iz]], [-1, -1, 0]);
    // Vertical 4 corner bevels
    pushQuad([[ix, iy, hz], [ix, -iy, hz], [hx, -iy, iz], [hx, iy, iz]], [1, 0, 1]);
    pushQuad([[-hx, iy, iz], [-hx, -iy, iz], [-ix, -iy, hz], [-ix, iy, hz]], [-1, 0, 1]);
    pushQuad([[hx, iy, -iz], [hx, -iy, -iz], [ix, -iy, -hz], [ix, iy, -hz]], [1, 0, -1]);
    pushQuad([[-ix, iy, -hz], [-ix, -iy, -hz], [-hx, -iy, -iz], [-hx, iy, -iz]], [-1, 0, -1]);

    // 8 chamfered corner triangles
    pushTri([[ix, hy, iz], [ix, iy, hz], [hx, iy, iz]], [1, 1, 1]);
    pushTri([[-ix, hy, iz], [-hx, iy, iz], [-ix, iy, hz]], [-1, 1, 1]);
    pushTri([[ix, hy, -iz], [hx, iy, -iz], [ix, iy, -hz]], [1, 1, -1]);
    pushTri([[-ix, hy, -iz], [-ix, iy, -hz], [-hx, iy, -iz]], [-1, 1, -1]);
    pushTri([[ix, -hy, iz], [hx, -iy, iz], [ix, -iy, hz]], [1, -1, 1]);
    pushTri([[-ix, -hy, iz], [-ix, -iy, hz], [-hx, -iy, iz]], [-1, -1, 1]);
    pushTri([[ix, -hy, -iz], [ix, -iy, -hz], [hx, -iy, -iz]], [1, -1, -1]);
    pushTri([[-ix, -hy, -iz], [-hx, -iy, -iz], [-ix, -iy, -hz]], [-1, -1, -1]);
  }

  addCylinder(
    cx: number,
    cy: number,
    cz: number,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    segments: number,
    color: [number, number, number],
    roughness = 0.72,
    metalness = 0.1,
    patternId = 0,
    axis: 'y' | 'x' | 'z' = 'y',
  ): void {
    const halfH = height * 0.5;
    const toAxis = (x: number, y: number, z: number): [number, number, number] => {
      if (axis === 'x') return [y, x, z];
      if (axis === 'z') return [x, z, y];
      return [x, y, z];
    };

    // Side ring
    const sideStart = this.verts.length / 12;
    const slope = (radiusBottom - radiusTop) / Math.max(height, 0.001);
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nLen = Math.hypot(ca, slope, sa);
      const [nx, ny, nz] = toAxis(ca / nLen, slope / nLen, sa / nLen);

      const [tx, ty, tz] = toAxis(ca * radiusTop, halfH, sa * radiusTop);
      const [bx, by, bz] = toAxis(ca * radiusBottom, -halfH, sa * radiusBottom);

      this.pushVertex(cx + tx, cy + ty, cz + tz, nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
      this.pushVertex(cx + bx, cy + by, cz + bz, nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
    }
    for (let i = 0; i < segments; i++) {
      const i0 = sideStart + i * 2;
      this.indices.push(i0, i0 + 1, i0 + 3, i0, i0 + 3, i0 + 2);
    }

    // Top cap
    if (radiusTop > 0.001) {
      const [nx, ny, nz] = toAxis(0, 1, 0);
      const [ccx, ccy, ccz] = toAxis(0, halfH, 0);
      const centerIdx = this.pushVertex(cx + ccx, cy + ccy, cz + ccz, nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const [px, py, pz] = toAxis(Math.cos(a) * radiusTop, halfH, Math.sin(a) * radiusTop);
        this.pushVertex(cx + px, cy + py, cz + pz, nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
      }
      for (let i = 0; i < segments; i++) {
        this.indices.push(centerIdx, centerIdx + 1 + i + 1, centerIdx + 1 + i);
      }
    }

    // Bottom cap
    if (radiusBottom > 0.001) {
      const [nx, ny, nz] = toAxis(0, -1, 0);
      const [ccx, ccy, ccz] = toAxis(0, -halfH, 0);
      const centerIdx = this.pushVertex(cx + ccx, cy + ccy, cz + ccz, nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const [px, py, pz] = toAxis(Math.cos(a) * radiusBottom, -halfH, Math.sin(a) * radiusBottom);
        this.pushVertex(cx + px, cy + py, cz + pz, nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
      }
      for (let i = 0; i < segments; i++) {
        this.indices.push(centerIdx, centerIdx + 1 + i, centerIdx + 1 + i + 1);
      }
    }
  }

  addCone(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    height: number,
    segments: number,
    color: [number, number, number],
    roughness = 0.6,
    metalness = 0.1,
    patternId = 0,
    axis: 'y' | 'x' | 'z' = 'y',
  ): void {
    this.addCylinder(cx, cy, cz, 0.002, radius, height, segments, color, roughness, metalness, patternId, axis);
  }

  addPrismFin(
    cx: number,
    cy: number,
    cz: number,
    baseLen: number,
    height: number,
    thickness: number,
    sweepBack: number,
    color: [number, number, number],
    roughness = 0.35,
    patternId = 4,
  ): void {
    // Swept dorsal/pectoral fin built from tapered boxes for crisp shading
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const len = baseLen * (1 - t * 0.72);
      const thick = thickness * (1 - t * 0.65);
      const y = cy + t * height;
      const z = cz + t * sweepBack;
      this.addBox(cx, y, z, thick, height / steps + 0.03, len, color, roughness, 0.05, patternId);
    }
  }

  /** Smooth swept tubular mesh along a 3D centerline with per-point radii (parallel transport frames, zero gaps!) */
  addTube(
    points: readonly [number, number, number][],
    radii: readonly number[] | number,
    radialSegs: number,
    closed: boolean,
    color: [number, number, number],
    roughness = 0.65,
    metalness = 0.15,
    patternId = 0,
  ): void {
    const n = points.length;
    if (n < 2) return;
    const getR = (i: number): number =>
      typeof radii === 'number' ? radii : radii[Math.min(i, radii.length - 1)];

    const tangents: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const prev = closed ? points[(i - 1 + n) % n] : points[Math.max(0, i - 1)];
      const next = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
      const tx = next[0] - prev[0];
      const ty = next[1] - prev[1];
      const tz = next[2] - prev[2];
      const len = Math.hypot(tx, ty, tz) || 1;
      tangents.push([tx / len, ty / len, tz / len]);
    }

    // Initial orthonormal frame via arbitrary non-parallel up vector
    const t0 = tangents[0];
    const ref: [number, number, number] = Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let bx = t0[1] * ref[2] - t0[2] * ref[1];
    let by = t0[2] * ref[0] - t0[0] * ref[2];
    let bz = t0[0] * ref[1] - t0[1] * ref[0];
    let bLen = Math.hypot(bx, by, bz) || 1;
    bx /= bLen; by /= bLen; bz /= bLen;

    let nx0 = by * t0[2] - bz * t0[1];
    let ny0 = bz * t0[0] - bx * t0[2];
    let nz0 = bx * t0[1] - by * t0[0];

    const ringCount = closed ? n + 1 : n;
    const startIdx = this.verts.length / 12;

    for (let ring = 0; ring < ringCount; ring++) {
      const i = ring % n;
      const p = points[i];
      const t = tangents[i];
      if (ring > 0) {
        // Project previous normal orthogonal to new tangent (parallel transport, prevents twist!)
        const dot = nx0 * t[0] + ny0 * t[1] + nz0 * t[2];
        nx0 -= dot * t[0];
        ny0 -= dot * t[1];
        nz0 -= dot * t[2];
        const nLen = Math.hypot(nx0, ny0, nz0) || 1;
        nx0 /= nLen; ny0 /= nLen; nz0 /= nLen;
        bx = t[1] * nz0 - t[2] * ny0;
        by = t[2] * nx0 - t[0] * nz0;
        bz = t[0] * ny0 - t[1] * nx0;
        bLen = Math.hypot(bx, by, bz) || 1;
        bx /= bLen; by /= bLen; bz /= bLen;
      }

      const r = getR(i);
      for (let s = 0; s <= radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const rnx = nx0 * ca + bx * sa;
        const rny = ny0 * ca + by * sa;
        const rnz = nz0 * ca + bz * sa;
        this.pushVertex(
          p[0] + rnx * r,
          p[1] + rny * r,
          p[2] + rnz * r,
          rnx,
          rny,
          rnz,
          color[0],
          color[1],
          color[2],
          roughness,
          metalness,
          patternId,
        );
      }
    }

    const stride = radialSegs + 1;
    for (let ring = 0; ring < ringCount - 1; ring++) {
      const rowA = startIdx + ring * stride;
      const rowB = startIdx + (ring + 1) * stride;
      for (let s = 0; s < radialSegs; s++) {
        this.indices.push(rowA + s, rowB + s, rowB + s + 1, rowA + s, rowB + s + 1, rowA + s + 1);
      }
    }
  }

  /** Smooth surface of revolution along y/x/z axis (profile: array of [axialOffset, radius]) */
  addLathe(
    cx: number,
    cy: number,
    cz: number,
    profile: readonly [number, number][],
    radialSegs: number,
    axis: 'y' | 'x' | 'z',
    color: [number, number, number],
    roughness = 0.6,
    metalness = 0.2,
    patternId = 0,
  ): void {
    const m = profile.length;
    if (m < 2) return;
    const toAxis = (x: number, y: number, z: number): [number, number, number] => {
      if (axis === 'x') return [y, x, z];
      if (axis === 'z') return [x, z, y];
      return [x, y, z];
    };

    const startIdx = this.verts.length / 12;
    for (let i = 0; i < m; i++) {
      const [h, r] = profile[i];
      const prev = profile[Math.max(0, i - 1)];
      const next = profile[Math.min(m - 1, i + 1)];
      const dh = next[0] - prev[0];
      const dr = next[1] - prev[1];
      // Outward radial normal orthogonal to (dr, dh)
      const nRadial = dh;
      const nAxial = -dr;
      const nLen = Math.hypot(nRadial, nAxial) || 1;
      const nr = nRadial / nLen;
      const na = nAxial / nLen;

      for (let s = 0; s <= radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const [px, py, pz] = toAxis(ca * r, h, sa * r);
        const [nx, ny, nz] = toAxis(ca * nr, na, sa * nr);
        this.pushVertex(cx + px, cy + py, cz + pz, nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < m - 1; i++) {
      const rA = startIdx + i * stride;
      const rB = startIdx + (i + 1) * stride;
      for (let s = 0; s < radialSegs; s++) {
        this.indices.push(rA + s, rA + s + 1, rB + s + 1, rA + s, rB + s + 1, rB + s);
      }
    }
  }

  /** Smooth sculpted organic ellipsoid (for rounded palms, knuckles, domes, muscles) */
  addEllipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    segsU: number,
    segsV: number,
    color: [number, number, number],
    roughness = 0.68,
    metalness = 0.04,
    patternId = 0,
  ): void {
    const startIdx = this.verts.length / 12;
    for (let v = 0; v <= segsV; v++) {
      const phi = (v / segsV) * Math.PI;
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      for (let u = 0; u <= segsU; u++) {
        const theta = (u / segsU) * Math.PI * 2;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);
        const nx = sp * ct;
        const ny = cp;
        const nz = sp * st;
        this.pushVertex(
          cx + nx * rx,
          cy + ny * ry,
          cz + nz * rz,
          nx,
          ny,
          nz,
          color[0],
          color[1],
          color[2],
          roughness,
          metalness,
          patternId,
        );
      }
    }
    const stride = segsU + 1;
    for (let v = 0; v < segsV; v++) {
      for (let u = 0; u < segsU; u++) {
        const a = startIdx + v * stride + u;
        const b = a + stride;
        this.indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }

  /** Double-sided smoothly sagging curved cloth / rainwater tarp grid */
  addDrapedGrid(
    p00: [number, number, number],
    p10: [number, number, number],
    p01: [number, number, number],
    p11: [number, number, number],
    sagY: number,
    windZ: number,
    cols: number,
    rows: number,
    color: [number, number, number],
    roughness = 0.85,
    metalness = 0.04,
    patternId = 3,
  ): void {
    const pts: [number, number, number][][] = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const rowPts: [number, number, number][] = [];
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const x = (1 - u) * (1 - v) * p00[0] + u * (1 - v) * p10[0] + (1 - u) * v * p01[0] + u * v * p11[0];
        const yBase = (1 - u) * (1 - v) * p00[1] + u * (1 - v) * p10[1] + (1 - u) * v * p01[1] + u * v * p11[1];
        const zBase = (1 - u) * (1 - v) * p00[2] + u * (1 - v) * p10[2] + (1 - u) * v * p01[2] + u * v * p11[2];
        const sag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
        const ripple = Math.sin(u * Math.PI * 3 + v * 2.1) * 0.018;
        rowPts.push([x, yBase - sag * sagY + ripple, zBase + sag * windZ + ripple * 0.7]);
      }
      pts.push(rowPts);
    }

    for (const flip of [1, -1]) {
      const startIdx = this.verts.length / 12;
      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
          const p = pts[r][c];
          const pL = pts[r][Math.max(0, c - 1)];
          const pR = pts[r][Math.min(cols, c + 1)];
          const pU = pts[Math.max(0, r - 1)][c];
          const pD = pts[Math.min(rows, r + 1)][c];
          const ux = pR[0] - pL[0], uy = pR[1] - pL[1], uz = pR[2] - pL[2];
          const vx = pD[0] - pU[0], vy = pD[1] - pU[1], vz = pD[2] - pU[2];
          let nx = (uy * vz - uz * vy) * flip;
          let ny = (uz * vx - ux * vz) * flip;
          let nz = (ux * vy - uy * vx) * flip;
          const nLen = Math.hypot(nx, ny, nz) || 1;
          nx /= nLen; ny /= nLen; nz /= nLen;
          this.pushVertex(p[0], p[1], p[2], nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
        }
      }
      const stride = cols + 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const a = startIdx + r * stride + c;
          const b = a + stride;
          if (flip > 0) {
            this.indices.push(a, b, b + 1, a, b + 1, a + 1);
          } else {
            this.indices.push(a, b + 1, b, a, a + 1, b + 1);
          }
        }
      }
    }
  }

  /** Smooth organic lofted body along Z with elliptical cross-sections and dorsal-to-belly countershading */
  addLoftedFusiform(
    rings: readonly { z: number; cy: number; rx: number; ry: number; ridgeY?: number }[],
    radialSegs: number,
    dorsalColor: [number, number, number],
    bellyColor: [number, number, number],
    roughness = 0.34,
    metalness = 0.06,
    patternId = 4,
  ): void {
    const m = rings.length;
    if (m < 2) return;
    const startIdx = this.verts.length / 12;

    for (let i = 0; i < m; i++) {
      const r = rings[i];
      const prev = rings[Math.max(0, i - 1)];
      const next = rings[Math.min(m - 1, i + 1)];
      const dz = next.z - prev.z || 0.001;
      const drx = (next.rx - prev.rx) / dz;
      const dry = (next.ry - prev.ry) / dz;
      const dcy = (next.cy - prev.cy) / dz;

      for (let s = 0; s <= radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ridge = r.ridgeY && sa > 0.6 ? r.ridgeY * Math.pow((sa - 0.6) / 0.4, 2) : 0;
        const px = ca * r.rx;
        const py = r.cy + sa * r.ry + ridge;
        const pz = r.z;

        // Smooth analytical normal on tapered elliptical surface
        const invRx = r.rx > 0.004 ? 1 / r.rx : 1;
        const invRy = r.ry > 0.004 ? 1 / r.ry : 1;
        let nx = ca * invRx;
        let ny = sa * invRy;
        let nz = -(ca * drx * invRx + (sa * dry + dcy) * invRy) * 0.7;
        if (i === 0 && r.rx < 0.025 && r.ry < 0.025) {
          nx = ca * 0.35; ny = sa * 0.35; nz = -0.92;
        } else if (i === m - 1 && r.rx < 0.025 && r.ry < 0.025) {
          nx = ca * 0.35; ny = sa * 0.35; nz = 0.92;
        }
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen; ny /= nLen; nz /= nLen;

        // Countershading: smooth dorsal dark -> pale belly transition
        const bellyBlend = Math.max(0, Math.min(1, (-sa - 0.05) / 0.65));
        const cr = dorsalColor[0] * (1 - bellyBlend) + bellyColor[0] * bellyBlend;
        const cg = dorsalColor[1] * (1 - bellyBlend) + bellyColor[1] * bellyBlend;
        const cb = dorsalColor[2] * (1 - bellyBlend) + bellyColor[2] * bellyBlend;

        this.pushVertex(px, py, pz, nx, ny, nz, cr, cg, cb, roughness, metalness, patternId);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < m - 1; i++) {
      const rA = startIdx + i * stride;
      const rB = startIdx + (i + 1) * stride;
      for (let s = 0; s < radialSegs; s++) {
        // Outward-facing CCW winding for +Z progression with CCW (cos a, sin a) rings
        this.indices.push(rA + s, rB + s + 1, rB + s, rA + s, rA + s + 1, rB + s + 1);
      }
    }
  }

  /** Tapered hydrofoil fin lofted from base to tip along arbitrary 3D sections (auto-oriented outward winding!) */
  addAirfoilFin(
    sections: readonly {
      cx: number;
      cy: number;
      cz: number;
      chord: number;
      thickness: number;
      upX: number;
      upY: number;
      upZ: number;
    }[],
    color: [number, number, number],
    roughness = 0.32,
    metalness = 0.06,
    patternId = 4,
  ): void {
    const m = sections.length;
    if (m < 2) return;
    // 6-point streamlined hydrofoil loop in (chord along Z, thickness along section normal 'up')
    const profile: readonly [number, number][] = [
      [-0.50, 0.0],
      [-0.18, 0.50],
      [0.24, 0.30],
      [0.50, 0.0],
      [0.24, -0.30],
      [-0.18, -0.50],
    ];
    const pCount = profile.length;
    const startIdx = this.verts.length / 12;

    for (let i = 0; i < m; i++) {
      const s = sections[i];
      const uLen = Math.hypot(s.upX, s.upY, s.upZ) || 1;
      const ux = s.upX / uLen, uy = s.upY / uLen, uz = s.upZ / uLen;
      for (let k = 0; k <= pCount; k++) {
        const [lz, lt] = profile[k % pCount];
        const px = s.cx + ux * (lt * s.thickness);
        const py = s.cy + uy * (lt * s.thickness);
        const pz = s.cz + lz * s.chord + uz * (lt * s.thickness);

        let nx = ux * (lt === 0 ? 0 : Math.sign(lt));
        let ny = uy * (lt === 0 ? 0 : Math.sign(lt));
        let nz = lz < -0.4 ? -1 : lz > 0.4 ? 1 : lz * 0.25 + uz * (lt === 0 ? 0 : Math.sign(lt));
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen; ny /= nLen; nz /= nLen;

        this.pushVertex(px, py, pz, nx, ny, nz, color[0], color[1], color[2], roughness, metalness, patternId);
      }
    }

    const stride = pCount + 1;
    const v = this.verts;
    for (let i = 0; i < m - 1; i++) {
      const rA = startIdx + i * stride;
      const rB = startIdx + (i + 1) * stride;
      for (let k = 0; k < pCount; k++) {
        const i0 = rA + k;
        const i1 = rB + k;
        const i2 = rB + k + 1;
        const i3 = rA + k + 1;
        // Orient each quad strictly outward by comparing geometric normal to average vertex normal
        const ax = v[i1 * 12] - v[i0 * 12], ay = v[i1 * 12 + 1] - v[i0 * 12 + 1], az = v[i1 * 12 + 2] - v[i0 * 12 + 2];
        const bx = v[i2 * 12] - v[i0 * 12], by = v[i2 * 12 + 1] - v[i0 * 12 + 1], bz = v[i2 * 12 + 2] - v[i0 * 12 + 2];
        const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
        const nx = v[i0 * 12 + 3] + v[i1 * 12 + 3] + v[i2 * 12 + 3] + v[i3 * 12 + 3];
        const ny = v[i0 * 12 + 4] + v[i1 * 12 + 4] + v[i2 * 12 + 4] + v[i3 * 12 + 4];
        const nz = v[i0 * 12 + 5] + v[i1 * 12 + 5] + v[i2 * 12 + 5] + v[i3 * 12 + 5];
        if (cx * nx + cy * ny + cz * nz >= 0) {
          this.indices.push(i0, i1, i2, i0, i2, i3);
        } else {
          this.indices.push(i0, i2, i1, i0, i3, i2);
        }
      }
    }
  }

  build(): MeshGeometry {
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint32Array(this.indices),
      boundingRadius: Math.sqrt(this.maxRadiusSq) || 1,
    };
  }
}

/**
 * Generates radial-concentrated ocean mesh around (0, 0, 0) up to 240m.
 * High vertex density near the raft for crisp Gerstner waves, smooth LOD falloff toward horizon.
 */
export function buildOceanGridMesh(rings: number, sectors: number): MeshGeometry {
  const verts: number[] = [];
  const indices: number[] = [];

  // Center vertex
  verts.push(0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0);

  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    // Non-linear radial distribution: dense near raft (0..35m), stretched toward 260m horizon
    const radius = 260.0 * Math.pow(t, 2.35);
    for (let s = 0; s < sectors; s++) {
      const a = (s / sectors) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      verts.push(x, 0, z, 0, 1, 0, t, 0, 0, 0, 0, 0);
    }
  }

  // First ring fan
  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    indices.push(0, 1 + next, 1 + s);
  }

  // Concentric rings
  for (let r = 1; r < rings; r++) {
    const innerStart = 1 + (r - 1) * sectors;
    const outerStart = 1 + r * sectors;
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      const i0 = innerStart + s;
      const i1 = innerStart + next;
      const o0 = outerStart + s;
      const o1 = outerStart + next;
      indices.push(i0, i1, o1, i0, o1, o0);
    }
  }

  return {
    vertices: new Float32Array(verts),
    indices: new Uint32Array(indices),
    boundingRadius: 270,
  };
}

export function buildRaftLv1Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const darkWood: [number, number, number] = [0.23, 0.16, 0.11];
  const ropeCol: [number, number, number] = [0.58, 0.47, 0.31];
  const blueBarrel: [number, number, number] = [0.14, 0.30, 0.49];
  const yellowBarrel: [number, number, number] = [0.62, 0.48, 0.18];
  const ironCol: [number, number, number] = [0.27, 0.26, 0.25];
  const rustIron: [number, number, number] = [0.38, 0.25, 0.18];

  // Realistic corrugated steel 55-gallon oil drum lathe profile (crisp flat end-heads + rolled chimes!)
  const barrelProfile: [number, number][] = [
    [-0.58, 0.01], [-0.58, 0.275], [-0.57, 0.305], [-0.54, 0.328], [-0.48, 0.302],
    [-0.22, 0.302], [-0.18, 0.332], [-0.14, 0.302],
    [0.14, 0.302], [0.18, 0.332], [0.22, 0.302],
    [0.48, 0.302], [0.54, 0.328], [0.57, 0.305], [0.58, 0.275], [0.58, 0.01],
  ];

  // Strapped weathered blue & yellow ribbed steel barrels flanking both sides
  const sideBarrels: [number, number, [number, number, number]][] = [
    [-1.46, -0.82, blueBarrel],
    [-1.46, 0.52, blueBarrel],
    [1.46, -0.82, blueBarrel],
    [1.46, 0.52, yellowBarrel],
  ];
  for (const [bx, bz, col] of sideBarrels) {
    b.addLathe(bx, -0.04, bz, barrelProfile, 14, 'z', col, 0.42, 0.62, 2);
    // Double lashed hemp rope loops binding barrels tightly to deck cross-beams
    for (const ro of [-0.32, 0.32]) {
      const loop: [number, number, number][] = [];
      for (let s = 0; s < 12; s++) {
        const a = (s / 12) * Math.PI * 2;
        loop.push([bx + Math.cos(a) * 0.324, -0.04 + Math.sin(a) * 0.324, bz + ro]);
      }
      b.addTube(loop, 0.022, 6, true, ropeCol, 0.92, 0.0, 3);
    }
    // Forged rusted iron saddle clamp anchoring top of barrel to under-beam
    const innerSide = bx < 0 ? 0.24 : -0.24;
    b.addBeveledBox(bx + innerSide, 0.14, bz, 0.14, 0.055, 0.24, rustIron, 0.52, 0.72, 2, 0.01);
  }

  // Heavy beveled cross-beams & outer longitudinal runner stringers underneath
  for (const bz of [-1.25, -0.15, 1.05]) {
    b.addBeveledBox(0, -0.04, bz, 3.24, 0.14, 0.22, darkWood, 0.86, 0.02, 1, 0.018);
  }
  for (const sx of [-1.18, 1.18]) {
    b.addBeveledBox(sx, -0.09, -0.08, 0.16, 0.11, 2.86, darkWood, 0.88, 0.02, 1, 0.016);
  }

  // 10 weathered uneven damp deck planks with chamfered edges, natural tone variation & iron nail heads
  const plankCount = 10;
  for (let i = 0; i < plankCount; i++) {
    const x = -1.35 + i * 0.30;
    const lenJitter = ((i * 37) % 5) * 0.07 - 0.12;
    const shade = 0.72 + ((i * 23) % 7) * 0.05;
    const py = 0.068 + (i % 2) * 0.008;
    b.addBeveledBox(
      x,
      py,
      (i % 3 - 1) * 0.04,
      0.268,
      0.082,
      3.14 + lenJitter,
      [0.37 * shade, 0.28 * shade, 0.20 * shade],
      0.78,
      0.02,
      1,
      0.016,
    );
    // Forged iron deck nail heads securing each plank onto fore & aft cross-beams
    for (const nz of [-1.24, 1.04]) {
      b.addCylinder(x + ((i % 2) * 0.05 - 0.025), py + 0.045, nz, 0.016, 0.018, 0.012, 6, ironCol, 0.45, 0.78, 2, 'y');
    }
  }

  // Forward & aft beveled cross-battens (trimmed to 2.74m so zero overlap into outer drums!) + raised hemp lashings
  b.addBeveledBox(0, 0.132, -1.30, 2.74, 0.058, 0.22, [0.30, 0.23, 0.16], 0.80, 0.02, 1, 0.014);
  b.addBeveledBox(0, 0.132, 1.16, 2.74, 0.054, 0.20, [0.29, 0.22, 0.15], 0.82, 0.02, 1, 0.014);
  for (const rz of [-1.14, 1.02]) {
    b.addTube(
      [
        [-1.68, 0.02, rz],
        [-1.50, 0.152, rz],
        [-0.75, 0.158, rz + 0.01],
        [0.0, 0.155, rz],
        [0.75, 0.158, rz - 0.01],
        [1.50, 0.152, rz],
        [1.68, 0.02, rz],
      ],
      0.023, 6, false, ropeCol, 0.92, 0.0, 3,
    );
  }
  // Corner diagonal lashing knots tying deck beams to barrel frames
  for (const [kx, kz] of [[-1.34, -1.26], [1.34, -1.26], [-1.34, 1.08], [1.34, 1.08]]) {
    for (const dir of [-1, 1]) {
      b.addTube(
        [[kx - 0.11, 0.168, kz - dir * 0.11], [kx, 0.184, kz], [kx + 0.11, 0.168, kz + dir * 0.11]],
        0.020, 6, false, ropeCol, 0.92, 0.0, 3,
      );
    }
  }

  // Forward-left wooden supply crate flush-grounded on skids (bottom at y=0.115 resting cleanly on planks)
  b.addBeveledBox(-0.88, 0.145, -0.94, 0.68, 0.056, 0.46, [0.26, 0.19, 0.13], 0.84, 0.02, 1, 0.012, 0.26, 0, 0);
  b.addBeveledBox(-0.88, 0.36, -0.94, 0.64, 0.39, 0.42, [0.36, 0.27, 0.18], 0.82, 0.02, 1, 0.018, 0.26, 0, 0);
  b.addBeveledBox(-0.88, 0.57, -0.94, 0.70, 0.056, 0.48, [0.31, 0.23, 0.15], 0.80, 0.02, 1, 0.014, 0.26, 0, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const ca = Math.cos(0.26), sa = Math.sin(0.26);
      const lx = sx * 0.322, lz = sz * 0.212;
      const wx = -0.88 + lx * ca + lz * sa;
      const wz = -0.94 - lx * sa + lz * ca;
      b.addBeveledBox(wx, 0.365, wz, 0.048, 0.38, 0.048, [0.25, 0.20, 0.15], 0.72, 0.14, 1, 0.008, 0.26, 0, 0);
    }
  }
  // Iron lid latch on crate front
  b.addBeveledBox(-0.82, 0.51, -0.73, 0.08, 0.12, 0.03, rustIron, 0.46, 0.72, 2, 0.006, 0.26, 0, 0);

  // Forward-left crooked organic driftwood mast post + iron collar & coiled rope lashing
  b.addTube(
    [
      [-1.32, 0.06, -1.24],
      [-1.34, 0.48, -1.25],
      [-1.31, 0.96, -1.27],
      [-1.35, 1.44, -1.26],
      [-1.33, 1.88, -1.25],
    ],
    [0.072, 0.066, 0.058, 0.052, 0.044],
    9, false, [0.30, 0.22, 0.15], 0.88, 0.02, 1,
  );
  for (let c = 0; c < 3; c++) {
    const ry = 1.48 + c * 0.042;
    const loop: [number, number, number][] = [];
    for (let s = 0; s < 10; s++) {
      const a = (s / 10) * Math.PI * 2;
      loop.push([-1.34 + Math.cos(a) * 0.068, ry, -1.26 + Math.sin(a) * 0.068]);
    }
    b.addTube(loop, 0.016, 5, true, ropeCol, 0.92, 0.0, 3);
  }
  // Leaning iron-tipped spear lashed to left post
  b.addTube(
    [[-1.08, 0.12, -1.04], [-1.14, 0.88, -1.14], [-1.20, 1.56, -1.22]],
    [0.023, 0.021, 0.018],
    7, false, [0.36, 0.26, 0.17], 0.84, 0.02, 1,
  );
  b.addLathe(-1.21, 1.66, -1.23, [[-0.10, 0.018], [-0.04, 0.044], [0.14, 0.002]], 8, 'y', [0.42, 0.26, 0.19], 0.42, 0.76, 2);

  // Forward-right makeshift sagging tarp rainwater collector + ribbed clear plastic bottle
  for (const [px, pz] of [[0.56, -1.18], [1.26, -1.18], [0.56, -0.66], [1.26, -0.66]]) {
    b.addTube([[px, 0.08, pz], [px + 0.02, 0.56, pz]], [0.029, 0.023], 7, false, darkWood, 0.88, 0.02, 1);
  }
  b.addDrapedGrid(
    [0.56, 0.52, -1.18],
    [1.26, 0.52, -1.18],
    [0.56, 0.50, -0.66],
    [1.26, 0.50, -0.66],
    0.16, 0.0, 7, 7,
    [0.21, 0.27, 0.29], 0.40, 0.08, 3,
  );
  const bottleProf: [number, number][] = [
    [-0.12, 0.004], [-0.12, 0.045], [-0.06, 0.048], [-0.01, 0.042],
    [0.04, 0.047], [0.08, 0.036], [0.105, 0.017], [0.128, 0.017], [0.128, 0.002],
  ];
  b.addLathe(0.92, 0.415, -0.92, bottleProf, 10, 'x', [0.64, 0.82, 0.90], 0.12, 0.08, 0);
  b.addCylinder(1.055, 0.415, -0.92, 0.020, 0.020, 0.024, 8, [0.76, 0.22, 0.16], 0.34, 0.05, 0, 'x');

  // Forward-right crooked driftwood Y-post with sagging drying rope & draped tattered rag
  b.addTube(
    [[1.36, 0.08, -0.82], [1.38, 0.65, -0.80], [1.35, 1.38, -0.82], [1.31, 1.62, -0.84]],
    [0.054, 0.048, 0.040, 0.030],
    8, false, [0.31, 0.24, 0.16], 0.88, 0.02, 1,
  );
  b.addTube(
    [[1.35, 1.38, -0.82], [1.44, 1.60, -0.76]],
    [0.032, 0.022],
    7, false, [0.31, 0.24, 0.16], 0.88, 0.02, 1,
  );
  b.addTube(
    [[1.35, 1.38, -0.82], [1.62, 1.33, -0.74], [1.94, 1.36, -0.66]],
    0.015, 6, false, ropeCol, 0.92, 0.0, 3,
  );
  b.addDrapedGrid(
    [1.40, 1.36, -0.80],
    [1.76, 1.33, -0.71],
    [1.42, 0.84, -0.76],
    [1.72, 0.90, -0.68],
    0.04, 0.09, 6, 6,
    [0.48, 0.44, 0.36], 0.94, 0.0, 3,
  );

  // Rear mooring stakes + beveled forged iron mooring baseplate & hanging iron ring (no sharp addBox!)
  for (const [sx, sz] of [[-1.42, 1.34], [1.42, 1.34]]) {
    b.addTube([[sx, 0.06, sz], [sx, 0.48, sz]], [0.060, 0.052], 8, false, darkWood, 0.88, 0.02, 1);
  }
  b.addBeveledBox(0, 0.172, 1.18, 0.20, 0.042, 0.16, ironCol, 0.44, 0.78, 2, 0.01);
  const ringPts: [number, number, number][] = [];
  for (let s = 0; s < 10; s++) {
    const a = (s / 10) * Math.PI * 2;
    ringPts.push([Math.cos(a) * 0.072, 0.215 + Math.sin(a) * 0.045, 1.24 + Math.sin(a) * 0.055]);
  }
  b.addTube(ringPts, 0.015, 5, true, rustIron, 0.42, 0.80, 2);

  return b.build();
}

export function buildRaftLv2Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const darkWood: [number, number, number] = [0.28, 0.20, 0.13];
  const railWood: [number, number, number] = [0.46, 0.34, 0.22];
  const ropeCol: [number, number, number] = [0.60, 0.49, 0.33];
  const steelCol: [number, number, number] = [0.33, 0.36, 0.39];
  const ironDark: [number, number, number] = [0.22, 0.23, 0.25];
  const drumBlue: [number, number, number] = [0.18, 0.34, 0.46];
  const drumRust: [number, number, number] = [0.36, 0.28, 0.22];

  // 6 corrugated steel flotation drums underneath with crisp flat end-caps, rolling hoops & iron bands
  const drumProf: [number, number][] = [
    [-0.66, 0.02], [-0.66, 0.27], [-0.65, 0.30], [-0.60, 0.328], [-0.52, 0.30],
    [-0.20, 0.30], [-0.15, 0.332], [-0.10, 0.30],
    [0.10, 0.30], [0.15, 0.332], [0.20, 0.30],
    [0.52, 0.30], [0.60, 0.328], [0.65, 0.30], [0.66, 0.27], [0.66, 0.02],
  ];
  const clampBand: [number, number][] = [[-0.045, 0.322], [-0.045, 0.344], [0.045, 0.344], [0.045, 0.322]];
  for (const bx of [-1.88, 0, 1.88]) {
    for (const bz of [-1.42, 1.42]) {
      const col = bx === 0 ? drumRust : drumBlue;
      b.addLathe(bx, -0.22, bz, drumProf, 12, 'z', col, 0.44, 0.62, 2);
      b.addLathe(bx, -0.22, bz - 0.36, clampBand, 12, 'z', ironDark, 0.46, 0.76, 2);
      b.addLathe(bx, -0.22, bz + 0.36, clampBand, 12, 'z', ironDark, 0.46, 0.76, 2);
    }
  }

  // Heavy double-layer beveled perimeter frame & crossbeams
  for (const bz of [-2.12, -0.72, 0.72, 2.12]) {
    b.addBeveledBox(0, -0.04, bz, 4.88, 0.16, 0.24, darkWood, 0.84, 0.03, 1, 0.02);
  }

  // 13 reinforced chamfered timber deck planks (4.8m x 4.8m wide deck) with plank-to-plank variation
  for (let i = 0; i < 13; i++) {
    const x = -2.22 + i * 0.37;
    const shade = 0.84 + ((i * 19) % 6) * 0.045;
    b.addBeveledBox(
      x,
      0.085 + (i % 2) * 0.005,
      0,
      0.344,
      0.108,
      4.76,
      [0.43 * shade, 0.32 * shade, 0.21 * shade],
      0.78,
      0.02,
      1,
      0.018,
    );
  }

  // Beveled steel corner reinforcement gussets
  for (const [cx, cz] of [[-2.34, -2.34], [2.34, -2.34], [-2.34, 2.34], [2.34, 2.34]]) {
    b.addBeveledBox(cx, 0.135, cz, 0.32, 0.14, 0.32, steelCol, 0.42, 0.74, 2, 0.02);
  }

  // Safety railings calibrated to 0.95m ergonomic height (posts with iron base collars + top & mid rails)
  const posts: [number, number][] = [
    [-2.28, -2.28], [2.28, -2.28], [-2.28, 0], [2.28, 0],
    [-2.28, 2.28], [0, 2.28], [2.28, 2.28], [-1.15, -2.28], [1.15, -2.28],
  ];
  for (const [px, pz] of posts) {
    b.addCylinder(px, 0.175, pz, 0.085, 0.095, 0.075, 8, ironDark, 0.44, 0.78, 2, 'y');
    b.addBeveledBox(px, 0.56, pz, 0.108, 0.84, 0.108, [0.39, 0.28, 0.18], 0.82, 0.02, 1, 0.016);
  }
  for (const ry of [0.95, 0.55]) {
    const thick = ry > 0.8 ? 0.088 : 0.056;
    b.addBeveledBox(-2.28, ry, 0, thick, thick, 4.66, railWood, 0.78, 0.02, 1, 0.014);
    b.addBeveledBox(2.28, ry, 0, thick, thick, 4.66, railWood, 0.78, 0.02, 1, 0.014);
    b.addBeveledBox(0, ry, 2.28, 4.66, thick, thick, railWood, 0.78, 0.02, 1, 0.014);
    b.addBeveledBox(-1.72, ry, -2.28, 1.22, thick, thick, railWood, 0.78, 0.02, 1, 0.014);
    b.addBeveledBox(1.72, ry, -2.28, 1.22, thick, thick, railWood, 0.78, 0.02, 1, 0.014);
  }

  // Gravity-draped weathered A-frame sailcloth canopy + drooping front/side valance skirts!
  const canopyCorners: [number, number, number][] = [
    [-2.18, 2.40, 0.15],
    [2.18, 2.40, 0.15],
    [-2.18, 2.18, 2.18],
    [2.18, 2.18, 2.18],
  ];
  for (const [px, topY, pz] of canopyCorners) {
    b.addTube([[px, 0.12, pz], [px, topY * 0.52, pz], [px, topY + 0.06, pz]], [0.062, 0.056, 0.048], 8, false, darkWood, 0.84, 0.02, 1);
    const knot: [number, number, number][] = [];
    for (let s = 0; s < 8; s++) {
      const a = (s / 8) * Math.PI * 2;
      knot.push([px + Math.cos(a) * 0.065, topY - 0.02, pz + Math.sin(a) * 0.065]);
    }
    b.addTube(knot, 0.015, 5, true, ropeCol, 0.92, 0.0, 3);
  }
  // Beveled canopy eave beams + raised center ridge beam (y = 2.68m for clear pitched silhouette!)
  b.addBeveledBox(0, 2.38, 0.15, 4.50, 0.070, 0.070, darkWood, 0.84, 0.02, 1, 0.014);
  b.addBeveledBox(0, 2.68, 1.16, 4.52, 0.076, 0.076, darkWood, 0.84, 0.02, 1, 0.014);
  b.addBeveledBox(0, 2.16, 2.18, 4.50, 0.070, 0.070, darkWood, 0.84, 0.02, 1, 0.014);
  // Peaked double-slope sagging sailcloth roof (reads crisply from both eye-level AND 3/4 overview!)
  b.addDrapedGrid(
    [-2.28, 2.42, 0.10],
    [2.28, 2.42, 0.10],
    [-2.28, 2.71, 1.16],
    [2.28, 2.71, 1.16],
    0.10, 0.03, 7, 4,
    [0.74, 0.68, 0.56], 0.90, 0.0, 3,
  );
  b.addDrapedGrid(
    [-2.28, 2.71, 1.16],
    [2.28, 2.71, 1.16],
    [-2.28, 2.20, 2.24],
    [2.28, 2.20, 2.24],
    0.11, 0.03, 7, 4,
    [0.68, 0.62, 0.50], 0.90, 0.0, 3,
  );
  // Hanging weathered canvas valance apron along front eave (instant readability from eye-level!)
  b.addDrapedGrid(
    [-2.28, 2.42, 0.10],
    [2.28, 2.42, 0.10],
    [-2.26, 2.15, 0.06],
    [2.26, 2.15, 0.06],
    0.03, -0.05, 6, 2,
    [0.66, 0.60, 0.49], 0.92, 0.0, 3,
  );

  // === Facility 1: Water Purifier (Rear Left) — beveled frame, framed glass hood, copper drip tube ===
  const wx = -1.45, wz = 1.35;
  b.addBeveledBox(wx, 0.42, wz, 0.84, 0.56, 0.74, [0.42, 0.30, 0.19], 0.82, 0.02, 1, 0.02);
  // Sloped dielectric condensation glass panel + wooden muntin frame
  b.addBeveledBox(wx, 0.84, wz, 0.72, 0.28, 0.62, [0.56, 0.82, 0.88], 0.10, 0.06, 0, 0.014, 0, -0.18, 0);
  b.addBeveledBox(wx - 0.36, 0.85, wz, 0.05, 0.31, 0.66, darkWood, 0.82, 0.02, 1, 0.008, 0, -0.18, 0);
  b.addBeveledBox(wx + 0.36, 0.85, wz, 0.05, 0.31, 0.66, darkWood, 0.82, 0.02, 1, 0.008, 0, -0.18, 0);
  // Copper condensation drip spout into freshwater collector drum
  b.addTube(
    [[wx + 0.34, 0.68, wz], [wx + 0.46, 0.65, wz], [wx + 0.50, 0.58, wz]],
    0.018, 6, false, [0.68, 0.42, 0.24], 0.32, 0.86, 2,
  );
  // Ribbed freshwater collector blue drum
  const waterDrumProf: [number, number][] = [
    [-0.25, 0.01], [-0.25, 0.175], [-0.12, 0.185], [0.0, 0.172],
    [0.14, 0.185], [0.25, 0.175], [0.27, 0.055], [0.30, 0.055], [0.30, 0.002],
  ];
  b.addLathe(wx + 0.52, 0.39, wz, waterDrumProf, 12, 'y', [0.16, 0.50, 0.70], 0.28, 0.08, 0);

  // === Facility 2: Campfire Grill (Rear Right) — scorch pad, stone ring, embers, individual grate bars ===
  const fx = 1.42, fz = 1.28;
  // Iron fire-protection scorch tray grounded on deck
  b.addBeveledBox(fx, 0.145, fz, 1.24, 0.032, 1.18, [0.16, 0.15, 0.15], 0.82, 0.52, 2, 0.008);
  // Sculpted stone hearth collar ring
  const hearthProf: [number, number][] = [
    [0.0, 0.62], [0.08, 0.60], [0.14, 0.56], [0.15, 0.44], [0.06, 0.42], [0.04, 0.01],
  ];
  b.addLathe(fx, 0.155, fz, hearthProf, 12, 'y', [0.34, 0.36, 0.38], 0.92, 0.04, 6);
  // Charred crossed driftwood logs
  b.addTube([[fx - 0.30, 0.26, fz - 0.12], [fx, 0.31, fz], [fx + 0.30, 0.25, fz + 0.14]], [0.055, 0.062, 0.050], 7, false, [0.18, 0.12, 0.09], 0.94, 0.0, 1);
  b.addTube([[fx - 0.16, 0.25, fz + 0.28], [fx + 0.02, 0.33, fz - 0.02], [fx + 0.18, 0.26, fz - 0.28]], [0.052, 0.058, 0.048], 7, false, [0.20, 0.13, 0.09], 0.94, 0.0, 1);
  // Glowing ember bed + dual flame cores (patternId = 5 emissive)
  b.addEllipsoid(fx, 0.24, fz, 0.24, 0.08, 0.22, 8, 5, [0.95, 0.34, 0.08], 0.25, 0.0, 5);
  b.addCone(fx, 0.44, fz, 0.19, 0.34, 8, [1.0, 0.54, 0.14], 0.2, 0.0, 5, 'y');
  b.addCone(fx + 0.06, 0.39, fz - 0.05, 0.12, 0.24, 6, [1.0, 0.84, 0.28], 0.2, 0.0, 5, 'y');
  // Iron grill legs + perimeter frame + 6 individual iron grate bars (fire glows cleanly between bars!)
  b.addBeveledBox(fx - 0.34, 0.42, fz, 0.052, 0.52, 0.052, ironDark, 0.44, 0.78, 2, 0.01);
  b.addBeveledBox(fx + 0.34, 0.42, fz, 0.052, 0.52, 0.052, ironDark, 0.44, 0.78, 2, 0.01);
  b.addBeveledBox(fx, 0.67, fz - 0.21, 0.72, 0.032, 0.036, ironDark, 0.44, 0.78, 2, 0.008);
  b.addBeveledBox(fx, 0.67, fz + 0.21, 0.72, 0.032, 0.036, ironDark, 0.44, 0.78, 2, 0.008);
  for (let g = 0; g < 6; g++) {
    const gx = fx - 0.28 + g * 0.112;
    b.addCylinder(gx, 0.67, fz, 0.012, 0.012, 0.42, 6, [0.28, 0.29, 0.31], 0.42, 0.80, 2, 'z');
  }

  // === Facility 3: Storage Crate (Left Mid) — grounded on skids, beveled lid, corner trim & brass clasp ===
  b.addBeveledBox(-1.68, 0.165, -0.25, 0.76, 0.055, 0.98, darkWood, 0.84, 0.02, 1, 0.012);
  b.addBeveledBox(-1.68, 0.48, -0.25, 0.72, 0.58, 0.94, [0.48, 0.35, 0.20], 0.80, 0.02, 1, 0.022);
  b.addBeveledBox(-1.68, 0.80, -0.25, 0.78, 0.072, 1.00, [0.40, 0.29, 0.17], 0.78, 0.04, 1, 0.016);
  b.addBeveledBox(-1.31, 0.62, -0.25, 0.048, 0.15, 0.18, [0.68, 0.58, 0.34], 0.32, 0.78, 2, 0.01);

  // === Facility 4: Wooden Steering Paddle & Forged Iron Oarlock (Stern Center) ===
  const oarProf: [number, number][] = [
    [-0.78, 0.024], [-0.40, 0.032], [0.30, 0.034], [0.74, 0.028], [0.84, 0.038], [0.86, 0.004],
  ];
  b.addLathe(0, 0.72, 2.38, oarProf, 8, 'y', [0.56, 0.41, 0.25], 0.76, 0.02, 1);
  b.addBeveledBox(0, -0.02, 2.50, 0.27, 0.62, 0.044, [0.50, 0.36, 0.21], 0.76, 0.02, 1, 0.014, 0, -0.22, 0);
  // Iron U-bracket oarlock mounted cleanly to stern handrail
  b.addBeveledBox(0, 0.95, 2.34, 0.14, 0.06, 0.14, ironDark, 0.42, 0.80, 2, 0.01);

  return b.build();
}

export function buildHullCrackMesh(): MeshGeometry {
  const b = new MeshBuilder();
  // Splintered dark broken planks + wet breach gap
  b.addBeveledBox(0, 0.04, 0, 0.85, 0.03, 0.24, [0.10, 0.08, 0.07], 0.92, 0.0, 1, 0.008, 0.22);
  b.addBeveledBox(0.18, 0.07, 0.08, 0.44, 0.06, 0.10, [0.30, 0.20, 0.12], 0.88, 0.0, 1, 0.012, -0.35, 0.18, 0.15);
  b.addBeveledBox(-0.22, 0.07, -0.06, 0.38, 0.05, 0.09, [0.28, 0.19, 0.11], 0.88, 0.0, 1, 0.012, 0.42, -0.14, -0.2);
  return b.build();
}

export function buildDebrisWoodMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addBeveledBox(0, 0.05, 0, 1.38, 0.105, 0.30, [0.42, 0.30, 0.19], 0.84, 0.02, 1, 0.022, 0.18);
  b.addBeveledBox(0.10, 0.105, 0.14, 0.96, 0.082, 0.22, [0.34, 0.24, 0.15], 0.86, 0.02, 1, 0.018, -0.26);
  b.addBeveledBox(-0.28, 0.085, -0.12, 0.56, 0.068, 0.16, [0.28, 0.20, 0.13], 0.88, 0.02, 1, 0.014, 0.52);
  return b.build();
}

export function buildDebrisPlasticMesh(): MeshGeometry {
  const b = new MeshBuilder();
  // Floating weathered ribbed plastic bottles with caps + buoyant foam block
  const bottleProf: [number, number][] = [
    [-0.22, 0.01], [-0.22, 0.095], [-0.11, 0.102], [-0.02, 0.092],
    [0.08, 0.102], [0.15, 0.084], [0.19, 0.036], [0.23, 0.036], [0.23, 0.005],
  ];
  b.addLathe(-0.16, 0.08, -0.04, bottleProf, 10, 'x', [0.54, 0.78, 0.88], 0.12, 0.06, 0);
  b.addCylinder(0.08, 0.08, -0.04, 0.040, 0.040, 0.042, 8, [0.78, 0.24, 0.16], 0.34, 0.05, 0, 'x');
  b.addLathe(0.14, 0.065, 0.20, bottleProf, 10, 'z', [0.68, 0.84, 0.90], 0.12, 0.06, 0);
  b.addCylinder(0.14, 0.065, 0.44, 0.040, 0.040, 0.042, 8, [0.16, 0.42, 0.76], 0.34, 0.05, 0, 'z');
  b.addBeveledBox(-0.18, 0.05, 0.24, 0.28, 0.09, 0.22, [0.82, 0.84, 0.82], 0.78, 0.0, 0, 0.02, 0.34);
  return b.build();
}

export function buildDebrisRopeMesh(): MeshGeometry {
  const b = new MeshBuilder();
  // Genuine multi-turn helical braided hemp rope coil + faded orange life-buoy wedge
  const coilPts: [number, number, number][] = [];
  for (let i = 0; i <= 34; i++) {
    const t = i / 34;
    const ang = t * Math.PI * 2 * 2.6;
    const rad = 0.28 - t * 0.07;
    coilPts.push([Math.cos(ang) * rad, 0.055 + t * 0.095, Math.sin(ang) * rad]);
  }
  b.addTube(coilPts, 0.032, 6, false, [0.62, 0.51, 0.34], 0.92, 0.0, 3);
  b.addBeveledBox(0.28, 0.10, 0.12, 0.25, 0.14, 0.24, [0.76, 0.37, 0.16], 0.62, 0.04, 3, 0.032, 0.4);
  return b.build();
}

export function buildDebrisCrateMesh(): MeshGeometry {
  const b = new MeshBuilder();
  // Weathered chamfered maritime wooden supply crate with corner frame rails & steel brackets
  b.addBeveledBox(0, 0.20, 0, 0.74, 0.58, 0.74, [0.44, 0.33, 0.20], 0.80, 0.03, 1, 0.025);
  b.addBeveledBox(0, 0.49, 0, 0.80, 0.065, 0.80, [0.36, 0.26, 0.16], 0.82, 0.04, 1, 0.016);
  b.addBeveledBox(0, -0.07, 0, 0.79, 0.06, 0.79, [0.32, 0.23, 0.14], 0.84, 0.04, 1, 0.014);
  for (const sx of [-0.36, 0.36]) {
    for (const sz of [-0.36, 0.36]) {
      b.addBeveledBox(sx, 0.21, sz, 0.08, 0.56, 0.08, [0.34, 0.25, 0.15], 0.82, 0.04, 1, 0.012);
    }
  }
  b.addBeveledBox(0, 0.21, 0.38, 0.68, 0.08, 0.04, [0.38, 0.28, 0.17], 0.82, 0.04, 1, 0.010, 0, 0, 0.52);
  b.addBeveledBox(0, 0.21, -0.38, 0.68, 0.08, 0.04, [0.38, 0.28, 0.17], 0.82, 0.04, 1, 0.010, 0, 0, -0.52);
  b.addBeveledBox(0, 0.525, 0, 0.81, 0.035, 0.12, [0.42, 0.38, 0.32], 0.50, 0.64, 2, 0.008);
  return b.build();
}

export function buildDebrisFishMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const dorsal: [number, number, number] = [0.22, 0.48, 0.64];
  const belly: [number, number, number] = [0.76, 0.84, 0.88];
  // Smooth sculpted fusiform fish torso
  b.addLoftedFusiform(
    [
      { z: -0.44, cy: 0.04, rx: 0.010, ry: 0.014 },
      { z: -0.34, cy: 0.04, rx: 0.056, ry: 0.078 },
      { z: -0.16, cy: 0.045, rx: 0.085, ry: 0.132 },
      { z: 0.06, cy: 0.042, rx: 0.078, ry: 0.124 },
      { z: 0.24, cy: 0.040, rx: 0.044, ry: 0.068 },
      { z: 0.36, cy: 0.040, rx: 0.018, ry: 0.030 },
    ],
    10, dorsal, belly, 0.22, 0.14, 4,
  );
  // Forked tail fin & dorsal fin
  b.addAirfoilFin(
    [
      { cx: 0, cy: 0.04, cz: 0.36, chord: 0.08, thickness: 0.022, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.14, cz: 0.48, chord: 0.12, thickness: 0.014, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.19, cz: 0.54, chord: 0.04, thickness: 0.006, upX: 1, upY: 0, upZ: 0 },
    ],
    [0.24, 0.44, 0.56], 0.26, 0.10, 4,
  );
  b.addAirfoilFin(
    [
      { cx: 0, cy: 0.04, cz: 0.36, chord: 0.08, thickness: 0.022, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: -0.05, cz: 0.47, chord: 0.10, thickness: 0.014, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: -0.09, cz: 0.52, chord: 0.04, thickness: 0.006, upX: 1, upY: 0, upZ: 0 },
    ],
    [0.24, 0.44, 0.56], 0.26, 0.10, 4,
  );
  b.addAirfoilFin(
    [
      { cx: 0, cy: 0.15, cz: -0.04, chord: 0.24, thickness: 0.024, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.25, cz: 0.06, chord: 0.10, thickness: 0.010, upX: 1, upY: 0, upZ: 0 },
    ],
    dorsal, 0.26, 0.10, 4,
  );
  return b.build();
}

/**
 * Articulated Mutant Great Shark: Sculpted Fusiform Body + Hydrofoil Fins + Gill Slits + Predator Eyes.
 * Forward faces -Z in local space; snout ends near z = -1.82, tail attaches at z = 1.92, jaw hinges at (0, -0.06, -1.02).
 */
export function buildSharkBodyMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const darkSkin: [number, number, number] = [0.16, 0.22, 0.27];
  const finSkin: [number, number, number] = [0.14, 0.19, 0.24];
  const belly: [number, number, number] = [0.72, 0.75, 0.76];
  const scarColor: [number, number, number] = [0.54, 0.20, 0.19];
  const gillDark: [number, number, number] = [0.11, 0.10, 0.12];
  const gumColor: [number, number, number] = [0.58, 0.17, 0.19];
  const toothCol: [number, number, number] = [0.92, 0.90, 0.84];

  // Sculpted 14-ring elliptical torpedo torso with natural dorsal-to-belly countershading & dorsal crest
  b.addLoftedFusiform(
    [
      { z: -1.82, cy: 0.14, rx: 0.018, ry: 0.016 },
      { z: -1.68, cy: 0.15, rx: 0.16, ry: 0.11 },
      { z: -1.46, cy: 0.14, rx: 0.30, ry: 0.21 },
      { z: -1.16, cy: 0.10, rx: 0.42, ry: 0.34 },
      { z: -0.82, cy: 0.07, rx: 0.50, ry: 0.44, ridgeY: 0.025 },
      { z: -0.42, cy: 0.06, rx: 0.56, ry: 0.50, ridgeY: 0.035 },
      { z: 0.02, cy: 0.05, rx: 0.55, ry: 0.49, ridgeY: 0.032 },
      { z: 0.48, cy: 0.05, rx: 0.47, ry: 0.42, ridgeY: 0.022 },
      { z: 0.94, cy: 0.05, rx: 0.37, ry: 0.34, ridgeY: 0.015 },
      { z: 1.38, cy: 0.045, rx: 0.27, ry: 0.25 },
      { z: 1.72, cy: 0.042, rx: 0.19, ry: 0.18 },
      { z: 1.98, cy: 0.040, rx: 0.13, ry: 0.13 },
    ],
    16, darkSkin, belly, 0.30, 0.06, 4,
  );

  // Sleek hydrofoil primary dorsal fin (realistic great-white proportion & swept trailing edge)
  b.addAirfoilFin(
    [
      { cx: 0, cy: 0.44, cz: -0.02, chord: 0.86, thickness: 0.14, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.68, cz: 0.12, chord: 0.58, thickness: 0.10, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.94, cz: 0.28, chord: 0.34, thickness: 0.06, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 1.12, cz: 0.42, chord: 0.14, thickness: 0.026, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 1.20, cz: 0.50, chord: 0.04, thickness: 0.010, upX: 1, upY: 0, upZ: 0 },
    ],
    finSkin, 0.30, 0.06, 4,
  );
  // Secondary rear dorsal fin
  b.addAirfoilFin(
    [
      { cx: 0, cy: 0.28, cz: 1.24, chord: 0.36, thickness: 0.075, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.46, cz: 1.36, chord: 0.18, thickness: 0.036, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.56, cz: 1.46, chord: 0.04, thickness: 0.010, upX: 1, upY: 0, upZ: 0 },
    ],
    finSkin, 0.32, 0.06, 4,
  );

  // Swept hydrofoil left & right pectoral fins (streamlined wing cross-sections, zero blocks!)
  for (const side of [-1, 1]) {
    b.addAirfoilFin(
      [
        { cx: side * 0.40, cy: -0.16, cz: -0.36, chord: 0.68, thickness: 0.11, upX: 0.18 * side, upY: 0.98, upZ: 0 },
        { cx: side * 0.82, cy: -0.26, cz: -0.16, chord: 0.48, thickness: 0.072, upX: 0.22 * side, upY: 0.97, upZ: 0 },
        { cx: side * 1.24, cy: -0.35, cz: 0.08, chord: 0.26, thickness: 0.038, upX: 0.22 * side, upY: 0.97, upZ: 0 },
        { cx: side * 1.46, cy: -0.40, cz: 0.24, chord: 0.06, thickness: 0.012, upX: 0.22 * side, upY: 0.97, upZ: 0 },
      ],
      finSkin, 0.32, 0.06, 4,
    );
    // Pelvic stabilizing fins
    b.addAirfoilFin(
      [
        { cx: side * 0.26, cy: -0.22, cz: 0.88, chord: 0.34, thickness: 0.06, upX: 0.28 * side, upY: 0.96, upZ: 0 },
        { cx: side * 0.54, cy: -0.30, cz: 1.04, chord: 0.14, thickness: 0.022, upX: 0.28 * side, upY: 0.96, upZ: 0 },
      ],
      finSkin, 0.34, 0.06, 4,
    );
  }

  // 5 carved dark gill slits per side along shoulder flank
  for (const side of [-1, 1]) {
    for (let g = 0; g < 5; g++) {
      const gz = -0.92 + g * 0.11;
      const gx = side * (0.45 + g * 0.014);
      b.addTube(
        [[gx, 0.14, gz], [gx + side * 0.022, 0.02, gz + 0.015], [gx, -0.10, gz + 0.028]],
        0.014, 5, false, gillDark, 0.65, 0.0, 4,
      );
    }
    // Overhanging brow ridge + recessed glowing mutant predator eye (emissive pattern 5)
    b.addTube(
      [
        [side * 0.28, 0.24, -1.42],
        [side * 0.34, 0.25, -1.28],
        [side * 0.37, 0.22, -1.14],
      ],
      [0.022, 0.028, 0.020], 6, false, finSkin, 0.34, 0.06, 4,
    );
    b.addEllipsoid(side * 0.325, 0.195, -1.27, 0.048, 0.042, 0.056, 8, 6, [1.0, 0.34, 0.10], 0.12, 0.0, 5);
  }

  // Mutant battle scar ridge running across snout-to-dorsal flank
  b.addTube(
    [[0.0, 0.45, -0.82], [0.05, 0.51, -0.58], [-0.03, 0.54, -0.36], [0.0, 0.52, -0.18]],
    [0.026, 0.036, 0.032, 0.022], 6, false, scarColor, 0.48, 0.04, 4,
  );

  // Curved upper gum arch + 7 sharp serrated upper teeth
  const upperGum: [number, number, number][] = [];
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    upperGum.push([t * 0.27, 0.01 - (1 - t * t) * 0.02, -1.62 + t * t * 0.34]);
  }
  b.addTube(upperGum, 0.036, 6, false, gumColor, 0.32, 0.0, 4);
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    const tx = t * 0.25;
    const tz = -1.62 + t * t * 0.32;
    const h = 0.125 - Math.abs(t) * 0.035;
    b.addCone(tx, -0.055, tz, 0.028, h, 5, toothCol, 0.22, 0.05, 0, 'y');
  }

  return b.build();
}

export function buildSharkTailMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const tailColor: [number, number, number] = [0.16, 0.22, 0.27];
  const belly: [number, number, number] = [0.68, 0.72, 0.74];
  // Sculpted muscular caudal peduncle overlapping cleanly into rear trunk at (0,0,0) -> +Z
  b.addLoftedFusiform(
    [
      { z: -0.08, cy: 0.0, rx: 0.15, ry: 0.15 },
      { z: 0.18, cy: 0.0, rx: 0.12, ry: 0.13 },
      { z: 0.48, cy: 0.0, rx: 0.085, ry: 0.10 },
      { z: 0.72, cy: 0.0, rx: 0.05, ry: 0.08 },
    ],
    10, tailColor, belly, 0.32, 0.06, 4,
  );
  // Swept crescent upper caudal lobe (hydrofoil)
  b.addAirfoilFin(
    [
      { cx: 0, cy: 0.02, cz: 0.56, chord: 0.34, thickness: 0.095, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.36, cz: 0.74, chord: 0.36, thickness: 0.072, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 0.74, cz: 0.98, chord: 0.26, thickness: 0.044, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: 1.06, cz: 1.24, chord: 0.08, thickness: 0.016, upX: 1, upY: 0, upZ: 0 },
    ],
    tailColor, 0.30, 0.06, 4,
  );
  // Swept lower caudal lobe (hydrofoil)
  b.addAirfoilFin(
    [
      { cx: 0, cy: -0.02, cz: 0.56, chord: 0.30, thickness: 0.085, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: -0.28, cz: 0.72, chord: 0.28, thickness: 0.058, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: -0.58, cz: 0.94, chord: 0.16, thickness: 0.030, upX: 1, upY: 0, upZ: 0 },
      { cx: 0, cy: -0.74, cz: 1.08, chord: 0.05, thickness: 0.012, upX: 1, upY: 0, upZ: 0 },
    ],
    tailColor, 0.32, 0.06, 4,
  );
  return b.build();
}

export function buildSharkJawMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const chinCol: [number, number, number] = [0.68, 0.72, 0.74];
  const darkRim: [number, number, number] = [0.28, 0.34, 0.38];
  const gumCol: [number, number, number] = [0.58, 0.16, 0.18];
  const toothCol: [number, number, number] = [0.94, 0.92, 0.86];

  // Hinges near (0,0,0), extends forward toward -Z: sculpted curved lower mandible
  b.addLoftedFusiform(
    [
      { z: -0.70, cy: -0.04, rx: 0.06, ry: 0.032 },
      { z: -0.56, cy: -0.06, rx: 0.20, ry: 0.068 },
      { z: -0.34, cy: -0.07, rx: 0.28, ry: 0.095 },
      { z: -0.08, cy: -0.06, rx: 0.30, ry: 0.105 },
      { z: 0.06, cy: -0.04, rx: 0.24, ry: 0.08 },
    ],
    12, darkRim, chinCol, 0.34, 0.05, 4,
  );
  // Inner fleshy tongue & U-shaped lower gums
  b.addEllipsoid(0, -0.01, -0.30, 0.17, 0.045, 0.25, 8, 5, [0.50, 0.15, 0.17], 0.32, 0.0, 4);
  const lowerGum: [number, number, number][] = [];
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    lowerGum.push([t * 0.24, 0.015, -0.64 + t * t * 0.34]);
  }
  b.addTube(lowerGum, 0.032, 6, false, gumCol, 0.30, 0.0, 4);

  // 7 sharp curved lower teeth interleaved with upper row
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    const tx = t * 0.22;
    const tz = -0.63 + t * t * 0.31;
    const h = 0.115 - Math.abs(t) * 0.03;
    b.addCone(tx, 0.068, tz, 0.025, h, 5, toothCol, 0.22, 0.05, 0, 'y');
  }
  return b.build();
}

/**
 * First-Person Viewmodels (Sculpted Weathered Forearm + Fingers + Forged Tool Hardware)
 */
function addFirstPersonArm(b: MeshBuilder, offsetX = 0, offsetY = 0, offsetZ = 0): void {
  const skin: [number, number, number] = [0.79, 0.60, 0.48];
  const skinDark: [number, number, number] = [0.68, 0.50, 0.39];
  const sleeve: [number, number, number] = [0.22, 0.28, 0.31];
  const rope: [number, number, number] = [0.60, 0.49, 0.33];

  // Jacket sleeve forearm tapering cleanly into weathered wrist
  b.addTube(
    [
      [offsetX + 0.16, offsetY - 0.34, offsetZ + 0.42],
      [offsetX + 0.10, offsetY - 0.22, offsetZ + 0.26],
      [offsetX + 0.05, offsetY - 0.12, offsetZ + 0.13],
    ],
    [0.062, 0.054, 0.046],
    10, false, sleeve, 0.88, 0.02, 3,
  );
  // Rope wrist cuff wrap
  const cuff: [number, number, number][] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const a = t * Math.PI * 2 * 2.0;
    cuff.push([
      offsetX + 0.045 - t * 0.015 + Math.cos(a) * 0.044,
      offsetY - 0.11 + t * 0.03 + Math.sin(a) * 0.044,
      offsetZ + 0.115 - t * 0.035,
    ]);
  }
  b.addTube(cuff, 0.011, 5, false, rope, 0.92, 0.0, 3);
  // Bare weathered wrist + sculpted rounded palm
  b.addTube(
    [
      [offsetX + 0.045, offsetY - 0.11, offsetZ + 0.11],
      [offsetX + 0.02, offsetY - 0.065, offsetZ + 0.045],
    ],
    [0.042, 0.039],
    9, false, skinDark, 0.72, 0.02, 4,
  );
  b.addEllipsoid(offsetX + 0.008, offsetY - 0.035, offsetZ + 0.012, 0.050, 0.052, 0.048, 10, 8, skin, 0.68, 0.02, 4);
  // 4 curled fingers wrapping cleanly around tool grip
  for (let f = 0; f < 4; f++) {
    const fy = offsetY + 0.006 - f * 0.021;
    b.addTube(
      [
        [offsetX + 0.026, fy, offsetZ + 0.014],
        [offsetX + 0.008, fy, offsetZ - 0.024],
        [offsetX - 0.022, fy - 0.003, offsetZ - 0.018],
        [offsetX - 0.025, fy - 0.005, offsetZ + 0.008],
      ],
      [0.014, 0.0135, 0.0125, 0.011],
      6, false, skin, 0.68, 0.02, 4,
    );
  }
  // Opposing thumb locking across upper knuckles
  b.addTube(
    [
      [offsetX - 0.015, offsetY - 0.008, offsetZ + 0.035],
      [offsetX - 0.028, offsetY + 0.018, offsetZ + 0.012],
      [offsetX - 0.008, offsetY + 0.030, offsetZ - 0.014],
    ],
    [0.017, 0.015, 0.013],
    6, false, skin, 0.66, 0.02, 4,
  );
}

export function buildToolHookViewModel(): MeshGeometry {
  const b = new MeshBuilder();
  const skin: [number, number, number] = [0.80, 0.61, 0.49];
  const skinDark: [number, number, number] = [0.69, 0.51, 0.40];
  const rope: [number, number, number] = [0.58, 0.47, 0.32];
  const rustyIron: [number, number, number] = [0.35, 0.30, 0.27];
  const forgedSteel: [number, number, number] = [0.48, 0.50, 0.52];

  // === RIGHT WEATHERED FOREARM & SCULPTED FIST ===
  b.addTube(
    [[0.16, -0.34, 0.42], [0.09, -0.18, 0.22], [0.03, -0.07, 0.07]],
    [0.056, 0.048, 0.040],
    10, false, skinDark, 0.72, 0.02, 4,
  );
  b.addEllipsoid(0.01, -0.036, 0.018, 0.054, 0.056, 0.052, 10, 8, skin, 0.68, 0.02, 4);
  for (let f = 0; f < 4; f++) {
    const fy = 0.006 - f * 0.022;
    b.addTube(
      [[0.026, fy, 0.016], [0.008, fy, -0.024], [-0.022, fy - 0.003, -0.018], [-0.026, fy - 0.005, 0.010]],
      [0.0145, 0.014, 0.013, 0.0115],
      6, false, skin, 0.68, 0.02, 4,
    );
  }
  b.addTube(
    [[-0.016, -0.010, 0.038], [-0.028, 0.018, 0.014], [-0.010, 0.032, -0.012]],
    [0.018, 0.016, 0.0135],
    6, false, skin, 0.66, 0.02, 4,
  );

  // === ROPE-WRAPPED HANDLE + FORGED COLLAR FERRULES + CONTINUOUS J-HOOK ===
  b.addTube(
    [[0.004, -0.14, 0.02], [0.006, 0.02, -0.01], [0.008, 0.16, -0.04]],
    [0.022, 0.024, 0.021],
    10, false, rustyIron, 0.44, 0.78, 2,
  );
  // Forged steel upper eye-collar & lower pommel ferrule
  b.addLathe(0.008, 0.155, -0.038, [[-0.018, 0.022], [-0.010, 0.030], [0.012, 0.030], [0.020, 0.021]], 10, 'y', rustyIron, 0.40, 0.82, 2);
  b.addLathe(0.004, -0.115, 0.015, [[-0.018, 0.016], [-0.006, 0.029], [0.014, 0.028], [0.018, 0.022]], 10, 'y', rustyIron, 0.42, 0.80, 2);

  // Tightly wound smooth continuous hemp rope grip (11 pts/turn for silky curve, budget <= 2,500 tris!)
  const helixPts: [number, number, number][] = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const ang = t * Math.PI * 2 * 5.5;
    const r = 0.0245 + Math.sin(t * Math.PI) * 0.0028;
    helixPts.push([
      0.006 + Math.cos(ang) * r,
      -0.08 + t * 0.215,
      -0.012 - t * 0.026 + Math.sin(ang) * r,
    ]);
  }
  b.addTube(helixPts, 0.0125, 5, false, rope, 0.90, 0.0, 3);

  // Smooth continuous curved forged steel J-hook arch tapering cleanly to a needle point
  const hookPts: [number, number, number][] = [];
  const hookRadii: number[] = [];
  hookPts.push([0.008, 0.15, -0.04]); hookRadii.push(0.020);
  hookPts.push([0.015, 0.22, -0.055]); hookRadii.push(0.0185);
  hookPts.push([0.022, 0.29, -0.070]); hookRadii.push(0.0175);
  const cx = -0.064;
  const cy = 0.345;
  const cz = -0.084;
  const rx = 0.088;
  const ry = 0.098;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const theta = -0.18 + t * (Math.PI * 1.12);
    const px = cx + Math.cos(theta) * rx;
    const py = cy + Math.sin(theta) * ry;
    const pz = cz - t * 0.018;
    const rad = i < 9 ? 0.0175 - t * 0.0025 : Math.max(0.0018, 0.015 * Math.pow(1 - (i - 8) / 6.2, 1.15));
    hookPts.push([px, py, pz]);
    hookRadii.push(rad);
  }
  b.addTube(hookPts, hookRadii, 10, false, forgedSteel, 0.34, 0.85, 2);

  // Welded forged inner barb near hook tip
  const bp = hookPts[hookPts.length - 4];
  b.addTube(
    [bp, [bp[0] + 0.018, bp[1] + 0.022, bp[2] + 0.004], [bp[0] + 0.026, bp[1] + 0.038, bp[2] + 0.006]],
    [0.010, 0.0065, 0.0015],
    6, false, forgedSteel, 0.30, 0.86, 2,
  );

  // === LEFT SCULPTED HAND GUIDING CONTINUOUS BRAIDED HEMP ROPE ===
  b.addTube(
    [[-0.64, -0.34, 0.40], [-0.54, -0.18, 0.20], [-0.44, -0.08, 0.06]],
    [0.054, 0.046, 0.038],
    10, false, skinDark, 0.72, 0.02, 4,
  );
  b.addEllipsoid(-0.42, -0.06, 0.03, 0.056, 0.038, 0.054, 10, 8, skin, 0.68, 0.02, 4);
  for (let f = 0; f < 4; f++) {
    const fx = -0.39 + f * 0.014;
    b.addTube(
      [[fx - 0.03, -0.048, 0.01], [fx, -0.038, -0.022], [fx + 0.028, -0.062, -0.028]],
      [0.012, 0.011, 0.0095],
      6, false, skin, 0.68, 0.02, 4,
    );
  }

  // Sagging braided hemp rope linking hook collar -> left hand
  const ropePts: [number, number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const rxp = 0.006 * (1 - t) + -0.42 * t;
    const sag = Math.sin(t * Math.PI) * 0.072;
    const ryp = 0.10 * (1 - t) + -0.06 * t - sag;
    const rzp = -0.03 * (1 - t) + 0.01 * t + Math.sin(t * Math.PI) * 0.02;
    ropePts.push([rxp, ryp, rzp]);
  }
  b.addTube(ropePts, 0.0125, 6, false, rope, 0.92, 0.0, 3);

  return b.build();
}

export function buildToolSpearViewModel(): MeshGeometry {
  const b = new MeshBuilder();
  const wood: [number, number, number] = [0.48, 0.34, 0.21];
  const rope: [number, number, number] = [0.64, 0.53, 0.35];
  const darkIron: [number, number, number] = [0.34, 0.36, 0.39];
  const honedSteel: [number, number, number] = [0.66, 0.70, 0.74];

  // Sculpted weathered forearm & curled right grip hand (zero blocky boxes!)
  addFirstPersonArm(b, 0.018, -0.005, 0.04);

  // Subtle organic tapered driftwood spear shaft with natural hand-worn grip zone
  b.addTube(
    [
      [0.0, -0.005, 0.32],
      [0.002, 0.0, 0.02],
      [-0.003, 0.002, -0.34],
      [0.002, 0.0, -0.68],
      [0.0, 0.0, -0.96],
    ],
    [0.027, 0.026, 0.025, 0.024, 0.022],
    10, false, wood, 0.80, 0.02, 1,
  );

  // Tightly wound helical hemp rope lashing securing the spear socket
  const lashPts: [number, number, number][] = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    const a = t * Math.PI * 2 * 4.5;
    const r = 0.0285 + Math.sin(t * Math.PI) * 0.004;
    lashPts.push([Math.cos(a) * r, Math.sin(a) * r, -0.85 - t * 0.12]);
  }
  b.addTube(lashPts, 0.0095, 5, false, rope, 0.92, 0.0, 3);

  // Forged iron socket ferrule + raised blade tang collar
  b.addLathe(0, 0, -0.985, [[-0.035, 0.026], [-0.01, 0.032], [0.032, 0.022], [0.055, 0.014]], 10, 'z', darkIron, 0.42, 0.80, 2);

  // Sculpted leaf-shaped forged steel spearhead with raised central fuller/spine & tapered point
  b.addLoftedFusiform(
    [
      { z: -1.38, cy: 0.0, rx: 0.002, ry: 0.002 },
      { z: -1.28, cy: 0.0, rx: 0.032, ry: 0.010 },
      { z: -1.16, cy: 0.0, rx: 0.064, ry: 0.018 },
      { z: -1.07, cy: 0.0, rx: 0.048, ry: 0.020 },
      { z: -1.01, cy: 0.0, rx: 0.020, ry: 0.016 },
    ],
    8, honedSteel, darkIron, 0.24, 0.88, 2,
  );

  return b.build();
}

export function buildToolHammerViewModel(): MeshGeometry {
  const b = new MeshBuilder();
  const hickory: [number, number, number] = [0.52, 0.37, 0.22];
  const rope: [number, number, number] = [0.58, 0.46, 0.30];
  const forgedHead: [number, number, number] = [0.30, 0.33, 0.36];
  const polishedFace: [number, number, number] = [0.64, 0.68, 0.72];

  // Sculpted weathered forearm & curled right grip hand
  addFirstPersonArm(b, 0.012, -0.01, 0.03);

  // Lathed ergonomic hickory handle with slight palm swell & upper neck taper
  const handleProf: [number, number][] = [
    [-0.14, 0.016], [-0.12, 0.031], [-0.04, 0.028], [0.08, 0.025],
    [0.24, 0.023], [0.34, 0.028], [0.40, 0.028], [0.41, 0.006],
  ];
  b.addLathe(0, 0.02, -0.02, handleProf, 10, 'y', hickory, 0.76, 0.02, 1);

  // Rope grip wrap around lower handle
  const gripPts: [number, number, number][] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const a = t * Math.PI * 2 * 3.5;
    gripPts.push([Math.cos(a) * 0.030, -0.09 + t * 0.13, -0.02 + Math.sin(a) * 0.030]);
  }
  b.addTube(gripPts, 0.0085, 5, false, rope, 0.90, 0.0, 3);

  // Heavy beveled forged iron hammer cheek & eye collar
  b.addBeveledBox(0, 0.37, -0.02, 0.084, 0.092, 0.135, forgedHead, 0.38, 0.82, 2, 0.016);
  // Steel head-wedge seated flush atop the eye
  b.addBeveledBox(0, 0.422, -0.02, 0.046, 0.018, 0.064, [0.46, 0.34, 0.22], 0.68, 0.18, 1, 0.005);

  // Turned tapered poll neck + circular polished steel striking face
  const pollProf: [number, number][] = [
    [0.0, 0.042], [-0.055, 0.034], [-0.095, 0.046], [-0.118, 0.048], [-0.128, 0.042], [-0.128, 0.004],
  ];
  b.addLathe(0, 0.37, -0.08, pollProf, 12, 'z', polishedFace, 0.24, 0.88, 2);

  // Dual curved forged split claw prongs on rear of hammer head
  for (const side of [-1, 1]) {
    b.addTube(
      [
        [side * 0.020, 0.382, 0.038],
        [side * 0.022, 0.378, 0.095],
        [side * 0.024, 0.352, 0.148],
        [side * 0.024, 0.305, 0.182],
      ],
      [0.018, 0.015, 0.011, 0.0045],
      6, false, forgedHead, 0.36, 0.84, 2,
    );
  }

  return b.build();
}

export function buildHookProjectileMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const iron: [number, number, number] = [0.58, 0.63, 0.68];
  b.addCylinder(0, 0, 0, 0.045, 0.045, 0.52, 8, iron, 0.32, 0.85, 2, 'z');
  b.addCylinder(0, 0, -0.22, 0.09, 0.07, 0.10, 8, iron, 0.30, 0.86, 2, 'z');
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.addBox(Math.cos(a) * 0.16, Math.sin(a) * 0.16, -0.14, 0.045, 0.045, 0.24, iron, 0.28, 0.86, 2, Math.cos(a) * 0.5, Math.sin(a) * 0.5, a);
  }
  return b.build();
}

export function buildRopeSegmentMesh(): MeshGeometry {
  const b = new MeshBuilder();
  // Slim maritime hemp rope unit cylinder along Z from 0 to 1
  b.addCylinder(0, 0, 0.5, 0.011, 0.011, 1.0, 6, [0.74, 0.61, 0.38], 0.92, 0.0, 3, 'z');
  return b.build();
}

/**
 * Distinct apocalyptic horizon landmark #1: Leaning flooded skyscrapers.
 */
export function buildHorizonRuinTowerMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const concrete: [number, number, number] = [0.24, 0.29, 0.34];
  const darkConcrete: [number, number, number] = [0.17, 0.22, 0.27];
  b.addBox(0, 15, 0, 10.5, 36, 9.5, concrete, 0.86, 0.08, 6, 0.12, 0.04, -0.07);
  b.addBox(-1.6, 33, 0.4, 4.4, 11, 4.0, darkConcrete, 0.88, 0.12, 6, 0.12, 0.04, -0.07);
  b.addBox(12.5, 7.5, 3.2, 8.8, 20, 8.2, darkConcrete, 0.86, 0.08, 6, -0.18, -0.03, 0.05);
  b.addBox(-11.5, 5.5, -2.5, 7.6, 15, 7.6, concrete, 0.86, 0.08, 6, 0.25, 0.02, -0.04);
  // Faint red aviation beacon
  b.addBox(-1.6, 39.0, 0.4, 0.9, 0.9, 0.9, [1.0, 0.24, 0.14], 0.2, 0.0, 5);
  return b.build();
}

/**
 * Distinct apocalyptic horizon landmark #2: Half-submerged broken suspension bridge tower.
 */
export function buildHorizonRuinBridgeMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const rustSteel: [number, number, number] = [0.36, 0.24, 0.19];
  const roadSlab: [number, number, number] = [0.22, 0.26, 0.30];
  b.addBox(-5.5, 13, 0, 2.4, 30, 2.6, rustSteel, 0.68, 0.46, 2);
  b.addBox(5.5, 12, 0, 2.4, 28, 2.6, rustSteel, 0.68, 0.46, 2);
  b.addBox(0, 23, 0, 13.4, 2.0, 2.0, rustSteel, 0.70, 0.46, 2);
  b.addBox(0, 13, 0, 13.4, 1.8, 2.0, rustSteel, 0.70, 0.46, 2);
  // Snapped highway deck angling down into the sea
  b.addBox(11, 5.5, 0, 16, 1.5, 6.2, roadSlab, 0.86, 0.10, 6, 0, 0, -0.26);
  return b.build();
}

/**
 * Distinct apocalyptic horizon landmark #3: Abandoned rusted offshore oil rig.
 */
export function buildHorizonRuinRigMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const rustSteel: [number, number, number] = [0.34, 0.26, 0.21];
  const deckSteel: [number, number, number] = [0.21, 0.26, 0.30];
  for (const [lx, lz] of [[-7, -5], [7, -5], [-7, 5], [7, 5]]) {
    b.addCylinder(lx, 5.5, lz, 1.1, 1.3, 14, 8, rustSteel, 0.70, 0.45, 2, 'y');
  }
  b.addBox(0, 12.5, 0, 18, 2.6, 13, deckSteel, 0.76, 0.35, 2, 0, 0, 0.04);
  b.addBox(-3.5, 16.5, -1.5, 6.5, 5.5, 6.2, deckSteel, 0.78, 0.25, 6, 0, 0, 0.04);
  // Leaning drill derrick spire
  b.addCone(4.2, 23.5, 0.5, 2.6, 19, 4, rustSteel, 0.65, 0.55, 2, 'y');
  b.addBox(4.2, 33.4, 0.5, 0.85, 0.85, 0.85, [1.0, 0.45, 0.14], 0.2, 0.0, 5);
  return b.build();
}

/* ============================================================================
 * STAGE 2 VESSELS (Lv.3 -> Lv.6)
 * Forward bow faces -Z. Player deck floor is around y = 0.08..0.16.
 * ============================================================================ */

/** Lv.3 雙體救生艇: Twin orange-weathered pontoons, wind sail, workbench, side salvage nets */
export function buildRaftLv3Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const hullOrange: [number, number, number] = [0.74, 0.34, 0.16];
  const darkHull: [number, number, number] = [0.24, 0.28, 0.32];
  const deckWood: [number, number, number] = [0.54, 0.40, 0.25];
  const sailCloth: [number, number, number] = [0.84, 0.79, 0.68];

  // Twin catamaran pontoons (port & starboard)
  for (const side of [-1, 1]) {
    const px = side * 2.25;
    b.addCylinder(px, -0.22, 0.15, 0.48, 0.48, 5.6, 12, hullOrange, 0.45, 0.22, 2, 'z');
    // Pointed catamaran bow cone (-Z)
    b.addCone(px, -0.18, -3.25, 0.48, 1.35, 10, hullOrange, 0.45, 0.22, 2, 'z');
    // Stern transom cap
    b.addBox(px, -0.16, 2.95, 0.76, 0.68, 0.22, darkHull, 0.55, 0.45, 2);
    // Passive auto-salvage net booms projecting outward
    b.addBox(side * 3.05, 0.06, -0.4, 0.85, 0.06, 2.6, [0.44, 0.34, 0.22], 0.85, 0.05, 1);
    b.addBox(side * 3.12, 0.02, -0.4, 0.72, 0.03, 2.3, [0.68, 0.59, 0.42], 0.92, 0.0, 3);
  }

  // Structural steel cross-beams linking pontoons
  for (const bz of [-2.2, -0.8, 0.8, 2.2]) {
    b.addBox(0, -0.02, bz, 5.2, 0.18, 0.26, darkHull, 0.52, 0.55, 2);
  }

  // Wide bridged deck (5.4m x 5.8m)
  for (let i = 0; i < 13; i++) {
    const x = -2.4 + i * 0.40;
    const shade = 0.92 + ((i * 13) % 5) * 0.03;
    b.addBox(x, 0.11, 0, 0.36, 0.10, 5.55, [deckWood[0] * shade, deckWood[1] * shade, deckWood[2] * shade], 0.76, 0.04, 1);
  }

  // Safety gunwale rails (open bow casting gap)
  b.addBox(-2.58, 0.68, 0.1, 0.10, 0.10, 5.4, darkHull, 0.48, 0.55, 2);
  b.addBox(2.58, 0.68, 0.1, 0.10, 0.10, 5.4, darkHull, 0.48, 0.55, 2);
  b.addBox(0, 0.68, 2.75, 5.26, 0.10, 0.10, darkHull, 0.48, 0.55, 2);
  for (const [rx, rz] of [[-2.58, -2.4], [2.58, -2.4], [-2.58, 0], [2.58, 0], [-2.58, 2.7], [2.58, 2.7]]) {
    b.addCylinder(rx, 0.40, rz, 0.05, 0.05, 0.65, 8, darkHull, 0.48, 0.6, 2, 'y');
  }

  // Mast + Billowing Wind Sail (offset slightly port-aft so forward view stays clear!)
  b.addCylinder(-1.35, 2.45, 0.85, 0.075, 0.10, 4.7, 10, [0.46, 0.33, 0.19], 0.80, 0.04, 1, 'y');
  b.addBox(-0.65, 4.35, 0.85, 3.1, 0.09, 0.09, [0.44, 0.32, 0.18], 0.80, 0.04, 1);
  b.addBox(-0.65, 1.85, 0.85, 3.1, 0.09, 0.09, [0.44, 0.32, 0.18], 0.80, 0.04, 1);
  // Curved sail panels catching the ocean breeze
  b.addBox(-0.65, 3.55, 0.72, 2.95, 1.25, 0.05, sailCloth, 0.90, 0.0, 3, 0, -0.14, 0);
  b.addBox(-0.65, 2.45, 0.72, 2.95, 1.15, 0.05, sailCloth, 0.90, 0.0, 3, 0, 0.14, 0);

  // Workbench (Starboard mid)
  b.addBox(1.85, 0.52, 0.35, 0.85, 0.72, 1.35, [0.45, 0.32, 0.19], 0.82, 0.06, 1);
  b.addBox(1.85, 0.90, 0.35, 0.92, 0.07, 1.42, [0.34, 0.38, 0.42], 0.45, 0.65, 2);

  // Water purifier & Campfire grill retained on aft deck
  b.addBox(-1.65, 0.46, 1.95, 0.82, 0.58, 0.72, [0.44, 0.32, 0.20], 0.84, 0.02, 1);
  b.addBox(-1.65, 0.88, 1.95, 0.76, 0.34, 0.64, [0.52, 0.78, 0.86], 0.14, 0.15, 0, 0, -0.18, 0);
  b.addCylinder(1.65, 0.22, 1.95, 0.52, 0.58, 0.14, 10, [0.36, 0.38, 0.40], 0.92, 0.05, 6, 'y');
  b.addCone(1.65, 0.46, 1.95, 0.20, 0.34, 8, [1.0, 0.54, 0.14], 0.2, 0.0, 5, 'y');

  // Tiller helm post at center-front
  b.addBox(0, 0.56, -1.65, 0.42, 0.88, 0.38, darkHull, 0.48, 0.58, 2);
  b.addCylinder(0, 0.96, -1.42, 0.28, 0.28, 0.06, 10, [0.58, 0.41, 0.22], 0.72, 0.12, 1, 'z');

  return b.build();
}

/** Lv.4 廢土機動艇: Scrap-steel V-hull, outboard diesel engine, helm wheel console, anti-shark hull spikes */
export function buildRaftLv4Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const hullSteel: [number, number, number] = [0.30, 0.35, 0.38];
  const rustPlate: [number, number, number] = [0.48, 0.27, 0.18];
  const deckSteel: [number, number, number] = [0.26, 0.30, 0.33];
  const spikeSteel: [number, number, number] = [0.68, 0.72, 0.76];

  // Main welded steel boat hull + tapered bow
  b.addBox(0, -0.14, 0.35, 5.4, 0.62, 6.1, hullSteel, 0.52, 0.62, 2);
  b.addBox(0, -0.10, -3.15, 3.6, 0.64, 1.5, rustPlate, 0.55, 0.58, 2);
  b.addCone(0, -0.05, -4.35, 1.55, 1.65, 6, hullSteel, 0.50, 0.65, 2, 'z');

  // Armored waist-high side gunwales
  b.addBox(-2.68, 0.48, 0.15, 0.22, 0.78, 6.2, rustPlate, 0.56, 0.58, 2);
  b.addBox(2.68, 0.48, 0.15, 0.22, 0.78, 6.2, rustPlate, 0.56, 0.58, 2);
  b.addBox(0, 0.48, 3.28, 5.56, 0.78, 0.22, hullSteel, 0.52, 0.62, 2);
  b.addBox(-1.95, 0.48, -3.22, 1.55, 0.72, 0.22, hullSteel, 0.52, 0.62, 2, 0.42);
  b.addBox(1.95, 0.48, -3.22, 1.55, 0.72, 0.22, hullSteel, 0.52, 0.62, 2, -0.42);

  // Non-slip corrugated steel deck floor
  b.addBox(0, 0.14, 0.15, 5.15, 0.10, 6.1, deckSteel, 0.64, 0.55, 2);

  // Anti-shark perimeter scrap-iron thorn spikes!
  for (let i = -2; i <= 2; i++) {
    const sz = i * 1.15;
    b.addCone(-3.05, 0.08, sz, 0.11, 0.72, 5, spikeSteel, 0.30, 0.85, 2, 'x');
    b.addCone(3.05, 0.08, sz, 0.11, 0.72, 5, spikeSteel, 0.30, 0.85, 2, 'x');
  }

  // Central Helm Steering Console with glowing amber instruments
  b.addBox(0, 0.66, -1.35, 1.15, 0.98, 0.72, [0.22, 0.26, 0.29], 0.46, 0.64, 2);
  b.addBox(0, 1.18, -1.52, 1.18, 0.32, 0.12, [0.46, 0.72, 0.82], 0.12, 0.18, 0, 0, -0.35, 0);
  b.addCylinder(0, 1.02, -0.96, 0.30, 0.30, 0.07, 12, [0.58, 0.42, 0.24], 0.68, 0.25, 1, 'z');
  b.addBox(0.36, 1.16, -1.16, 0.18, 0.08, 0.14, [1.0, 0.65, 0.18], 0.2, 0.0, 5);

  // Stern Outboard Diesel Engine + Exhaust Pipe + Fuel Drum
  b.addBox(0, 0.48, 3.55, 1.25, 0.95, 0.88, [0.36, 0.24, 0.18], 0.48, 0.72, 2);
  b.addCylinder(0.42, 1.25, 3.58, 0.09, 0.11, 1.15, 8, [0.18, 0.20, 0.22], 0.42, 0.80, 2, 'y');
  b.addCylinder(-1.75, 0.56, 2.55, 0.34, 0.34, 0.84, 10, [0.76, 0.24, 0.16], 0.44, 0.55, 2, 'y');

  // Campfire stove & purifier tucked aft-starboard
  b.addCylinder(1.85, 0.25, 2.35, 0.48, 0.54, 0.16, 10, [0.36, 0.38, 0.40], 0.90, 0.08, 6, 'y');
  b.addCone(1.85, 0.48, 2.35, 0.18, 0.30, 8, [1.0, 0.54, 0.14], 0.2, 0.0, 5, 'y');

  return b.build();
}

/** Lv.5 改裝鋼鐵漁船: Welded trawler hull, rain/lightning-proof windowed pilothouse, bow searchlight, harpoon pedestal */
export function buildRaftLv5Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const navyHull: [number, number, number] = [0.16, 0.27, 0.35];
  const redKeel: [number, number, number] = [0.54, 0.20, 0.16];
  const cabinWhite: [number, number, number] = [0.64, 0.67, 0.68];
  const deckSteel: [number, number, number] = [0.27, 0.31, 0.34];

  // Heavy deep-sea trawler hull
  b.addBox(0, -0.22, 0.3, 6.4, 0.76, 7.2, redKeel, 0.55, 0.56, 2);
  b.addBox(0, 0.12, 0.3, 6.5, 0.24, 7.2, deckSteel, 0.62, 0.55, 2);
  b.addCone(0, 0.02, -4.55, 2.45, 2.55, 6, navyHull, 0.48, 0.62, 2, 'z');

  // High welded gunwales
  b.addBox(-3.22, 0.62, 0.3, 0.24, 0.92, 7.3, navyHull, 0.48, 0.60, 2);
  b.addBox(3.22, 0.62, 0.3, 0.24, 0.92, 7.3, navyHull, 0.48, 0.60, 2);
  b.addBox(0, 0.62, 3.88, 6.68, 0.92, 0.24, navyHull, 0.48, 0.60, 2);

  // Storm-proof Pilothouse Cabin (open window cutouts so 1st-person view is crisp & unobstructed!)
  const cabZ = 1.65;
  // Corner steel pillars supporting armored roof
  for (const [px, pz] of [[-2.15, cabZ - 1.35], [2.15, cabZ - 1.35], [-2.15, cabZ + 1.35], [2.15, cabZ + 1.35]]) {
    b.addBox(px, 1.55, pz, 0.22, 2.65, 0.22, cabinWhite, 0.50, 0.48, 2);
  }
  // Waist-high cabin walls (below eye line y=1.65)
  b.addBox(-2.15, 0.68, cabZ, 0.16, 0.95, 2.75, cabinWhite, 0.52, 0.45, 2);
  b.addBox(2.15, 0.68, cabZ, 0.16, 0.95, 2.75, cabinWhite, 0.52, 0.45, 2);
  b.addBox(0, 0.68, cabZ + 1.35, 4.35, 0.95, 0.16, cabinWhite, 0.52, 0.45, 2);
  // Armored lightning-proof cabin roof (y = 2.86, high above player head)
  b.addBox(0, 2.86, cabZ, 4.75, 0.20, 3.15, [0.34, 0.38, 0.42], 0.44, 0.68, 2);
  // Roof mast & sonar dome
  b.addCylinder(0, 3.65, cabZ + 0.35, 0.08, 0.12, 1.55, 8, [0.42, 0.46, 0.50], 0.40, 0.72, 2, 'y');

  // Helm wheel & glowing sonar console inside front of cabin
  b.addBox(0, 0.72, cabZ - 1.15, 1.65, 1.02, 0.58, [0.22, 0.26, 0.30], 0.48, 0.62, 2);
  b.addCylinder(0, 1.10, cabZ - 0.80, 0.32, 0.32, 0.07, 12, [0.58, 0.42, 0.24], 0.65, 0.25, 1, 'z');
  b.addBox(0.50, 1.24, cabZ - 1.02, 0.32, 0.14, 0.16, [0.18, 0.92, 0.64], 0.2, 0.0, 5);

  // Bow Searchlight Housing + Glowing Lens (y=2.98 on roof front edge)
  b.addBox(0, 3.08, cabZ - 1.48, 0.42, 0.34, 0.46, [0.24, 0.28, 0.32], 0.36, 0.76, 2);
  b.addCylinder(0, 3.08, cabZ - 1.72, 0.15, 0.15, 0.06, 10, [1.0, 0.96, 0.78], 0.1, 0.0, 5, 'z');

  // Bow Harpoon Cannon Pedestal Mount
  b.addCylinder(0, 0.62, -2.95, 0.26, 0.34, 0.88, 10, [0.28, 0.32, 0.36], 0.40, 0.76, 2, 'y');
  b.addBox(0, 1.10, -2.95, 0.42, 0.18, 0.55, [0.42, 0.46, 0.50], 0.36, 0.80, 2);

  // Rear Diesel Exhaust Stack
  b.addCylinder(1.65, 2.25, 3.25, 0.22, 0.26, 2.4, 10, redKeel, 0.48, 0.62, 2, 'y');

  return b.build();
}

/** Lv.6 裝甲巡邏艦: Sloped naval warship hull, armored bridge, diesel generator, bow twin autocannon barbette */
export function buildRaftLv6Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const navalGrey: [number, number, number] = [0.28, 0.33, 0.38];
  const darkArmor: [number, number, number] = [0.18, 0.22, 0.26];
  const accentAmber: [number, number, number] = [0.85, 0.58, 0.16];
  const deckGrey: [number, number, number] = [0.23, 0.27, 0.31];

  // Sloped armored naval corvette hull + low flared bow deck (never blocks panoramic forward sightline!)
  b.addBox(0, -0.24, 0.35, 7.4, 0.88, 8.2, darkArmor, 0.44, 0.72, 2);
  b.addBox(0, 0.16, 0.35, 7.5, 0.22, 8.2, deckGrey, 0.56, 0.65, 2);
  // Sleek low warship armored prow tapering forward below deck height
  b.addBox(0, -0.22, -4.65, 5.2, 0.82, 2.2, darkArmor, 0.44, 0.72, 2);
  b.addBox(0, 0.16, -4.65, 5.1, 0.20, 2.1, deckGrey, 0.54, 0.66, 2);
  b.addBox(0, -0.20, -6.05, 2.8, 0.76, 1.4, navalGrey, 0.42, 0.74, 2);
  b.addBox(0, 0.16, -6.05, 2.7, 0.18, 1.35, deckGrey, 0.54, 0.66, 2);

  // Sloped side armor bulwarks & low tubular bow safety railing
  b.addBox(-3.72, 0.62, 0.35, 0.26, 0.82, 8.3, navalGrey, 0.42, 0.74, 2, 0, 0, -0.14);
  b.addBox(3.72, 0.62, 0.35, 0.26, 0.82, 8.3, navalGrey, 0.42, 0.74, 2, 0, 0, 0.14);
  b.addBox(0, 0.62, 4.42, 7.6, 0.82, 0.26, navalGrey, 0.42, 0.74, 2);
  // Open forward tubular railing (like Ref 2 combat platform)
  b.addTube([[-3.6, 0.88, -3.7], [-2.5, 0.88, -5.6], [0, 0.88, -6.6], [2.5, 0.88, -5.6], [3.6, 0.88, -3.7]], 0.045, 8, false, navalGrey, 0.38, 0.80, 2);
  for (const [rx, rz] of [[-2.5, -5.6], [-1.3, -6.1], [1.3, -6.1], [2.5, -5.6]]) {
    b.addTube([[rx, 0.22, rz], [rx, 0.88, rz]], 0.036, 6, false, darkArmor, 0.40, 0.78, 2);
  }

  // Hazard stripe trim along bow deck
  b.addBox(0, 0.28, -3.45, 3.4, 0.04, 0.24, accentAmber, 0.48, 0.20, 0);

  // Armored Command Bridge (wide panoramic sightlines, lightning/rain-proof roof)
  const cabZ = 1.95;
  for (const [px, pz] of [[-2.55, cabZ - 1.45], [2.55, cabZ - 1.45], [-2.55, cabZ + 1.45], [2.55, cabZ + 1.45]]) {
    b.addBox(px, 1.68, pz, 0.28, 2.85, 0.28, navalGrey, 0.40, 0.76, 2);
  }
  b.addBox(-2.55, 0.74, cabZ, 0.22, 1.02, 2.95, darkArmor, 0.44, 0.74, 2);
  b.addBox(2.55, 0.74, cabZ, 0.22, 1.02, 2.95, darkArmor, 0.44, 0.74, 2);
  b.addBox(0, 0.74, cabZ + 1.45, 5.2, 1.02, 0.22, darkArmor, 0.44, 0.74, 2);
  // Bridge armored roof & naval radar mast
  b.addBox(0, 3.05, cabZ, 5.65, 0.26, 3.45, darkArmor, 0.38, 0.78, 2);
  b.addCylinder(0, 4.05, cabZ + 0.25, 0.12, 0.18, 1.95, 8, navalGrey, 0.36, 0.80, 2, 'y');

  // Command tactical console + glowing cyan radar display
  b.addBox(0, 0.76, cabZ - 1.25, 2.25, 1.06, 0.62, darkArmor, 0.42, 0.72, 2);
  b.addBox(-0.62, 1.32, cabZ - 1.12, 0.38, 0.16, 0.16, [0.16, 0.88, 0.96], 0.18, 0.0, 5);
  b.addBox(0.62, 1.32, cabZ - 1.12, 0.38, 0.16, 0.16, [0.22, 0.95, 0.56], 0.18, 0.0, 5);
  b.addCylinder(0, 1.16, cabZ - 0.88, 0.30, 0.30, 0.07, 12, [0.68, 0.72, 0.76], 0.32, 0.84, 2, 'z');

  // Dual high-power bow searchlights on bridge roof
  for (const sx of [-1.25, 1.25]) {
    b.addBox(sx, 3.28, cabZ - 1.62, 0.42, 0.34, 0.48, darkArmor, 0.34, 0.80, 2);
    b.addCylinder(sx, 3.28, cabZ - 1.88, 0.15, 0.15, 0.06, 10, [1.0, 0.96, 0.82], 0.1, 0.0, 5, 'z');
  }

  // Stern Diesel Generator Unit with glowing status coils
  b.addBox(-2.25, 0.78, 3.72, 1.55, 1.08, 1.05, [0.26, 0.34, 0.28], 0.46, 0.72, 2);
  b.addBox(-2.25, 1.02, 3.16, 0.46, 0.22, 0.08, [0.25, 0.96, 0.52], 0.15, 0.0, 5);
  b.addCylinder(2.15, 2.35, 3.78, 0.24, 0.30, 2.65, 10, darkArmor, 0.42, 0.76, 2, 'y');

  // Low-profile bow weapon mount pedestal (sits below line of sight!)
  b.addCylinder(0, 0.52, -4.65, 0.56, 0.68, 0.54, 12, navalGrey, 0.38, 0.80, 2, 'y');

  return b.build();
}

export function buildRadarDishMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addBox(0, 0, 0, 2.15, 0.24, 0.16, [0.76, 0.80, 0.84], 0.34, 0.78, 2);
  b.addBox(0, 0.18, 0, 0.28, 0.14, 0.28, [0.96, 0.32, 0.18], 0.2, 0.0, 5);
  return b.build();
}

/* ============================================================================
 * STAGE 2 RANGED WEAPON VIEWMODELS & PROJECTILES
 * ============================================================================ */

export function buildToolCrossbowViewModel(): MeshGeometry {
  const b = new MeshBuilder();
  addFirstPersonArm(b, 0.02, -0.04, 0.10);
  const wood: [number, number, number] = [0.46, 0.31, 0.18];
  const steel: [number, number, number] = [0.44, 0.49, 0.54];
  // Main stock rail
  b.addBox(0, 0.01, -0.22, 0.075, 0.075, 0.62, wood, 0.78, 0.05, 1);
  // Swept steel bow limbs (prod)
  b.addBox(-0.18, 0.03, -0.42, 0.34, 0.035, 0.045, steel, 0.34, 0.82, 2, -0.35);
  b.addBox(0.18, 0.03, -0.42, 0.34, 0.035, 0.045, steel, 0.34, 0.82, 2, 0.35);
  // Taut bowstring
  b.addBox(-0.14, 0.035, -0.26, 0.30, 0.012, 0.012, [0.80, 0.72, 0.56], 0.90, 0.0, 3, 0.42);
  b.addBox(0.14, 0.035, -0.26, 0.30, 0.012, 0.012, [0.80, 0.72, 0.56], 0.90, 0.0, 3, -0.42);
  // Loaded iron bolt
  b.addCylinder(0, 0.055, -0.36, 0.012, 0.012, 0.46, 8, [0.68, 0.72, 0.76], 0.30, 0.85, 2, 'z');
  b.addCone(0, 0.055, -0.61, 0.026, 0.09, 6, [0.84, 0.86, 0.88], 0.24, 0.90, 2, 'z');
  // Red fletching & rear sight
  b.addBox(0, 0.075, -0.14, 0.04, 0.025, 0.07, [0.86, 0.24, 0.16], 0.65, 0.05, 3);
  return b.build();
}

export function buildToolHarpoonViewModel(): MeshGeometry {
  const b = new MeshBuilder();
  const gunmetal: [number, number, number] = [0.22, 0.24, 0.27];
  const ironDark: [number, number, number] = [0.15, 0.17, 0.20];
  const gripWood: [number, number, number] = [0.36, 0.25, 0.16];
  const glove: [number, number, number] = [0.20, 0.20, 0.19];
  const skin: [number, number, number] = [0.64, 0.47, 0.37];
  const steel: [number, number, number] = [0.58, 0.62, 0.66];

  // Turned cylindrical cast-iron breech drum & rear elevation cap
  const breechProf: [number, number][] = [
    [-0.22, 0.01], [-0.22, 0.105], [-0.18, 0.125], [-0.04, 0.128],
    [0.01, 0.112], [0.06, 0.086], [0.08, 0.060], [0.08, 0.005],
  ];
  b.addLathe(-0.18, -0.01, -0.14, breechProf, 18, 'z', gunmetal, 0.42, 0.84, 2);

  // Turned heavy tapered naval harpoon barrel with muzzle flange & recoil rings
  const barrelProf: [number, number][] = [
    [-0.78, 0.068], [-0.74, 0.078], [-0.70, 0.064],
    [-0.42, 0.068], [-0.36, 0.082], [-0.10, 0.086], [-0.04, 0.095],
  ];
  b.addLathe(-0.18, 0.07, -0.24, barrelProf, 16, 'z', gunmetal, 0.36, 0.86, 2);

  // Loaded heavy forged barbed harpoon spear protruding from muzzle
  b.addTube([[-0.18, 0.07, -0.92], [-0.18, 0.07, -1.36]], [0.020, 0.016], 10, false, steel, 0.28, 0.90, 2);
  b.addLathe(-0.18, 0.07, -1.42, [[-0.08, 0.018], [-0.02, 0.056], [0.16, 0.002]], 10, 'z', steel, 0.24, 0.92, 2);
  // Flared harpoon side barbs
  b.addTube([[-0.18, 0.07, -1.38], [-0.24, 0.07, -1.28]], [0.012, 0.004], 6, false, steel, 0.28, 0.90, 2);
  b.addTube([[-0.18, 0.07, -1.38], [-0.12, 0.07, -1.28]], [0.012, 0.004], 6, false, steel, 0.28, 0.90, 2);

  // Twin smooth curved steel spade-grip handlebars + sculpted dark-gloved hands
  for (const side of [-1, 1]) {
    const gx = -0.18 + side * 0.21;
    // Curved tubular steel bracket connecting breech to vertical spade grip
    b.addTube(
      [
        [-0.18 + side * 0.09, 0.04, -0.12],
        [-0.18 + side * 0.16, 0.06, -0.09],
        [gx, 0.045, -0.07],
        [gx, -0.07, -0.07],
      ],
      [0.018, 0.017, 0.016, 0.022],
      10, false, ironDark, 0.40, 0.84, 2,
    );
    // Wooden grip sleeve
    b.addLathe(gx, -0.02, -0.07, [[-0.06, 0.024], [0, 0.027], [0.06, 0.024]], 10, 'y', gripWood, 0.78, 0.05, 1);

    // Sculpted tactical-gloved forearm, rounded hand, curled fingers & bare thumb
    b.addTube(
      [[gx + side * 0.14, -0.28, 0.34], [gx + side * 0.08, -0.14, 0.14], [gx + side * 0.03, -0.05, 0.00]],
      [0.054, 0.048, 0.042],
      12, false, glove, 0.72, 0.08, 4,
    );
    b.addEllipsoid(gx + side * 0.015, -0.035, -0.04, 0.050, 0.054, 0.052, 12, 10, glove, 0.70, 0.08, 4);
    b.addTube(
      [[gx - side * 0.01, -0.01, -0.02], [gx - side * 0.032, 0.018, -0.052], [gx - side * 0.015, 0.032, -0.078]],
      [0.016, 0.014, 0.012],
      8, false, skin, 0.66, 0.02, 4,
    );
  }
  return b.build();
}

export function buildToolAutocannonViewModel(): MeshGeometry {
  const b = new MeshBuilder();
  const darkMetal: [number, number, number] = [0.20, 0.24, 0.28];
  const barrelSteel: [number, number, number] = [0.46, 0.50, 0.56];
  const brass: [number, number, number] = [0.84, 0.68, 0.28];
  // Twin naval autocannon chassis
  b.addBox(0, -0.02, -0.14, 0.26, 0.16, 0.48, darkMetal, 0.38, 0.82, 2);
  // Twin heavy barrels + cooling shrouds
  for (const bx of [-0.075, 0.075]) {
    b.addCylinder(bx, 0.01, -0.58, 0.032, 0.036, 0.68, 10, barrelSteel, 0.30, 0.88, 2, 'z');
    b.addCylinder(bx, 0.01, -0.42, 0.046, 0.046, 0.26, 10, darkMetal, 0.42, 0.78, 2, 'z');
    // Muzzle flash suppressor ring
    b.addCylinder(bx, 0.01, -0.94, 0.042, 0.036, 0.07, 8, darkMetal, 0.36, 0.84, 2, 'z');
  }
  // Side brass ammo feed drum
  b.addCylinder(0.18, -0.04, -0.14, 0.075, 0.075, 0.16, 10, brass, 0.34, 0.82, 2, 'x');
  // Glowing cyan optical sight reticle frame
  b.addBox(0, 0.11, -0.12, 0.10, 0.07, 0.03, darkMetal, 0.35, 0.80, 2);
  b.addBox(0, 0.11, -0.13, 0.024, 0.024, 0.02, [0.18, 0.94, 0.88], 0.15, 0.0, 5);
  return b.build();
}

export function buildProjBoltMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addCylinder(0, 0, 0, 0.025, 0.025, 0.75, 6, [0.76, 0.80, 0.84], 0.30, 0.85, 2, 'z');
  b.addCone(0, 0, -0.44, 0.055, 0.18, 6, [0.95, 0.72, 0.24], 0.25, 0.85, 5, 'z');
  return b.build();
}

export function buildProjHarpoonMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addCylinder(0, 0, 0, 0.042, 0.042, 1.35, 8, [0.74, 0.78, 0.84], 0.28, 0.88, 2, 'z');
  b.addCone(0, 0, -0.78, 0.11, 0.36, 6, [0.92, 0.95, 0.98], 0.22, 0.92, 2, 'z');
  b.addBox(0, 0, 0.56, 0.22, 0.04, 0.26, [0.92, 0.38, 0.16], 0.45, 0.40, 2);
  return b.build();
}

export function buildProjShellMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addCylinder(0, 0, 0, 0.045, 0.045, 0.46, 6, [1.0, 0.80, 0.26], 0.18, 0.2, 5, 'z');
  return b.build();
}

export function buildProjAcidMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addCylinder(0, 0, 0, 0.26, 0.22, 0.52, 8, [0.42, 1.0, 0.22], 0.2, 0.0, 5, 'z');
  b.addBox(0.14, 0.08, 0.14, 0.18, 0.18, 0.18, [0.68, 1.0, 0.28], 0.2, 0.0, 5);
  return b.build();
}

/* ============================================================================
 * STAGE 2 EXPLORABLE SEA RUINS (T2 / T3 Material & Blueprint Sites)
 * ============================================================================ */

/** 廢棄浮標 Abandoned Sea Buoy (T2 starter ruin) */
export function buildRuinBuoyMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const buoyRed: [number, number, number] = [0.76, 0.22, 0.18];
  const whiteBand: [number, number, number] = [0.78, 0.80, 0.78];
  const rust: [number, number, number] = [0.38, 0.26, 0.20];
  // Wide floating steel base drum
  b.addCylinder(0, 0.35, 0, 1.45, 1.55, 1.35, 12, buoyRed, 0.52, 0.52, 2, 'y');
  b.addCylinder(0, 1.10, 0, 1.25, 1.35, 0.38, 12, whiteBand, 0.56, 0.38, 2, 'y');
  // Steel lattice tower legs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    b.addCylinder(Math.cos(a) * 0.72, 2.65, Math.sin(a) * 0.72, 0.09, 0.12, 2.85, 6, rust, 0.60, 0.55, 2, 'y');
  }
  b.addBox(0, 3.85, 0, 1.45, 0.18, 1.45, rust, 0.58, 0.55, 2);
  // Glowing amber salvage beacon
  b.addCylinder(0, 4.45, 0, 0.32, 0.38, 0.85, 8, [1.0, 0.62, 0.14], 0.15, 0.0, 5, 'y');
  // Floating T2 salvage crate tethered beside buoy
  b.addBox(2.35, 0.28, 0.45, 1.15, 0.85, 1.15, [0.34, 0.46, 0.52], 0.55, 0.55, 2, 0.3);
  return b.build();
}

/** 沉沒高樓頂層 Submerged Skyscraper Rooftop (T2/T3 urban ruin) */
export function buildRuinSkyscraperMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const concrete: [number, number, number] = [0.34, 0.39, 0.43];
  const darkConcrete: [number, number, number] = [0.22, 0.26, 0.30];
  const rust: [number, number, number] = [0.44, 0.28, 0.20];
  // Semi-submerged high-rise upper floors protruding from waves
  b.addBox(0, 2.2, 0, 11.5, 9.2, 10.5, concrete, 0.86, 0.08, 6, 0.06, 0.04, -0.05);
  // Rooftop access penthouse & rusted AC units
  b.addBox(-2.4, 7.6, -1.8, 3.8, 2.4, 3.6, darkConcrete, 0.86, 0.12, 6, 0.06, 0.04, -0.05);
  b.addBox(2.6, 7.1, 2.0, 2.2, 1.4, 1.8, rust, 0.62, 0.52, 2);
  // Helipad yellow-amber edge marker & radio mast
  b.addBox(1.8, 6.85, -1.8, 3.6, 0.14, 3.6, [0.76, 0.56, 0.18], 0.72, 0.12, 0);
  b.addCylinder(-2.4, 11.5, -1.8, 0.14, 0.26, 5.8, 8, rust, 0.56, 0.62, 2, 'y');
  // Bright cyan-amber signal beacon
  b.addBox(-2.4, 14.6, -1.8, 0.75, 0.75, 0.75, [0.24, 0.92, 1.0], 0.15, 0.0, 5);
  return b.build();
}

/** 廢棄鑽油平台 Abandoned Oil Rig (High-tier T3 military/tech ruin) */
export function buildRuinOilRigMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const rustSteel: [number, number, number] = [0.42, 0.28, 0.20];
  const deckSteel: [number, number, number] = [0.26, 0.31, 0.36];
  const yellowTrim: [number, number, number] = [0.86, 0.64, 0.16];
  // 4 giant submerged support pylons
  for (const [lx, lz] of [[-5.6, -4.4], [5.6, -4.4], [-5.6, 4.4], [5.6, 4.4]]) {
    b.addCylinder(lx, 3.2, lz, 0.95, 1.15, 11.5, 8, rustSteel, 0.64, 0.52, 2, 'y');
  }
  // Main steel platform deck
  b.addBox(0, 8.6, 0, 14.2, 1.8, 11.4, deckSteel, 0.68, 0.55, 2, 0, 0, 0.03);
  // Control module + T3 military crate silhouette
  b.addBox(-3.4, 11.4, -1.4, 5.2, 3.8, 4.8, deckSteel, 0.72, 0.35, 6);
  b.addBox(-3.4, 13.45, -1.4, 5.4, 0.24, 5.0, yellowTrim, 0.52, 0.28, 0);
  // Crane boom jutting over sea
  b.addBox(5.8, 11.6, 2.2, 7.6, 0.65, 0.65, yellowTrim, 0.50, 0.52, 2, -0.35, 0, 0.24);
  // Tall skeletal drill derrick + glowing T3 distress beacon
  b.addCone(2.6, 16.5, -0.8, 2.1, 14.5, 4, rustSteel, 0.58, 0.60, 2, 'y');
  b.addBox(2.6, 24.0, -0.8, 0.95, 0.95, 0.95, [1.0, 0.42, 0.16], 0.15, 0.0, 5);
  return b.build();
}

/* ============================================================================
 * STAGE 2 NEW SEA MONSTERS & WEATHER DISASTERS
 * ============================================================================ */

/** 寄生藤壺群 Parasitic Barnacle Cluster (clings to hull) */
export function buildBarnacleClusterMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const shell: [number, number, number] = [0.34, 0.28, 0.38];
  const core: [number, number, number] = [0.95, 0.36, 0.22];
  b.addCone(0, 0.20, 0, 0.36, 0.42, 7, shell, 0.82, 0.08, 4, 'y');
  b.addCone(0.28, 0.14, 0.16, 0.24, 0.30, 6, shell, 0.84, 0.08, 4, 'y');
  b.addCone(-0.26, 0.15, -0.14, 0.26, 0.34, 6, shell, 0.84, 0.08, 4, 'y');
  b.addCylinder(0, 0.34, 0, 0.14, 0.16, 0.14, 6, core, 0.2, 0.0, 5, 'y');
  return b.build();
}

/** 腐蝕酸液海蛇頭部 Acid Sea Serpent Head (glowing toxic green throat sac!) */
export function buildSerpentHeadMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const scale: [number, number, number] = [0.14, 0.38, 0.30];
  const acidGlow: [number, number, number] = [0.46, 1.0, 0.20];
  // Armored serpentine head facing -Z
  b.addCylinder(0, 0.15, -0.25, 0.38, 0.56, 1.65, 10, scale, 0.30, 0.14, 4, 'z');
  // Glowing venomous throat sac underneath (telegraph weakspot!)
  b.addBox(0, -0.24, -0.10, 0.62, 0.34, 0.96, acidGlow, 0.20, 0.0, 5);
  // Swept dorsal crest & toxic yellow eyes
  b.addPrismFin(0, 0.52, 0.10, 0.88, 0.72, 0.12, 0.45, [0.22, 0.58, 0.34], 0.32, 4);
  b.addBox(-0.32, 0.32, -0.68, 0.14, 0.12, 0.16, [0.95, 1.0, 0.18], 0.15, 0.0, 5);
  b.addBox(0.32, 0.32, -0.68, 0.14, 0.12, 0.16, [0.95, 1.0, 0.18], 0.15, 0.0, 5);
  return b.build();
}

/** 腐蝕酸液海蛇軀幹段 Acid Sea Serpent Body Segment */
export function buildSerpentSegMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const scale: [number, number, number] = [0.16, 0.42, 0.32];
  b.addCylinder(0, 0, 0, 0.44, 0.46, 1.45, 10, scale, 0.32, 0.12, 4, 'z');
  b.addBox(0, 0.46, 0, 0.10, 0.42, 0.95, [0.34, 0.82, 0.26], 0.35, 0.05, 4);
  return b.build();
}

/** 深海巨型章魚觸手 Giant Octopus Tentacle (pivots at base y=0, rises 5.5m!) */
export function buildOctopusTentacleMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const skin: [number, number, number] = [0.46, 0.14, 0.22];
  const sucker: [number, number, number] = [0.78, 0.54, 0.58];
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const r = 0.48 * (1 - t * 0.72);
    const y = i * 0.88 + 0.44;
    const zCurve = -Math.sin(t * Math.PI * 0.85) * 0.85;
    b.addCylinder(0, y, zCurve, r * 0.88, r, 0.96, 8, skin, 0.34, 0.08, 4, 'y');
    // Pale suction cups on inner edge facing ship
    b.addCylinder(0, y, zCurve - r * 0.82, r * 0.34, r * 0.34, 0.16, 6, sucker, 0.50, 0.02, 4, 'z');
  }
  return b.build();
}

/** 深海巨型章魚主體 Giant Octopus Mantle Head */
export function buildOctopusMantleMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const skin: [number, number, number] = [0.42, 0.12, 0.20];
  const ridge: [number, number, number] = [0.58, 0.20, 0.28];
  b.addCylinder(0, 1.4, 0, 1.45, 2.25, 3.2, 12, skin, 0.32, 0.08, 4, 'y');
  b.addCone(0, 3.65, 0, 1.45, 1.8, 10, ridge, 0.34, 0.08, 4, 'y');
  // Giant glowing amber abyssal eyes
  b.addBox(-1.45, 0.85, -1.25, 0.48, 0.42, 0.48, [1.0, 0.68, 0.12], 0.15, 0.0, 5);
  b.addBox(1.45, 0.85, -1.25, 0.48, 0.42, 0.48, [1.0, 0.68, 0.12], 0.15, 0.0, 5);
  return b.build();
}

/** 酸液腐蝕池 Acid Pool on Deck */
export function buildAcidPoolMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addCylinder(0, 0.03, 0, 0.92, 0.98, 0.05, 12, [0.38, 0.96, 0.18], 0.20, 0.0, 5, 'y');
  b.addCylinder(0.24, 0.06, -0.18, 0.32, 0.38, 0.05, 8, [0.64, 1.0, 0.28], 0.15, 0.0, 5, 'y');
  return b.build();
}

/** 海上水龍捲漏斗 Ocean Waterspout Funnel (towering 28m spinning vortex!) */
export function buildWaterspoutFunnelMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const mist: [number, number, number] = [0.52, 0.64, 0.70];
  const darkCore: [number, number, number] = [0.24, 0.34, 0.40];
  // Base turbulent spray collar
  b.addCylinder(0, 1.6, 0, 3.4, 5.2, 3.4, 12, mist, 0.78, 0.05, 3, 'y');
  // Swirling tapered funnel column
  b.addCylinder(0.4, 7.5, -0.2, 2.2, 3.2, 9.2, 12, darkCore, 0.70, 0.05, 3, 'y');
  b.addCylinder(-0.5, 16.5, 0.3, 4.4, 2.1, 10.0, 12, darkCore, 0.72, 0.05, 3, 'y');
  b.addCylinder(0.2, 25.0, 0, 8.8, 4.2, 8.2, 12, mist, 0.80, 0.04, 3, 'y');
  return b.build();
}

/** 閃電雷暴 3D 落雷柱 Visible 3D Lightning Bolt */
export function buildLightningBoltMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const boltCol: [number, number, number] = [0.82, 0.95, 1.0];
  b.addBox(0, 5, 0, 0.45, 11, 0.45, boltCol, 0.1, 0.0, 5, 0, 0, 0.14);
  b.addBox(1.2, 15, 0.4, 0.42, 11, 0.42, boltCol, 0.1, 0.0, 5, 0, 0, -0.18);
  b.addBox(-0.6, 25, -0.3, 0.38, 12, 0.38, boltCol, 0.1, 0.0, 5, 0, 0, 0.12);
  b.addBox(0.8, 36, 0.2, 0.36, 12, 0.36, boltCol, 0.1, 0.0, 5, 0, 0, -0.10);
  return b.build();
}

/* ============================================================================
 * STAGE 3 FORTRESS SHIPS, SKY-CARRIER, CLOUDS, SUPER TSUNAMI & LEVIATHAN BOSS
 * ============================================================================ */

/** Lv.7 末日驅逐艦 Apocalypse Destroyer (twin turret mounts, bridge tower, armored prow) */
export function buildRaftLv7Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const hull: [number, number, number] = [0.22, 0.27, 0.32];
  const deck: [number, number, number] = [0.28, 0.33, 0.38];
  const accent: [number, number, number] = [0.85, 0.56, 0.16];
  const glass: [number, number, number] = [0.22, 0.54, 0.72];

  // Sleek naval destroyer main hull
  b.addBox(0, -0.45, 0.1, 6.2, 1.35, 10.6, hull, 0.42, 0.80, 2);
  // Sharp armored wave-piercing bow
  b.addCone(0, -0.35, -6.35, 3.1, 3.4, 4, hull, 0.40, 0.82, 2, 'z');
  // Non-slip flight/combat deck + warning stripes
  b.addBox(0, 0.25, 0.0, 5.8, 0.12, 10.2, deck, 0.58, 0.65, 2);
  b.addBox(-2.55, 0.32, 0.0, 0.18, 0.04, 9.6, accent, 0.45, 0.2, 0);
  b.addBox(2.55, 0.32, 0.0, 0.18, 0.04, 9.6, accent, 0.45, 0.2, 0);
  // Armored gunwales
  b.addBox(-2.98, 0.66, 0.2, 0.22, 0.78, 9.8, hull, 0.44, 0.78, 2);
  b.addBox(2.98, 0.66, 0.2, 0.22, 0.78, 9.8, hull, 0.44, 0.78, 2);
  b.addBox(0, 0.66, 5.2, 6.1, 0.78, 0.24, hull, 0.44, 0.78, 2);

  // Rear tiered combat bridge & radar mast (behind player at z=+3.4)
  b.addBox(0, 1.65, 3.6, 3.4, 2.5, 2.4, hull, 0.40, 0.80, 2);
  b.addBox(0, 2.25, 2.38, 2.9, 0.75, 0.12, glass, 0.14, 0.45, 0);
  b.addCylinder(0, 3.85, 3.7, 0.16, 0.22, 2.1, 8, [0.34, 0.40, 0.46], 0.35, 0.85, 2, 'y');

  // Twin Semi-Auto Turret Barbettes (port & starboard bow)
  b.addCylinder(-2.1, 0.65, -3.1, 0.52, 0.62, 0.7, 10, [0.34, 0.39, 0.44], 0.38, 0.85, 2, 'y');
  b.addCylinder(2.1, 0.65, -3.1, 0.52, 0.62, 0.7, 10, [0.34, 0.39, 0.44], 0.38, 0.85, 2, 'y');

  // Bow marine searchlight housing
  b.addCylinder(0, 0.72, -5.0, 0.32, 0.32, 0.42, 10, [0.95, 0.98, 0.85], 0.12, 0.1, 5, 'z');
  return b.build();
}

/** Lv.8 鋼鐵要塞艦 Iron Fortress Ship (Hydroponic Greenhouse dome + Shield Generator + Drone pad) */
export function buildRaftLv8Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const hull: [number, number, number] = [0.20, 0.25, 0.30];
  const armor: [number, number, number] = [0.30, 0.36, 0.42];
  const cyan: [number, number, number] = [0.28, 0.88, 1.0];
  const flora: [number, number, number] = [0.22, 0.76, 0.38];

  // Heavy twin-chined fortress hull
  b.addBox(0, -0.52, 0.0, 8.2, 1.55, 12.2, hull, 0.42, 0.82, 2);
  b.addBox(-4.35, -0.25, 0.0, 0.9, 1.25, 10.6, armor, 0.38, 0.85, 2);
  b.addBox(4.35, -0.25, 0.0, 0.9, 1.25, 10.6, armor, 0.38, 0.85, 2);
  b.addCone(0, -0.4, -7.4, 3.8, 3.4, 4, hull, 0.38, 0.84, 2, 'z');
  b.addBox(0, 0.28, 0.0, 7.8, 0.14, 11.8, [0.26, 0.31, 0.36], 0.54, 0.68, 2);

  // Fortress Bridge Citadel (starboard-aft so center view is wide open)
  b.addBox(2.4, 1.95, 3.4, 2.8, 3.2, 3.2, hull, 0.38, 0.82, 2);
  b.addBox(2.4, 2.75, 1.78, 2.4, 0.72, 0.12, [0.24, 0.62, 0.82], 0.12, 0.45, 0);

  // Hydroponic Greenhouse Bio-Dome (port-aft: glowing lush greenery + glass ribs)
  b.addBox(-2.6, 0.85, 3.2, 2.4, 1.1, 2.6, [0.38, 0.48, 0.54], 0.25, 0.6, 2);
  b.addBox(-2.6, 1.15, 3.2, 1.9, 0.65, 2.1, flora, 0.65, 0.05, 0);
  b.addBox(-2.6, 1.75, 3.2, 2.2, 0.55, 2.4, [0.55, 0.86, 0.96], 0.14, 0.2, 0);

  // Central Energy Shield Core Pylon (glowing cyan energy column)
  b.addCylinder(0, 1.4, 4.8, 0.58, 0.72, 2.2, 10, armor, 0.32, 0.88, 2, 'y');
  b.addCylinder(0, 2.75, 4.8, 0.36, 0.36, 0.9, 10, cyan, 0.1, 0.0, 5, 'y');

  // Twin Defense Turret Barbettes & Bow Searchlight
  b.addCylinder(-3.1, 0.72, -3.6, 0.58, 0.68, 0.78, 10, armor, 0.38, 0.86, 2, 'y');
  b.addCylinder(3.1, 0.72, -3.6, 0.58, 0.68, 0.78, 10, armor, 0.38, 0.86, 2, 'y');
  b.addCylinder(0, 0.78, -5.9, 0.36, 0.36, 0.45, 10, [0.96, 0.98, 0.88], 0.12, 0.1, 5, 'z');
  return b.build();
}

/** Lv.9 反重力浮空巡洋艦 Anti-Gravity Hover Cruiser (4 glowing cyan grav-pods) */
export function buildRaftLv9Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const hull: [number, number, number] = [0.22, 0.27, 0.34];
  const trim: [number, number, number] = [0.76, 0.82, 0.88];
  const cyan: [number, number, number] = [0.24, 0.92, 1.0];
  const flora: [number, number, number] = [0.22, 0.78, 0.40];

  // Sleek aerodynamic hovering hull
  b.addBox(0, -0.35, 0.0, 8.8, 1.25, 13.4, hull, 0.34, 0.84, 2);
  b.addCone(0, -0.25, -8.3, 4.1, 3.8, 4, trim, 0.32, 0.86, 2, 'z');
  b.addBox(0, 0.30, 0.0, 8.2, 0.14, 12.8, [0.24, 0.29, 0.36], 0.50, 0.70, 2);
  // Glowing cyan flight deck guide strips
  b.addBox(-3.6, 0.39, -0.5, 0.14, 0.04, 10.6, cyan, 0.12, 0.0, 5);
  b.addBox(3.6, 0.39, -0.5, 0.14, 0.04, 10.6, cyan, 0.12, 0.0, 5);

  // 4 Quad Anti-Gravity Hover Ring Thrusters (port/starboard bow & stern)
  const podCoords: [number, number][] = [
    [-4.8, -3.8],
    [4.8, -3.8],
    [-4.8, 3.8],
    [4.8, 3.8],
  ];
  for (const [px, pz] of podCoords) {
    b.addCylinder(px, -0.25, pz, 1.35, 1.45, 0.85, 12, hull, 0.35, 0.85, 2, 'y');
    b.addCylinder(px, -0.78, pz, 1.05, 0.72, 0.42, 12, cyan, 0.1, 0.0, 5, 'y');
  }

  // Starboard Command Bridge + Port Hydroponic Dome
  b.addBox(3.1, 2.0, 3.4, 2.2, 3.2, 3.8, hull, 0.34, 0.85, 2);
  b.addBox(3.1, 2.85, 1.48, 1.9, 0.72, 0.12, cyan, 0.12, 0.1, 5);
  b.addBox(-3.0, 1.05, 3.4, 2.2, 1.25, 2.6, flora, 0.60, 0.08, 0);
  b.addBox(-3.0, 1.85, 3.4, 2.4, 0.55, 2.8, [0.58, 0.90, 1.0], 0.15, 0.2, 0);

  // Twin Turret Mounts
  b.addCylinder(-3.2, 0.75, -4.4, 0.6, 0.7, 0.75, 10, trim, 0.36, 0.85, 2, 'y');
  b.addCylinder(3.2, 0.75, -4.4, 0.6, 0.7, 0.75, 10, trim, 0.36, 0.85, 2, 'y');
  return b.build();
}

/** Lv.10 空天母艦 Abyssal Sky-Carrier (Helicarrier-class Colossal Flying Carrier with 4 Smooth Circular Ducted-Fan Turbines, Multi-Tier Bridge & VTOLs!) */
export function buildRaftLv10Mesh(): MeshGeometry {
  const b = new MeshBuilder();
  const hullDark: [number, number, number] = [0.16, 0.19, 0.23];
  const flightDeck: [number, number, number] = [0.22, 0.25, 0.28];
  const armorGrey: [number, number, number] = [0.42, 0.46, 0.50];
  const rotorSteel: [number, number, number] = [0.30, 0.34, 0.38];
  const whitePaint: [number, number, number] = [0.80, 0.82, 0.84];
  const amberGlow: [number, number, number] = [1.0, 0.66, 0.30];
  const cyanGlow: [number, number, number] = [0.32, 0.84, 1.0];
  const flora: [number, number, number] = [0.20, 0.56, 0.32];

  // Tapered armored carrier keel & lower hull sponsons
  b.addBox(0, -1.05, 0.2, 10.6, 2.2, 16.8, hullDark, 0.44, 0.84, 2);
  b.addBox(0, -0.15, 0.2, 11.8, 0.9, 17.4, hullDark, 0.42, 0.84, 2);
  // Broad dark-slate wet flight deck + canted angled runway sponson
  b.addBox(0, 0.32, 0.0, 12.8, 0.24, 18.2, flightDeck, 0.46, 0.64, 2);
  b.addBox(-1.1, 0.33, -1.0, 10.4, 0.22, 15.6, flightDeck, 0.44, 0.62, 2, 0.08, 0, 0);
  // Forward bow ramp & stern elevator deck lip
  b.addBox(0, 0.44, -9.8, 8.6, 0.32, 2.6, armorGrey, 0.46, 0.74, 2, 0, 0.08, 0);
  b.addBox(0, 0.30, 9.6, 7.2, 0.24, 1.8, hullDark, 0.48, 0.78, 2);

  // Authentic naval carrier painted runway markings (white center dashes + edge stripes)
  for (let i = -4; i <= 4; i++) {
    b.addBox(-0.6, 0.45, i * 1.95, 0.22, 0.02, 1.05, whitePaint, 0.62, 0.08, 0);
  }
  b.addBox(-5.65, 0.45, 0, 0.16, 0.02, 16.8, whitePaint, 0.60, 0.08, 0);
  b.addBox(4.35, 0.45, 0, 0.16, 0.02, 16.8, whitePaint, 0.60, 0.08, 0);
  b.addBox(-0.6, 0.45, -7.8, 4.4, 0.02, 0.26, amberGlow, 0.45, 0.12, 0);
  b.addBox(-0.6, 0.45, -7.2, 4.4, 0.02, 0.16, whitePaint, 0.60, 0.08, 0);

  // 4 Colossal Outboard Helicarrier Smooth Torus Ducted-Fan Turbo-Rotors!
  const turbines: [number, number][] = [
    [-8.4, -4.8],
    [8.4, -4.8],
    [-8.4, 4.8],
    [8.4, 4.8],
  ];
  const hubProf: [number, number][] = [
    [-0.55, 0.02], [-0.55, 0.85], [0.05, 0.96], [0.52, 0.68], [0.78, 0.32], [0.92, 0.02],
  ];
  for (const [tx, tz] of turbines) {
    // Heavy riveted cantilever pylon connecting carrier hull to rotor nacelle
    b.addBox(tx * 0.66, -0.12, tz, 4.4, 0.86, 2.35, hullDark, 0.44, 0.84, 2);
    // Smooth 24-segment circular steel shroud torus ring (ZERO clunky boxes!)
    const torusPts: [number, number, number][] = [];
    const ringR = 2.65;
    for (let s = 0; s < 24; s++) {
      const a = (s / 24) * Math.PI * 2;
      torusPts.push([tx + Math.cos(a) * ringR, 0.0, tz + Math.sin(a) * ringR]);
    }
    b.addTube(torusPts, 0.56, 12, true, armorGrey, 0.38, 0.86, 2);
    // Upper intake bezel ring
    const lipPts: [number, number, number][] = torusPts.map(([px, , pz]) => [px, 0.46, pz]);
    b.addTube(lipPts, 0.22, 8, true, hullDark, 0.34, 0.88, 2);
    // Smooth domed turbo-hub + 5 swept fan rotor blades inside shroud
    b.addLathe(tx, 0.02, tz, hubProf, 16, 'y', armorGrey, 0.34, 0.88, 2);
    for (let k = 0; k < 5; k++) {
      const ba = (k / 5) * Math.PI * 2 + 0.25;
      b.addBox(tx + Math.cos(ba) * 1.18, 0.06, tz + Math.sin(ba) * 1.18, 2.15, 0.11, 0.48, rotorSteel, 0.32, 0.88, 2, -ba, 0.18, 0);
    }
    // Glowing blue-white plasma thrust ring + hot amber inner jet plume beneath rotor
    b.addLathe(tx, -1.25, tz, [[-0.95, 0.65], [0.0, 1.55], [0.85, 2.05]], 16, 'y', cyanGlow, 0.12, 0.0, 5);
    b.addLathe(tx, -1.45, tz, [[-1.15, 0.22], [0.0, 0.68], [0.85, 0.95]], 12, 'y', amberGlow, 0.10, 0.0, 5);
  }

  // Towering Multi-Tier Naval Command Bridge Island (Starboard side)
  b.addBox(5.1, 1.9, 1.8, 2.4, 3.1, 5.2, hullDark, 0.42, 0.84, 2);
  b.addBox(5.1, 3.9, 1.6, 2.1, 1.4, 4.2, armorGrey, 0.40, 0.84, 2);
  b.addBox(5.1, 3.85, -0.52, 1.85, 0.48, 0.10, cyanGlow, 0.15, 0.0, 5);
  b.addBox(4.02, 3.85, 1.4, 0.10, 0.44, 3.4, cyanGlow, 0.15, 0.0, 5);
  // Twin smooth spherical naval SATCOM radomes
  b.addEllipsoid(4.65, 5.0, 0.55, 0.44, 0.44, 0.44, 12, 10, whitePaint, 0.34, 0.12, 0);
  b.addEllipsoid(5.55, 5.0, 0.55, 0.44, 0.44, 0.44, 12, 10, whitePaint, 0.34, 0.12, 0);
  // Tall steel naval radar mast + crossbars
  b.addTube([[5.1, 4.6, 2.4], [5.1, 8.9, 2.4]], [0.24, 0.12], 10, false, armorGrey, 0.36, 0.86, 2);
  b.addBox(5.1, 6.2, 2.4, 2.6, 0.14, 0.18, armorGrey, 0.38, 0.86, 2);
  b.addBox(5.1, 7.6, 2.4, 1.7, 0.12, 0.16, armorGrey, 0.38, 0.86, 2);
  b.addEllipsoid(5.1, 9.1, 2.4, 0.30, 0.30, 0.30, 10, 8, whitePaint, 0.35, 0.15, 0);

  // 3 Parked Tactical VTOL Tilt-Rotor Aircraft Silhouettes on Flight Deck
  const vtols: [number, number, number][] = [
    [-2.4, -2.6, 0.32],
    [1.8, -3.4, -0.25],
    [-3.1, 2.4, 0.18],
  ];
  for (const [vx, vz, vyaw] of vtols) {
    b.addBox(vx, 0.78, vz, 0.72, 0.52, 2.15, armorGrey, 0.42, 0.76, 2, vyaw, 0, 0);
    b.addBox(vx, 0.96, vz + 0.05, 2.65, 0.14, 0.48, hullDark, 0.44, 0.80, 2, vyaw, 0, 0);
    b.addCylinder(vx - 1.25, 1.12, vz + 0.05, 0.42, 0.42, 0.06, 10, rotorSteel, 0.38, 0.82, 2, 'y');
    b.addCylinder(vx + 1.25, 1.12, vz + 0.05, 0.42, 0.42, 0.06, 10, rotorSteel, 0.38, 0.82, 2, 'y');
  }

  // Port Aft Hydroponic Greenhouse Bio-Sanctuary
  b.addBox(-4.6, 0.95, 5.8, 2.2, 0.95, 3.0, flora, 0.58, 0.05, 0);
  b.addBox(-4.6, 1.62, 5.8, 2.4, 0.45, 3.2, [0.50, 0.74, 0.82], 0.18, 0.24, 0);

  // Deck CIWS Defense Barbettes
  b.addCylinder(-5.1, 0.78, -6.2, 0.62, 0.74, 0.78, 12, armorGrey, 0.38, 0.86, 2, 'y');
  b.addCylinder(4.8, 0.78, -6.2, 0.62, 0.74, 0.78, 12, armorGrey, 0.38, 0.86, 2, 'y');
  return b.build();
}

/** 半自動防衛砲台 Semi-Auto Defense Turret (rotates to track & fire at monsters!) */
export function buildAutoTurretMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const armor: [number, number, number] = [0.34, 0.40, 0.48];
  const barrel: [number, number, number] = [0.18, 0.22, 0.28];
  const sensor: [number, number, number] = [0.24, 0.95, 1.0];
  b.addBox(0, 0.32, 0, 0.95, 0.58, 1.1, armor, 0.34, 0.88, 2);
  b.addCylinder(-0.22, 0.36, -0.95, 0.09, 0.11, 1.35, 8, barrel, 0.26, 0.92, 2, 'z');
  b.addCylinder(0.22, 0.36, -0.95, 0.09, 0.11, 1.35, 8, barrel, 0.26, 0.92, 2, 'z');
  b.addBox(0, 0.68, -0.25, 0.32, 0.18, 0.28, sensor, 0.1, 0.0, 5);
  return b.build();
}

/** 偵察無人機 Recon Drone (orbits above Lv.8-10 vessels) */
export function buildReconDroneMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const body: [number, number, number] = [0.78, 0.84, 0.90];
  const wing: [number, number, number] = [0.22, 0.28, 0.36];
  const eye: [number, number, number] = [0.25, 0.96, 1.0];
  b.addBox(0, 0, 0, 0.65, 0.28, 1.35, body, 0.32, 0.82, 2);
  b.addBox(0, 0.04, 0.1, 3.1, 0.08, 0.52, wing, 0.38, 0.78, 2);
  b.addBox(0, 0.28, 0.55, 0.08, 0.46, 0.35, wing, 0.38, 0.78, 2);
  b.addBox(0, -0.14, -0.45, 0.26, 0.18, 0.26, eye, 0.1, 0.0, 5);
  return b.build();
}

/** 能量護盾光環 Energy Shield Emitter Ring (sleek thin smooth plasma perimeter halo) */
export function buildShieldRingMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const cyan: [number, number, number] = [0.20, 0.62, 0.84];
  const pts: [number, number, number][] = [];
  const segs = 36;
  const rx = 7.4;
  const rz = 9.4;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([Math.cos(a) * rx, -0.55, Math.sin(a) * rz]);
  }
  b.addTube(pts, 0.048, 8, true, cyan, 0.12, 0.0, 5);
  return b.build();
}

/** [7] 艦載電磁軌道砲 ViewModel (Railgun) */
export function buildToolRailgunViewModel(): MeshGeometry {
  const b = new MeshBuilder();
  const frame: [number, number, number] = [0.22, 0.27, 0.34];
  const coil: [number, number, number] = [0.22, 0.94, 1.0];
  // Main chassis
  b.addBox(0, 0.0, 0.12, 0.18, 0.16, 0.52, frame, 0.30, 0.88, 2);
  // Dual parallel electromagnetic rails
  b.addBox(-0.07, 0.03, -0.42, 0.045, 0.07, 0.86, frame, 0.25, 0.92, 2);
  b.addBox(0.07, 0.03, -0.42, 0.045, 0.07, 0.86, frame, 0.25, 0.92, 2);
  // Glowing plasma acceleration core between rails
  b.addBox(0, 0.03, -0.38, 0.04, 0.035, 0.78, coil, 0.1, 0.0, 5);
  // Accelerator coil fins
  for (let i = 0; i < 4; i++) {
    b.addBox(0, 0.03, -0.15 - i * 0.18, 0.21, 0.11, 0.03, coil, 0.15, 0.0, 5);
  }
  return b.build();
}

/** 磁軌穿甲光束彈 Railgun Slug */
export function buildProjRailMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addCylinder(0, 0, 0, 0.14, 0.14, 3.6, 8, [0.35, 0.96, 1.0], 0.1, 0.0, 5, 'z');
  return b.build();
}

/** 末日利維坦深海電漿球 Leviathan Plasma Orb */
export function buildProjPlasmaMesh(): MeshGeometry {
  const b = new MeshBuilder();
  b.addCylinder(0, 0, 0, 0.52, 0.52, 0.95, 10, [0.32, 0.96, 0.92], 0.1, 0.0, 5, 'z');
  b.addCylinder(0, 0, 0, 0.72, 0.35, 0.55, 8, [0.95, 0.55, 1.0], 0.1, 0.0, 5, 'y');
  return b.build();
}

/** T4 浮空研究站殘骸 Floating Sky-Research Station Ruin */
export function buildRuinResearchStationMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const hull: [number, number, number] = [0.64, 0.70, 0.76];
  const dark: [number, number, number] = [0.22, 0.28, 0.34];
  const cyan: [number, number, number] = [0.24, 0.96, 1.0];
  // Tilted broken ring-station hovering / half-emerged
  b.addCylinder(0, 3.5, 0, 5.2, 5.8, 2.2, 10, dark, 0.45, 0.80, 2, 'y');
  b.addBox(0, 5.2, 0, 8.8, 1.8, 3.6, hull, 0.38, 0.78, 2, 0.08, 0.25, -0.14);
  b.addCylinder(0, 8.6, 0, 0.65, 1.4, 5.2, 8, hull, 0.38, 0.80, 2, 'y');
  // Blazing cyan T4 lost-tech antigrav beacon
  b.addCylinder(0, 12.2, 0, 1.1, 1.1, 1.6, 10, cyan, 0.1, 0.0, 5, 'y');
  return b.build();
}

/** 3D 體積雲層雲塊 Sculpted Organic Cumulus Cloud Formation (moody lit top + cool slate base) */
export function buildCloudPuffMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const top: [number, number, number] = [0.88, 0.90, 0.92];
  const body: [number, number, number] = [0.66, 0.72, 0.78];
  const base: [number, number, number] = [0.42, 0.48, 0.56];
  // Broad sculpted storm-lit cloud underside
  b.addCylinder(0, 0, 0, 15.5, 19.5, 4.4, 12, base, 0.96, 0.0, 0, 'y');
  // Four billowing cumulus lobes around the perimeter
  b.addCylinder(-9.5, 2.4, -3.5, 9.0, 12.2, 5.4, 12, body, 0.96, 0.0, 0, 'y');
  b.addCylinder(9.2, 2.8, 3.0, 8.6, 11.8, 5.8, 12, body, 0.96, 0.0, 0, 'y');
  b.addCylinder(-4.0, 2.2, 7.5, 7.4, 10.2, 4.8, 12, body, 0.96, 0.0, 0, 'y');
  b.addCylinder(5.5, 2.0, -7.2, 7.2, 9.8, 4.6, 12, body, 0.96, 0.0, 0, 'y');
  // Silver-gold sunlit central cumulus crown
  b.addCylinder(0.5, 5.4, -0.8, 6.2, 10.6, 5.6, 12, top, 0.96, 0.0, 0, 'y');
  b.addCylinder(0.5, 8.2, -0.8, 2.4, 6.2, 2.4, 12, top, 0.96, 0.0, 0, 'y');
  return b.build();
}

/** 百米級超級海嘯巨浪牆 100m Super Tsunami Curling Mega-Wave Wall */
export function buildTsunamiWallMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const deepWave: [number, number, number] = [0.05, 0.18, 0.28];
  const midWave: [number, number, number] = [0.09, 0.34, 0.46];
  const foamCrest: [number, number, number] = [0.88, 0.95, 0.99];
  // Colossal rising base wall (220m wide!)
  b.addBox(0, 18, 12, 220, 38, 28, deepWave, 0.35, 0.1, 0, -0.22, 0, 0);
  // Steep mid face towering to 68m
  b.addBox(0, 48, 2, 220, 36, 18, midWave, 0.30, 0.1, 0, -0.06, 0, 0);
  // Curling overhanging crest at 76..88m height!
  b.addBox(0, 72, -6, 220, 18, 16, midWave, 0.28, 0.05, 0, 0.38, 0, 0);
  // Blazing white frothy breaker crest lip
  b.addBox(0, 80, -13, 220, 11, 12, foamCrest, 0.45, 0.0, 5, 0.55, 0, 0);
  return b.build();
}

/** 史詩級 Boss「末日利維坦」頭部 Apocalypse Leviathan Head */
export function buildLeviathanHeadMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const armor: [number, number, number] = [0.08, 0.16, 0.26];
  const crest: [number, number, number] = [0.16, 0.34, 0.48];
  const plasma: [number, number, number] = [0.22, 0.96, 1.0];
  const eye: [number, number, number] = [1.0, 0.68, 0.14];

  // Massive armored abyssal skull facing -Z
  b.addCylinder(0, 0.4, -0.5, 2.2, 3.4, 7.6, 10, armor, 0.28, 0.35, 4, 'z');
  // Upper horned crest & dorsal crown
  b.addPrismFin(0, 3.2, 0.8, 5.2, 4.4, 0.65, 2.4, crest, 0.30, 4);
  b.addCone(-2.4, 2.4, 1.8, 0.85, 4.6, 7, crest, 0.30, 0.25, 4, 'z');
  b.addCone(2.4, 2.4, 1.8, 0.85, 4.6, 7, crest, 0.30, 0.25, 4, 'z');
  // Glowing cyan plasma maw core (primary crit weakpoint!)
  b.addBox(0, -0.65, -3.4, 2.4, 1.6, 2.8, plasma, 0.1, 0.0, 5);
  // Four blazing amber abyssal eyes
  b.addBox(-2.1, 1.2, -2.1, 0.65, 0.48, 0.72, eye, 0.12, 0.0, 5);
  b.addBox(2.1, 1.2, -2.1, 0.65, 0.48, 0.72, eye, 0.12, 0.0, 5);
  b.addBox(-2.4, 0.65, -0.9, 0.48, 0.38, 0.56, eye, 0.12, 0.0, 5);
  b.addBox(2.4, 0.65, -0.9, 0.48, 0.38, 0.56, eye, 0.12, 0.0, 5);
  return b.build();
}

/** 末日利維坦軀幹段 Apocalypse Leviathan Armored Body Segment with Glowing Dorsal Core */
export function buildLeviathanBodyMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const armor: [number, number, number] = [0.09, 0.18, 0.28];
  const plasma: [number, number, number] = [0.22, 0.94, 1.0];
  b.addCylinder(0, 0, 0, 2.6, 2.8, 6.4, 10, armor, 0.30, 0.32, 4, 'z');
  // Glowing bioluminescent dorsal fin core
  b.addBox(0, 2.95, 0, 0.55, 2.1, 3.6, plasma, 0.12, 0.0, 5);
  // Lateral rib plates
  b.addBox(-2.75, 0, 0, 0.65, 1.8, 4.8, [0.16, 0.30, 0.42], 0.34, 0.4, 4);
  b.addBox(2.75, 0, 0, 0.65, 1.8, 4.8, [0.16, 0.30, 0.42], 0.34, 0.4, 4);
  return b.build();
}

/** 末日利維坦巨尾 Apocalypse Leviathan Tail Fluke */
export function buildLeviathanTailMesh(): MeshGeometry {
  const b = new MeshBuilder();
  const armor: [number, number, number] = [0.10, 0.20, 0.32];
  const plasma: [number, number, number] = [0.24, 0.92, 1.0];
  b.addCone(0, 0, 2.5, 2.2, 6.2, 8, armor, 0.30, 0.25, 4, 'z');
  b.addPrismFin(0, 0.8, 4.8, 4.6, 6.4, 0.55, 2.2, plasma, 0.15, 5);
  return b.build();
}

export function buildAllGameMeshes(): Record<string, MeshGeometry> {
  return {
    raft_lv1: buildRaftLv1Mesh(),
    raft_lv2: buildRaftLv2Mesh(),
    raft_lv3: buildRaftLv3Mesh(),
    raft_lv4: buildRaftLv4Mesh(),
    raft_lv5: buildRaftLv5Mesh(),
    raft_lv6: buildRaftLv6Mesh(),
    raft_lv7: buildRaftLv7Mesh(),
    raft_lv8: buildRaftLv8Mesh(),
    raft_lv9: buildRaftLv9Mesh(),
    raft_lv10: buildRaftLv10Mesh(),
    radar_dish: buildRadarDishMesh(),
    auto_turret: buildAutoTurretMesh(),
    recon_drone: buildReconDroneMesh(),
    shield_ring: buildShieldRingMesh(),
    hull_crack: buildHullCrackMesh(),
    debris_wood: buildDebrisWoodMesh(),
    debris_plastic: buildDebrisPlasticMesh(),
    debris_rope: buildDebrisRopeMesh(),
    debris_crate: buildDebrisCrateMesh(),
    debris_fish: buildDebrisFishMesh(),
    shark_body: buildSharkBodyMesh(),
    shark_tail: buildSharkTailMesh(),
    shark_jaw: buildSharkJawMesh(),
    tool_hook: buildToolHookViewModel(),
    tool_spear: buildToolSpearViewModel(),
    tool_hammer: buildToolHammerViewModel(),
    tool_crossbow: buildToolCrossbowViewModel(),
    tool_harpoon: buildToolHarpoonViewModel(),
    tool_autocannon: buildToolAutocannonViewModel(),
    tool_railgun: buildToolRailgunViewModel(),
    hook_projectile: buildHookProjectileMesh(),
    rope_segment: buildRopeSegmentMesh(),
    proj_bolt: buildProjBoltMesh(),
    proj_harpoon: buildProjHarpoonMesh(),
    proj_shell: buildProjShellMesh(),
    proj_acid: buildProjAcidMesh(),
    proj_rail: buildProjRailMesh(),
    proj_plasma: buildProjPlasmaMesh(),
    ruin_buoy: buildRuinBuoyMesh(),
    ruin_skyscraper: buildRuinSkyscraperMesh(),
    ruin_oilrig: buildRuinOilRigMesh(),
    ruin_research_station: buildRuinResearchStationMesh(),
    barnacle_cluster: buildBarnacleClusterMesh(),
    serpent_head: buildSerpentHeadMesh(),
    serpent_seg: buildSerpentSegMesh(),
    octopus_tentacle: buildOctopusTentacleMesh(),
    octopus_mantle: buildOctopusMantleMesh(),
    acid_pool: buildAcidPoolMesh(),
    waterspout_funnel: buildWaterspoutFunnelMesh(),
    lightning_bolt: buildLightningBoltMesh(),
    cloud_puff: buildCloudPuffMesh(),
    tsunami_wall: buildTsunamiWallMesh(),
    leviathan_head: buildLeviathanHeadMesh(),
    leviathan_body: buildLeviathanBodyMesh(),
    leviathan_tail: buildLeviathanTailMesh(),
    horizon_ruin_tower: buildHorizonRuinTowerMesh(),
    horizon_ruin_bridge: buildHorizonRuinBridgeMesh(),
    horizon_ruin_rig: buildHorizonRuinRigMesh(),
  };
}
