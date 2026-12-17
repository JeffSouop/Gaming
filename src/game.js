import * as THREE from 'three';
import { createView } from './view.js';
import { buildCity } from './city.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createPerson } from './person.js';
import { PAINT, createVehicle, stepDrive, stepTraffic, syncVehicle } from './vehicle.js';
import { loadCast } from './models.js';
import { damp, dampAngle, pushOut, rayDistance, resolveVehicle, separate } from './physics.js';

const JOBS = [
  {
    from: 'bar',
    to: 'garage',
    pay: 90,
    take: 'Le colis est au Bar des Docks, sous le comptoir. Au nom de Martin.',
    drop: 'Ramène-le au Garage Martin, porte de service.',
    done: 'Martin a compté sans se presser. 90 €.',
  },
  {
    from: 'hotel',
    to: 'quai',
    pay: 70,
    take: "L'Hôtel Terminus a une caisse pour le Quai 4. Elle est à l'accueil.",
    drop: 'Dépose la caisse au Quai 4, devant les conteneurs.',
    done: 'Le chef de quai a signé le bon. 70 €.',
  },
  {
    from: 'quai',
    to: 'bar',
    pay: 110,
    take: "Le bar n'a plus de glace. Les sacs sont au Quai 4.",
    drop: "Dépose la glace au Bar des Docks avant qu'elle fonde.",
    done: 'Le comptoir est réapprovisionné. 110 €.',
  },
  {
    from: 'garage',
    to: 'hotel',
    pay: 80,
    take: 'Des pièces pour le veilleur du Terminus. Elles sont au garage.',
    drop: "Remets le sac à l'accueil de l'Hôtel Terminus.",
    done: 'Le veilleur de nuit a le sac. 80 €.',
  },
];

function createMarker() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.6, 6),
    new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: 0.55, metalness: 0.45 }),
  );
  pole.position.y = 0.8;
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffb15a,
    emissive: 0xffb15a,
    emissiveIntensity: 2,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), bulbMat);
  bulb.position.y = 1.65;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.66, 28),
    new THREE.MeshBasicMaterial({
      color: 0xe0a45a,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.035;
  group.add(pole, bulb, ring);
  group.userData.bulb = bulbMat;
  return group;
}

function formatClock(minutes) {
  const total = Math.floor(minutes);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export async function createGame(canvas, look) {
  const view = createView(canvas);
  const cast = await loadCast(view.renderer);
  const city = buildCity(view.scene, view.aniso, look, cast);
  const input = createInput(canvas);
  const audio = createAudio();
  const hud = createHud(city.map);
  const person = createPerson(cast.people[0], { height: 1.74 });
  view.scene.add(person.mesh);

  const player = {
    x: city.spawn.x,
    z: city.spawn.z,
    yaw: city.spawn.yaw,
    radius: 0.34,
    static: false,
    speed: 0,
    displayY: city.groundY(city.spawn.x, city.spawn.z),
  };
  person.mesh.position.set(player.x, player.displayY, player.z);
  person.mesh.rotation.y = player.yaw;

  const vehicles = city.cars.map((spawn, index) => {
    const vehicle = createVehicle(PAINT[spawn.paint], `SA ${240 + index}`, cast.cars[index % cast.cars.length]);
    vehicle.x = spawn.x;
    vehicle.z = spawn.z;
    vehicle.yaw = spawn.yaw;
    vehicle.displayY = city.groundY(spawn.x, spawn.z);
    vehicle.mode = 'parked';
    vehicle.static = true;
    view.scene.add(vehicle.mesh);
    syncVehicle(vehicle, 0);
    return vehicle;
  });

  for (const [index, spot] of city.traffic.entries()) {
    const vehicle = createVehicle(PAINT[spot.paint], `DK ${18 + index}`, cast.cars[(index + 1) % cast.cars.length]);
    vehicle.x = spot.x;
    vehicle.z = spot.z;
    vehicle.yaw = spot.yaw;
    vehicle.mode = 'traffic';
    vehicle.path = city.trafficPath;
    vehicle.wp = spot.wp;
    vehicle.static = false;
    vehicle.displayY = city.groundY(spot.x, spot.z);
    view.scene.add(vehicle.mesh);
    vehicles.push(vehicle);
  }

  const npcs = city.npcs.map((npc, index) => ({
    ...npc,
    person: createPerson(cast.people[index % cast.people.length], {
      height: 1.7 + (index % 3) * 0.04,
    }),
  }));
  for (const npc of npcs) view.scene.add(npc.person.mesh);

  const marker = createMarker();
  view.scene.add(marker);

  const camPos = new THREE.Vector3(city.postcard.x, city.postcard.y, city.postcard.z);
  const camAim = new THREE.Vector3(city.postcard.lookX, city.postcard.lookY, city.postcard.lookZ);
  view.camera.position.copy(camPos);
  view.camera.lookAt(camAim);

  let started = false;
  let driven = null;
  let carrying = false;
  let jobIndex = 0;
  let phase = 'take';
  let cash = 35;
  let banner = '';
  let bannerUntil = 0;
  let elapsed = 0;
  let clockMin = 22 * 60 + 14;
  let last = performance.now();

  canvas.addEventListener('click', () => {
    if (!started) return;
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
  });

  function nearestParked(x, z, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const vehicle of vehicles) {
      if (vehicle.mode !== 'parked') continue;
      const dist = Math.hypot(vehicle.x - x, vehicle.z - z);
      if (dist < bestD) {
        best = vehicle;
        bestD = dist;
      }
    }
    return best;
  }

  function currentPlace() {
    const job = JOBS[jobIndex];
    return city.pois[phase === 'take' ? job.from : job.to];
  }

  function aimStreetLights(x, z) {
    const best = [];
    for (const lamp of city.lamps) {
      const d = (lamp.x - x) ** 2 + (lamp.z - z) ** 2;
      let k = best.length;
      while (k > 0 && d < best[k - 1].d) k -= 1;
      if (k < view.streetLights.length) {
        best.splice(k, 0, { d, lamp });
        if (best.length > view.streetLights.length) best.pop();
      }
    }
    best.forEach((item, index) => {
      view.streetLights[index].position.set(item.lamp.x, 5.45, item.lamp.z);
    });
  }

  function updateNpcs(dt) {
    for (const npc of npcs) {
      const walking = npc.speed > 0.05 && npc.range > 0.2;
      const t = elapsed * npc.speed + npc.phase;
      const off = walking ? Math.sin(t) * npc.range : 0;
      const dir = Math.cos(t);
      let x = npc.axis === 'x' ? npc.x + off : npc.x;
      let z = npc.axis === 'z' ? npc.z + off : npc.z;
      const dx = x - player.x;
      const dz = z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.2 && dist > 0.02) {
        x += (dx / dist) * (1.2 - dist);
        z += (dz / dist) * (1.2 - dist);
      }
      npc.person.mesh.position.set(x, city.groundY(x, z), z);
      if (walking) {
        npc.person.mesh.rotation.y = npc.axis === 'x'
          ? (dir >= 0 ? Math.PI / 2 : -Math.PI / 2)
          : (dir >= 0 ? 0 : Math.PI);
      }
      npc.person.animate(dt, walking ? 1.15 + npc.speed : 0);
    }
  }

  function simulateVehicles(dt) {
    for (const vehicle of vehicles) {
      if (vehicle === driven) {
        stepDrive(vehicle, {
          forward: input.forward(),
          back: input.back(),
          left: input.left(),
          right: input.right(),
          handbrake: input.has('Space'),
        }, dt);
      } else if (vehicle.mode === 'traffic') {
        stepTraffic(vehicle, dt);
      } else {
        vehicle.speed *= Math.exp(-3.2 * dt);
        vehicle.x += Math.sin(vehicle.yaw) * vehicle.speed * dt;
        vehicle.z += Math.cos(vehicle.yaw) * vehicle.speed * dt;
      }
      resolveVehicle(vehicle, city.colliders);
      vehicle.displayY = damp(vehicle.displayY, city.groundY(vehicle.x, vehicle.z), 8, dt);
    }
    const bodies = vehicles.slice();
    if (!driven) bodies.push(player);
    bodies.push(...city.statics);
    separate(bodies);
    for (const vehicle of vehicles) syncVehicle(vehicle, dt);
  }

  function updateCamera(dt, subject) {
    input.state.mouseIdle += dt;
    const moving = Math.abs(subject.speed || player.speed) > 0.45;
    if (input.state.mouseIdle > 0.5 && moving) {
      input.state.orbit *= Math.exp(-2.6 * dt);
    }
    const dist = driven ? 7.4 + Math.min(3.2, Math.abs(driven.speed) * 0.08) : 4.8;
    const height = driven ? 3.15 : 1.85;
    const lookH = driven ? 0.72 : 1.15;
    const yaw = subject.yaw + input.state.orbit;
    const origin = new THREE.Vector3(subject.x, subject.displayY + lookH, subject.z);
    const dest = new THREE.Vector3(
      subject.x - Math.sin(yaw) * dist,
      subject.displayY + height,
      subject.z - Math.cos(yaw) * dist,
    );
    const delta = dest.sub(origin);
    const len = delta.length() || 1;
    delta.multiplyScalar(1 / len);
    const travel = rayDistance(origin.x, origin.y, origin.z, delta.x, delta.y, delta.z, city.colliders, len);
    const clearance = Math.max(1.15, Math.min(len, travel - 0.4));
    const camTarget = origin.clone().addScaledVector(delta, clearance);
    camTarget.y += (1 - clearance / len) * 2.8;
    camPos.lerp(camTarget, 1 - Math.exp(-5.2 * dt));
    camAim.lerp(origin, 1 - Math.exp(-7.5 * dt));
    view.camera.position.copy(camPos);
    view.camera.lookAt(camAim);
    view.camera.fov = damp(view.camera.fov, driven ? 57 : 50, 3.5, dt);
    view.camera.updateProjectionMatrix();
  }

  function interact() {
    if (driven || !input.take('KeyE')) return;
    const place = currentPlace();
    if (Math.hypot(player.x - place.x, player.z - place.z) > 3.15) return;
    const job = JOBS[jobIndex];
    if (phase === 'take') {
      phase = 'drop';
      carrying = true;
      person.setCarrying(true);
      audio.door();
      return;
    }
    cash += job.pay;
    banner = job.done;
    bannerUntil = elapsed + 3.1;
    jobIndex = (jobIndex + 1) % JOBS.length;
    phase = 'take';
    carrying = false;
    person.setCarrying(false);
    audio.door();
  }

  function toggleCar() {
    if (!input.take('KeyF')) return;
    if (!driven) {
      const car = nearestParked(player.x, player.z, 3.35);
      if (!car) return;
      driven = car;
      car.mode = 'driven';
      car.static = false;
      audio.door();
      return;
    }
    const leftX = -Math.cos(driven.yaw);
    const leftZ = Math.sin(driven.yaw);
    let x = driven.x + leftX * 1.75;
    let z = driven.z + leftZ * 1.75;
    if (pushOut(x, z, 0.34, city.colliders).hit) {
      x = driven.x - leftX * 1.75;
      z = driven.z - leftZ * 1.75;
    }
    player.x = x;
    player.z = z;
    player.yaw = driven.yaw;
    player.displayY = city.groundY(x, z);
    driven.mode = 'parked';
    driven.speed = 0;
    driven.static = true;
    driven = null;
    audio.door();
  }

  function updatePlayer(dt) {
    let mx = 0;
    let mz = 0;
    const facing = player.yaw + input.state.orbit;
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    const rx = Math.cos(facing);
    const rz = -Math.sin(facing);
    if (input.forward()) { mx += fx; mz += fz; }
    if (input.back()) { mx -= fx; mz -= fz; }
    if (input.right()) { mx += rx; mz += rz; }
    if (input.left()) { mx -= rx; mz -= rz; }
    const len = Math.hypot(mx, mz) || 1;
    const running = input.has('ShiftLeft') || input.has('ShiftRight');
    const moving = mx !== 0 || mz !== 0;
    player.speed = damp(player.speed, moving ? (running ? 6.4 : 3.4) : 0, 8, dt);
    if (moving) {
      mx /= len;
      mz /= len;
      player.x += mx * player.speed * dt;
      player.z += mz * player.speed * dt;
      player.yaw = dampAngle(player.yaw, Math.atan2(mx, mz), 10, dt);
    }
    const pushed = pushOut(player.x, player.z, player.radius, city.colliders);
    player.x = pushed.x;
    player.z = pushed.z;
  }

  function update(dt) {
    city.tick(elapsed);
    updateNpcs(dt);

    if (!started) {
      const shot = city.postcard;
      const sway = Math.sin(elapsed * 0.12);
      camPos.set(shot.x + sway * 5, shot.y + Math.sin(elapsed * 0.2) * 0.25, shot.z);
      view.camera.position.copy(camPos);
      view.camera.lookAt(shot.lookX, shot.lookY, shot.lookZ);
      camAim.set(shot.lookX, shot.lookY, shot.lookZ);
      simulateVehicles(dt);
      aimStreetLights(shot.lookX, shot.lookZ);
      view.followLight(shot.lookX, shot.lookZ);
      view.render(dt, elapsed);
      return;
    }

    if (input.take('KeyM')) audio.toggle();
    toggleCar();
    interact();

    if (!driven) updatePlayer(dt);
    simulateVehicles(dt);

    if (!driven) {
      player.displayY = damp(player.displayY, city.groundY(player.x, player.z), 10, dt);
      person.mesh.visible = true;
      person.mesh.position.set(player.x, player.displayY, player.z);
      person.mesh.rotation.y = player.yaw;
      person.animate(dt, player.speed);
    } else {
      person.mesh.visible = false;
    }

    const subject = driven || player;
    updateCamera(dt, subject);
    aimStreetLights(subject.x, subject.z);
    view.followLight(subject.x, subject.z);

    const place = currentPlace();
    marker.position.set(place.x, city.groundY(place.x, place.z), place.z);
    marker.userData.bulb.emissiveIntensity = 1.4 + Math.sin(elapsed * 4.2) * 0.7;

    const job = JOBS[jobIndex];
    const here = driven
      ? { x: driven.x, z: driven.z }
      : player;
    const distance = Math.round(Math.hypot(here.x - place.x, here.z - place.z));
    const lines = [];
    if (!driven) {
      if (distance < 3.2) lines.push(phase === 'take' ? 'E   prendre le colis' : 'E   déposer le colis');
      if (nearestParked(player.x, player.z, 3.35)) lines.push('F   monter');
    } else if (distance < 10) {
      lines.push('F   descendre');
      lines.push('puis E');
    } else {
      lines.push('F   descendre');
    }

    audio.setDriving(!!driven, driven ? driven.speed : 0, !!(driven && driven.throttle));
    audio.setPace(driven ? 0 : player.speed, dt);
    hud.update({
      message: elapsed < bannerUntil ? banner : (phase === 'take' ? job.take : job.drop),
      distance,
      pay: job.pay,
      clock: formatClock(clockMin),
      cash,
      driving: !!driven,
      speed: driven ? driven.speed : 0,
      muted: audio.muted,
      prompt: lines.join('\n'),
      locked: input.state.locked,
      started,
      x: subject.x,
      z: subject.z,
      yaw: subject.yaw,
      cars: vehicles.map((vehicle) => ({
        x: vehicle.x,
        z: vehicle.z,
        yaw: vehicle.yaw,
        driven: vehicle === driven,
      })),
      target: place,
      targetId: place.id,
      places: Object.values(city.pois),
    }, dt);
    view.render(dt, elapsed);
    if (started) clockMin += dt * 0.5;
  }

  return {
    start() {
      if (started) return;
      started = true;
      input.clear();
      audio.resume();
      hud.show(true);
      document.getElementById('title').classList.add('hide');
      carrying = false;
    },
    frame(now) {
      const dt = Math.min(0.033, (now - last) / 1000 || 0);
      last = now;
      elapsed += dt;
      update(dt);
      input.endFrame();
    },
  };
}
