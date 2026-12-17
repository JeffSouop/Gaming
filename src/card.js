import * as THREE from 'three';

const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const toCam = new THREE.Vector3();

export function cutoutMaterial(map) {
  const material = new THREE.MeshBasicMaterial({
    map,
    color: 0xffffff,
    transparent: true,
    alphaTest: 0.55,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `#include <alphatest_fragment>
       if (diffuseColor.r > 0.45 && diffuseColor.b > 0.32 && diffuseColor.g < 0.28) discard;`,
    );
  };
  return material;
}

export function makeCard(map) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const mesh = new THREE.Mesh(geo, cutoutMaterial(map));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function apply(card, map, height, flip) {
  const aspect = map.image.width / Math.max(1, map.image.height);
  card.scale.set((flip ? -1 : 1) * height * aspect, height, 1);
  if (card.material.map !== map) card.material.map = map;
}

function face(card, camera) {
  card.getWorldPosition(pos);
  card.lookAt(camera.position.x, pos.y, camera.position.z);
  card.rotateY(Math.PI);
  card.updateMatrix();
  card.updateMatrixWorld(true);
}

export function presentPhoto(card, root, camera, views, height) {
  if (views.billboard) {
    apply(card, views.front, height, false);
    face(card, camera);
    return;
  }
  root.getWorldQuaternion(quat);
  root.getWorldPosition(pos);
  forward.set(0, 0, 1).applyQuaternion(quat);
  right.set(1, 0, 0).applyQuaternion(quat);
  toCam.copy(camera.position).sub(pos);
  forward.y = 0;
  right.y = 0;
  toCam.y = 0;
  forward.normalize();
  right.normalize();
  toCam.normalize();
  const ahead = forward.dot(toCam);
  const side = right.dot(toCam);
  let key = views.back ? 'back' : 'front';
  let flip = false;
  if (views.side && Math.abs(side) > Math.abs(ahead) + 0.08) {
    key = 'side';
    flip = side > 0;
  } else if (views.front && ahead > 0.15) {
    key = 'front';
  }
  apply(card, views[key] || views.front || views.back, height, flip);
  face(card, camera);
}
