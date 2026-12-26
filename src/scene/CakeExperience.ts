import * as THREE from 'three';
import gsap from 'gsap';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildCakeAssembly,
  CAKE_HEIGHT,
  CAKE_RADIUS,
  SLICE_CENTER,
  SLICE_END,
  SLICE_START,
  type BuiltCakeAssembly,
} from './cakeGeometry';
import { createCurtainStage, type CurtainStage } from './curtainStage';
import { createCakeTextures, type CakeTextureSet } from './textures';

export interface CakeExperienceCallbacks {
  onPhaseChange?: (phase: number) => void;
  onWebglError?: (message: string) => void;
  onCurtainOpened?: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

interface CrumbSeed {
  cutIndex: 0 | 1; // 0 = Cut 1 (SLICE_START), 1 = Cut 2 (SLICE_END)
  radius: number;
  height: number;
  velOut: number;
  velUp: number;
  velSide: number;
  delay: number;
}

interface SparkleSeed {
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  phase: number;
  amp: number;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Module-level reusable math helpers (zero GC inside animation loop)
const _camTarget = new THREE.Vector3(0, 0.58, 0);
const _camLook = new THREE.Vector3(0, 0.58, 0);
const _sliceCenterLocal = new THREE.Vector3(
  Math.cos(SLICE_CENTER) * 0.92,
  CAKE_HEIGHT * 0.52,
  Math.sin(SLICE_CENTER) * 0.92,
);
const _heroDesiredCenter = new THREE.Vector3(0, 0, 0);
const _rotatedCentroid = new THREE.Vector3(0, 0, 0);
const _eulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

export class CakeExperience {
  private container: HTMLElement;
  private callbacks: CakeExperienceCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: CakeTextureSet;
  private assembly: BuiltCakeAssembly;
  private curtainStage: CurtainStage;
  private isSoftwareGl: boolean;

  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private shadowPlane: THREE.Mesh;
  private haloRing: THREE.Mesh;
  private spotlightCone: THREE.Mesh;
  private goldSpotLight: THREE.SpotLight;
  private sliceGlowLight: THREE.PointLight;
  private purpleRimLight: THREE.DirectionalLight;
  private keyLight: THREE.DirectionalLight;

  // Curtain reveal animation state (driven independently by GSAP!)
  private curtainState = { leftOpen: 0, rightOpen: 0 };
  private curtainTimeline: gsap.core.Timeline | null = null;
  private curtainOpeningStarted = false;
  private curtainFinished = false;

  // Particle layers
  private plusPoints: THREE.Points;
  private plusSeeds: SparkleSeed[] = [];
  private dotPoints: THREE.Points;
  private dotSeeds: SparkleSeed[] = [];
  private goldDustPoints: THREE.Points;
  private goldDustSeeds: SparkleSeed[] = [];
  private crumbPoints: THREE.Points;
  private crumbSeeds: CrumbSeed[] = [];
  private extraDisposables: Array<{ dispose: () => void }> = [];

  // Animation & scroll state
  private targetProgress = 0;
  private currentProgress = 0;
  private pointerX = 0;
  private pointerY = 0;
  private smoothPointerX = 0;
  private smoothPointerY = 0;
  private elapsed = 0;
  private lastTime = 0;
  private lastPhase = -1;
  private isDisposed = false;
  private contextLost = false;
  private frameId = 0;
  private resizeObserver: ResizeObserver;
  private reducedMotion = false;

  // Bound listeners
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: CakeExperienceCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new THREE.FogExp2(0x000000, 0.048);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 60);
    this.camera.position.set(0, 3.05, 6.2);
    this.camera.lookAt(_camTarget);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    // Studio RoomEnvironment reflection map so brushed steel, cherries, glaze & porcelain shimmer richly
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.72;

    // 3-point balanced studio lighting + electric purple & subtle terminal green accents
    const hemi = new THREE.HemisphereLight(0xd9e0ff, 0x2b1730, 0.85);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.55);
    this.keyLight.position.set(3.8, 6.8, 5.2);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 18;
    const d = 3.6;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    // Electric neon purple rim light (carves gorgeous purple glow along fluted plate & chocolate edges!)
    this.purpleRimLight = new THREE.DirectionalLight(0xc084fc, 2.4);
    this.purpleRimLight.position.set(-4.8, 3.2, -3.5);
    this.scene.add(this.purpleRimLight);

    // Subtle terminal green rim glint (for steel knife & edge separation)
    const greenRimLight = new THREE.DirectionalLight(0x4ade80, 0.75);
    greenRimLight.position.set(4.5, 2.1, -3.8);
    this.scene.add(greenRimLight);

    // Warm appetizing fill light aimed directly into the exposed cut slice cross-section
    this.sliceGlowLight = new THREE.PointLight(0xffd7a8, 0.9, 6.5, 1.4);
    this.sliceGlowLight.position.set(0.8, 1.15, 2.9);
    this.scene.add(this.sliceGlowLight);

    // Warm golden theatrical overhead spotlight illuminating the revealed plum cake & stand!
    this.goldSpotLight = new THREE.SpotLight(0xffd280, 0, 14, Math.PI * 0.24, 0.72, 1.1);
    this.goldSpotLight.position.set(0.25, 5.4, 1.35);
    this.goldSpotLight.target.position.set(0, 0.45, 0);
    this.scene.add(this.goldSpotLight);
    this.scene.add(this.goldSpotLight.target);

    // Soft additive volumetric spotlight cone behind the curtains (blooms gently during reveal!)
    const coneGeo = new THREE.ConeGeometry(2.75, 6.4, 40, 1, true);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffc970,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.spotlightCone = new THREE.Mesh(coneGeo, coneMat);
    this.spotlightCone.position.set(0, 2.4, -0.35);
    this.scene.add(this.spotlightCone);
    this.extraDisposables.push(coneGeo, coneMat);

    // Procedural PBR textures & real separable 3D plum cake + knife
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createCakeTextures(maxAniso);
    this.assembly = buildCakeAssembly(this.textures);

    // Start cake strictly hidden until curtains begin opening on user click!
    this.assembly.cakeRoot.visible = false;
    this.scene.add(this.assembly.cakeRoot);
    this.scene.add(this.assembly.knifeGroup);

    // Soft grounded contact shadow plane underneath the pedestal cake stand foot
    const shadowGeo = new THREE.PlaneGeometry(5.8, 5.8);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.shadowMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowPlane.position.y = -0.80;
    this.shadowPlane.visible = false;
    this.scene.add(this.shadowPlane);
    this.extraDisposables.push(shadowGeo, shadowMat);

    // Subtle retro purple floor halo ring echoing the attached reference mood
    const haloGeo = new THREE.RingGeometry(1.22, 1.92, 72);
    haloGeo.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x9333ea,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.haloRing = new THREE.Mesh(haloGeo, haloMat);
    this.haloRing.position.y = -0.77;
    this.assembly.plateGroup.add(this.haloRing);
    this.extraDisposables.push(haloGeo, haloMat);

    // Floating neon purple "+" pixel sparkles (matches reference image aesthetic!)
    const { points: pPts, seeds: pSeeds } = this.createSparkleLayer(
      24,
      this.textures.plusSprite,
      0.28,
      0xd8b4fe,
      3011,
      2.3,
      4.4,
    );
    this.plusPoints = pPts;
    this.plusSeeds = pSeeds;
    this.scene.add(this.plusPoints);

    // Tiny floating ambient dust squares/dots
    const { points: dPts, seeds: dSeeds } = this.createSparkleLayer(
      52,
      this.textures.dotSprite,
      0.11,
      0xa855f7,
      6099,
      1.6,
      5.2,
    );
    this.dotPoints = dPts;
    this.dotSeeds = dSeeds;
    this.scene.add(this.dotPoints);

    // Celebratory warm golden shimmer dust particles (visible both across curtain & spotlight!)
    const { points: gPts, seeds: gSeeds } = this.createSparkleLayer(
      44,
      this.textures.dotSprite,
      0.14,
      0xfde68a,
      8842,
      0.9,
      4.5,
    );
    this.goldDustPoints = gPts;
    this.goldDustSeeds = gSeeds;
    this.scene.add(this.goldDustPoints);

    // Deterministic cake crumb particles burst along both cut planes
    this.crumbPoints = this.createCrumbLayer();
    this.scene.add(this.crumbPoints);

    // Full-screen 3D deep-purple velvet theater curtains (covers entire viewport until clicked!)
    this.curtainStage = createCurtainStage(maxAniso);
    this.scene.add(this.curtainStage.group);

    // Apply initial pose immediately before first compile/render
    this.applySceneState(0, 0);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.onPointerMoveBound = (e: PointerEvent) => {
      const rect = this.container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      this.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    window.addEventListener('pointermove', this.onPointerMoveBound, { passive: true });

    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.callbacks.onWebglError?.('Graphics context paused. Waiting to restore...');
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.callbacks.onWebglError?.('');
    };
    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastTime = performance.now();
    this.startLoop();
  }

  private createSparkleLayer(
    count: number,
    sprite: THREE.Texture,
    size: number,
    color: number,
    seed: number,
    minR: number,
    maxR: number,
  ) {
    const rng = createRng(seed);
    const positions = new Float32Array(count * 3);
    const seeds: SparkleSeed[] = [];
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = minR + rng() * (maxR - minR);
      const bx = Math.cos(a) * r;
      const by = -0.2 + rng() * 2.9;
      const bz = Math.sin(a) * r * 0.72 - 0.35;
      positions[i * 3] = bx;
      positions[i * 3 + 1] = by;
      positions[i * 3 + 2] = bz;
      seeds.push({
        baseX: bx,
        baseY: by,
        baseZ: bz,
        speed: 0.55 + rng() * 0.9,
        phase: rng() * Math.PI * 2,
        amp: 0.08 + rng() * 0.14,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: sprite,
      color,
      size,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    this.extraDisposables.push(geo, mat);
    return { points, seeds };
  }

  private createCrumbLayer(): THREE.Points {
    const count = 84;
    const rng = createRng(9123);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const cutIndex: 0 | 1 = i < count / 2 ? 0 : 1;
      const radius = 0.25 + rng() * (CAKE_RADIUS - 0.2);
      const height = 0.2 + rng() * (CAKE_HEIGHT - 0.15);
      this.crumbSeeds.push({
        cutIndex,
        radius,
        height,
        velOut: 0.15 + rng() * 0.55,
        velUp: 0.22 + rng() * 0.58,
        velSide: (rng() - 0.5) * 0.75,
        delay: rng() * 0.12,
      });
      positions[i * 3] = 0;
      positions[i * 3 + 1] = -20;
      positions[i * 3 + 2] = 0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.textures.crumbSprite,
      color: 0xe6b98a,
      size: 0.085,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.extraDisposables.push(geo, mat);
    return points;
  }

  public setProgress(progress: number): void {
    this.targetProgress = THREE.MathUtils.clamp(progress, 0, 1);
  }

  /**
   * Launches independent smooth GSAP animations for the left and right 3D velvet curtains.
   * Approximately 2.6 seconds total theatrical sweep until both curtains clear past viewport edges.
   */
  public openCurtains(): void {
    if (this.curtainOpeningStarted || this.isDisposed) return;
    this.curtainOpeningStarted = true;

    const duration = this.reducedMotion ? 0.35 : 2.55;
    this.curtainTimeline = gsap.timeline({
      onComplete: () => {
        this.curtainFinished = true;
        this.curtainState.leftOpen = 1;
        this.curtainState.rightOpen = 1;
        this.callbacks.onCurtainOpened?.();
      },
    });

    // Independent movement with slight cinematic stagger for organic physical theater feel
    this.curtainTimeline.to(
      this.curtainState,
      {
        leftOpen: 1,
        duration,
        ease: 'power3.inOut',
      },
      0,
    );
    this.curtainTimeline.to(
      this.curtainState,
      {
        rightOpen: 1,
        duration: duration * 0.96,
        ease: 'power3.inOut',
      },
      this.reducedMotion ? 0 : 0.08,
    );
  }

  public handleResize(): void {
    if (this.isDisposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private getPhase(p: number): number {
    if (p < 0.12) return 0; // Initial hero floating cake
    if (p < 0.34) return 1; // Cut 1 downward slice
    if (p < 0.46) return 2; // Knife lifts & rotates to edge 2
    if (p < 0.66) return 3; // Cut 2 downward slice
    if (p < 0.84) return 4; // Slice physically detaches & slides outward
    if (p < 0.92) return 5; // Hero slice presentation
    return 6; // Final screen
  }

  /**
   * Pure deterministic scene state function of normalized scroll progress p in [0, 1].
   * Scrolling forward cuts, separates & presents; scrolling backward seamlessly reverses!
   */
  private applySceneState(p: number, time: number): void {
    const { cakeRoot, mainCakeGroup, sliceGroup, plateGroup, knifeGroup, cutGuideGroup } =
      this.assembly;

    const floatAmp = this.reducedMotion ? 0 : 1;
    const subtleFloat = Math.sin(time * 1.45) * 0.055 * (1 - smoothstep(0.14, 0.25, p)) * floatAmp;

    // Responsively pull camera slightly farther back on narrow mobile portrait viewports
    const isNarrow = this.camera.aspect < 0.85;
    const aspectDistBoost = isNarrow ? 2.1 : this.camera.aspect < 1.15 ? 0.9 : 0;

    // --- 1. CUT GUIDE LASER LINES ---
    const guideIn = smoothstep(0.03, 0.14, p);
    const guideOut = 1 - smoothstep(0.62, 0.72, p);
    cutGuideGroup.visible = guideIn * guideOut > 0.01;
    cutGuideGroup.children.forEach((child) => {
      const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.opacity = (0.35 + Math.sin(time * 3.5) * 0.14) * guideIn * guideOut;
    });

    // --- 2. CAKE ROOT & MAIN CAKE BODY ---
    const presentationT = easeInOutCubic(smoothstep(0.82, 0.98, p));
    const recedeT = presentationT;

    // Gentle parallax rotation from pointer (smooth & restrained so cut stays legible)
    const paraYaw = this.smoothPointerX * 0.16;
    const paraPitch = this.smoothPointerY * 0.07;

    cakeRoot.position.set(0, subtleFloat, 0);
    cakeRoot.rotation.y = paraYaw + THREE.MathUtils.lerp(-0.18, 0.04, smoothstep(0, 0.16, p));

    const revealProgress = Math.max(this.curtainState.leftOpen, this.curtainState.rightOpen);
    const cakeShouldBeVisible = revealProgress > 0.002;
    cakeRoot.visible = cakeShouldBeVisible;
    this.shadowPlane.visible = cakeShouldBeVisible;

    // Warm golden theatrical spotlight blooms on reveal & softens gracefully during slicing/hero close-up
    const spotFadeIn = easeOutCubic(smoothstep(0.05, 0.72, revealProgress));
    const spotFocusDim = 1 - smoothstep(0.18, 0.85, p) * 0.48;
    this.goldSpotLight.intensity = 18.0 * spotFadeIn * spotFocusDim;
    const coneMat = this.spotlightCone.material as THREE.MeshBasicMaterial;
    coneMat.opacity = 0.075 * spotFadeIn * (1 - smoothstep(0.18, 0.65, p));
    this.spotlightCone.visible = coneMat.opacity > 0.004;

    // Gently push remaining cake & plate back and slightly down during final slice showcase
    mainCakeGroup.position.set(
      THREE.MathUtils.lerp(0, -1.05, recedeT),
      THREE.MathUtils.lerp(0, -0.52, recedeT),
      THREE.MathUtils.lerp(0, -1.55, recedeT),
    );
    mainCakeGroup.rotation.y = THREE.MathUtils.lerp(0, -0.35, recedeT);

    // Subtle cake compression feedback right as the knife hits bottom on each cut
    const press1 = Math.sin(smoothstep(0.20, 0.34, p) * Math.PI) * 0.025;
    const press2 = Math.sin(smoothstep(0.50, 0.65, p) * Math.PI) * 0.03;
    const cakeSquash = 1 - (press1 + press2);
    mainCakeGroup.scale.set(1 + (press1 + press2) * 0.25, cakeSquash, 1 + (press1 + press2) * 0.25);

    plateGroup.position.copy(mainCakeGroup.position);
    plateGroup.rotation.copy(mainCakeGroup.rotation);
    this.shadowPlane.position.set(
      mainCakeGroup.position.x,
      -0.80 + mainCakeGroup.position.y,
      mainCakeGroup.position.z,
    );

    // --- 3. REALISTIC KNIFE CUTTING CHOREOGRAPHY ---
    const knifeEnter = easeOutCubic(smoothstep(0.11, 0.20, p));
    const cut1Down = easeInOutCubic(smoothstep(0.19, 0.34, p));
    const cut1Up = easeInOutCubic(smoothstep(0.34, 0.42, p));
    const swingToCut2 = easeInOutCubic(smoothstep(0.38, 0.48, p));
    const cut2Down = easeInOutCubic(smoothstep(0.47, 0.64, p));
    const cut2Up = easeInOutCubic(smoothstep(0.64, 0.72, p));
    const knifeExit = easeInOutCubic(smoothstep(0.68, 0.80, p));

    knifeGroup.visible = p >= 0.105 && p <= 0.815;
    if (knifeGroup.visible) {
      const activeTheta = THREE.MathUtils.lerp(SLICE_START, SLICE_END, swingToCut2);
      // Blade runs straight from cake outer rim to center apex: local -X points to cake center!
      const restRadius = 2.24;
      const enterOffsetR = (1 - knifeEnter) * 2.2 + knifeExit * 2.6;
      const r = restRadius + enterOffsetR;

      // Vertical cut height: starts hovering at y=2.08, slices cleanly down to y=0.27 (blade edge touches y=0.01)
      const hoverY = CAKE_HEIGHT + 1.04;
      const bottomY = 0.27;
      const depthFactor = Math.max(cut1Down * (1 - cut1Up), cut2Down * (1 - cut2Up));
      // Gentle sawing rock along Z axis while slicing downward
      const rockSaw = Math.sin(depthFactor * Math.PI * 2) * 0.055 * (depthFactor > 0.02 && depthFactor < 0.98 ? 1 : 0);
      const y = THREE.MathUtils.lerp(hoverY, bottomY, depthFactor) + knifeExit * 1.15;

      // Transform radial knife position by cakeRoot's yaw so blade ALWAYS matches the exact seam!
      const worldTheta = activeTheta - cakeRoot.rotation.y;
      const wx = Math.cos(worldTheta) * r;
      const wz = Math.sin(worldTheta) * r;

      knifeGroup.position.set(wx, y + cakeRoot.position.y, wz);
      knifeGroup.rotation.set(0, -worldTheta, 0.14 * (1 - depthFactor) + rockSaw + knifeExit * 0.35);
    }

    // --- 4. PHYSICAL DETACHED 3D SLICE SEPARATION & HERO PRESENTATION ---
    const slideOutT = easeInOutCubic(smoothstep(0.65, 0.84, p));
    const slideDist = slideOutT * 1.28;
    const outX = Math.cos(SLICE_CENTER) * slideDist;
    const outZ = Math.sin(SLICE_CENTER) * slideDist;

    // Micro wiggle/freedom right as Cut 2 completes
    const releaseMicro = smoothstep(0.61, 0.66, p) * (1 - slideOutT) * 0.04;
    const baseSliceX = outX + Math.cos(SLICE_CENTER) * releaseMicro;
    const baseSliceZ = outZ + Math.sin(SLICE_CENTER) * releaseMicro;
    const baseSliceY = slideOutT * 0.12;

    // During Phase 6 presentation, bring the detached slice proudly toward the camera,
    // compensating for its apex origin so its geometric centroid floats dead-center
    // and its fruit-and-nut cross-section wall faces the viewer directly!
    const heroScale = THREE.MathUtils.lerp(1, 1.16, presentationT);
    const sliceSquash = 1 - Math.sin(smoothstep(0.50, 0.64, p) * Math.PI) * 0.04;
    sliceGroup.scale.set(
      heroScale,
      THREE.MathUtils.lerp(sliceSquash, 1.16, presentationT),
      heroScale,
    );

    const heroRotY = -1.08 + Math.sin(time * 0.62) * 0.14 * floatAmp;
    _eulerTmp.set(
      THREE.MathUtils.lerp(0, 0.08, presentationT),
      THREE.MathUtils.lerp(0, heroRotY, presentationT),
      THREE.MathUtils.lerp(0, 0.03, presentationT),
    );
    sliceGroup.rotation.copy(_eulerTmp);

    _rotatedCentroid.copy(_sliceCenterLocal).multiplyScalar(heroScale).applyEuler(_eulerTmp);
    _heroDesiredCenter.set(
      0.04,
      1.26 + Math.sin(time * 1.6) * 0.045 * presentationT * floatAmp,
      2.1,
    );
    const heroPosX = _heroDesiredCenter.x - _rotatedCentroid.x;
    const heroPosY = _heroDesiredCenter.y - _rotatedCentroid.y;
    const heroPosZ = _heroDesiredCenter.z - _rotatedCentroid.z;

    sliceGroup.position.set(
      THREE.MathUtils.lerp(baseSliceX, heroPosX, presentationT),
      THREE.MathUtils.lerp(baseSliceY, heroPosY, presentationT),
      THREE.MathUtils.lerp(baseSliceZ, heroPosZ, presentationT),
    );

    // --- 5. CAMERA CHOREOGRAPHY ---
    const cutZoomT = smoothstep(0.14, 0.30, p) * (1 - smoothstep(0.76, 0.90, p));
    const camX = THREE.MathUtils.lerp(0.15, 0.85, cutZoomT) * (1 - presentationT) + 0.02 * presentationT + paraYaw * 0.9;
    const camY =
      THREE.MathUtils.lerp(3.15, 2.75, cutZoomT) * (1 - presentationT) +
      2.05 * presentationT -
      paraPitch * 0.7;
    const camZ =
      THREE.MathUtils.lerp(6.05, 5.45, cutZoomT) * (1 - presentationT) +
      4.95 * presentationT +
      aspectDistBoost;

    this.camera.position.set(camX, camY, camZ);
    _camLook.set(
      THREE.MathUtils.lerp(0, 0.02, presentationT),
      THREE.MathUtils.lerp(0.52, 1.05, presentationT),
      THREE.MathUtils.lerp(0.05, 1.9, presentationT),
    );
    this.camera.lookAt(_camLook);

    // --- 6. DYNAMIC LIGHTING BOOST ON EXPOSED SLICE ---
    this.sliceGlowLight.intensity = THREE.MathUtils.lerp(0.55, 3.6, Math.max(slideOutT * 0.65, presentationT));
    this.sliceGlowLight.position.set(
      THREE.MathUtils.lerp(0.6, 1.15, presentationT),
      THREE.MathUtils.lerp(1.25, 1.85, presentationT),
      THREE.MathUtils.lerp(2.6, 3.65, presentationT),
    );
    this.purpleRimLight.intensity = THREE.MathUtils.lerp(2.35, 3.1, presentationT);

    // --- 7. DETERMINISTIC CAKE CRUMB PARTICLES ---
    const crumbAttr = this.crumbPoints.geometry.attributes.position as THREE.BufferAttribute;
    const cut1Life = smoothstep(0.20, 0.44, p);
    const cut2Life = smoothstep(0.49, 0.74, p);
    for (let i = 0; i < this.crumbSeeds.length; i++) {
      const s = this.crumbSeeds[i];
      const rawLife = s.cutIndex === 0 ? cut1Life : cut2Life;
      const t = THREE.MathUtils.clamp((rawLife - s.delay) / (1 - s.delay), 0, 1);
      if (t <= 0.001 || t >= 0.995) {
        crumbAttr.setXYZ(i, 0, -20, 0);
      } else {
        const theta = s.cutIndex === 0 ? SLICE_START : SLICE_END;
        const localX = Math.cos(theta) * s.radius;
        const localZ = Math.sin(theta) * s.radius;
        const sideX = -Math.sin(theta);
        const sideZ = Math.cos(theta);
        // Parabolic gravity puff
        const yArc = s.velUp * t - 0.95 * t * t;
        const drift = t * s.velOut;
        const x = localX + sideX * s.velSide * t + Math.cos(theta) * drift;
        const z = localZ + sideZ * s.velSide * t + Math.sin(theta) * drift;
        const y = Math.max(-0.2, s.height + yArc);
        crumbAttr.setXYZ(i, x, y, z);
      }
    }
    crumbAttr.needsUpdate = true;

    // --- 8. FLOATING PURPLE "+" SPARKLES, AMBIENT DUST & CELEBRATORY GOLD SHIMMER ---
    this.updateSparkles(this.plusPoints, this.plusSeeds, time, presentationT);
    this.updateSparkles(this.dotPoints, this.dotSeeds, time * 0.8, presentationT);
    this.updateSparkles(this.goldDustPoints, this.goldDustSeeds, time * 0.65, presentationT * 0.6);

    // --- 9. 3D VELVET THEATER CURTAINS (frustum-locked across desktop & mobile!) ---
    this.curtainStage.update(
      this.camera,
      this.curtainState.leftOpen,
      this.curtainState.rightOpen,
      time,
      this.reducedMotion,
    );

    // Notify React UI only when discrete phase changes (zero React re-renders per frame!)
    if (this.curtainFinished) {
      const phase = this.getPhase(p);
      if (phase !== this.lastPhase) {
        this.lastPhase = phase;
        this.callbacks.onPhaseChange?.(phase);
      }
    }
  }

  private updateSparkles(
    points: THREE.Points,
    seeds: SparkleSeed[],
    time: number,
    presentationT: number,
  ) {
    const attr = points.geometry.attributes.position as THREE.BufferAttribute;
    const motion = this.reducedMotion ? 0 : 1;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const bob = Math.sin(time * s.speed + s.phase) * s.amp * motion;
      const sway = Math.cos(time * s.speed * 0.65 + s.phase) * s.amp * 0.7 * motion;
      const zPull = presentationT * 1.4;
      attr.setXYZ(i, s.baseX + sway, s.baseY + bob, s.baseZ + zPull);
    }
    attr.needsUpdate = true;
    points.rotation.y = time * 0.045 * motion;
  }

  private startLoop(): void {
    const tick = () => {
      if (this.isDisposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.elapsed += dt;

      if (!this.contextLost) {
        // Silky-smooth exponential damping toward target scroll progress & pointer parallax
        this.currentProgress = this.reducedMotion
          ? this.targetProgress
          : THREE.MathUtils.damp(this.currentProgress, this.targetProgress, 7.5, dt);
        this.smoothPointerX = THREE.MathUtils.damp(this.smoothPointerX, this.pointerX, 4.5, dt);
        this.smoothPointerY = THREE.MathUtils.damp(this.smoothPointerY, this.pointerY, 4.5, dt);

        this.applySceneState(this.currentProgress, this.elapsed);
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = requestAnimationFrame(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.isDisposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  public dispose(): void {
    this.isDisposed = true;
    this.curtainTimeline?.kill();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.curtainStage.dispose();
    this.assembly.dispose();
    this.textures.dispose();
    this.extraDisposables.forEach((d) => d.dispose());
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
