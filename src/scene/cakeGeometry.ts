import * as THREE from 'three';
import type { CakeTextureSet } from './textures';

export const CAKE_RADIUS = 1.62;
export const CAKE_HEIGHT = 1.02;
export const GLAZE_TOP_HEIGHT = CAKE_HEIGHT + 0.04;
export const PLATE_TOP_Y = 0;

// Triangular wedge centered slightly front-right facing the camera (+Z is PI/2)
export const SLICE_ANGLE = THREE.MathUtils.degToRad(50);
export const SLICE_CENTER = Math.PI * 0.5 + 0.14;
export const SLICE_START = SLICE_CENTER - SLICE_ANGLE / 2;
export const SLICE_END = SLICE_CENTER + SLICE_ANGLE / 2;

export interface BuiltCakeAssembly {
  cakeRoot: THREE.Group;
  mainCakeGroup: THREE.Group;
  sliceGroup: THREE.Group;
  plateGroup: THREE.Group;
  knifeGroup: THREE.Group;
  cutGuideGroup: THREE.Group;
  dispose: () => void;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function isInsideSlice(theta: number, margin = 0.08): boolean {
  return Math.abs(normalizeAngleDiff(theta, SLICE_CENTER)) <= SLICE_ANGLE / 2 - margin;
}

function isNearCutEdge(theta: number, margin = 0.14): boolean {
  const d1 = Math.abs(normalizeAngleDiff(theta, SLICE_START));
  const d2 = Math.abs(normalizeAngleDiff(theta, SLICE_END));
  return d1 < margin || d2 < margin;
}

/**
 * Generates an organic baked dome profile height at radius r in [0, CAKE_RADIUS].
 * Flat near the edges, subtly crowned at the center for realistic artisan cake silhouette.
 */
function domeY(r: number, baseHeight: number): number {
  const t = Math.min(1, r / CAKE_RADIUS);
  const edgeRoll = t > 0.9 ? Math.pow((t - 0.9) / 0.1, 2) * 0.035 : 0;
  const crown = (1 - t * t) * 0.055;
  return baseHeight + crown - edgeRoll;
}

/** Subtle organic side bulge so cake looks baked, not like a sterile CAD cylinder */
function sideRadius(yNorm: number, theta: number): number {
  const bulge = Math.sin(yNorm * Math.PI) * 0.042;
  const organic = Math.sin(theta * 9 + yNorm * 3.1) * 0.008 + Math.cos(theta * 15 - yNorm * 2.2) * 0.005;
  return CAKE_RADIUS + bulge + organic;
}

interface SectorGeometryParts {
  outerWallGeo: THREE.BufferGeometry;
  topGeo: THREE.BufferGeometry;
  bottomGeo: THREE.BufferGeometry;
  cutWallStartGeo: THREE.BufferGeometry;
  cutWallEndGeo: THREE.BufferGeometry;
  glazeCapGeo: THREE.BufferGeometry;
}

/**
 * Builds watertight, exact-winding BufferGeometries for a radial cake sector
 * spanning [thetaStart, thetaEnd]. Main cake + detached slice match with ZERO gap.
 */
function buildSectorGeometries(
  thetaStart: number,
  thetaEnd: number,
  arcSegments: number,
): SectorGeometryParts {
  const radialSegs = 8;
  const heightSegs = 10;
  const totalArc = thetaEnd - thetaStart;

  // 1) OUTER CURVED WALL (faces outward: U x T)
  const owPos: number[] = [];
  const owUv: number[] = [];
  const owIdx: number[] = [];
  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    const y = v * CAKE_HEIGHT;
    for (let ia = 0; ia <= arcSegments; ia++) {
      const u = ia / arcSegments;
      const theta = thetaStart + u * totalArc;
      const r = sideRadius(v, theta);
      owPos.push(r * Math.cos(theta), y, r * Math.sin(theta));
      owUv.push((theta / (Math.PI * 2)) * 2.0, v);
    }
  }
  const row = arcSegments + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ia = 0; ia < arcSegments; ia++) {
      const p00 = iy * row + ia;
      const p10 = p00 + 1;
      const p01 = p00 + row;
      const p11 = p01 + 1;
      owIdx.push(p00, p01, p10);
      owIdx.push(p01, p11, p10);
    }
  }
  const outerWallGeo = new THREE.BufferGeometry();
  outerWallGeo.setAttribute('position', new THREE.Float32BufferAttribute(owPos, 3));
  outerWallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(owUv, 2));
  outerWallGeo.setIndex(owIdx);
  outerWallGeo.computeVertexNormals();

  // 2) TOP DOME SURFACE (faces +Y)
  const tPos: number[] = [];
  const tUv: number[] = [];
  const tIdx: number[] = [];
  for (let ir = 0; ir <= radialSegs; ir++) {
    const rf = ir / radialSegs;
    const r = rf * sideRadius(1, thetaStart); // inner rings
    for (let ia = 0; ia <= arcSegments; ia++) {
      const theta = thetaStart + (ia / arcSegments) * totalArc;
      const rad = rf === 1 ? sideRadius(1, theta) : r;
      const x = rad * Math.cos(theta);
      const z = rad * Math.sin(theta);
      tPos.push(x, domeY(rad, CAKE_HEIGHT), z);
      tUv.push(0.5 + x / (CAKE_RADIUS * 2.1), 0.5 + z / (CAKE_RADIUS * 2.1));
    }
  }
  for (let ir = 0; ir < radialSegs; ir++) {
    for (let ia = 0; ia < arcSegments; ia++) {
      const a0 = ir * row + ia;
      const a1 = a0 + 1;
      const b0 = a0 + row;
      const b1 = b0 + 1;
      // Winding facing +Y: (inner0, outer1, outer0)
      tIdx.push(a0, a1, b0);
      tIdx.push(a1, b1, b0);
    }
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
  topGeo.setIndex(tIdx);
  topGeo.computeVertexNormals();

  // 3) BOTTOM BASE (faces -Y, sits flush on y = 0)
  const bPos: number[] = [];
  const bUv: number[] = [];
  const bIdx: number[] = [];
  bPos.push(0, 0, 0);
  bUv.push(0.5, 0.5);
  for (let ia = 0; ia <= arcSegments; ia++) {
    const theta = thetaStart + (ia / arcSegments) * totalArc;
    const r = sideRadius(0, theta);
    bPos.push(r * Math.cos(theta), 0, r * Math.sin(theta));
    bUv.push(0.5 + Math.cos(theta) * 0.45, 0.5 + Math.sin(theta) * 0.45);
  }
  for (let ia = 1; ia <= arcSegments; ia++) {
    bIdx.push(0, ia, ia + 1);
  }
  const bottomGeo = new THREE.BufferGeometry();
  bottomGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  bottomGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
  bottomGeo.setIndex(bIdx);
  bottomGeo.computeVertexNormals();

  // 4) RADIAL CUT WALLS (exact flat vertical cross-sections showing moist plum cake interior!)
  const buildCutWall = (theta: number, isEnd: boolean): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const c = Math.cos(theta);
    const s = Math.sin(theta);

    for (let iy = 0; iy <= heightSegs; iy++) {
      const v = iy / heightSegs;
      for (let ir = 0; ir <= radialSegs; ir++) {
        const u = ir / radialSegs;
        const maxR = sideRadius(v, theta);
        const r = u * maxR;
        const maxY = domeY(r, CAKE_HEIGHT);
        const y = v * maxY;
        pos.push(r * c, y, r * s);
        // Flip v so top chocolate glaze band appears at the top of the cake
        uv.push(u, 1 - v);
      }
    }
    const rRow = radialSegs + 1;
    for (let iy = 0; iy < heightSegs; iy++) {
      for (let ir = 0; ir < radialSegs; ir++) {
        const p00 = iy * rRow + ir;
        const p10 = p00 + 1;
        const p01 = p00 + rRow;
        const p11 = p01 + 1;
        if (isEnd) {
          // Normal faces +theta: (c0, r0, c1)
          idx.push(p00, p10, p01);
          idx.push(p01, p10, p11);
        } else {
          // Normal faces -theta: (c0, c1, r0)
          idx.push(p00, p01, p10);
          idx.push(p01, p11, p10);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  // 5) GLOSSY CHOCOLATE GANACHE CAP (thin raised blanket hugging the exact sector top + outer lip)
  const gPos: number[] = [];
  const gUv: number[] = [];
  const gIdx: number[] = [];
  const glazeExtra = 0.024;
  // Build top cap + slight lip drooping over outer rim
  const lipRings = 3; // inner dome rings then rim droop
  const totalRings = radialSegs + lipRings;
  for (let ir = 0; ir <= totalRings; ir++) {
    for (let ia = 0; ia <= arcSegments; ia++) {
      const theta = thetaStart + (ia / arcSegments) * totalArc;
      const rTop = sideRadius(1, theta) + 0.012;
      let rad: number;
      let y: number;
      if (ir <= radialSegs) {
        const rf = ir / radialSegs;
        rad = rf * rTop;
        y = domeY(Math.min(rad, CAKE_RADIUS), CAKE_HEIGHT) + 0.028;
      } else {
        // Organic scalloped ganache drip curtain around outer edge!
        const droopStep = (ir - radialSegs) / lipRings;
        const dripWave =
          Math.pow(0.5 + 0.5 * Math.sin(theta * 14 + 0.6), 2.0) * 0.14 +
          Math.pow(0.5 + 0.5 * Math.cos(theta * 21 - 0.8), 2.0) * 0.09;
        rad = rTop + glazeExtra * (1 - droopStep * 0.45);
        y = domeY(CAKE_RADIUS, CAKE_HEIGHT) + 0.028 - droopStep * (0.08 + dripWave);
      }
      const x = rad * Math.cos(theta);
      const z = rad * Math.sin(theta);
      gPos.push(x, y, z);
      gUv.push(0.5 + x / (CAKE_RADIUS * 2.15), 0.5 + z / (CAKE_RADIUS * 2.15));
    }
  }
  for (let ir = 0; ir < totalRings; ir++) {
    for (let ia = 0; ia < arcSegments; ia++) {
      const a0 = ir * row + ia;
      const a1 = a0 + 1;
      const b0 = a0 + row;
      const b1 = b0 + 1;
      gIdx.push(a0, a1, b0);
      gIdx.push(a1, b1, b0);
    }
  }
  const glazeCapGeo = new THREE.BufferGeometry();
  glazeCapGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  glazeCapGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUv, 2));
  glazeCapGeo.setIndex(gIdx);
  glazeCapGeo.computeVertexNormals();

  return {
    outerWallGeo,
    topGeo,
    bottomGeo,
    cutWallStartGeo: buildCutWall(thetaStart, false),
    cutWallEndGeo: buildCutWall(thetaEnd, true),
    glazeCapGeo,
  };
}

/** Realistic swirled star-tip whipped cream rosette */
function createCreamRosetteGeometry(): THREE.BufferGeometry {
  const heightSegs = 22;
  const radialSegs = 32;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    const baseR = 0.215 * Math.pow(1 - v * 0.92, 0.72) * (1 + Math.sin(v * Math.PI * 1.4) * 0.14);
    const y = v * 0.25;
    const twist = v * Math.PI * 2.2;
    for (let ia = 0; ia <= radialSegs; ia++) {
      const u = ia / radialSegs;
      const a = u * Math.PI * 2;
      const flutes = Math.cos((a + twist) * 8) * 0.03 * (1 - v * 0.65);
      const r = Math.max(0.002, baseR + flutes);
      pos.push(r * Math.cos(a), y, r * Math.sin(a));
      uv.push(u, v);
    }
  }
  const row = radialSegs + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ia = 0; ia < radialSegs; ia++) {
      const p00 = iy * row + ia;
      const p10 = p00 + 1;
      const p01 = p00 + row;
      const p11 = p01 + 1;
      idx.push(p00, p10, p01);
      idx.push(p01, p10, p11);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Realistic roasted whole almond teardrop */
function createAlmondGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const y = (t - 0.5) * 0.24;
    const r = Math.sin(t * Math.PI) * (0.072 - t * 0.018);
    pts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(1.0, 1.0, 0.58); // flatten slightly like a real almond
  geo.rotateZ(Math.PI / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Realistic golden roasted cashew crescent */
function createCashewGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.085, 0.015, 0.055),
    new THREE.Vector3(-0.045, 0.028, -0.025),
    new THREE.Vector3(0.025, 0.026, -0.045),
    new THREE.Vector3(0.085, 0.012, 0.015),
  ]);
  const geo = new THREE.TubeGeometry(curve, 16, 0.036, 10, false);
  // Subtle rounded end taper
  const pos = geo.attributes.position;
  const _v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    _v.fromBufferAttribute(pos, i);
    const ring = Math.floor(i / 11) / 16;
    const taper = 0.65 + 0.45 * Math.sin(ring * Math.PI);
    const center = curve.getPoint(Math.min(1, ring));
    _v.sub(center).multiplyScalar(taper).add(center);
    pos.setXYZ(i, _v.x, _v.y, _v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Fluted scalloped porcelain pedestal cake stand with subtle lavender-white rim glow */
function buildCakePlateGroup(textures: CakeTextureSet, trackGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry, trackMat: (m: THREE.Material) => THREE.Material): THREE.Group {
  const plateGroup = new THREE.Group();
  plateGroup.name = 'CakePlate';

  const profilePts = [
    new THREE.Vector2(0.0, -0.78),
    new THREE.Vector2(1.06, -0.78), // broad stable pedestal foot
    new THREE.Vector2(1.09, -0.74),
    new THREE.Vector2(1.02, -0.66),
    new THREE.Vector2(0.84, -0.60),
    new THREE.Vector2(0.56, -0.50), // graceful turned curve upward
    new THREE.Vector2(0.46, -0.36), // slender waisted stem
    new THREE.Vector2(0.52, -0.22),
    new THREE.Vector2(0.76, -0.14),
    new THREE.Vector2(1.42, -0.045),
    new THREE.Vector2(1.68, -0.015),
    new THREE.Vector2(1.88, 0.005),
    new THREE.Vector2(2.04, 0.08),
    new THREE.Vector2(2.14, 0.145),
    new THREE.Vector2(2.11, 0.165),
    new THREE.Vector2(1.98, 0.095),
    new THREE.Vector2(1.78, 0.01),
    new THREE.Vector2(1.64, -0.002),
    new THREE.Vector2(0.0, -0.002), // flat bed flush right beneath cake y = 0
  ];
  const plateGeo = trackGeo(new THREE.LatheGeometry(profilePts, 96));

  // Add subtle scalloped porcelain flutes around outer rim (echoing reference plate!)
  const pPos = plateGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const x = pPos.getX(i);
    const y = pPos.getY(i);
    const z = pPos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 1.78 && y > -0.1) {
      const a = Math.atan2(z, x);
      const t = (r - 1.78) / 0.36;
      const flute = Math.sin(a * 32) * 0.022 * t;
      const scallopR = r + Math.cos(a * 32) * 0.03 * t;
      const scale = scallopR / Math.max(0.001, r);
      pPos.setXYZ(i, x * scale, y + flute, z * scale);
    }
  }
  plateGeo.computeVertexNormals();

  const plateMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.plateMap,
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.04,
      clearcoat: 0.88,
      clearcoatRoughness: 0.1,
    }),
  );

  const plateMesh = new THREE.Mesh(plateGeo, plateMat);
  plateMesh.receiveShadow = true;
  plateMesh.castShadow = true;
  plateGroup.add(plateMesh);

  // Subtle brushed violet-silver collar ring around the pedestal waist
  const neckTrimGeo = trackGeo(new THREE.TorusGeometry(0.47, 0.018, 12, 64));
  neckTrimGeo.rotateX(Math.PI / 2);
  const violetMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc4b5fd,
      metalness: 0.88,
      roughness: 0.2,
    }),
  );
  const neckTrim = new THREE.Mesh(neckTrimGeo, violetMetalMat);
  neckTrim.position.y = -0.36;
  plateGroup.add(neckTrim);

  // Warm champagne-gold base rim ring catching the golden spotlight
  const baseTrimGeo = trackGeo(new THREE.TorusGeometry(1.06, 0.018, 12, 72));
  baseTrimGeo.rotateX(Math.PI / 2);
  const goldMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6c37a,
      metalness: 0.9,
      roughness: 0.22,
    }),
  );
  const baseTrim = new THREE.Mesh(baseTrimGeo, goldMetalMat);
  baseTrim.position.y = -0.74;
  plateGroup.add(baseTrim);

  return plateGroup;
}

/** Realistic forged chef's / cake knife: beveled brushed stainless steel + bolster + walnut riveted handle */
function buildKnifeGroup(
  textures: CakeTextureSet,
  trackGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry,
  trackMat: (m: THREE.Material) => THREE.Material,
): THREE.Group {
  const knife = new THREE.Group();
  knife.name = 'CakeKnife';

  // Local coordinate convention:
  // Blade extends along -X from bolster (x = 0) to tip (x = -2.18)
  // Razor cutting edge faces -Y (downward), spine faces +Y (upward)
  // Handle extends along +X from x = 0 to x = 1.25
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0.22); // heel spine
  bladeShape.lineTo(-1.35, 0.19);
  bladeShape.quadraticCurveTo(-1.88, 0.14, -2.22, -0.02); // sleek curved drop tip
  bladeShape.quadraticCurveTo(-1.72, -0.23, -0.82, -0.26); // sharp curved belly
  bladeShape.lineTo(0, -0.24); // heel
  bladeShape.closePath();

  const bladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.014,
      bevelSegments: 2,
      curveSegments: 20,
    }),
  );
  bladeGeo.translate(0, 0, -0.012);

  // Taper blade thickness cleanly toward the razor edge (-Y) and tip (-X)
  const bPos = bladeGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    const yT = THREE.MathUtils.clamp((y + 0.27) / 0.5, 0, 1);
    const xT = THREE.MathUtils.clamp(1 + x / 2.4, 0.15, 1);
    const taper = (0.12 + 0.88 * Math.pow(yT, 0.65)) * xT;
    bPos.setZ(i, z * taper);
  }
  bladeGeo.computeVertexNormals();

  // Normalize blade UVs to [0,1] across width & height so satin steel grain aligns longitudinally
  const bUv = bladeGeo.attributes.uv;
  for (let i = 0; i < bUv.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    bUv.setXY(i, (x + 2.25) / 2.25, (y + 0.26) / 0.5);
  }

  const steelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.bladeMap,
      roughnessMap: textures.bladeRoughness,
      color: 0xe6ebf2,
      metalness: 0.96,
      roughness: 0.24,
      anisotropy: 0.85,
      anisotropyRotation: 0,
      clearcoat: 0.2,
    }),
  );
  const bladeMesh = new THREE.Mesh(bladeGeo, steelMat);
  bladeMesh.castShadow = true;
  bladeMesh.receiveShadow = true;
  knife.add(bladeMesh);

  // Bright mirror-honed cutting edge strip along the lower curve for crisp studio glint
  const edgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.02, -0.245, 0),
    new THREE.Vector3(-0.82, -0.262, 0),
    new THREE.Vector3(-1.62, -0.195, 0),
    new THREE.Vector3(-2.19, -0.022, 0),
  ]);
  const edgeGeo = trackGeo(new THREE.TubeGeometry(edgeCurve, 24, 0.008, 6, false));
  const edgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 1.0,
      roughness: 0.06,
      emissive: 0x3b1f5e,
      emissiveIntensity: 0.28,
    }),
  );
  knife.add(new THREE.Mesh(edgeGeo, edgeMat));

  // Forged stainless bolster & finger guard collar
  const bolsterShape = new THREE.Shape();
  bolsterShape.moveTo(0.0, 0.22);
  bolsterShape.lineTo(0.22, 0.19);
  bolsterShape.lineTo(0.22, -0.18);
  bolsterShape.lineTo(0.0, -0.24);
  bolsterShape.closePath();
  const bolsterGeo = trackGeo(
    new THREE.ExtrudeGeometry(bolsterShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 3,
    }),
  );
  bolsterGeo.translate(0, 0, -0.06);
  const bolsterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4dae2,
      metalness: 0.94,
      roughness: 0.18,
    }),
  );
  const bolsterMesh = new THREE.Mesh(bolsterGeo, bolsterMat);
  bolsterMesh.castShadow = true;
  knife.add(bolsterMesh);

  // Ergonomic dark oiled walnut handle
  const handleShape = new THREE.Shape();
  handleShape.moveTo(0.20, 0.16);
  handleShape.bezierCurveTo(0.55, 0.20, 0.95, 0.21, 1.24, 0.11);
  handleShape.quadraticCurveTo(1.36, 0.02, 1.28, -0.12);
  handleShape.quadraticCurveTo(1.12, -0.20, 0.90, -0.13);
  handleShape.bezierCurveTo(0.62, -0.09, 0.42, -0.14, 0.20, -0.15);
  handleShape.closePath();

  const handleGeo = trackGeo(
    new THREE.ExtrudeGeometry(handleShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.042,
      bevelSize: 0.024,
      bevelSegments: 4,
      curveSegments: 18,
    }),
  );
  handleGeo.translate(0, 0, -0.055);
  const handleMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.handleMap,
      bumpMap: textures.handleBump,
      bumpScale: 0.012,
      color: 0x6b3f24,
      roughness: 0.56,
      metalness: 0.04,
    }),
  );
  const handleMesh = new THREE.Mesh(handleGeo, handleMat);
  handleMesh.castShadow = true;
  knife.add(handleMesh);

  // Full tang steel strip visible along spine & belly of walnut handle
  const tangGeo = trackGeo(
    new THREE.ExtrudeGeometry(handleShape, {
      depth: 0.032,
      bevelEnabled: false,
      curveSegments: 18,
    }),
  );
  tangGeo.scale(1.005, 1.03, 1.0);
  tangGeo.translate(0, 0, -0.016);
  knife.add(new THREE.Mesh(tangGeo, bolsterMat));

  // 3 Gleaming brass rivets
  const rivetGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.205, 16));
  rivetGeo.rotateX(Math.PI / 2);
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6b85c,
      metalness: 0.92,
      roughness: 0.2,
    }),
  );
  [0.42, 0.74, 1.06].forEach((rx) => {
    const rivet = new THREE.Mesh(rivetGeo, brassMat);
    rivet.position.set(rx, rx === 0.74 ? 0.03 : 0.01, 0);
    knife.add(rivet);
  });

  return knife;
}

/**
 * Adds real 3D halved raisins, golden sultanas, glacé cherries, candied citrus & walnuts
 * protruding subtly along an exposed vertical radial cut plane so the cross-section
 * catches dramatic specular raking light as the slice separates!
 */
function populateCutFaceInclusions(
  parent: THREE.Group,
  theta: number,
  normalSign: number, // +1 for end face (+theta normal), -1 for start face (-theta normal)
  seed: number,
  mats: {
    raisin: THREE.Material;
    sultana: THREE.Material;
    cherry: THREE.Material;
    almond: THREE.Material;
    walnut: THREE.Material;
    orangePeel: THREE.Material;
  },
  geos: {
    berry: THREE.BufferGeometry;
    nutChunk: THREE.BufferGeometry;
    peel: THREE.BufferGeometry;
  },
) {
  const rng = createRng(seed);
  const nx = -Math.sin(theta) * normalSign;
  const nz = Math.cos(theta) * normalSign;
  const rx = Math.cos(theta);
  const rz = Math.sin(theta);

  const count = 26;
  for (let i = 0; i < count; i++) {
    const dist = 0.18 + rng() * (CAKE_RADIUS - 0.34);
    const y = 0.12 + rng() * (CAKE_HEIGHT - 0.26);
    const pick = rng();
    let mesh: THREE.Mesh;
    if (pick < 0.30) {
      mesh = new THREE.Mesh(geos.berry, mats.raisin);
      mesh.scale.set(0.95 + rng() * 0.55, 0.65 + rng() * 0.4, 0.45 + rng() * 0.25);
    } else if (pick < 0.50) {
      mesh = new THREE.Mesh(geos.berry, mats.sultana);
      mesh.scale.set(0.8 + rng() * 0.45, 0.6 + rng() * 0.3, 0.4 + rng() * 0.2);
    } else if (pick < 0.65) {
      mesh = new THREE.Mesh(geos.berry, mats.cherry);
      mesh.scale.set(1.0 + rng() * 0.4, 0.8 + rng() * 0.35, 0.42 + rng() * 0.2);
    } else if (pick < 0.80) {
      mesh = new THREE.Mesh(geos.nutChunk, mats.walnut);
      mesh.scale.set(0.95 + rng() * 0.5, 0.65 + rng() * 0.35, 0.42 + rng() * 0.25);
    } else if (pick < 0.90) {
      mesh = new THREE.Mesh(geos.nutChunk, mats.almond);
      mesh.scale.set(1.0 + rng() * 0.5, 0.4 + rng() * 0.22, 0.35 + rng() * 0.2);
    } else {
      mesh = new THREE.Mesh(geos.peel, mats.orangePeel);
      mesh.scale.set(0.85 + rng() * 0.5, 0.65 + rng() * 0.4, 0.55);
    }
    // Sit almost flush so the fruit/nut visibly glistens in 3D without piercing across the seam
    const offset = 0.008;
    mesh.position.set(rx * dist + nx * offset, y, rz * dist + nz * offset);
    mesh.rotation.set(rng() * 0.4, -theta + (rng() - 0.5) * 0.5, rng() * Math.PI);
    parent.add(mesh);
  }
}

export function buildCakeAssembly(textures: CakeTextureSet): BuiltCakeAssembly {
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Shared PBR Materials (clear roughness contrast between matte cake, glossy ganache, silky cherries, crisp cream!)
  const crustMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.crustMap,
      bumpMap: textures.crustBump,
      bumpScale: 0.04,
      roughnessMap: textures.crustRoughness,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const interiorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.interiorMap,
      bumpMap: textures.interiorBump,
      bumpScale: 0.055,
      roughnessMap: textures.interiorRoughness,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );

  const glazeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.glazeMap,
      roughnessMap: textures.glazeRoughness,
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.05,
      clearcoat: 0.9,
      clearcoatRoughness: 0.16,
    }),
  );

  const creamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf9f1e4,
      roughness: 0.62,
      metalness: 0.0,
    }),
  );

  const cherryMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xc8102e,
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      emissive: 0x280208,
      emissiveIntensity: 0.22,
    }),
  );

  const almondMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb67136,
      roughness: 0.56,
      metalness: 0.02,
    }),
  );

  const walnutMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc3925d,
      roughness: 0.66,
      metalness: 0.02,
    }),
  );

  const cashewMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe3b870,
      roughness: 0.44,
      metalness: 0.04,
    }),
  );

  const raisinMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2c1424,
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    }),
  );

  const sultanaMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xb46d1e,
      roughness: 0.30,
      metalness: 0.04,
      clearcoat: 0.45,
      clearcoatRoughness: 0.25,
    }),
  );

  const orangePeelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe67e22,
      roughness: 0.26,
      metalness: 0.02,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    }),
  );

  const plaqueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.plaqueMap,
      bumpMap: textures.plaqueBump,
      bumpScale: 0.025,
      roughness: 0.32,
      metalness: 0.04,
      clearcoat: 0.4,
      clearcoatRoughness: 0.25,
    }),
  );

  const plaqueSideMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26120b,
      roughness: 0.36,
      metalness: 0.04,
    }),
  );

  // Shared decorative geometries
  const rosetteGeo = trackGeo(createCreamRosetteGeometry());
  const cherryGeo = trackGeo(new THREE.SphereGeometry(0.088, 18, 14));
  const almondGeo = trackGeo(createAlmondGeometry());
  const cashewGeo = trackGeo(createCashewGeometry());
  const berryGeo = trackGeo(new THREE.SphereGeometry(0.068, 12, 10));
  const nutChunkGeo = trackGeo(new THREE.DodecahedronGeometry(0.062, 1));
  const peelGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.065, 0.048));

  const inclusionMats = {
    raisin: raisinMat,
    sultana: sultanaMat,
    cherry: cherryMat,
    almond: almondMat,
    walnut: walnutMat,
    orangePeel: orangePeelMat,
  };
  const inclusionGeos = {
    berry: berryGeo,
    nutChunk: nutChunkGeo,
    peel: peelGeo,
  };

  const cakeRoot = new THREE.Group();
  cakeRoot.name = 'CakeRoot';

  const plateGroup = buildCakePlateGroup(textures, trackGeo, trackMat);
  cakeRoot.add(plateGroup);

  // Build Main Cake Body (arc: SLICE_END -> SLICE_START + 2*PI)
  const mainSector = buildSectorGeometries(SLICE_END, SLICE_START + Math.PI * 2, 72);
  Object.values(mainSector).forEach((g) => trackGeo(g));
  const mainCakeGroup = new THREE.Group();
  mainCakeGroup.name = 'MainCakeBody';

  const mainOuter = new THREE.Mesh(mainSector.outerWallGeo, crustMat);
  const mainTop = new THREE.Mesh(mainSector.topGeo, crustMat);
  const mainBot = new THREE.Mesh(mainSector.bottomGeo, crustMat);
  const mainCutA = new THREE.Mesh(mainSector.cutWallStartGeo, interiorMat);
  const mainCutB = new THREE.Mesh(mainSector.cutWallEndGeo, interiorMat);
  const mainGlaze = new THREE.Mesh(mainSector.glazeCapGeo, glazeMat);
  [mainOuter, mainTop, mainBot, mainCutA, mainCutB, mainGlaze].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    mainCakeGroup.add(m);
  });

  // Add real 3D fruit/nut inclusions onto BOTH exposed interior walls of the Main Cake
  populateCutFaceInclusions(mainCakeGroup, SLICE_END, -1, 1001, inclusionMats, inclusionGeos);
  populateCutFaceInclusions(mainCakeGroup, SLICE_START + Math.PI * 2, 1, 2002, inclusionMats, inclusionGeos);

  // Build Detached Triangular Slice (arc: SLICE_START -> SLICE_END)
  const sliceSector = buildSectorGeometries(SLICE_START, SLICE_END, 24);
  Object.values(sliceSector).forEach((g) => trackGeo(g));
  const sliceGroup = new THREE.Group();
  sliceGroup.name = 'CakeSliceWedge';

  const sliceOuter = new THREE.Mesh(sliceSector.outerWallGeo, crustMat);
  const sliceTop = new THREE.Mesh(sliceSector.topGeo, crustMat);
  const sliceBot = new THREE.Mesh(sliceSector.bottomGeo, crustMat);
  const sliceCutA = new THREE.Mesh(sliceSector.cutWallStartGeo, interiorMat);
  const sliceCutB = new THREE.Mesh(sliceSector.cutWallEndGeo, interiorMat);
  const sliceGlaze = new THREE.Mesh(sliceSector.glazeCapGeo, glazeMat);
  [sliceOuter, sliceTop, sliceBot, sliceCutA, sliceCutB, sliceGlaze].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    sliceGroup.add(m);
  });

  // Add real 3D fruit/nut inclusions onto BOTH exposed interior walls of the detached Slice!
  populateCutFaceInclusions(sliceGroup, SLICE_START, -1, 3003, inclusionMats, inclusionGeos);
  populateCutFaceInclusions(sliceGroup, SLICE_END, 1, 4004, inclusionMats, inclusionGeos);

  // Top decorator helper: assigns each item strictly to MainCake OR Slice so nothing straddles the cut!
  const targetForAngle = (theta: number): THREE.Group =>
    isInsideSlice(theta, 0.04) ? sliceGroup : mainCakeGroup;

  // 1) Piped Whipped Cream Rosettes + Glossy Red Cherries (1 centered on slice + 7 symmetric on main cake)
  const rosetteAngles: number[] = [SLICE_CENTER];
  const restCount = 7;
  const startAfterSlice = SLICE_END + (Math.PI * 2 - SLICE_ANGLE) / (restCount + 1);
  const restStep = (Math.PI * 2 - SLICE_ANGLE) / (restCount + 1);
  for (let i = 0; i < restCount; i++) {
    rosetteAngles.push(startAfterSlice + i * restStep);
  }
  rosetteAngles.forEach((theta) => {
    const parent = targetForAngle(theta);
    const r = 1.24;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const y = domeY(r, CAKE_HEIGHT) + 0.022;

    const rosette = new THREE.Mesh(rosetteGeo, creamMat);
    rosette.position.set(x, y, z);
    rosette.rotation.y = theta;
    rosette.castShadow = true;
    rosette.receiveShadow = true;
    parent.add(rosette);

    const cherry = new THREE.Mesh(cherryGeo, cherryMat);
    cherry.position.set(x, y + 0.245, z);
    cherry.castShadow = true;
    parent.add(cherry);
  });

  // 2) Roasted Almonds, Golden Cashews & Plump Dark Raisins nestled around top ring (skipping cut seams!)
  const rngTop = createRng(5544);
  const decorateNutPair = (theta: number) => {
    if (isNearCutEdge(theta, 0.09)) return;
    const parent = targetForAngle(theta);
    const rAlmond = 1.18 + (rngTop() - 0.5) * 0.22;
    const ax = Math.cos(theta) * rAlmond;
    const az = Math.sin(theta) * rAlmond;
    const almond = new THREE.Mesh(almondGeo, almondMat);
    almond.position.set(ax, domeY(rAlmond, CAKE_HEIGHT) + 0.068, az);
    almond.rotation.set(0.12, -theta + 0.5 + rngTop() * 0.6, 0.15);
    almond.castShadow = true;
    parent.add(almond);

    const thetaCashew = theta + 0.11;
    if (!isNearCutEdge(thetaCashew, 0.09)) {
      const cParent = targetForAngle(thetaCashew);
      const rCashew = 0.96 + (rngTop() - 0.5) * 0.14;
      const cashew = new THREE.Mesh(cashewGeo, cashewMat);
      cashew.position.set(
        Math.cos(thetaCashew) * rCashew,
        domeY(rCashew, CAKE_HEIGHT) + 0.044,
        Math.sin(thetaCashew) * rCashew,
      );
      cashew.rotation.y = -thetaCashew + rngTop() * 1.4;
      cashew.castShadow = true;
      cParent.add(cashew);
    }

    const thetaRaisin = theta - 0.08;
    if (!isNearCutEdge(thetaRaisin, 0.08)) {
      const rParent = targetForAngle(thetaRaisin);
      const rRaisin = 1.38;
      const raisin = new THREE.Mesh(berryGeo, raisinMat);
      raisin.scale.set(1.15, 0.68, 0.85);
      raisin.position.set(
        Math.cos(thetaRaisin) * rRaisin,
        domeY(rRaisin, CAKE_HEIGHT) + 0.052,
        Math.sin(thetaRaisin) * rRaisin,
      );
      raisin.rotation.y = rngTop() * Math.PI;
      rParent.add(raisin);
    }
  };

  for (let i = 0; i < rosetteAngles.length; i++) {
    const a = rosetteAngles[i];
    const next = i + 1 < rosetteAngles.length ? rosetteAngles[i + 1] : rosetteAngles[0] + Math.PI * 2;
    const mid = (a + next) * 0.5;
    decorateNutPair(mid);
  }
  // Extra hero almonds & raisins right on the front slice wedge!
  [SLICE_CENTER - 0.24, SLICE_CENTER + 0.24].forEach((theta, idx) => {
    const r = 0.86;
    const nut = new THREE.Mesh(idx === 0 ? cashewGeo : almondGeo, idx === 0 ? cashewMat : almondMat);
    nut.position.set(Math.cos(theta) * r, domeY(r, CAKE_HEIGHT) + 0.056, Math.sin(theta) * r);
    nut.rotation.y = idx === 0 ? 0.8 : -0.6;
    nut.castShadow = true;
    sliceGroup.add(nut);
  });
  // Plump candied cherry jewel near front tip of slice
  const sliceTipRaisin = new THREE.Mesh(berryGeo, sultanaMat);
  sliceTipRaisin.scale.set(1.0, 0.68, 0.9);
  sliceTipRaisin.position.set(
    Math.cos(SLICE_CENTER) * 0.54,
    domeY(0.54, CAKE_HEIGHT) + 0.048,
    Math.sin(SLICE_CENTER) * 0.54,
  );
  sliceGroup.add(sliceTipRaisin);

  // 3) Outer wall festive candied fruit studs (ruby cherries, amber citrus, dark plum raisins — echoing reference!)
  const rngSide = createRng(7731);
  const sideStudCount = 26;
  for (let i = 0; i < sideStudCount; i++) {
    const theta = (i / sideStudCount) * Math.PI * 2 + (rngSide() - 0.5) * 0.08;
    if (isNearCutEdge(theta, 0.08)) continue;
    const parent = targetForAngle(theta);
    const yNorm = 0.25 + (i % 3) * 0.2 + (rngSide() - 0.5) * 0.08;
    const y = yNorm * CAKE_HEIGHT;
    const r = sideRadius(yNorm, theta) + 0.012;
    const kind = i % 3;
    const mat = kind === 0 ? cherryMat : kind === 1 ? orangePeelMat : raisinMat;
    const geo = kind === 1 ? peelGeo : berryGeo;
    const stud = new THREE.Mesh(geo, mat);
    if (kind === 1) {
      stud.scale.set(1.2, 1.0, 0.7);
    } else {
      stud.scale.set(1.15, 0.95, 0.6);
    }
    stud.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
    stud.lookAt(Math.cos(theta) * (r + 1), y, Math.sin(theta) * (r + 1));
    parent.add(stud);
  }

  // 4) Iconic Tempered Dark Chocolate Plaque reading "Plum Cake ♥" on the Main Cake (untouched by the knife!)
  const plaqueGeo = trackGeo(new THREE.BoxGeometry(1.16, 0.068, 0.86));
  const plaqueMaterials = [
    plaqueSideMat,
    plaqueSideMat,
    plaqueMat, // top face
    plaqueSideMat,
    plaqueSideMat,
    plaqueSideMat,
  ];
  const plaque = new THREE.Mesh(plaqueGeo, plaqueMaterials);
  // Placed securely behind the slice apex on the main cake body
  plaque.position.set(-0.08, CAKE_HEIGHT + 0.115, -0.52);
  plaque.rotation.set(0.08, -0.06, 0.0);
  plaque.castShadow = true;
  plaque.receiveShadow = true;
  mainCakeGroup.add(plaque);

  cakeRoot.add(mainCakeGroup);
  cakeRoot.add(sliceGroup);

  // Subtle neon-purple laser cut guide lines along the top slice seams (fade cleanly once cut begins)
  const cutGuideGroup = new THREE.Group();
  cutGuideGroup.name = 'CutGuideLines';
  const guideMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xd8b4fe,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  const makeGuideLine = (theta: number) => {
    const lineGeo = trackGeo(new THREE.BoxGeometry(CAKE_RADIUS + 0.1, 0.016, 0.022));
    const mesh = new THREE.Mesh(lineGeo, guideMat);
    const half = (CAKE_RADIUS + 0.08) * 0.5;
    mesh.position.set(Math.cos(theta) * half, CAKE_HEIGHT + 0.095, Math.sin(theta) * half);
    mesh.rotation.y = -theta;
    return mesh;
  };
  cutGuideGroup.add(makeGuideLine(SLICE_START));
  cutGuideGroup.add(makeGuideLine(SLICE_END));
  cakeRoot.add(cutGuideGroup);

  // Knife assembly
  const knifeGroup = buildKnifeGroup(textures, trackGeo, trackMat);

  return {
    cakeRoot,
    mainCakeGroup,
    sliceGroup,
    plateGroup,
    knifeGroup,
    cutGuideGroup,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}
