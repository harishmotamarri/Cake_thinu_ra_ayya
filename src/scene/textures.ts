import * as THREE from 'three';

export interface CakeTextureSet {
  crustMap: THREE.CanvasTexture;
  crustBump: THREE.CanvasTexture;
  crustRoughness: THREE.CanvasTexture;
  interiorMap: THREE.CanvasTexture;
  interiorBump: THREE.CanvasTexture;
  interiorRoughness: THREE.CanvasTexture;
  glazeMap: THREE.CanvasTexture;
  glazeRoughness: THREE.CanvasTexture;
  plaqueMap: THREE.CanvasTexture;
  plaqueBump: THREE.CanvasTexture;
  plateMap: THREE.CanvasTexture;
  bladeMap: THREE.CanvasTexture;
  bladeRoughness: THREE.CanvasTexture;
  handleMap: THREE.CanvasTexture;
  handleBump: THREE.CanvasTexture;
  shadowMap: THREE.CanvasTexture;
  plusSprite: THREE.CanvasTexture;
  dotSprite: THREE.CanvasTexture;
  crumbSprite: THREE.CanvasTexture;
  dispose: () => void;
}

/** Deterministic PRNG so textures always render identically and appetizingly */
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  wrap: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.needsUpdate = true;
  return tex;
}

/** Rich baked plum cake outer crust (dark molasses/brandy sponge + caramelized edges) */
function createCrustTextures(maxAnisotropy: number) {
  const size = 512;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBump, ctxBump] = makeCanvas(size, size);
  const [cRough, ctxRough] = makeCanvas(size, size);
  const rng = createRng(4099);

  // Base dark roasted mahogany-chocolate batter
  ctxCol.fillStyle = '#2d160e';
  ctxCol.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, size, size);
  ctxRough.fillStyle = '#c8c8c8'; // ~0.78 roughness
  ctxRough.fillRect(0, 0, size, size);

  // Vertical caramelized gradient (slightly darker near bottom baked rim, richer glossy near top)
  const vGrad = ctxCol.createLinearGradient(0, 0, 0, size);
  vGrad.addColorStop(0, 'rgba(30, 13, 8, 0.45)');
  vGrad.addColorStop(0.5, 'rgba(58, 28, 16, 0.15)');
  vGrad.addColorStop(1, 'rgba(22, 10, 6, 0.55)');
  ctxCol.fillStyle = vGrad;
  ctxCol.fillRect(0, 0, size, size);

  // Organic baked crumb mottling
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 5.5;
    const shade = rng();
    if (shade < 0.35) {
      ctxCol.fillStyle = `rgba(20, 9, 5, ${0.22 + rng() * 0.25})`;
      ctxBump.fillStyle = `rgba(60, 60, 60, ${0.35})`;
      ctxRough.fillStyle = `rgba(235, 235, 235, 0.25)`;
    } else if (shade < 0.72) {
      ctxCol.fillStyle = `rgba(74, 35, 18, ${0.18 + rng() * 0.22})`;
      ctxBump.fillStyle = `rgba(175, 175, 175, 0.28)`;
      ctxRough.fillStyle = `rgba(170, 170, 170, 0.25)`;
    } else {
      // Warm caramelized molasses highlight
      ctxCol.fillStyle = `rgba(105, 52, 24, ${0.14 + rng() * 0.18})`;
      ctxBump.fillStyle = `rgba(215, 215, 215, 0.22)`;
      ctxRough.fillStyle = `rgba(120, 120, 120, 0.3)`;
    }
    ctxCol.beginPath();
    ctxCol.arc(x, y, r, 0, Math.PI * 2);
    ctxCol.fill();
    ctxBump.beginPath();
    ctxBump.arc(x, y, r * 0.9, 0, Math.PI * 2);
    ctxBump.fill();
    ctxRough.beginPath();
    ctxRough.arc(x, y, r, 0, Math.PI * 2);
    ctxRough.fill();
  }

  // Fine baked sugar & spice pores
  for (let i = 0; i < 1600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 0.7 + rng() * 1.8;
    const ry = 0.5 + rng() * 1.4;
    ctxCol.fillStyle = `rgba(12, 5, 3, ${0.45 + rng() * 0.3})`;
    ctxCol.beginPath();
    ctxCol.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctxCol.fill();
    ctxBump.fillStyle = 'rgba(25, 25, 25, 0.55)';
    ctxBump.beginPath();
    ctxBump.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctxBump.fill();
  }

  // Subtle embedded candied fruit glints peeking through outer crust
  for (let i = 0; i < 70; i++) {
    const x = rng() * size;
    const y = 30 + rng() * (size - 60);
    const rx = 4 + rng() * 7;
    const ry = 3 + rng() * 5;
    const angle = rng() * Math.PI;
    const kind = rng();
    ctxCol.save();
    ctxCol.translate(x, y);
    ctxCol.rotate(angle);
    if (kind < 0.38) {
      ctxCol.fillStyle = 'rgba(130, 24, 30, 0.72)'; // cherry hint
    } else if (kind < 0.7) {
      ctxCol.fillStyle = 'rgba(165, 88, 22, 0.65)'; // candied orange peel
    } else {
      ctxCol.fillStyle = 'rgba(30, 14, 24, 0.78)'; // dark plum raisin
    }
    ctxCol.beginPath();
    ctxCol.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctxCol.fill();
    ctxCol.restore();

    ctxRough.save();
    ctxRough.translate(x, y);
    ctxRough.rotate(angle);
    ctxRough.fillStyle = 'rgba(65, 65, 65, 0.6)'; // glossy fruit glint
    ctxRough.beginPath();
    ctxRough.ellipse(0, 0, rx * 0.9, ry * 0.9, 0, 0, Math.PI * 2);
    ctxRough.fill();
    ctxRough.restore();
  }

  const crustMap = configureTexture(cCol, true, maxAnisotropy);
  const crustBump = configureTexture(cBump, false, maxAnisotropy);
  const crustRoughness = configureTexture(cRough, false, maxAnisotropy);
  crustMap.repeat.set(3, 1);
  crustBump.repeat.set(3, 1);
  crustRoughness.repeat.set(3, 1);
  return { crustMap, crustBump, crustRoughness };
}

/**
 * Ultra-rich moist Christmas Plum Cake cut cross-section!
 * Filled with dark spiced rum crumb, plump black raisins, golden sultanas,
 * roasted walnut halves, almond slivers, ruby glacé cherries & candied orange peel.
 */
function createInteriorTextures(maxAnisotropy: number) {
  const size = 512;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBump, ctxBump] = makeCanvas(size, size);
  const [cRough, ctxRough] = makeCanvas(size, size);
  const rng = createRng(8172);

  // Rich warm spiced dark fruitcake base (lighter & warmer than outer dark glaze for gorgeous contrast!)
  const bg = ctxCol.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, '#3a1a0e'); // top just under chocolate glaze
  bg.addColorStop(0.08, '#4e2715');
  bg.addColorStop(0.5, '#592e18');
  bg.addColorStop(0.92, '#472211');
  bg.addColorStop(1, '#31150b'); // caramelized bottom crust edge
  ctxCol.fillStyle = bg;
  ctxCol.fillRect(0, 0, size, size);

  ctxBump.fillStyle = '#848484';
  ctxBump.fillRect(0, 0, size, size);
  ctxRough.fillStyle = '#c4c4c4';
  ctxRough.fillRect(0, 0, size, size);

  // Dense moist crumb granules
  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 4.5;
    const t = rng();
    if (t < 0.36) {
      ctxCol.fillStyle = `rgba(38, 17, 9, ${0.28 + rng() * 0.25})`;
      ctxBump.fillStyle = 'rgba(42, 42, 42, 0.35)';
    } else if (t < 0.7) {
      ctxCol.fillStyle = `rgba(112, 62, 30, ${0.22 + rng() * 0.28})`;
      ctxBump.fillStyle = 'rgba(170, 170, 170, 0.25)';
    } else {
      ctxCol.fillStyle = `rgba(148, 86, 42, ${0.18 + rng() * 0.22})`;
      ctxBump.fillStyle = 'rgba(205, 205, 205, 0.25)';
      ctxRough.fillStyle = 'rgba(145, 145, 145, 0.2)';
      ctxRough.beginPath();
      ctxRough.arc(x, y, r, 0, Math.PI * 2);
      ctxRough.fill();
    }
    ctxCol.beginPath();
    ctxCol.arc(x, y, r, 0, Math.PI * 2);
    ctxCol.fill();
    ctxBump.beginPath();
    ctxBump.arc(x, y, r * 0.85, 0, Math.PI * 2);
    ctxBump.fill();
  }

  // Soft aerated baked crumb pockets (makes interior unmistakably look like cake!)
  for (let i = 0; i < 1900; i++) {
    const x = rng() * size;
    const y = 26 + rng() * (size - 50);
    const rx = 1 + rng() * 3.2;
    const ry = 0.8 + rng() * 2.4;
    const a = rng() * Math.PI;
    ctxCol.save();
    ctxCol.translate(x, y);
    ctxCol.rotate(a);
    ctxCol.fillStyle = `rgba(22, 9, 4, ${0.42 + rng() * 0.35})`;
    ctxCol.beginPath();
    ctxCol.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctxCol.fill();
    ctxCol.restore();

    ctxBump.save();
    ctxBump.translate(x, y);
    ctxBump.rotate(a);
    ctxBump.fillStyle = 'rgba(16, 16, 16, 0.65)';
    ctxBump.beginPath();
    ctxBump.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctxBump.fill();
    ctxBump.restore();
  }

  // Helper to paint realistic inclusions with shading, bump, and glossy roughness
  const drawInclusion = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    angle: number,
    fill: string,
    rim: string,
    highlight: string,
    roughVal: string,
    bumpVal: string,
  ) => {
    ctxCol.save();
    ctxCol.translate(x, y);
    ctxCol.rotate(angle);
    // Tiny dark shadow pocket in sponge where nut/fruit sits
    ctxCol.fillStyle = 'rgba(14, 5, 2, 0.72)';
    ctxCol.beginPath();
    ctxCol.ellipse(0, 0, rx + 2.4, ry + 2.4, 0, 0, Math.PI * 2);
    ctxCol.fill();

    // Body
    ctxCol.fillStyle = fill;
    ctxCol.beginPath();
    ctxCol.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctxCol.fill();

    // Inner rim
    ctxCol.strokeStyle = rim;
    ctxCol.lineWidth = 1.6;
    ctxCol.stroke();

    // Wet/sliced fruit specular sheen
    ctxCol.fillStyle = highlight;
    ctxCol.beginPath();
    ctxCol.ellipse(-rx * 0.25, -ry * 0.22, rx * 0.42, ry * 0.26, -0.3, 0, Math.PI * 2);
    ctxCol.fill();
    ctxCol.restore();

    ctxBump.save();
    ctxBump.translate(x, y);
    ctxBump.rotate(angle);
    ctxBump.fillStyle = bumpVal;
    ctxBump.beginPath();
    ctxBump.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctxBump.fill();
    ctxBump.restore();

    ctxRough.save();
    ctxRough.translate(x, y);
    ctxRough.rotate(angle);
    ctxRough.fillStyle = roughVal;
    ctxRough.beginPath();
    ctxRough.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctxRough.fill();
    ctxRough.restore();
  };

  // Plump dark raisins & currants
  for (let i = 0; i < 62; i++) {
    drawInclusion(
      24 + rng() * (size - 48),
      46 + rng() * (size - 78),
      10 + rng() * 14,
      6 + rng() * 9,
      rng() * Math.PI,
      '#24111b',
      '#462332',
      'rgba(140, 88, 120, 0.48)',
      'rgb(52,52,52)', // glossy brandy-soaked skin
      'rgb(218,218,218)',
    );
  }

  // Golden sultanas (warm amber glow inside the dark sponge!)
  for (let i = 0; i < 42; i++) {
    drawInclusion(
      24 + rng() * (size - 48),
      46 + rng() * (size - 78),
      8 + rng() * 11,
      5 + rng() * 7,
      rng() * Math.PI,
      '#9d5e19',
      '#d99335',
      'rgba(255, 224, 140, 0.55)',
      'rgb(60,60,60)',
      'rgb(210,210,210)',
    );
  }

  // Sliced ruby glacé cherries
  for (let i = 0; i < 24; i++) {
    drawInclusion(
      32 + rng() * (size - 64),
      52 + rng() * (size - 88),
      11 + rng() * 12,
      8 + rng() * 9,
      rng() * Math.PI,
      '#991b22',
      '#e11d48',
      'rgba(255, 175, 185, 0.65)',
      'rgb(32,32,32)', // super glossy syrup shine
      'rgb(225,225,225)',
    );
  }

  // Roasted almond slivers & halved walnuts (cream-beige cut cross-sections pop vividly!)
  for (let i = 0; i < 48; i++) {
    const isAlmond = rng() > 0.45;
    drawInclusion(
      24 + rng() * (size - 48),
      48 + rng() * (size - 80),
      isAlmond ? 12 + rng() * 10 : 10 + rng() * 12,
      isAlmond ? 4.5 + rng() * 3.5 : 7 + rng() * 6,
      rng() * Math.PI,
      isAlmond ? '#dfbe8f' : '#c69963',
      isAlmond ? '#7c4a21' : '#613819',
      'rgba(255, 245, 222, 0.5)',
      'rgb(150,150,150)',
      'rgb(235,235,235)',
    );
  }

  // Candied orange & citrus peel cubes
  for (let i = 0; i < 34; i++) {
    const x = 24 + rng() * (size - 48);
    const y = 46 + rng() * (size - 78);
    const w = 9 + rng() * 11;
    const h = 5 + rng() * 6;
    const angle = rng() * Math.PI;
    ctxCol.save();
    ctxCol.translate(x, y);
    ctxCol.rotate(angle);
    ctxCol.fillStyle = 'rgba(18, 8, 3, 0.65)';
    ctxCol.fillRect(-w / 2 - 1.5, -h / 2 - 1.5, w + 3, h + 3);
    ctxCol.fillStyle = rng() > 0.35 ? '#d97706' : '#ea580c';
    ctxCol.fillRect(-w / 2, -h / 2, w, h);
    ctxCol.fillStyle = 'rgba(254, 215, 170, 0.45)';
    ctxCol.fillRect(-w * 0.35, -h * 0.3, w * 0.5, h * 0.25);
    ctxCol.restore();

    ctxRough.save();
    ctxRough.translate(x, y);
    ctxRough.rotate(angle);
    ctxRough.fillStyle = 'rgb(56,56,56)';
    ctxRough.fillRect(-w / 2, -h / 2, w, h);
    ctxRough.restore();
  }

  // Top dark chocolate ganache crust band (sits right along y = 0)
  ctxCol.fillStyle = '#1b0d09';
  ctxCol.fillRect(0, 0, size, 24);
  ctxCol.fillStyle = '#2d1610';
  ctxCol.fillRect(0, 20, size, 7);
  ctxRough.fillStyle = 'rgb(42,42,42)';
  ctxRough.fillRect(0, 0, size, 24);

  const interiorMap = configureTexture(cCol, true, maxAnisotropy, THREE.ClampToEdgeWrapping);
  const interiorBump = configureTexture(cBump, false, maxAnisotropy, THREE.ClampToEdgeWrapping);
  const interiorRoughness = configureTexture(cRough, false, maxAnisotropy, THREE.ClampToEdgeWrapping);
  return { interiorMap, interiorBump, interiorRoughness };
}

/** Smooth silky dark chocolate-brandy ganache glaze */
function createGlazeTextures(maxAnisotropy: number) {
  const size = 512;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cRough, ctxRough] = makeCanvas(size, size);
  const rng = createRng(1337);

  ctxCol.fillStyle = '#210f0a';
  ctxCol.fillRect(0, 0, size, size);
  ctxRough.fillStyle = '#363636'; // glossy satin ganache
  ctxRough.fillRect(0, 0, size, size);

  // Delicate spatula swirl streaks
  for (let r = 18; r < size * 0.7; r += 8) {
    ctxCol.strokeStyle = `rgba(56, 26, 17, ${0.14 + rng() * 0.14})`;
    ctxCol.lineWidth = 3 + rng() * 4;
    ctxCol.beginPath();
    ctxCol.arc(size / 2, size / 2, r, rng() * Math.PI * 2, rng() * Math.PI * 2 + Math.PI * 1.4);
    ctxCol.stroke();

    ctxRough.strokeStyle = `rgba(88, 88, 88, 0.25)`;
    ctxRough.lineWidth = 2 + rng() * 3;
    ctxRough.beginPath();
    ctxRough.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctxRough.stroke();
  }

  return {
    glazeMap: configureTexture(cCol, true, maxAnisotropy),
    glazeRoughness: configureTexture(cRough, false, maxAnisotropy),
  };
}

/** Tempered dark chocolate plaque reading "Plum Cake" with a crisp white heart (matches reference!) */
function createPlaqueTextures(maxAnisotropy: number) {
  const w = 512;
  const h = 384;
  const [cCol, ctxCol] = makeCanvas(w, h);
  const [cBump, ctxBump] = makeCanvas(w, h);

  // Dark chocolate slab
  const grad = ctxCol.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#361b12');
  grad.addColorStop(0.5, '#25110b');
  grad.addColorStop(1, '#1c0c08');
  ctxCol.fillStyle = grad;
  ctxCol.fillRect(0, 0, w, h);

  // Subtle cocoa sheen border
  ctxCol.strokeStyle = '#5c3120';
  ctxCol.lineWidth = 10;
  ctxCol.strokeRect(16, 16, w - 32, h - 32);

  ctxBump.fillStyle = '#505050';
  ctxBump.fillRect(0, 0, w, h);

  // Crisp piped white royal icing text
  const drawIcing = (ctx: CanvasRenderingContext2D, color: string) => {
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 84px "IBM Plex Mono", "Courier New", monospace';
    ctx.fillText('Plum', w / 2, 122);
    ctx.fillText('Cake', w / 2, 214);

    // Cute retro pixel heart underneath
    const px = 10;
    const heart = [
      '01100110',
      '11111111',
      '11111111',
      '01111110',
      '00111100',
      '00011000',
    ];
    const hx = w / 2 - (heart[0].length * px) / 2;
    const hy = 278;
    heart.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '1') {
          ctx.fillRect(hx + c * px, hy + r * px, px - 1, px - 1);
        }
      }
    });
  };

  drawIcing(ctxCol, 'rgba(0,0,0,0.45)');
  ctxCol.save();
  ctxCol.translate(-2, -2);
  drawIcing(ctxCol, '#faf5f0');
  ctxCol.restore();

  drawIcing(ctxBump, '#f0f0f0');

  return {
    plaqueMap: configureTexture(cCol, true, maxAnisotropy, THREE.ClampToEdgeWrapping),
    plaqueBump: configureTexture(cBump, false, maxAnisotropy, THREE.ClampToEdgeWrapping),
  };
}

/** Porcelain plate with subtle lavender-white radial glaze rim */
function createPlateTexture(maxAnisotropy: number) {
  const size = 512;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const g = ctxCol.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
  g.addColorStop(0, '#cfc8da');
  g.addColorStop(0.68, '#dcd6e8');
  g.addColorStop(0.84, '#eeeaf5');
  g.addColorStop(0.95, '#d6b8ff'); // soft purple rim glow pickup like reference!
  g.addColorStop(1, '#b993f2');
  ctxCol.fillStyle = g;
  ctxCol.fillRect(0, 0, size, size);
  return configureTexture(cCol, true, maxAnisotropy, THREE.ClampToEdgeWrapping);
}

/** Brushed satin stainless steel knife blade */
function createBladeTextures(maxAnisotropy: number) {
  const w = 512;
  const h = 128;
  const [cCol, ctxCol] = makeCanvas(w, h);
  const [cRough, ctxRough] = makeCanvas(w, h);
  const rng = createRng(9941);

  const g = ctxCol.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#c8cfd8');
  g.addColorStop(0.68, '#dce2ea');
  g.addColorStop(0.82, '#eef2f6'); // honed bevel transition
  g.addColorStop(1, '#ffffff'); // razor edge highlight
  ctxCol.fillStyle = g;
  ctxCol.fillRect(0, 0, w, h);

  ctxRough.fillStyle = '#3f3f3f';
  ctxRough.fillRect(0, 0, w, h);

  // Horizontal satin brush lines
  for (let i = 0; i < 420; i++) {
    const y = rng() * h * 0.78;
    const alpha = 0.04 + rng() * 0.08;
    ctxCol.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(80,90,105,${alpha})`;
    ctxCol.fillRect(0, y, w, 1);

    const rv = 42 + Math.floor(rng() * 55);
    ctxRough.fillStyle = `rgb(${rv},${rv},${rv})`;
    ctxRough.fillRect(0, y, w, 1);
  }

  // Mirror polish on cutting bevel
  ctxRough.fillStyle = '#181818';
  ctxRough.fillRect(0, h * 0.8, w, h * 0.2);

  return {
    bladeMap: configureTexture(cCol, true, maxAnisotropy, THREE.ClampToEdgeWrapping),
    bladeRoughness: configureTexture(cRough, false, maxAnisotropy, THREE.ClampToEdgeWrapping),
  };
}

/** Oiled dark walnut knife handle */
function createHandleTextures(maxAnisotropy: number) {
  const size = 256;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBump, ctxBump] = makeCanvas(size, size);
  const rng = createRng(2026);

  ctxCol.fillStyle = '#3b2114';
  ctxCol.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.08) * 10;
    ctxCol.strokeStyle = rng() > 0.45 ? 'rgba(26, 12, 6, 0.42)' : 'rgba(88, 52, 28, 0.32)';
    ctxCol.lineWidth = 1.5 + rng() * 2;
    ctxCol.beginPath();
    ctxCol.moveTo(0, y);
    ctxCol.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y + wave * 0.3);
    ctxCol.stroke();

    ctxBump.strokeStyle = rng() > 0.5 ? 'rgba(55,55,55,0.35)' : 'rgba(195,195,195,0.28)';
    ctxBump.lineWidth = 1.5;
    ctxBump.stroke();
  }

  return {
    handleMap: configureTexture(cCol, true, maxAnisotropy),
    handleBump: configureTexture(cBump, false, maxAnisotropy),
  };
}

/** Soft radial shadow plane texture */
function createShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
  g.addColorStop(0.55, 'rgba(12, 4, 24, 0.42)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp retro neon-purple "+" sparkle sprite (echoes reference image!) */
function createPlusSprite(): THREE.CanvasTexture {
  const size = 64;
  const [c, ctx] = makeCanvas(size, size);
  // Subtle halo
  const glow = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  glow.addColorStop(0, 'rgba(216, 180, 254, 0.95)');
  glow.addColorStop(0.35, 'rgba(168, 85, 247, 0.5)');
  glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  // Crisp pixel cross
  ctx.fillStyle = '#f3e8ff';
  ctx.fillRect(28, 12, 8, 40);
  ctx.fillRect(12, 28, 40, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDotSprite(): THREE.CanvasTexture {
  const size = 32;
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 14);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.4, 'rgba(192, 132, 252, 0.65)');
  g.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrumbSprite(): THREE.CanvasTexture {
  const size = 32;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#8b4d27';
  ctx.beginPath();
  ctx.roundRect(7, 8, 18, 16, 5);
  ctx.fill();
  ctx.fillStyle = '#c47b43';
  ctx.beginPath();
  ctx.arc(13, 13, 4, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCakeTextures(maxAnisotropy: number): CakeTextureSet {
  const { crustMap, crustBump, crustRoughness } = createCrustTextures(maxAnisotropy);
  const { interiorMap, interiorBump, interiorRoughness } = createInteriorTextures(maxAnisotropy);
  const { glazeMap, glazeRoughness } = createGlazeTextures(maxAnisotropy);
  const { plaqueMap, plaqueBump } = createPlaqueTextures(maxAnisotropy);
  const plateMap = createPlateTexture(maxAnisotropy);
  const { bladeMap, bladeRoughness } = createBladeTextures(maxAnisotropy);
  const { handleMap, handleBump } = createHandleTextures(maxAnisotropy);
  const shadowMap = createShadowTexture();
  const plusSprite = createPlusSprite();
  const dotSprite = createDotSprite();
  const crumbSprite = createCrumbSprite();

  const all: THREE.Texture[] = [
    crustMap,
    crustBump,
    crustRoughness,
    interiorMap,
    interiorBump,
    interiorRoughness,
    glazeMap,
    glazeRoughness,
    plaqueMap,
    plaqueBump,
    plateMap,
    bladeMap,
    bladeRoughness,
    handleMap,
    handleBump,
    shadowMap,
    plusSprite,
    dotSprite,
    crumbSprite,
  ];

  return {
    crustMap,
    crustBump,
    crustRoughness,
    interiorMap,
    interiorBump,
    interiorRoughness,
    glazeMap,
    glazeRoughness,
    plaqueMap,
    plaqueBump,
    plateMap,
    bladeMap,
    bladeRoughness,
    handleMap,
    handleBump,
    shadowMap,
    plusSprite,
    dotSprite,
    crumbSprite,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
