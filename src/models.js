import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

function measure(object) {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return { box, size, center };
}

function plantFeet(gltf) {
  const { box } = measure(gltf.scene);
  gltf.scene.position.y -= box.min.y;
  gltf.userData.size = measure(gltf.scene).size;
  return gltf;
}

function groundVehicle(gltf) {
  const { center, box } = measure(gltf.scene);
  gltf.scene.position.x -= center.x;
  gltf.scene.position.z -= center.z;
  gltf.scene.position.y -= box.min.y;
  gltf.userData.size = measure(gltf.scene).size;
  return gltf;
}

function centerPiece(gltf) {
  const { center, size } = measure(gltf.scene);
  const pivot = new THREE.Group();
  gltf.scene.position.sub(center);
  pivot.add(gltf.scene);
  return { root: pivot, size };
}

async function loadGltf(loader, url) {
  return loader.loadAsync(url);
}

export async function loadCast(renderer) {
  const ktx2 = new KTX2Loader();
  ktx2.setTranscoderPath('/basis/');
  ktx2.detectSupport(renderer);
  const loader = new GLTFLoader();
  loader.setKTX2Loader(ktx2);
  loader.setMeshoptDecoder(MeshoptDecoder);

  const [walker, hiker, dog, worker, hatch, estate, suv, facade, corner] = await Promise.all([
    loadGltf(loader, '/models/casual-walker.glb'),
    loadGltf(loader, '/models/hiker.glb'),
    loadGltf(loader, '/models/dog-walker.glb'),
    loadGltf(loader, '/models/road-worker.glb'),
    loadGltf(loader, '/models/hatchback.glb'),
    loadGltf(loader, '/models/estate.glb'),
    loadGltf(loader, '/models/suv.glb'),
    loadGltf(loader, '/models/facade.glb'),
    loadGltf(loader, '/models/corner.glb'),
  ]);

  return {
    people: [walker, hiker, dog, worker].map(plantFeet),
    cars: [hatch, estate, suv].map(groundVehicle),
    facade: centerPiece(facade),
    corner: centerPiece(corner),
  };
}
