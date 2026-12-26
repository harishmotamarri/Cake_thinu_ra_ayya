import * as THREE from 'three';

export interface CurtainStage {
  group: THREE.Group;
  update: (
    camera: THREE.PerspectiveCamera,
    leftOpen: number,
    rightOpen: number,
    time: number,
    reducedMotion: boolean,
  ) => void;
  dispose: () => void;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createVelvetTextures(maxAnisotropy: number) {
  const w = 512;
  const h = 512;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const cCtx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  const rng = createRng(7042);

  // Rich royal crimson red velvet gradient (dramatic dark oxblood top/bottom edges, luminous ruby mid-folds)
  const vGrad = cCtx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.0, '#230306');
  vGrad.addColorStop(0.22, '#520810');
  vGrad.addColorStop(0.55, '#740c18');
  vGrad.addColorStop(0.82, '#47060e');
  vGrad.addColorStop(1.0, '#1a0204');
  cCtx.fillStyle = vGrad;
  cCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, w, h);

  // Soft vertical velvet drapery shading bands synchronized subtly with mesh pleats
  for (let x = 0; x < w; x++) {
    const u = x / w;
    const pleat =
      0.5 +
      0.34 * Math.sin(u * Math.PI * 10) +
      0.16 * Math.cos(u * Math.PI * 18 + 0.7);
    const alpha = Math.pow(pleat, 1.5);
    cCtx.fillStyle = `rgba(220, 48, 66, ${alpha * 0.28})`;
    cCtx.fillRect(x, 0, 1, h);
    cCtx.fillStyle = `rgba(18, 2, 4, ${(1 - alpha) * 0.48})`;
    cCtx.fillRect(x, 0, 1, h);

    // Velvet sheen roughness shifts subtly brighter across pleat crests
    const rv = Math.round(150 + (1 - alpha) * 90);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, 0, 1, h);
  }

  // Fine plush velvet micro-pile grain
  for (let i = 0; i < 6500; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 1 + rng() * 4;
    if (rng() > 0.45) {
      cCtx.fillStyle = `rgba(255, 110, 125, ${0.03 + rng() * 0.05})`;
      bCtx.fillStyle = 'rgba(185, 185, 185, 0.22)';
    } else {
      cCtx.fillStyle = `rgba(22, 2, 5, ${0.09 + rng() * 0.09})`;
      bCtx.fillStyle = 'rgba(65, 65, 65, 0.24)';
    }
    cCtx.fillRect(x, y, 1.2, len);
    bCtx.fillRect(x, y, 1.2, len);
  }

  // Subtle decorative bottom hem embroidery border (antique theater gold & deep crimson)
  const hemGrad = cCtx.createLinearGradient(0, h - 22, 0, h);
  hemGrad.addColorStop(0, 'rgba(229, 193, 108, 0)');
  hemGrad.addColorStop(0.42, 'rgba(234, 196, 106, 0.78)');
  hemGrad.addColorStop(0.68, 'rgba(180, 128, 48, 0.56)');
  hemGrad.addColorStop(1, 'rgba(24, 3, 5, 0.88)');
  cCtx.fillStyle = hemGrad;
  cCtx.fillRect(0, h - 22, w, 22);

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);

  return { colorMap, bumpMap, roughnessMap };
}

/**
 * Generates a realistic high-resolution unit curtain panel mesh in [-0.5..0.5, -0.5..0.5]
 * with sculpted theatrical folds, natural vertical drape gravity, and center-hem thickness.
 */
function buildPleatedPanelGeometry(isRight: boolean): {
  geo: THREE.PlaneGeometry;
  basePos: Float32Array;
} {
  const segX = 48;
  const segY = 26;
  const geo = new THREE.PlaneGeometry(1, 1, segX, segY);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const basePos = new Float32Array(pos.array.length);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -0.5 .. 0.5
    const y = pos.getY(i); // -0.5 (bottom) .. +0.5 (top)
    // Normalized distance from the inner meeting seam (0 at center seam, 1 at outer edge)
    const uFromSeam = isRight ? x + 0.5 : 0.5 - x;
    // Normalized vertical drop (0 at top rod, 1 at floor hem)
    const vDrop = 0.5 - y;

    // Layered sinusoidal curtain pleats (deepest near bottom half for realistic heavy velvet drape!)
    const depthWeight = 0.42 + 0.58 * Math.pow(vDrop, 0.72);
    const primaryFold = Math.sin(uFromSeam * Math.PI * 11.0 + (isRight ? 0.35 : 0.0));
    const secondaryFold = Math.sin(uFromSeam * Math.PI * 21.0 + 1.1) * 0.24;
    const microRipple = Math.cos(uFromSeam * Math.PI * 33.0 + vDrop * 1.4) * 0.08;
    const z = (primaryFold + secondaryFold + microRipple) * 0.085 * depthWeight;

    // Subtle organic inward ruffle near seam
    const seamTuck = Math.exp(-uFromSeam * 14) * Math.sin(vDrop * Math.PI * 2.2) * 0.008;
    const fx = x + (isRight ? -seamTuck : seamTuck);

    pos.setXYZ(i, fx, y, z);
  }

  geo.computeVertexNormals();
  basePos.set(pos.array as Float32Array);
  return { geo, basePos };
}

function buildTrimGeometry(): THREE.PlaneGeometry {
  return new THREE.PlaneGeometry(0.018, 1, 1, 18);
}

/**
 * Builds a complete 3D velvet theater curtain assembly that hugs the camera frustum
 * at ANY desktop or mobile aspect ratio and parts smoothly in true 3D perspective.
 */
export function createCurtainStage(maxAnisotropy: number): CurtainStage {
  const group = new THREE.Group();
  group.name = 'VelvetCurtainStage';
  group.renderOrder = 20;

  const textures = createVelvetTextures(maxAnisotropy);

  const velvetMatLeft = new THREE.MeshPhysicalMaterial({
    map: textures.colorMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.018,
    roughnessMap: textures.roughnessMap,
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.04,
    sheen: 1.0,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color(0xf43f5e),
    side: THREE.FrontSide,
  });

  const velvetMatRight = velvetMatLeft.clone();

  // Subtle theater-gold braided inner seam trim
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf1cb78,
    emissive: 0x6b2f10,
    emissiveIntensity: 0.42,
    roughness: 0.3,
    metalness: 0.8,
  });

  const leftData = buildPleatedPanelGeometry(false);
  const rightData = buildPleatedPanelGeometry(true);

  const leftPanel = new THREE.Mesh(leftData.geo, velvetMatLeft);
  leftPanel.name = 'LeftVelvetCurtain';
  leftPanel.frustumCulled = false;

  const rightPanel = new THREE.Mesh(rightData.geo, velvetMatRight);
  rightPanel.name = 'RightVelvetCurtain';
  rightPanel.frustumCulled = false;

  // Inner braided seam trims
  const leftTrimGeo = buildTrimGeometry();
  const rightTrimGeo = buildTrimGeometry();
  const leftTrim = new THREE.Mesh(leftTrimGeo, trimMat);
  leftTrim.position.set(0.5, 0, 0.06);
  leftPanel.add(leftTrim);

  const rightTrim = new THREE.Mesh(rightTrimGeo, trimMat);
  rightTrim.position.set(-0.5, 0, 0.06);
  rightPanel.add(rightTrim);

  // Subtle top theatrical valance header bar framing the stage
  const valanceGeo = new THREE.PlaneGeometry(1, 0.14, 32, 6);
  const vPos = valanceGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < vPos.count; i++) {
    const x = vPos.getX(i);
    const y = vPos.getY(i);
    const z = Math.sin(x * Math.PI * 16) * 0.032 + (y < 0 ? Math.sin(x * Math.PI * 6) * 0.01 : 0);
    vPos.setZ(i, z);
  }
  valanceGeo.computeVertexNormals();
  const valanceMat = velvetMatLeft.clone();
  valanceMat.color = new THREE.Color(0x88131f);
  const valance = new THREE.Mesh(valanceGeo, valanceMat);
  valance.name = 'StageValance';
  valance.frustumCulled = false;

  // Dedicated warm theatrical lights attached to curtain space so crimson folds gleam dramatically
  const curtainKey = new THREE.DirectionalLight(0xffe4e6, 1.5);
  curtainKey.position.set(0.3, 1.4, 2.2);
  const curtainGold = new THREE.PointLight(0xffcf87, 3.8, 8.0, 1.2);
  curtainGold.position.set(0, 0.25, 1.55);
  const curtainRimL = new THREE.PointLight(0xe11d48, 2.8, 7.0, 1.3);
  curtainRimL.position.set(-1.8, 0.5, 1.25);
  const curtainRimR = new THREE.PointLight(0xe11d48, 2.8, 7.0, 1.3);
  curtainRimR.position.set(1.8, 0.5, 1.25);

  group.add(curtainKey, curtainGold, curtainRimL, curtainRimR);
  group.add(leftPanel, rightPanel, valance);

  // Subtle ambient shadow strip down the closed center seam for rich depth separation
  const seamShadowGeo = new THREE.PlaneGeometry(0.14, 1);
  const seamShadowMat = new THREE.MeshBasicMaterial({
    color: 0x05010a,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const seamShadow = new THREE.Mesh(seamShadowGeo, seamShadowMat);
  seamShadow.position.z = 0.095;
  group.add(seamShadow);

  // Subtle ambient glowing dust particles drifting across the closed velvet stage
  const dustCanvas = document.createElement('canvas');
  dustCanvas.width = 32;
  dustCanvas.height = 32;
  const dCtx = dustCanvas.getContext('2d')!;
  const dg = dCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
  dg.addColorStop(0, 'rgba(255, 255, 255, 1)');
  dg.addColorStop(0.42, 'rgba(216, 180, 254, 0.72)');
  dg.addColorStop(1, 'rgba(168, 85, 247, 0)');
  dCtx.fillStyle = dg;
  dCtx.fillRect(0, 0, 32, 32);
  const dustTex = new THREE.CanvasTexture(dustCanvas);
  dustTex.colorSpace = THREE.SRGBColorSpace;

  const dustCount = 46;
  const dustRng = createRng(5192);
  const dustPositions = new Float32Array(dustCount * 3);
  const dustColors = new Float32Array(dustCount * 3);
  const dustSeeds: Array<{ x: number; y: number; z: number; sp: number; ph: number }> = [];
  const cPurple = new THREE.Color(0xd8b4fe);
  const cGold = new THREE.Color(0xfde68a);
  for (let i = 0; i < dustCount; i++) {
    const x = (dustRng() - 0.5) * 3.2;
    const y = (dustRng() - 0.5) * 2.0;
    const z = 0.22 + dustRng() * 0.55;
    dustPositions[i * 3] = x;
    dustPositions[i * 3 + 1] = y;
    dustPositions[i * 3 + 2] = z;
    const col = dustRng() > 0.42 ? cPurple : cGold;
    dustColors[i * 3] = col.r;
    dustColors[i * 3 + 1] = col.g;
    dustColors[i * 3 + 2] = col.b;
    dustSeeds.push({ x, y, z, sp: 0.45 + dustRng() * 0.7, ph: dustRng() * Math.PI * 2 });
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
  const dustMat = new THREE.PointsMaterial({
    map: dustTex,
    vertexColors: true,
    size: 0.068,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  group.add(dustPoints);

  const animateCloth = (
    geo: THREE.PlaneGeometry,
    basePos: Float32Array,
    openT: number,
    isRight: boolean,
    time: number,
    reducedMotion: boolean,
  ) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const motion = reducedMotion ? 0 : 1;
    const dir = isRight ? 1 : -1;
    // Heavy velvet inertia bow: lower hem trails slightly behind the top track while sliding!
    const bowAmount = Math.sin(openT * Math.PI) * 0.14;
    // Natural bunching pleat depth amplification as fabric gathers outward
    const pleatPuff = 1 + openT * 0.65;

    for (let i = 0; i < pos.count; i++) {
      const ix = i * 3;
      const bx = basePos[ix];
      const by = basePos[ix + 1];
      const bz = basePos[ix + 2];
      const vDrop = 0.5 - by; // 0 top .. 1 bottom

      const sway =
        Math.sin(time * 1.15 + bx * 5.2 + vDrop * 2.1 + (isRight ? 1.7 : 0)) *
        0.018 *
        vDrop *
        motion;
      const inertia = -dir * bowAmount * Math.pow(vDrop, 1.45);
      // Slight gentle pull curve near mid-height like luxury tie-back drapes
      const tieBack = dir * Math.sin(vDrop * Math.PI) * openT * 0.085;

      pos.setXYZ(i, bx + inertia + tieBack, by, bz * pleatPuff + sway);
    }
    pos.needsUpdate = true;
    // Compute normals only when visibly moving for fast CPU performance on software GL
    if (openT > 0.001 && openT < 0.999) {
      geo.computeVertexNormals();
    }
  };

  const _forward = new THREE.Vector3();

  const update = (
    camera: THREE.PerspectiveCamera,
    leftOpen: number,
    rightOpen: number,
    time: number,
    reducedMotion: boolean,
  ) => {
    const fullyGone = leftOpen >= 0.995 && rightOpen >= 0.995;
    group.visible = !fullyGone;
    if (fullyGone) return;

    // Anchor curtain plane squarely in front of the camera across any viewport size/aspect!
    const dist = 2.05;
    camera.getWorldDirection(_forward);
    group.position.copy(camera.position).addScaledVector(_forward, dist);
    group.quaternion.copy(camera.quaternion);

    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const frustumH = 2 * Math.tan(vFovRad * 0.5) * dist;
    const frustumW = frustumH * camera.aspect;

    // Each half slightly overlaps past center when closed so ZERO cake ever leaks through!
    const closedWidth = frustumW * 0.54;
    const panelHeight = frustumH * 1.16;

    // Compress horizontally as curtains gather outward into luxurious stacked pleats
    const leftScaleX = closedWidth * THREE.MathUtils.lerp(1.0, 0.52, leftOpen);
    const rightScaleX = closedWidth * THREE.MathUtils.lerp(1.0, 0.52, rightOpen);

    // Closed position sits snugly overlapping x = 0; open position sweeps cleanly past screen edge!
    const closedLeftX = -closedWidth * 0.485;
    const openLeftX = -frustumW * 0.5 - leftScaleX * 0.72 - 0.12;
    const closedRightX = closedWidth * 0.485;
    const openRightX = frustumW * 0.5 + rightScaleX * 0.72 + 0.12;

    leftPanel.scale.set(leftScaleX, panelHeight, 1);
    leftPanel.position.set(
      THREE.MathUtils.lerp(closedLeftX, openLeftX, leftOpen),
      -frustumH * 0.01,
      0.01,
    );

    rightPanel.scale.set(rightScaleX, panelHeight, 1);
    rightPanel.position.set(
      THREE.MathUtils.lerp(closedRightX, openRightX, rightOpen),
      -frustumH * 0.01,
      -0.01,
    );

    // Valance lifts gracefully off the top edge as the curtains finish opening
    const maxOpen = Math.max(leftOpen, rightOpen);
    valance.scale.set(frustumW * 1.08, panelHeight * 0.9, 1);
    valance.position.set(
      0,
      frustumH * 0.52 + maxOpen * frustumH * 0.32,
      0.16,
    );

    // Center seam shadow fades away instantly as curtains part
    seamShadow.scale.set(1, panelHeight, 1);
    seamShadowMat.opacity = 0.65 * Math.max(0, 1 - maxOpen * 8);
    seamShadow.visible = seamShadowMat.opacity > 0.02;

    // Warm golden glow intensifies slightly along the parting seam during reveal!
    curtainGold.intensity = 3.2 + Math.sin(maxOpen * Math.PI) * 3.8;
    trimMat.emissiveIntensity = 0.48 + Math.sin(maxOpen * Math.PI) * 0.65;

    animateCloth(leftData.geo, leftData.basePos, leftOpen, false, time, reducedMotion);
    animateCloth(rightData.geo, rightData.basePos, rightOpen, true, time, reducedMotion);

    // Drift subtle ambient dust sparkles in front of the closed curtains
    const dAttr = dustGeo.attributes.position as THREE.BufferAttribute;
    const motion = reducedMotion ? 0 : 1;
    for (let i = 0; i < dustSeeds.length; i++) {
      const s = dustSeeds[i];
      dAttr.setXYZ(
        i,
        s.x * (frustumW * 0.36) + Math.cos(time * s.sp * 0.7 + s.ph) * 0.06 * motion,
        s.y * (frustumH * 0.54) + Math.sin(time * s.sp + s.ph) * 0.08 * motion,
        s.z,
      );
    }
    dAttr.needsUpdate = true;
    dustMat.opacity = 0.82 * Math.max(0, 1 - maxOpen * 1.15);
  };

  const dispose = () => {
    leftData.geo.dispose();
    rightData.geo.dispose();
    leftTrimGeo.dispose();
    rightTrimGeo.dispose();
    valanceGeo.dispose();
    seamShadowGeo.dispose();
    dustGeo.dispose();
    dustMat.dispose();
    dustTex.dispose();
    velvetMatLeft.dispose();
    velvetMatRight.dispose();
    valanceMat.dispose();
    trimMat.dispose();
    seamShadowMat.dispose();
    textures.colorMap.dispose();
    textures.bumpMap.dispose();
    textures.roughnessMap.dispose();
  };

  return { group, update, dispose };
}
