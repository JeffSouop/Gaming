import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

const GrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float time;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      float n = hash(vUv * vec2(980.0, 560.0) + fract(time * 0.73) * 17.0);
      texel.rgb += (n - 0.5) * 0.028;
      vec2 q = vUv - 0.5;
      float vig = smoothstep(0.9, 0.28, dot(q, q));
      texel.rgb *= mix(0.84, 1.0, vig);
      gl_FragColor = texel;
    }
  `,
};

function nightEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x070b12);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({ color: 0x21180f, roughness: 0.75, metalness: 0.05 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1;
  envScene.add(ground);
  const warm = new THREE.PointLight(0xffb15a, 80, 30, 2);
  warm.position.set(5, 5, 3);
  const cool = new THREE.PointLight(0x8eafd4, 30, 30, 2);
  cool.position.set(-8, 8, -6);
  envScene.add(warm, cool, new THREE.HemisphereLight(0x1c2c48, 0x3a2416, 0.8));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return target.texture;
}

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x10141a, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10141a);
  scene.fog = new THREE.FogExp2(0x14181e, 0.0065);
  scene.environment = nightEnvironment(renderer);
  scene.environmentIntensity = 0.85;

  const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.12, 700);
  camera.position.set(0, 8, 20);

  const hemi = new THREE.HemisphereLight(0xc5d2e4, 0x7a5840, 0.78);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0xd5e0ee, 2.45);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.bias = -0.00025;
  moon.shadow.normalBias = 0.045;
  moon.shadow.camera.near = 8;
  moon.shadow.camera.far = 130;
  const extent = 46;
  moon.shadow.camera.left = -extent;
  moon.shadow.camera.right = extent;
  moon.shadow.camera.top = extent;
  moon.shadow.camera.bottom = -extent;
  const moonTarget = new THREE.Object3D();
  scene.add(moon, moonTarget);
  moon.target = moonTarget;

  const bounce = new THREE.DirectionalLight(0xffb27a, 0.42);
  bounce.position.set(30, 18, -50);
  scene.add(bounce);

  const streetLights = Array.from({ length: 5 }, () => {
    const light = new THREE.PointLight(0xffb15e, 78, 28, 2);
    scene.add(light);
    return light;
  });

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(480, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {},
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vDir = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          float h = normalize(vDir - cameraPosition).y;
          vec3 zenith = vec3(0.025, 0.04, 0.075);
          vec3 mid = vec3(0.07, 0.09, 0.13);
          vec3 haze = vec3(0.24, 0.16, 0.11);
          vec3 col = mix(haze, mid, smoothstep(-0.04, 0.22, h));
          col = mix(col, zenith, smoothstep(0.12, 0.72, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  sky.frustumCulled = false;
  scene.add(sky);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.16,
    0.4,
    0.92,
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grain = new ShaderPass(GrainShader);
  composer.addPass(grain);
  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(fxaa);

  const labels = new CSS2DRenderer();
  labels.setSize(window.innerWidth, window.innerHeight);
  labels.domElement.style.position = 'absolute';
  labels.domElement.style.inset = '0';
  labels.domElement.style.pointerEvents = 'none';
  document.getElementById('labels').appendChild(labels.domElement);

  const look = new THREE.Vector3();
  const desired = new THREE.Vector3();

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    labels.setSize(width, height);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    const effectiveW = width * ratio;
    const effectiveH = height * ratio;
    fxaa.uniforms.resolution.value.set(1 / effectiveW, 1 / effectiveH);
  }

  window.addEventListener('resize', resize);
  resize();

  return {
    renderer,
    scene,
    camera,
    aniso: renderer.capabilities.getMaxAnisotropy(),
    streetLights,
    look,
    resize,
    followLight(x, z) {
      moon.position.set(x - 26, 48, z + 18);
      moonTarget.position.set(x, 0, z);
      moonTarget.updateMatrixWorld();
    },
    usePhotoSky(texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.mapping = THREE.EquirectangularReflectionMapping;
      scene.background = texture;
      scene.backgroundIntensity = 0.9;
      sky.visible = false;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromEquirectangular(texture);
      scene.environment = env.texture;
      scene.environmentIntensity = 0.55;
      pmrem.dispose();
    },
    render(dt, time) {
      grain.uniforms.time.value = time;
      composer.render(dt);
      labels.render(scene, camera);
    },
    desired,
  };
}
