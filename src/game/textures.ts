import * as THREE from 'three';

export interface ProceduralTextureSet {
  roadAlbedo: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  sidewalkAlbedo: THREE.CanvasTexture;
  crosswalkAlbedo: THREE.CanvasTexture;
  parkingAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[];
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.max(1, Math.min(maxAnisotropy, 16));

  // 1. Road Albedo (4-lane avenue: 2 oncoming left, double yellow center, 2 forward right)
  const [roadCanvas, rCtx] = makeCanvas(512, 512);
  rCtx.fillStyle = '#21262e';
  rCtx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain + tire wear tracks
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 26 + Math.floor(Math.random() * 24);
    rCtx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    rCtx.fillRect(x, y, 2, 2);
  }
  // Subtle dark lane wear tracks in 4 lanes (centers at 64, 192, 320, 448)
  const laneCenters = [64, 192, 320, 448];
  for (const cx of laneCenters) {
    const grad = rCtx.createLinearGradient(cx - 46, 0, cx + 46, 0);
    grad.addColorStop(0, 'rgba(12,15,20,0)');
    grad.addColorStop(0.28, 'rgba(12,15,20,0.22)');
    grad.addColorStop(0.5, 'rgba(12,15,20,0.05)');
    grad.addColorStop(0.72, 'rgba(12,15,20,0.22)');
    grad.addColorStop(1, 'rgba(12,15,20,0)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(cx - 46, 0, 92, 512);
  }

  // Outer white edge lines
  rCtx.fillStyle = '#d6dce6';
  rCtx.fillRect(10, 0, 7, 512);
  rCtx.fillRect(495, 0, 7, 512);

  // Double amber center divider
  rCtx.fillStyle = '#eab308';
  rCtx.fillRect(249, 0, 5, 512);
  rCtx.fillRect(258, 0, 5, 512);

  // Dashed lane lines at x=128 and x=384
  rCtx.fillStyle = '#cbd5e1';
  for (let y = 16; y < 512; y += 64) {
    rCtx.fillRect(126, y, 5, 34);
    rCtx.fillRect(381, y, 5, 34);
  }

  const roadAlbedo = new THREE.CanvasTexture(roadCanvas);
  roadAlbedo.colorSpace = THREE.SRGBColorSpace;
  roadAlbedo.wrapS = THREE.ClampToEdgeWrapping;
  roadAlbedo.wrapT = THREE.RepeatWrapping;
  roadAlbedo.repeat.set(1, 14);
  roadAlbedo.anisotropy = aniso;

  // 2. Road Roughness Map (linear)
  const [roughCanvas, rgCtx] = makeCanvas(256, 256);
  rgCtx.fillStyle = '#c8c8c8';
  rgCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 165 + Math.floor(Math.random() * 75);
    rgCtx.fillStyle = `rgb(${v},${v},${v})`;
    rgCtx.fillRect(x, y, 2, 2);
  }
  const roadRoughness = new THREE.CanvasTexture(roughCanvas);
  roadRoughness.wrapS = THREE.ClampToEdgeWrapping;
  roadRoughness.wrapT = THREE.RepeatWrapping;
  roadRoughness.repeat.set(1, 14);
  roadRoughness.anisotropy = aniso;

  // 3. Sidewalk Paver Albedo
  const [swCanvas, sCtx] = makeCanvas(256, 256);
  sCtx.fillStyle = '#47505e';
  sCtx.fillRect(0, 0, 256, 256);
  sCtx.strokeStyle = '#333b47';
  sCtx.lineWidth = 3;
  for (let y = 0; y <= 256; y += 64) {
    sCtx.beginPath();
    sCtx.moveTo(0, y);
    sCtx.lineTo(256, y);
    sCtx.stroke();
  }
  for (let x = 0; x <= 256; x += 64) {
    sCtx.beginPath();
    sCtx.moveTo(x, 0);
    sCtx.lineTo(x, 256);
    sCtx.stroke();
  }
  for (let i = 0; i < 1200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 64 + Math.floor(Math.random() * 24);
    sCtx.fillStyle = `rgba(${v},${v + 6},${v + 12},0.35)`;
    sCtx.fillRect(x, y, 2, 2);
  }
  const sidewalkAlbedo = new THREE.CanvasTexture(swCanvas);
  sidewalkAlbedo.colorSpace = THREE.SRGBColorSpace;
  sidewalkAlbedo.wrapS = THREE.RepeatWrapping;
  sidewalkAlbedo.wrapT = THREE.RepeatWrapping;
  sidewalkAlbedo.repeat.set(2, 48);
  sidewalkAlbedo.anisotropy = aniso;

  // 4. Crosswalk Zebra Stripes
  const [cwCanvas, cCtx] = makeCanvas(512, 128);
  cCtx.clearRect(0, 0, 512, 128);
  cCtx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  for (let x = 22; x < 490; x += 42) {
    cCtx.fillRect(x, 10, 24, 108);
  }
  const crosswalkAlbedo = new THREE.CanvasTexture(cwCanvas);
  crosswalkAlbedo.colorSpace = THREE.SRGBColorSpace;
  crosswalkAlbedo.anisotropy = aniso;

  // 5. Parking Bay Texture
  const [pkCanvas, pCtx] = makeCanvas(256, 512);
  pCtx.fillStyle = 'rgba(16, 185, 129, 0.14)';
  pCtx.fillRect(0, 0, 256, 512);
  pCtx.strokeStyle = '#34d399';
  pCtx.lineWidth = 14;
  pCtx.strokeRect(10, 10, 236, 492);
  // Corner ticks & chevrons
  pCtx.fillStyle = 'rgba(52, 211, 153, 0.25)';
  for (let y = 40; y < 470; y += 56) {
    pCtx.fillRect(36, y, 184, 10);
  }
  pCtx.fillStyle = '#ecfdf5';
  pCtx.font = 'bold 110px "Chakra Petch", sans-serif';
  pCtx.textAlign = 'center';
  pCtx.textBaseline = 'middle';
  pCtx.fillText('P', 128, 256);

  const parkingAlbedo = new THREE.CanvasTexture(pkCanvas);
  parkingAlbedo.colorSpace = THREE.SRGBColorSpace;
  parkingAlbedo.anisotropy = aniso;

  // 6. Soft Radial Contact Shadow Texture
  const [shCanvas, shCtx] = makeCanvas(128, 128);
  const rad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  rad.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  rad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shCtx.fillStyle = rad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 7. Architectural Building Facade Textures
  const facadePalettes = [
    { wall: '#28313e', frame: '#1b222c', lit: '#fde68a', dark: '#0f172a' },
    { wall: '#373e4a', frame: '#232933', lit: '#bae6fd', dark: '#111827' },
    { wall: '#3e3533', frame: '#292220', lit: '#fed7aa', dark: '#1c1917' },
    { wall: '#2b3640', frame: '#192129', lit: '#e0f2fe', dark: '#0c131a' },
  ];
  const buildingFacades = facadePalettes.map((pal, idx) => {
    const [bCanvas, bCtx] = makeCanvas(256, 512);
    bCtx.fillStyle = pal.wall;
    bCtx.fillRect(0, 0, 256, 512);

    // Subtle horizontal concrete floor bands
    const cols = 4;
    const rows = 10;
    const padX = 14;
    const padY = 12;
    const cellW = (256 - padX * 2) / cols;
    const cellH = (512 - padY * 2) / rows;

    for (let r = 0; r < rows; r++) {
      bCtx.fillStyle = pal.frame;
      bCtx.fillRect(0, padY + r * cellH - 3, 256, 4);
      for (let c = 0; c < cols; c++) {
        const wx = padX + c * cellW + 5;
        const wy = padY + r * cellH + 5;
        const ww = cellW - 10;
        const wh = cellH - 12;
        const hash = Math.sin((r * 13 + c * 7 + idx * 19) * 12.9898) * 43758.5453;
        const frac = hash - Math.floor(hash);
        bCtx.fillStyle = frac > 0.52 ? pal.lit : pal.dark;
        bCtx.globalAlpha = frac > 0.52 ? 0.65 + (frac - 0.52) * 0.6 : 0.92;
        bCtx.fillRect(wx, wy, ww, wh);
        bCtx.globalAlpha = 1;
        bCtx.strokeStyle = pal.frame;
        bCtx.lineWidth = 2;
        bCtx.strokeRect(wx, wy, ww, wh);
      }
    }

    const tex = new THREE.CanvasTexture(bCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = aniso;
    return tex;
  });

  return {
    roadAlbedo,
    roadRoughness,
    sidewalkAlbedo,
    crosswalkAlbedo,
    parkingAlbedo,
    contactShadow,
    buildingFacades,
    dispose: () => {
      roadAlbedo.dispose();
      roadRoughness.dispose();
      sidewalkAlbedo.dispose();
      crosswalkAlbedo.dispose();
      parkingAlbedo.dispose();
      contactShadow.dispose();
      buildingFacades.forEach((t) => t.dispose());
    },
  };
}
