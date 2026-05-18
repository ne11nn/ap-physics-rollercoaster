import * as THREE from 'three';

// A real outdoor park, not a dark void: a grass ground plane, a gradient sky
// dome, warm sun + sky-tinted ambient, and horizon haze. Deliberately
// "low-quality" grass/sky (cheap canvas texture + vertex-gradient dome) per
// Brian's note — it should read as a roller coaster in the world, not a sim.
export class Scene {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;

  constructor(mount: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.canvas = this.renderer.domElement;
    this.canvas.style.position = 'absolute';
    this.canvas.style.inset = '0';
    mount.appendChild(this.canvas);

    const skyTop = new THREE.Color(0x6fb7ff);
    const skyHorizon = new THREE.Color(0xcfe8ff);
    this.scene.background = skyHorizon.clone();
    this.scene.fog = new THREE.Fog(skyHorizon.getHex(), 260, 620);

    // Sky dome: large back-side sphere, vertex-coloured top→horizon gradient.
    const skyGeo = new THREE.SphereGeometry(800, 24, 16);
    const pos = skyGeo.attributes.position!;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 800; // -1..1
      c.copy(skyHorizon).lerp(skyTop, Math.max(0, y));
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
      }),
    );
    this.scene.add(sky);

    // Lighting.
    const sun = new THREE.DirectionalLight(0xfff1d8, 2.3);
    sun.position.set(120, 200, 80);
    this.scene.add(sun);
    this.scene.add(new THREE.HemisphereLight(0xbfe0ff, 0x4d7a3a, 1.0));

    // Ground: big plane with a cheap procedural grass texture.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2000, 2000),
      new THREE.MeshLambertMaterial({ map: makeGrassTexture() }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    this.scene.add(ground);

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    this.renderer.setSize(innerWidth, innerHeight);
  }

  render(camera: THREE.Camera): void {
    this.renderer.render(this.scene, camera);
  }
}

// Low-res canvas grass: a green base with random darker/lighter speckle, tiled
// hard across the ground. Intentionally simple.
function makeGrassTexture(): THREE.Texture {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#4f8a3d';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) {
    const g = 90 + Math.floor(Math.random() * 70);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.55)},${g},${Math.floor(g * 0.4)})`;
    ctx.fillRect(
      Math.random() * s,
      Math.random() * s,
      1 + Math.random() * 2,
      1 + Math.random() * 2,
    );
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(120, 120);
  tex.magFilter = THREE.NearestFilter;
  return tex;
}
