import * as THREE from "three";
import { CATALOGUE } from "./catalogue.js";
import { createStarLayout, seededRandom } from "./distribution.js";
import { SETTINGS } from "./settings.js";

const pink = new THREE.Color(SETTINGS.colors.pink);
const navy = new THREE.Color(SETTINGS.colors.midnightNavy);
const lavender = new THREE.Color("#c8b9ee");
const pale = new THREE.Color("#ffe9f8");

function terrainHeight(x, z) {
  return 0.18 * Math.sin(x * 0.075) + 0.14 * Math.cos(z * 0.06) + 0.08 * Math.sin((x + z) * 0.16);
}

function makeGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 63);
  gradient.addColorStop(0, "rgba(255,248,255,1)");
  gradient.addColorStop(0.12, "rgba(255,221,246,.95)");
  gradient.addColorStop(0.28, "rgba(240,138,203,.42)");
  gradient.addColorStop(0.62, "rgba(173,123,205,.11)");
  gradient.addColorStop(1, "rgba(16,21,47,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function disposeGroup(group) {
  const geometries = new Set();
  const materials = new Set();
  group.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => {
    material.map?.dispose();
    material.dispose();
  });
  group.removeFromParent();
}

export class GlowExperience {
  constructor(canvas, onPhaseChange = () => {}) {
    this.canvas = canvas;
    this.onPhaseChange = onPhaseChange;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SETTINGS.colors.cosmicBlack);
    this.scene.fog = new THREE.FogExp2(SETTINGS.colors.cosmicBlack, 0.0018);
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.08, 500);
    this.camera.position.set(0, 1.64, 0);
    this.camera.rotation.order = "YXZ";
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    const mobile = matchMedia("(max-width: 700px)").matches;
    this.pixelRatioCap = Math.min(window.devicePixelRatio || 1, mobile ? 2 : 1.7);
    this.pixelRatio = this.pixelRatioCap;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.enabled = false;

    this.ambient = new THREE.HemisphereLight(0xaab1d8, 0x131526, 1.0);
    this.scene.add(this.ambient);
    this.fill = new THREE.DirectionalLight(0xe7cfe4, 1.25);
    this.fill.position.set(-5, 9, 4);
    this.scene.add(this.fill);
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.phase = "opening";
    this.phaseTime = 0;
    this.totalTime = 0;
    this.yaw = 0;
    this.pitch = -0.025;
    this.targetYaw = 0;
    this.targetPitch = -0.025;
    this.fov = 65;
    this.flightStart = 0;
    this.flightDuration = 23.2;
    this.cinematicObjects = [];
    this.personalStars = [];
    this.starEffectElapsed = 0;
    this.performanceSample = { startedAt: performance.now(), frames: 0, lowWindows: 0, highWindows: 0 };
    this.measuredFps = 0;
    this.keyState = new Set();
    this.paused = false;
    this.motionEnabled = false;
    this.motionBaseline = null;
    this.universeElapsed = 0;
    this.glowTexture = makeGlowTexture();
    this.world.add(new THREE.AmbientLight(0x9ba3c7, 0.68));
    const openingLight = new THREE.PointLight(0xffd4f0, 1.4, 90);
    openingLight.position.set(0, 6, -18);
    this.world.add(openingLight);

    this.createField();
    this.onResize = () => this.resize();
    this.onKeyDown = (event) => this.handleKeyDown(event);
    this.onKeyUp = (event) => this.keyState.delete(event.key.toLowerCase());
    window.addEventListener("resize", this.onResize, { passive: true });
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    this.clock = new THREE.Clock();
    this.animate = this.animate.bind(this);
    this.frame = requestAnimationFrame(this.animate);
  }

  setPhase(phase) {
    if (this.phase === phase) return;
    this.phase = phase;
    this.phaseTime = 0;
    this.onPhaseChange(phase);
  }

  createField() {
    this.fieldGroup = new THREE.Group();
    this.world.add(this.fieldGroup);

    const ground = new THREE.PlaneGeometry(220, 220, 100, 100);
    const positions = ground.attributes.position;
    const colors = [];
    const low = new THREE.Color("#101a20");
    const mid = new THREE.Color("#1c3030");
    const high = new THREE.Color("#293c37");
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i);
      const localY = positions.getY(i);
      const z = -localY;
      const elevation = terrainHeight(x, z);
      positions.setZ(i, elevation);
      const color = low.clone().lerp(mid, THREE.MathUtils.clamp((elevation + 0.3) * 1.4, 0, 1)).lerp(high, Math.max(0, elevation) * 0.5);
      colors.push(color.r, color.g, color.b);
    }
    ground.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    ground.rotateX(-Math.PI / 2);
    ground.computeVertexNormals();
    const groundMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, depthWrite: false, toneMapped: false });
    const groundMesh = new THREE.Mesh(ground, groundMaterial);
    groundMesh.position.y = -0.05;
    this.fieldGroup.add(groundMesh);

    const blade = new THREE.BufferGeometry();
    blade.setAttribute("position", new THREE.Float32BufferAttribute([
      -0.024, 0, 0, 0.024, 0, 0, 0, 0.31, 0,
      0, 0, -0.024, 0, 0, 0.024, 0, 0.39, 0,
    ], 3));
    blade.setIndex([0, 1, 2, 3, 4, 5]);
    blade.computeVertexNormals();
    const grassMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 1, transparent: true, opacity: 1, depthWrite: false });
    const grassCount = matchMedia("(max-width: 700px)").matches ? 8500 : 18500;
    const grass = new THREE.InstancedMesh(blade, grassMaterial, grassCount);
    const random = seededRandom(SETTINGS.distributionSeed ^ 0x55aa22);
    const transform = new THREE.Object3D();
    for (let i = 0; i < grassCount; i += 1) {
      let x;
      let z;
      do {
        x = (random() - 0.5) * 112;
        z = (random() - 0.5) * 112;
      } while (x * x + z * z < 25);
      const scale = 0.65 + random() * 0.7;
      transform.position.set(x, terrainHeight(x, z) - 0.02, z);
      transform.rotation.set((random() - 0.5) * 0.1, random() * Math.PI, (random() - 0.5) * 0.11);
      transform.scale.setScalar(scale);
      transform.updateMatrix();
      grass.setMatrixAt(i, transform.matrix);
      const shade = 0.48 + random() * 0.48;
      grass.setColorAt(i, new THREE.Color().setRGB(0.24 * shade, 0.55 * shade, 0.43 * shade));
    }
    grass.instanceMatrix.needsUpdate = true;
    this.grass = grass;
    this.fieldGroup.add(grass);

    const fieldStars = this.addBackdropStars(this.fieldGroup, 1800, 175, 15777, 0.86);
    const horizonMaterial = new THREE.MeshBasicMaterial({ color: 0x10152f, side: THREE.BackSide, transparent: true, opacity: 0.18, depthWrite: false });
    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(145, 24, 12),
      horizonMaterial,
    );
    this.fieldGroup.add(horizon);
    this.fieldFadeMaterials = [
      { material: groundMaterial, opacity: 1 },
      { material: grassMaterial, opacity: 1 },
      { material: fieldStars.material, opacity: fieldStars.material.opacity },
      { material: horizonMaterial, opacity: horizonMaterial.opacity },
    ];
    this.createUfo();
  }

  addBackdropStars(group, count, radius, seed, opacity = 0.9) {
    const random = seededRandom(seed);
    const points = [];
    const sizes = [];
    const colors = [];
    const colorOptions = [new THREE.Color("#fff0fa"), pink, lavender];
    for (let i = 0; i < count; i += 1) {
      const y = random() * 2 - 1;
      const theta = random() * Math.PI * 2;
      const ring = Math.sqrt(1 - y * y);
      const r = radius * (0.85 + random() * 0.23);
      points.push(Math.cos(theta) * ring * r, y * r, Math.sin(theta) * ring * r);
      sizes.push(0.5 + random() * 1.3);
      const color = colorOptions[Math.floor(random() * colorOptions.length)].clone().multiplyScalar(0.45 + random() * 0.62);
      colors.push(color.r, color.g, color.b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute("size", new THREE.Float32BufferAttribute(sizes, 1));
    const material = new THREE.PointsMaterial({ size: 0.42, sizeAttenuation: true, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    const stars = new THREE.Points(geometry, material);
    group.add(stars);
    return stars;
  }

  createUfo() {
    this.ufoRoot = new THREE.Group();
    this.ufoRoot.position.set(0, 3.6, -19);
    this.fieldGroup.add(this.ufoRoot);
    const bodyGeometry = new THREE.LatheGeometry([
      new THREE.Vector2(0, -0.17), new THREE.Vector2(0.85, -0.17), new THREE.Vector2(1.72, -0.02),
      new THREE.Vector2(2.85, 0.18), new THREE.Vector2(2.72, 0.39), new THREE.Vector2(1.6, 0.55),
      new THREE.Vector2(0.85, 0.55), new THREE.Vector2(0, 0.42),
    ], 56);
    const hull = new THREE.Mesh(bodyGeometry, new THREE.MeshPhysicalMaterial({ color: 0xe9edf4, metalness: 0.38, roughness: 0.29, clearcoat: 0.65, clearcoatRoughness: 0.2 }));
    this.ufoRoot.add(hull);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.35, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshPhysicalMaterial({ color: 0xd8dce8, metalness: 0.32, roughness: 0.22, transmission: 0.1, clearcoat: 0.8, emissive: 0x221120, emissiveIntensity: 0.4 }),
    );
    dome.scale.set(1.05, 0.73, 1.13);
    dome.position.y = 0.46;
    this.ufoRoot.add(dome);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.065, 10, 80), new THREE.MeshBasicMaterial({ color: 0xf6a2d7, transparent: true, opacity: 0.76 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.2;
    this.ufoRoot.add(ring);
    this.ufoRing = ring;
    const underside = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.045, 8, 64), new THREE.MeshBasicMaterial({ color: 0xffe7f7, transparent: true, opacity: 0.35 }));
    underside.rotation.x = Math.PI / 2;
    underside.position.y = -0.1;
    this.ufoRoot.add(underside);
    this.ufoLight = new THREE.PointLight(0xf08acb, 0.8, 12);
    this.ufoLight.position.set(0, -0.5, 0);
    this.ufoRoot.add(this.ufoLight);

    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffc8eb });
    for (let i = 0; i < 10; i += 1) {
      const theta = (i / 10) * Math.PI * 2;
      const window = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), windowMat);
      window.position.set(Math.cos(theta) * 2.35, 0.4, Math.sin(theta) * 2.35);
      window.scale.set(1, 0.64, 0.55);
      this.ufoRoot.add(window);
    }

    const decalCanvas = document.createElement("canvas");
    // Keep the hull lettering crisp when the small decal is viewed on a
    // high-density phone display or from inside the cabin.
    decalCanvas.width = 1024;
    decalCanvas.height = 512;
    const decalContext = decalCanvas.getContext("2d");
    decalContext.clearRect(0, 0, decalCanvas.width, decalCanvas.height);
    decalContext.textAlign = "center";
    decalContext.fillStyle = "#fff5fc";
    decalContext.font = "600 176px Manrope, sans-serif";
    decalContext.fillText("V + S", 512, 224);
    decalContext.fillStyle = "#f08acb";
    decalContext.font = "500 104px Manrope, sans-serif";
    decalContext.fillText("2.2.4", 512, 348);
    const decalTexture = new THREE.CanvasTexture(decalCanvas);
    decalTexture.colorSpace = THREE.SRGBColorSpace;
    decalTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.decalTexture = decalTexture;
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.46), new THREE.MeshBasicMaterial({ map: decalTexture, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    decal.position.set(0, 0.26, 2.79);
    this.ufoRoot.add(decal);
    this.createFlightScreen();

    this.rampPivot = new THREE.Group();
    this.rampPivot.position.set(0, -0.38, 1.35);
    this.ufoRoot.add(this.rampPivot);
    const ramp = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 4.8), new THREE.MeshStandardMaterial({ color: 0xcbd1df, metalness: 0.42, roughness: 0.45, side: THREE.DoubleSide, emissive: 0x381c34, emissiveIntensity: 0.2 }));
    ramp.position.y = -2.4;
    this.rampPivot.add(ramp);
    this.ramp = ramp;
    this.ramp.scale.setScalar(0.001);
    this.rampPivot.rotation.x = 0;

    this.saishaSilhouette = this.createSaishaSilhouette();
    this.saishaSilhouette.position.set(0.1, 0, -12.5);
    this.saishaSilhouette.visible = false;
    this.fieldGroup.add(this.saishaSilhouette);
  }

  createFlightScreen() {
    const screen = new THREE.Group();
    screen.position.set(0, 0.80, -1.32);
    screen.rotation.x = -0.05;
    screen.visible = false;
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.22, 0.035),
      new THREE.MeshStandardMaterial({ color: 0x10182b, metalness: 0.28, roughness: 0.38, emissive: 0x071126, emissiveIntensity: 0.42 }),
    );
    screen.add(bezel);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x09142d, emissive: 0x10214a, emissiveIntensity: 0.26, roughness: 0.5, metalness: 0.08 }),
    );
    glass.position.z = 0.021;
    screen.add(glass);

    this.flightScreenCanvas = document.createElement("canvas");
    this.flightScreenCanvas.width = 1024;
    this.flightScreenCanvas.height = 320;
    this.flightScreenContext = this.flightScreenCanvas.getContext("2d");
    this.flightScreenTexture = new THREE.CanvasTexture(this.flightScreenCanvas);
    this.flightScreenTexture.colorSpace = THREE.SRGBColorSpace;
    const textMaterial = new THREE.MeshBasicMaterial({ map: this.flightScreenTexture, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const text = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.15), textMaterial);
    text.position.z = 0.023;
    screen.add(text);
    this.flightScreenTextMaterial = textMaterial;
    this.flightScreenMessage = "";
    this.ufoRoot.add(screen);
    this.flightScreen = screen;
  }

  updateFlightScreen(progress) {
    let message;
    let opacity;
    if (progress < 0.3) {
      message = progress < 0.04 ? "" : "FLYING TO SAISHAS GLOW";
      opacity = THREE.MathUtils.smoothstep(progress, 0.04, 0.08) * (1 - THREE.MathUtils.smoothstep(progress, 0.26, 0.3));
    } else if (progress < 0.68) {
      message = "OVER 100 THINGS I LOVE ABOUT YOU";
      opacity = THREE.MathUtils.smoothstep(progress, 0.3, 0.34) * (1 - THREE.MathUtils.smoothstep(progress, 0.64, 0.68));
    } else {
      message = "ENJOY";
      opacity = THREE.MathUtils.smoothstep(progress, 0.68, 1);
    }

    if (message !== this.flightScreenMessage) {
      const context = this.flightScreenContext;
      context.clearRect(0, 0, this.flightScreenCanvas.width, this.flightScreenCanvas.height);
      if (message) {
        let fontSize = 60;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillStyle = "#dce6ff";
        context.font = `600 ${fontSize}px Manrope, sans-serif`;
        while (context.measureText(message).width > 920 && fontSize > 36) {
          fontSize -= 2;
          context.font = `600 ${fontSize}px Manrope, sans-serif`;
        }
        context.fillText(message, 512, 160);
      }
      this.flightScreenTexture.needsUpdate = true;
      this.flightScreenMessage = message;
    }
    this.flightScreenTextMaterial.opacity = opacity;
  }

  createSaishaSilhouette() {
    const figure = new THREE.Group();
    const cloth = new THREE.MeshStandardMaterial({ color: 0x111323, roughness: 0.95, emissive: 0x100a16, emissiveIntensity: 0.35 });
    const rim = new THREE.MeshBasicMaterial({ color: 0x502340 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.56, 4, 8), cloth);
    torso.position.y = 0.98;
    figure.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), cloth);
    head.position.y = 1.59;
    figure.add(head);
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), cloth);
    pelvis.scale.set(1, 0.6, 0.7);
    pelvis.position.y = 0.58;
    figure.add(pelvis);
    const limbGeo = new THREE.CylinderGeometry(0.075, 0.1, 0.54, 7);
    this.figureLimbs = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(limbGeo, cloth);
      arm.position.set(side * 0.29, 1.04, 0.02);
      arm.rotation.z = side * -0.17;
      figure.add(arm);
      this.figureLimbs.push(arm);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.57, 7), cloth);
      leg.position.set(side * 0.12, 0.3, 0);
      figure.add(leg);
      this.figureLimbs.push(leg);
      const light = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 5, 16), rim);
      light.position.set(side * 0.12, 0.13, 0.02);
      light.rotation.x = Math.PI / 2;
      figure.add(light);
    }
    const shoulderGlow = new THREE.PointLight(0xf08acb, 0.18, 3);
    shoulderGlow.position.y = 1.08;
    figure.add(shoulderGlow);
    return figure;
  }

  beginBoarding() {
    if (this.phase !== "opening") return;
    this.setPhase("boarding");
    this.flightStart = 0;
    this.saishaSilhouette.visible = true;
  }

  createCinematic() {
    this.cinematicGroup = new THREE.Group();
    this.world.add(this.cinematicGroup);
    this.ufoRoot.removeFromParent();
    this.cinematicGroup.add(this.ufoRoot);
    this.flightScreen.visible = true;
    this.addBackdropStars(this.cinematicGroup, 2600, 190, 99443, 0.92);
    const planets = [
      { x: -23, y: 145, z: -76, radius: 8.2, color: "#f08acb", seed: 1 },
      { x: 18, y: 140, z: -132, radius: 9.4, color: "#a9e6c4", seed: 2 },
      { x: -18, y: 134, z: -188, radius: 4.3, color: "#f1d278", seed: 3 },
      { x: 42, y: 146, z: -246, radius: 12.2, color: "#b5a7df", seed: 4, rings: true },
    ];
    this.planetObjects = planets.map((planet) => this.createPlanet(planet));
    this.planetObjects.forEach((planet) => this.cinematicGroup.add(planet));
    this.cinematicHeart = this.createHeart(new THREE.Vector3(0, 145, -304), 3.0);
    this.cinematicGroup.add(this.cinematicHeart.group);
    this.heartAura = this.cinematicHeart.aura;
    this.cinematicUfoStartZ = -19;
    this.flightStart = this.totalTime;
    this.setPhase("cinematic");
  }

  createPlanet({ x, y, z, radius, color, rings = false, seed }) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const base = new THREE.Color(color);
    const geometry = new THREE.SphereGeometry(radius, 40, 28);
    const position = geometry.attributes.position;
    const random = seededRandom(seed * 831);
    const colors = [];
    for (let i = 0; i < position.count; i += 1) {
      const latitude = position.getY(i) / radius;
      const wave = Math.sin(position.getX(i) * 0.22 + position.getZ(i) * 0.12 + seed) * 0.06;
      const shade = 0.82 + random() * 0.16 + wave + latitude * 0.05;
      const c = base.clone().multiplyScalar(shade);
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.77, metalness: 0.02, emissive: base, emissiveIntensity: 0.09 });
    const sphere = new THREE.Mesh(geometry, material);
    group.add(sphere);
    const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.075, 28, 20), new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: 0.075, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    group.add(atmosphere);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTexture, color: base, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(radius * 3.5);
    group.add(glow);
    if (rings) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.52, radius * 0.075, 18, 96), new THREE.MeshStandardMaterial({ color: "#c9bdea", emissive: "#63568b", emissiveIntensity: 0.28, roughness: 0.48, metalness: 0.12, side: THREE.DoubleSide }));
      ring.scale.set(1, 0.69, 1);
      ring.rotation.set(1.13, -0.18, 0.12);
      group.add(ring);
      const ringHighlight = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.68, radius * 0.012, 5, 96), new THREE.MeshBasicMaterial({ color: "#eee8ff", transparent: true, opacity: 0.56 }));
      ringHighlight.scale.set(1, 0.69, 1);
      ringHighlight.rotation.copy(ring.rotation);
      group.add(ringHighlight);
    }
    group.userData.basePosition = group.position.clone();
    return group;
  }

  createHeart(position, size) {
    const group = new THREE.Group();
    group.position.copy(position);
    const shape = new THREE.Shape();
    shape.moveTo(0, -1.05);
    shape.bezierCurveTo(-0.25, -0.7, -1.48, 0.02, -1.48, 0.84);
    shape.bezierCurveTo(-1.48, 1.55, -0.49, 1.76, 0, 1.04);
    shape.bezierCurveTo(0.49, 1.76, 1.48, 1.55, 1.48, 0.84);
    shape.bezierCurveTo(1.48, 0.02, 0.25, -0.7, 0, -1.05);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.48, bevelEnabled: true, bevelSegments: 5, steps: 1, bevelSize: 0.11, bevelThickness: 0.12, curveSegments: 18 });
    geometry.center();
    const outer = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xf08acb, emissive: 0xf08acb, emissiveIntensity: 1.7, roughness: 0.24, metalness: 0.16, transparent: true, opacity: 0.9 }));
    outer.scale.setScalar(size * 0.92);
    group.add(outer);
    const inner = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xfff1fb, transparent: true, opacity: 0.92, side: THREE.DoubleSide }));
    inner.scale.set(size * 0.55, size * 0.55, size * 0.43);
    inner.position.z = 0.11;
    group.add(inner);
    const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTexture, color: 0xf08acb, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    aura.scale.set(size * 4.6, size * 4.6, 1);
    group.add(aura);
    const secondary = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTexture, color: 0xffe2f5, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false }));
    secondary.scale.set(size * 2.2, size * 2.2, 1);
    group.add(secondary);
    const heartLight = new THREE.PointLight(0xf08acb, 4.5, size * 9);
    heartLight.position.z = 3;
    group.add(heartLight);
    const particleCount = matchMedia("(max-width: 700px)").matches ? 30 : 54;
    const particlePositions = [];
    const particleColors = [];
    const random = seededRandom(Math.round(size * 1000) ^ 0x5a15);
    for (let i = 0; i < particleCount; i += 1) {
      const angle = (i / particleCount) * Math.PI * 2 + (random() - 0.5) * 0.12;
      const radius = size * (0.68 + random() * 0.3);
      particlePositions.push(Math.cos(angle) * radius * 0.82, Math.sin(angle) * radius * 0.65, (random() - 0.5) * size * 0.34);
      const color = (i % 3 === 0 ? new THREE.Color("#fff0fa") : pink).multiplyScalar(0.72 + random() * 0.28);
      particleColors.push(color.r, color.g, color.b);
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.Float32BufferAttribute(particlePositions, 3));
    particleGeometry.setAttribute("color", new THREE.Float32BufferAttribute(particleColors, 3));
    const particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({ size: 0.14, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.82, depthWrite: false, blending: THREE.AdditiveBlending }));
    group.add(particles);
    group.userData.core = outer;
    group.userData.secondaryAura = secondary;
    return { group, aura, geometry, particles };
  }

  enterUniverse() {
    if (this.cinematicGroup) disposeGroup(this.cinematicGroup);
    if (this.fieldGroup) disposeGroup(this.fieldGroup);
    this.decalTexture?.dispose();
    this.glowTexture.dispose();
    this.glowTexture = makeGlowTexture();
    this.world.clear();
    this.camera.position.set(0, 0, 0);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.scene.fog = new THREE.FogExp2(SETTINGS.colors.cosmicBlack, 0.003);
    this.scene.background = new THREE.Color(SETTINGS.colors.cosmicBlack);
    this.phase = "universe";
    this.phaseTime = 0;
    this.universeElapsed = 0;
    this.onPhaseChange("universe");
    this.createUniverse();
  }

  createUniverse() {
    this.universeGroup = new THREE.Group();
    this.world.add(this.universeGroup);
    const mobile = matchMedia("(max-width: 700px)").matches;
    const backdropCount = mobile ? 1500 : 3000;
    this.addBackdropStars(this.universeGroup, backdropCount, 180, SETTINGS.distributionSeed, 0.91);

    const starColors = [new THREE.Color("#f08acb"), new THREE.Color("#ffeaf7"), new THREE.Color("#c9b9ed")];
    this.personalStars = [];
    const layouts = createStarLayout(CATALOGUE, SETTINGS.distributionSeed);
    const itemById = new Map(CATALOGUE.map((item) => [item.id, item]));
    const instanceGeometry = new THREE.PlaneGeometry(1, 1);
    const instanceMaterial = new THREE.MeshBasicMaterial({ map: this.glowTexture, color: 0xffffff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.personalStarInstances = new THREE.InstancedMesh(instanceGeometry, instanceMaterial, layouts.length);
    this.personalStarInstances.frustumCulled = false;
    this.universeGroup.add(this.personalStarInstances);
    const matrix = new THREE.Matrix4();
    const scaleVector = new THREE.Vector3();
    const instanceColor = new THREE.Color();
    for (let index = 0; index < layouts.length; index += 1) {
      const layout = layouts[index];
      const item = itemById.get(layout.id);
      const point = new THREE.Vector3(...layout.position);
      const distance = layout.distance;
      const hue = starColors[layout.tone];
      const scale = layout.scale;
      const star = new THREE.Group();
      star.position.copy(point);
      const baseSize = (1.05 + scale * 0.72) * (distance < 32 ? 1.16 : 0.95);
      star.userData = { id: item.id, phase: layout.phase, scale, item, hitRadius: layout.hitRadius, baseSize, brightness: layout.brightness, instanceIndex: index };
      this.universeGroup.add(star);
      this.personalStars.push(star);
      scaleVector.setScalar(baseSize);
      matrix.compose(point, this.camera.quaternion, scaleVector);
      this.personalStarInstances.setMatrixAt(index, matrix);
      instanceColor.copy(hue).multiplyScalar(layout.brightness);
      this.personalStarInstances.setColorAt(index, instanceColor);
    }
    this.personalStarInstances.instanceMatrix.needsUpdate = true;
    if (this.personalStarInstances.instanceColor) this.personalStarInstances.instanceColor.needsUpdate = true;

    this.universeHeart = this.createHeart(new THREE.Vector3(0, 0.25, -19.5), 3.8);
    this.universeGroup.add(this.universeHeart.group);
    const motes = this.addBackdropStars(this.universeGroup, 480, 112, SETTINGS.distributionSeed ^ 0x20aa, 0.18);
    motes.material.size = 0.24;
  }

  look(deltaX, deltaY, sensitivity = 0.003) {
    if (this.phase === "universe" && this.paused) return;
    this.targetYaw -= deltaX * sensitivity;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - deltaY * sensitivity, -1.42, 1.42);
  }

  zoom(delta) {
    if (this.phase !== "universe") return;
    this.fov = THREE.MathUtils.clamp(this.fov + delta, 42, 82);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }

  pick(clientX, clientY) {
    if (this.phase !== "universe") return null;
    const rect = this.canvas.getBoundingClientRect();
    const mouse = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, this.camera);
    let closest = null;
    let closestAlongRay = Infinity;
    const testSphere = (position, hitRadius, data) => {
      const offset = position.clone().sub(raycaster.ray.origin);
      const alongRay = offset.dot(raycaster.ray.direction);
      if (alongRay <= 0 || alongRay >= closestAlongRay) return;
      const distanceSquared = offset.lengthSq() - alongRay * alongRay;
      if (distanceSquared <= hitRadius * hitRadius) {
        closest = data;
        closestAlongRay = alongRay;
      }
    };
    for (const star of this.personalStars) testSphere(star.position, star.userData.hitRadius, { type: "personal", item: star.userData.item });
    testSphere(this.universeHeart.group.position, 3.25, { type: "heart" });
    return closest;
  }

  setMotionEnabled(enabled) {
    this.motionEnabled = enabled;
    this.motionBaseline = null;
    if (!enabled) this.targetYaw = this.yaw;
  }

  pulseStar(id) {
    const star = this.personalStars.find((item) => item.userData.id === id);
    if (star) star.userData.selectedUntil = this.universeElapsed + 0.8;
  }

  handleDeviceOrientation(event) {
    if (!this.motionEnabled || event.alpha == null || event.beta == null) return;

    // Convert the complete device attitude into a camera-facing quaternion.
    // Applying the screen angle keeps the mapping consistent in portrait and
    // landscape; the camera correction aligns the phone's screen with its view.
    const screenAngle = screen.orientation?.angle ?? window.orientation ?? 0;
    const deviceEuler = new THREE.Euler(
      THREE.MathUtils.degToRad(event.beta),
      THREE.MathUtils.degToRad(event.alpha),
      -THREE.MathUtils.degToRad(event.gamma ?? 0),
      "YXZ",
    );
    const deviceQuaternion = new THREE.Quaternion().setFromEuler(deviceEuler);
    const cameraCorrection = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -Math.PI / 2,
    );
    const screenCorrection = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      -THREE.MathUtils.degToRad(screenAngle),
    );
    deviceQuaternion.multiply(cameraCorrection).multiply(screenCorrection);

    if (!this.motionBaseline) {
      this.motionBaseline = {
        orientation: deviceQuaternion.clone().invert(),
        yaw: this.targetYaw,
        pitch: this.targetPitch,
      };
      return;
    }

    // Apply the phone's change in world orientation to the view direction
    // captured when Motion was enabled. This makes turning the phone feel
    // like turning your head, rather than independently remapping alpha/beta.
    const delta = deviceQuaternion.clone().multiply(this.motionBaseline.orientation);
    const base = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(this.motionBaseline.pitch, this.motionBaseline.yaw, 0, "YXZ"),
    );
    const viewEuler = new THREE.Euler().setFromQuaternion(delta.multiply(base), "YXZ");
    const yawDifference = Math.atan2(
      Math.sin(viewEuler.y - this.yaw),
      Math.cos(viewEuler.y - this.yaw),
    );
    this.targetYaw = this.yaw + yawDifference;
    this.targetPitch = THREE.MathUtils.clamp(viewEuler.x, -1.42, 1.42);
  }

  handleKeyDown(event) {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    if (key === "escape") {
      window.dispatchEvent(new CustomEvent("glow:escape"));
      return;
    }
    if (key === " ") {
      if (this.phase === "universe") this.paused = !this.paused;
      return;
    }
    this.keyState.add(key);
  }

  updateCamera(dt) {
    const speed = 1.75 * dt;
    if (!this.motionEnabled && !this.paused) {
      if (this.keyState.has("arrowleft") || this.keyState.has("a")) this.targetYaw += speed;
      if (this.keyState.has("arrowright") || this.keyState.has("d")) this.targetYaw -= speed;
      if (this.keyState.has("arrowup") || this.keyState.has("w")) this.targetPitch += speed;
      if (this.keyState.has("arrowdown") || this.keyState.has("s")) this.targetPitch -= speed;
      if (this.phase === "universe" && this.keyState.has("+") || this.phase === "universe" && this.keyState.has("=")) this.zoom(-0.45);
      if (this.phase === "universe" && this.keyState.has("-") || this.phase === "universe" && this.keyState.has("_")) this.zoom(0.45);
    }
    this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 7.5);
    this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 7.5);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }

  updatePerformance(now) {
    const sample = this.performanceSample;
    sample.frames += 1;
    const elapsed = now - sample.startedAt;
    if (elapsed < 1000) return;
    this.measuredFps = sample.frames / (elapsed / 1000);
    if (elapsed > 2600) {
      sample.frames = 0;
      sample.startedAt = now;
      sample.lowWindows = 0;
      sample.highWindows = 0;
      return;
    }
    if (this.measuredFps < 45) {
      sample.lowWindows += 1;
      sample.highWindows = 0;
      if (sample.lowWindows >= 2 && this.pixelRatio > 0.8) {
        this.pixelRatio = Math.max(0.8, this.pixelRatio - 0.15);
        this.renderer.setPixelRatio(this.pixelRatio);
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
        sample.lowWindows = 0;
      }
    } else if (this.measuredFps > 57) {
      sample.highWindows += 1;
      sample.lowWindows = 0;
      if (sample.highWindows >= 5 && this.pixelRatio < this.pixelRatioCap) {
        this.pixelRatio = Math.min(this.pixelRatioCap, this.pixelRatio + 0.1);
        this.renderer.setPixelRatio(this.pixelRatio);
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
        sample.highWindows = 0;
      }
    } else {
      sample.lowWindows = 0;
      sample.highWindows = 0;
    }
    this.canvas.dataset.renderFps = this.measuredFps.toFixed(1);
    this.canvas.dataset.renderScale = this.pixelRatio.toFixed(2);
    sample.frames = 0;
    sample.startedAt = now;
  }

  animate() {
    this.frame = requestAnimationFrame(this.animate);
    this.updatePerformance(performance.now());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.totalTime += dt;
    this.phaseTime += dt;
    this.updateCamera(dt);
    if (this.phase === "opening") {
      this.ufoRoot.position.y = 3.6 + Math.sin(this.totalTime * 0.7) * 0.11;
      this.ufoRoot.rotation.y = Math.sin(this.totalTime * 0.18) * 0.045;
      this.grass.rotation.z = Math.sin(this.totalTime * 0.32) * 0.005;
      this.ufoRoot.rotation.z = Math.sin(this.totalTime * 0.75) * 0.008;
    } else if (this.phase === "boarding") {
      const t = this.phaseTime;
      const rampOpen = THREE.MathUtils.smoothstep(t, 0.12, 0.72) * (1 - THREE.MathUtils.smoothstep(t, 3.55, 4.05));
      this.rampPivot.rotation.x = THREE.MathUtils.lerp(0, -0.84, rampOpen);
      this.ramp.scale.setScalar(Math.max(0.001, rampOpen));
      this.ufoLight.intensity = t > 2.25 ? 1.2 + Math.sin(t * 5) * 0.08 : 0.22;
      this.ufoRing.material.opacity = THREE.MathUtils.lerp(0.5, 0.95, THREE.MathUtils.smoothstep(t, 2.1, 3.0));
      const walk = THREE.MathUtils.smoothstep(t, 0.35, 2.1);
      this.saishaSilhouette.position.z = THREE.MathUtils.lerp(-12.5, -17.2, walk);
      this.saishaSilhouette.position.y = walk * 3.05 + Math.sin(t * 8) * 0.025;
      this.saishaSilhouette.visible = t < 2.45;
      this.figureLimbs?.forEach((limb, index) => { limb.rotation.x = Math.sin(t * 8 + index * Math.PI) * 0.22 * (1 - walk); });
      const groundEye = new THREE.Vector3(0, 1.64, 0);
      const rampFoot = new THREE.Vector3(0, 0.86, this.ufoRoot.position.z + 1.35 + 4.8 * Math.sin(0.84));
      const cabin = new THREE.Vector3(0, 4.48, this.ufoRoot.position.z - 0.6);
      const approach = THREE.MathUtils.smoothstep(t, 0.22, 2.35);
      const climb = THREE.MathUtils.smoothstep(t, 2.35, 3.8);
      if (t <= 2.35) this.camera.position.lerpVectors(groundEye, rampFoot, approach);
      else this.camera.position.lerpVectors(rampFoot, cabin, climb);
      this.targetYaw *= 0.96;
      if (t > 4.4) this.createCinematic();
    } else if (this.phase === "cinematic") {
      const elapsed = this.totalTime - this.flightStart;
      const progress = THREE.MathUtils.clamp(elapsed / this.flightDuration, 0, 1);
      const rise = THREE.MathUtils.smoothstep(elapsed, 0, 3.35);
      const routeProgress = THREE.MathUtils.clamp((elapsed - 3.35) / 19.85, 0, 1);
      const z = THREE.MathUtils.lerp(this.cinematicUfoStartZ, -286, THREE.MathUtils.smoothstep(routeProgress, 0, 1));
      const altitude = THREE.MathUtils.lerp(3.6, 140, rise);
      this.ufoRoot.position.set(Math.sin(elapsed * 0.11) * 0.22, altitude + Math.sin(elapsed * 0.48) * (rise > 0.98 ? 0.09 : 0.025), z);
      this.ufoRoot.rotation.set(Math.sin(elapsed * 0.35) * 0.008, Math.sin(elapsed * 0.15) * 0.025, Math.cos(elapsed * 0.24) * 0.009);
      const cockpitOffset = new THREE.Vector3(0, 1.0, -0.42).applyQuaternion(this.ufoRoot.quaternion);
      this.camera.position.copy(this.ufoRoot.position).add(cockpitOffset);
      this.targetYaw = 0;
      this.targetPitch = 1.25 * (1 - THREE.MathUtils.smoothstep(elapsed, 0.8, 4.4));
      this.updateFlightScreen(progress);
      for (const entry of this.fieldFadeMaterials ?? []) {
        const fade = 1 - THREE.MathUtils.smoothstep(elapsed, 0.45, 3.0);
        entry.material.opacity = entry.opacity * fade;
      }
      if (elapsed > 3.1) this.fieldGroup.visible = false;
      if (elapsed > 3.2 && this.saishaSilhouette?.parent) this.saishaSilhouette.removeFromParent();
      this.planetObjects?.forEach((planet, index) => {
        planet.rotation.y += dt * (0.025 + index * 0.004);
        planet.position.y = planet.userData.basePosition.y + Math.sin(elapsed * 0.22 + index) * 0.12;
      });
      if (this.cinematicHeart) {
        const pulse = 1 + Math.sin(elapsed * 1.4) * 0.035;
        this.cinematicHeart.group.scale.setScalar(pulse);
        this.heartAura.material.opacity = 0.84 + Math.sin(elapsed * 1.3) * 0.1;
        this.cinematicHeart.particles.rotation.z = elapsed * 0.035;
      }
      if (progress >= 1) this.enterUniverse();
    } else if (this.phase === "universe") {
      this.universeElapsed += dt;
      this.starEffectElapsed += dt;
      if (this.starEffectElapsed >= 0.04) {
        for (const star of this.personalStars) {
          const selected = this.universeElapsed < (star.userData.selectedUntil ?? 0);
          const pulse = 1 + Math.sin(this.universeElapsed * 1.2 + star.userData.phase) * 0.1 + (selected ? 0.38 : 0);
          star.userData.currentSize = star.userData.baseSize * pulse;
        }
        this.starEffectElapsed = 0;
      }

      // Keep the star planes facing the camera every rendered frame. Their
      // pulse animation is intentionally sampled less often above, but using
      // the current camera quaternion here prevents visible billboard lag
      // while the user turns quickly.
      const instanceMatrix = this.starInstanceMatrix ??= new THREE.Matrix4();
      const instanceScale = this.starInstanceScale ??= new THREE.Vector3();
      for (const star of this.personalStars) {
        instanceScale.setScalar(star.userData.currentSize ?? star.userData.baseSize);
        instanceMatrix.compose(star.position, this.camera.quaternion, instanceScale);
        this.personalStarInstances.setMatrixAt(star.userData.instanceIndex, instanceMatrix);
      }
      this.personalStarInstances.instanceMatrix.needsUpdate = true;
      const pulse = 1 + Math.sin(this.universeElapsed * 1.1) * 0.035;
      this.universeHeart.group.scale.setScalar(pulse);
      this.universeHeart.aura.material.opacity = 0.88 + Math.sin(this.universeElapsed * 1.1) * 0.08;
      this.universeHeart.particles.rotation.z = this.universeElapsed * 0.035;
    }
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const mobile = matchMedia("(max-width: 700px)").matches;
    const nextCap = Math.min(window.devicePixelRatio || 1, mobile ? 2 : 1.7);
    this.pixelRatioCap = nextCap;
    this.pixelRatio = Math.min(this.pixelRatio, this.pixelRatioCap);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    disposeGroup(this.world);
    this.renderer.dispose();
    this.glowTexture.dispose();
  }
}
