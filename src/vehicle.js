import * as THREE from 'three';
import { clamp } from './physics.js';

function shareClone(source) {
  const clone = source.clone(false);
  if (source.geometry) clone.geometry = source.geometry;
  if (source.material) clone.material = source.material;
  for (const child of source.children) clone.add(shareClone(child));
  return clone;
}

const beamMat = new THREE.MeshBasicMaterial({
  color: 0xfff3d0,
  transparent: true,
  opacity: 0.09,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  fog: false,
});

const beamGeo = new THREE.ConeGeometry(0.85, 9, 14, 1, true);
beamGeo.translate(0, -4.5, 0);
beamGeo.rotateX(-Math.PI / 2);

let beamCookie = null;
function headlightCookie() {
  if (beamCookie) return beamCookie;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  const grad = g.createRadialGradient(128, 168, 8, 128, 150, 118);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.35, '#ddd');
  grad.addColorStop(0.7, '#555');
  grad.addColorStop(1, '#000');
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(128, 158, 92, 70, 0, 0, Math.PI * 2);
  g.fill();
  beamCookie = new THREE.CanvasTexture(canvas);
  beamCookie.colorSpace = THREE.SRGBColorSpace;
  return beamCookie;
}

export const PAINT = {
  bordeaux: 0x6e2b32,
  blanc: 0xd5cfc3,
  marine: 0x1c3348,
  gris: 0x7e847b,
  noir: 0x1a1c1e,
  sable: 0xc2a36a,
};

function isPaint(name) {
  return /paint/i.test(name) && !/rim|light|caliper|lamp/i.test(name);
}

export function createVehicle(color, _plate, gltf) {
  const root = new THREE.Group();
  const model = shareClone(gltf.scene);
  const size = gltf.userData.size || new THREE.Vector3(2, 1.5, 4.2);
  const frontLights = [];
  const rearLights = [];
  const wheels = [];

  model.traverse((node) => {
    if (/^wheel_[FR][LR]$/.test(node.name)) {
      wheels.push(node);
      node.userData.baseX = node.rotation.x;
      node.userData.baseY = node.rotation.y;
      node.userData.front = /_F/.test(node.name);
    }
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    const next = list.map((material) => {
      if (!material) return material;
      const name = material.name || '';
      if (isPaint(name)) {
        const painted = material.clone();
        painted.color.setHex(color);
        return painted;
      }
      if (/light_front/i.test(name)) {
        const lamp = material.clone();
        lamp.emissive = new THREE.Color(0xfff3d4);
        lamp.emissiveIntensity = 0.35;
        frontLights.push(lamp);
        return lamp;
      }
      if (/light_rear|lamp_red/i.test(name)) {
        const lamp = material.clone();
        lamp.emissive = new THREE.Color(0xff2a2a);
        lamp.emissiveIntensity = 0.25;
        rearLights.push(lamp);
        return lamp;
      }
      return material;
    });
    node.material = Array.isArray(node.material) ? next : next[0];
  });
  root.add(model);

  const nose = size.z * 0.5 - 0.05;
  const lampY = size.y * 0.42;
  const lampX = size.x * 0.32;
  const beams = [];
  for (const x of [-lampX, lampX]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(x, lampY, nose);
    beam.rotation.x = 0.18;
    beam.visible = false;
    root.add(beam);
    beams.push(beam);
  }

  return {
    mesh: root,
    body: model,
    wheels,
    frontLights,
    rearLights,
    headMat: null,
    brakeMat: null,
    spots: [],
    beams,
    lampX,
    lampY,
    nose,
    x: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    displayY: 0,
    radius: Math.max(1.15, size.x * 0.46),
    mode: 'parked',
    spin: 0,
    wheel: 0,
    throttle: 0,
    braking: false,
    static: true,
    wp: 0,
    path: null,
  };
}

function attachHeadlights(v, withCookie) {
  if (v.spots.length) return;
  const cookie = withCookie ? headlightCookie() : null;
  for (const x of [-v.lampX, v.lampX]) {
    const spot = new THREE.SpotLight(0xfff4dc, 0, 42, Math.PI / 12, 0.5, 1.6);
    spot.position.set(x, v.lampY, v.nose + 0.08);
    if (cookie) spot.map = cookie;
    const target = new THREE.Object3D();
    target.position.set(x * 0.08, -1.2, v.nose + 9);
    v.mesh.add(spot, target);
    spot.target = target;
    v.spots.push(spot);
  }
}

export function stepDrive(v, input, dt) {
  let throttle = 0;
  let braking = false;
  if (input.forward) throttle = 1;
  if (input.back && v.speed > 1.6) {
    braking = true;
    throttle = 0;
    v.speed -= 24 * dt;
  } else if (input.back) {
    throttle = -1;
  }
  if (input.handbrake) braking = true;

  const accel = throttle >= 0 ? 18 : 12;
  v.speed += throttle * accel * dt;
  const drag = input.handbrake ? 2.1 : 0.42;
  v.speed -= v.speed * drag * dt;
  v.speed = clamp(v.speed, -8, 32);

  const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const rate = input.handbrake ? 2.5 : 1.45;
  const grip = clamp(Math.abs(v.speed) / 9, 0.22, 1);
  const reverse = v.speed < -0.3 ? -1 : 1;
  v.yaw += steerInput * rate * grip * reverse * dt;
  v.wheel = steerInput * 0.42;
  v.throttle = throttle !== 0;
  v.braking = braking || input.handbrake;

  v.x += Math.sin(v.yaw) * v.speed * dt;
  v.z += Math.cos(v.yaw) * v.speed * dt;
  v.static = false;
}

export function stepTraffic(v, dt) {
  const target = v.path[v.wp];
  const dx = target.x - v.x;
  const dz = target.z - v.z;
  if (Math.hypot(dx, dz) < 5) v.wp = (v.wp + 1) % v.path.length;
  const desired = Math.atan2(dx, dz);
  const diff = Math.atan2(Math.sin(desired - v.yaw), Math.cos(desired - v.yaw));
  v.yaw += clamp(diff, -1.2, 1.2) * 1.5 * dt;
  v.speed += (8 - v.speed) * Math.min(1, dt * 1.1);
  v.x += Math.sin(v.yaw) * v.speed * dt;
  v.z += Math.cos(v.yaw) * v.speed * dt;
  v.wheel = clamp(diff, -1, 1) * 0.3;
  v.throttle = true;
  v.braking = false;
  v.static = false;
}

export function syncVehicle(v, dt) {
  v.mesh.position.set(v.x, v.displayY, v.z);
  v.mesh.rotation.y = v.yaw;
  v.spin += (v.speed / 0.32) * dt;
  for (const wheel of v.wheels) {
    wheel.rotation.x = wheel.userData.baseX + v.spin;
    if (wheel.userData.front) wheel.rotation.y = wheel.userData.baseY + v.wheel * 0.6;
  }
  const driving = v.mode === 'driven';
  const moving = v.mode === 'traffic' || driving;
  if (moving && v.spots.length === 0) attachHeadlights(v, driving);
  v.spots.forEach((spot) => {
    spot.intensity = driving ? 520 : moving ? 220 : 0;
  });
  v.beams.forEach((beam) => {
    beam.visible = moving;
  });
  const front = driving ? 6.5 : moving ? 2.4 : 0.2;
  const rear = v.braking ? 4.5 : 0.35;
  v.frontLights.forEach((material) => {
    material.emissiveIntensity = front;
  });
  v.rearLights.forEach((material) => {
    material.emissiveIntensity = rear;
  });
}
