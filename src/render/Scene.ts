import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Decor } from './Decor';

// A believable outdoor theme park, kept deliberately lightweight (no shadow
// maps, two-call instanced decor, cheap canvas ground). Gradient sky dome +
// hemisphere fill + warm directional sun, soft distance fog, a mown-grass
// ground that conveys scale, and sparse low-poly hills/trees on the horizon so
// the coaster reads as a built ride sitting in a world — not a line in a void.
export class Scene {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly labelRenderer: CSS2DRenderer;
  readonly canvas: HTMLCanvasElement;
  private decor: Decor;

  constructor(mount: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    this.canvas.style.position = 'absolute';
    this.canvas.style.inset = '0';
    mount.appendChild(this.canvas);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(mount.clientWidth, mount.clientHeight);
    const lr = this.labelRenderer.domElement;
    lr.style.position = 'absolute';
    lr.style.top = '0';
    lr.style.left = '0';
    lr.style.pointerEvents = 'none';
    mount.appendChild(lr);

    const skyTop = new THREE.Color(0x4f9ff0);
    const skyMid = new THREE.Color(0x9fd0ff);
    const skyHorizon = new THREE.Color(0xdcefff);
    this.scene.background = skyHorizon.clone();
    // Fog tinted to the horizon so distant decor melts into the sky instead of
    // ending on a hard edge. Pushed far enough out that a ~230 m track and its
    // supports stay crisp.
    this.scene.fog = new THREE.Fog(skyHorizon.getHex(), 320, 760);

    // Sky dome: large back-side sphere, three-stop vertex gradient
    // (horizon → mid → zenith) for a softer sky than a single lerp.
    const skyGeo = new THREE.SphereGeometry(900, 32, 18);
    const pos = skyGeo.attributes.position!;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = THREE.MathUtils.clamp(pos.getY(i) / 900, -1, 1); // -1..1
      if (y < 0.18) {
        c.copy(skyHorizon).lerp(skyMid, THREE.MathUtils.clamp(y / 0.18, 0, 1));
      } else {
        c.copy(skyMid).lerp(
          skyTop,
          THREE.MathUtils.clamp((y - 0.18) / 0.82, 0, 1),
        );
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const sky = new THREE.Mesh(
      skyGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    sky.renderOrder = -1;
    this.scene.add(sky);

    // Lighting: warm key sun + cool sky/ground hemisphere fill. No shadow maps
    // (perf) — the hemisphere term gives enough form to read volume.
    const sun = new THREE.DirectionalLight(0xfff0d4, 2.4);
    sun.position.set(140, 220, 90);
    this.scene.add(sun);
    // A weak cool counter-light keeps shadowed faces from going muddy without
    // a second expensive shadow-casting light.
    const fill = new THREE.DirectionalLight(0xbcd8ff, 0.45);
    fill.position.set(-120, 90, -110);
    this.scene.add(fill);
    this.scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x4a7338, 0.95));

    // Ground: big plane with a cheap procedural grass texture that bakes in
    // mowing stripes + faint grid lines so distance and scale stay legible.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(4000, 4000),
      new THREE.MeshLambertMaterial({ map: makeGroundTexture() }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    this.scene.add(ground);

    // Distant hills + sparse instanced trees, kept clear of the play volume.
    this.decor = new Decor();
    this.scene.add(this.decor.group);

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    this.renderer.setSize(innerWidth, innerHeight);
    this.labelRenderer.setSize(innerWidth, innerHeight);
  }

  render(camera: THREE.Camera): void {
    this.renderer.render(this.scene, camera);
    this.labelRenderer.render(this.scene, camera);
  }
}

// One tile = a 16 m square of lawn. Two alternating mow-stripe bands plus a
// soft speckle and a faint darker grid line on the tile edge. Tiled across the
// ground with linear filtering + mipmaps so the stripes recede cleanly toward
// the horizon instead of shimmering.
function makeGroundTexture(): THREE.Texture {
  const s = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d')!;

  // Base + mowing stripes (4 horizontal bands, alternating shade).
  const bands = 4;
  for (let b = 0; b < bands; b++) {
    ctx.fillStyle = b % 2 === 0 ? '#519040' : '#477f37';
    ctx.fillRect(0, (b * s) / bands, s, s / bands);
  }

  // Speckle for grass texture.
  for (let i = 0; i < 4200; i++) {
    const g = 90 + Math.floor(Math.random() * 70);
    ctx.fillStyle = `rgba(${Math.floor(g * 0.5)},${g},${Math.floor(
      g * 0.38,
    )},0.5)`;
    ctx.fillRect(
      Math.random() * s,
      Math.random() * s,
      1 + Math.random() * 2,
      1 + Math.random() * 2,
    );
  }

  // Faint grid line on two edges so each 16 m tile is readable as a scale ruler
  // from above without being distracting at grazing angles.
  ctx.strokeStyle = 'rgba(30, 56, 24, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0.5, 0);
  ctx.lineTo(0.5, s);
  ctx.moveTo(0, 0.5);
  ctx.lineTo(s, 0.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(250, 250); // 4000 m / 16 m tile
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
