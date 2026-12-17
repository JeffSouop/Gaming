export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function dampAngle(current, target, lambda, dt) {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export function pushOut(x, z, radius, boxes) {
  let hit = false;
  for (let pass = 0; pass < 3; pass += 1) {
    for (const b of boxes) {
      const cx = clamp(x, b.minX, b.maxX);
      const cz = clamp(z, b.minZ, b.maxZ);
      let dx = x - cx;
      let dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      hit = true;
      if (d2 < 1e-10) {
        const left = x - b.minX;
        const right = b.maxX - x;
        const south = z - b.minZ;
        const north = b.maxZ - z;
        const m = Math.min(left, right, south, north);
        if (m === left) x = b.minX - radius;
        else if (m === right) x = b.maxX + radius;
        else if (m === south) z = b.minZ - radius;
        else z = b.maxZ + radius;
        continue;
      }
      const d = Math.sqrt(d2);
      const pen = radius - d;
      x += (dx / d) * pen;
      z += (dz / d) * pen;
    }
  }
  return { x, z, hit };
}

export function resolveVehicle(v, boxes) {
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  let shiftX = 0;
  let shiftZ = 0;
  let hit = false;
  for (const nose of [1.35, -1.35]) {
    const ox = v.x + fx * nose;
    const oz = v.z + fz * nose;
    const p = pushOut(ox, oz, 0.9, boxes);
    shiftX += p.x - ox;
    shiftZ += p.z - oz;
    if (p.hit) hit = true;
  }
  v.x += shiftX / 2;
  v.z += shiftZ / 2;
  if (hit) v.speed *= 0.28;
  return hit;
}

export function separate(bodies) {
  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const a = bodies[i];
      const b = bodies[j];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const min = a.radius + b.radius;
      let dist = Math.hypot(dx, dz);
      if (dist >= min) continue;
      if (dist < 1e-6) {
        dx = 1;
        dz = 0;
        dist = 1;
      }
      dx /= dist;
      dz /= dist;
      const pen = min - dist;
      if (a.static && b.static) continue;
      if (a.static) {
        b.x += dx * pen;
        b.z += dz * pen;
        if (typeof b.speed === 'number') b.speed *= 0.8;
      } else if (b.static) {
        a.x -= dx * pen;
        a.z -= dz * pen;
        if (typeof a.speed === 'number') a.speed *= 0.8;
      } else {
        a.x -= dx * pen * 0.5;
        a.z -= dz * pen * 0.5;
        b.x += dx * pen * 0.5;
        b.z += dz * pen * 0.5;
        if (typeof a.speed === 'number' && typeof b.speed === 'number') {
          const rel = (a.speed - b.speed) * 0.35;
          a.speed -= rel;
          b.speed += rel;
        }
      }
    }
  }
}

export function rayDistance(ox, oy, oz, dx, dy, dz, boxes, maxT) {
  let best = maxT;
  for (const b of boxes) {
    const t = slab(ox, oy, oz, dx, dy, dz, b, best);
    if (t !== null && t > 0.08 && t < best) best = t;
  }
  return best;
}

function slab(ox, oy, oz, dx, dy, dz, b, maxT) {
  let tmin = 0;
  let tmax = maxT;
  const min = [b.minX, 0, b.minZ];
  const max = [b.maxX, b.h, b.maxZ];
  const origin = [ox, oy, oz];
  const dir = [dx, dy, dz];
  for (let i = 0; i < 3; i += 1) {
    if (Math.abs(dir[i]) < 1e-8) {
      if (origin[i] < min[i] || origin[i] > max[i]) return null;
    } else {
      let t1 = (min[i] - origin[i]) / dir[i];
      let t2 = (max[i] - origin[i]) / dir[i];
      if (t1 > t2) {
        const swap = t1;
        t1 = t2;
        t2 = swap;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  if (tmin > 0) return tmin;
  return tmax > 0 ? 0 : null;
}
