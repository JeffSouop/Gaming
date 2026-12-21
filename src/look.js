import * as THREE from 'three';

async function loadTexture(url) {
  const tex = await new THREE.TextureLoader().loadAsync(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}




export async function loadLook() {
  const [asphalt, paving] = await Promise.all([
    loadTexture('/textures/asphalt.png'),
    loadTexture('/textures/trottoir.jpg'),
  ]);
  return { asphalt, paving };
}
