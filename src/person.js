import { Box3, Group } from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { AnimationMixer } from 'three';

export function createPerson(gltf, options = {}) {
  const root = new Group();
  const model = cloneSkeleton(gltf.scene);
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.frustumCulled = false;
  });
  const bounds = new Box3().setFromObject(model);
  const current = Math.max(0.01, bounds.max.y - bounds.min.y);
  const height = options.height || 1.76;
  const scale = height / current;
  model.scale.setScalar(scale);
  model.position.y -= bounds.min.y * scale;
  root.add(model);

  const mixer = new AnimationMixer(model);
  const actions = {};
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    action.play();
    action.weight = 0;
    actions[clip.name] = action;
  }
  let currentName = 'idle';
  if (actions.idle) {
    actions.idle.weight = 1;
  }
  mixer.update(0);

  function play(name) {
    if (name === currentName || !actions[name]) return;
    actions[name].reset().fadeIn(0.18).play();
    actions[currentName]?.fadeOut(0.18);
    currentName = name;
  }

  return {
    mesh: root,
    setCarrying() {},
    animate(dt, speed) {
      const moving = speed > 0.35;
      play(moving ? 'walk' : 'idle');
      if (actions.walk) actions.walk.setEffectiveTimeScale(Math.max(0.65, speed / 1.35));
      mixer.update(dt);
    },
  };
}
