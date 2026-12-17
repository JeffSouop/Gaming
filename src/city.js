import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const ROAD = 15;
const APRON = 12;
const COLS = 4;
const ROWS = 3;
const BLOCK_W = 44;
const BLOCK_D = 36;
const CURB = 0.12;
const TOTAL_W = COLS * BLOCK_W + (COLS + 1) * ROAD;
const TOTAL_D = APRON + ROWS * BLOCK_D + (ROWS + 1) * ROAD;
const ORIGIN_X = -TOTAL_W / 2;
const ORIGIN_Z = -TOTAL_D / 2;

const PLAN = [
  ['yard', 'bar', 'warehouse', 'warehouse'],
  ['housing', 'housing', 'garage', 'hotel'],
  ['housing', 'housing', 'housing', 'station'],
];

const WALLS = ['#8d8376', '#a39686', '#7c736a', '#6f5d54', '#91866f', '#5e6560', '#9a8b78', '#74685c'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blockRect(col, row) {
  return {
    x: ORIGIN_X + ROAD + col * (BLOCK_W + ROAD),
    z: ORIGIN_Z + APRON + ROAD + row * (BLOCK_D + ROAD),
    w: BLOCK_W,
    d: BLOCK_D,
  };
}

function inset(rect, m) {
  return { x: rect.x + m, z: rect.z + m, w: rect.w - m * 2, d: rect.d - m * 2 };
}

export function buildCity(scene, aniso, look, cast) {
  const colliders = [];
  const statics = [];
  const lamps = [];
  const blocks = [];
  const pois = {};
  const cars = [];
  const npcs = [];

  const concrete = pavingMaterial();
  const asphalt = new THREE.MeshStandardMaterial({
    map: tiled(look.asphalt, 70, 48),
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.14,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2b2d2a, roughness: 0.96, metalness: 0.04 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: 0x171615, roughness: 1 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a4044, roughness: 0.42, metalness: 0.72 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x2a2e31, roughness: 0.55, metalness: 0.6 });
  const curbStone = new THREE.MeshStandardMaterial({ color: 0xcfc6b6, roughness: 0.62 });
  const zinc = new THREE.MeshStandardMaterial({ color: 0x6e7684, roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide });
  const iron = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.35, metalness: 0.72 });
  const limestone = new THREE.MeshStandardMaterial({ color: 0xd5cbb8, roughness: 0.84 });

  function tiled(source, rx, ry) {
    const map = source.clone();
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(rx, ry);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = aniso;
    map.needsUpdate = true;
    return map;
  }

  function asphaltTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const g = canvas.getContext('2d');
    g.fillStyle = '#242628';
    g.fillRect(0, 0, 512, 512);
    const image = g.getImageData(0, 0, 512, 512);
    for (let i = 0; i < image.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 22;
      image.data[i] += n;
      image.data[i + 1] += n;
      image.data[i + 2] += n;
    }
    g.putImageData(image, 0, 0);
    g.strokeStyle = 'rgba(0,0,0,0.16)';
    g.lineWidth = 18;
    g.beginPath();
    g.moveTo(170, 0);
    g.lineTo(150, 512);
    g.moveTo(340, 0);
    g.lineTo(360, 512);
    g.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(32, 22);
    tex.anisotropy = aniso;
    return tex;
  }

  function pavingMaterial() {
    const map = tiled(look.paving, 8, 6);
    return new THREE.MeshStandardMaterial({ map, color: 0xffffff, roughness: 0.92, metalness: 0.02 });
  }

  const beyond = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 1 }),
  );
  beyond.rotation.x = -Math.PI / 2;
  beyond.position.y = -0.72;
  scene.add(beyond);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(TOTAL_W, TOTAL_D), asphalt);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(ORIGIN_X + TOTAL_W / 2, 0, ORIGIN_Z + TOTAL_D / 2);
  ground.receiveShadow = true;
  scene.add(ground);

  const apron = { x: ORIGIN_X, z: ORIGIN_Z, w: TOTAL_W, d: APRON };

  function addSlab(rect) {
    const mat = concrete.clone();
    mat.map = concrete.map.clone();
    mat.map.wrapS = THREE.RepeatWrapping;
    mat.map.wrapT = THREE.RepeatWrapping;
    mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.map.anisotropy = aniso;
    mat.map.needsUpdate = true;
    mat.map.repeat.set(Math.max(2, rect.w / 2.8), Math.max(2, rect.d / 1.9));
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(rect.w, CURB, rect.d), mat);
    mesh.position.set(rect.x + rect.w / 2, CURB / 2, rect.z + rect.d / 2);
    mesh.receiveShadow = true;
    scene.add(mesh);
    blocks.push(rect);
    addCurbs(rect);
  }

  function addCurbs(rect) {
    const edges = [
      { x: rect.x + rect.w / 2, z: rect.z, len: rect.w, along: 'x' },
      { x: rect.x + rect.w / 2, z: rect.z + rect.d, len: rect.w, along: 'x' },
      { x: rect.x, z: rect.z + rect.d / 2, len: rect.d, along: 'z' },
      { x: rect.x + rect.w, z: rect.z + rect.d / 2, len: rect.d, along: 'z' },
    ];
    for (const edge of edges) {
      const nosing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, edge.len, 12),
        curbStone,
      );
      if (edge.along === 'x') nosing.rotation.z = Math.PI / 2;
      else nosing.rotation.x = Math.PI / 2;
      nosing.position.set(edge.x, CURB, edge.z);
      scene.add(nosing);
    }
  }

  function makeSide(width, height, opts) {
    const ppm = 26;
    const W = Math.max(64, Math.min(1024, Math.round(width * ppm)));
    const H = Math.max(64, Math.min(1024, Math.round(height * ppm)));
    const albedo = document.createElement('canvas');
    const glow = document.createElement('canvas');
    albedo.width = glow.width = W;
    albedo.height = glow.height = H;
    const g = albedo.getContext('2d');
    const e = glow.getContext('2d');
    g.fillStyle = opts.wall;
    g.fillRect(0, 0, W, H);
    e.fillStyle = '#000';
    e.fillRect(0, 0, W, H);

    const toX = (m) => (m / width) * W;
    const toY = (m) => H - (m / height) * H;
    const fillM = (ctx, x0, y0, x1, y1) => {
      const px = toX(x0);
      const py = toY(y1);
      ctx.fillRect(px, py, Math.max(1, toX(x1) - px), Math.max(1, toY(y0) - py));
    };

    g.fillStyle = 'rgba(18, 14, 10, 0.28)';
    fillM(g, 0, 0, width, Math.min(0.65, height * 0.12));

    if (opts.brick) {
      g.strokeStyle = 'rgba(42, 24, 18, 0.16)';
      g.lineWidth = 1;
      for (let y = 4; y < H; y += 8) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
      }
    }
    if (opts.corrugated) {
      g.fillStyle = 'rgba(0,0,0,0.13)';
      for (let x = 0; x < W; x += 7) g.fillRect(x, 0, 2, H);
    }
    if (opts.haussmann) {
      g.strokeStyle = 'rgba(92, 78, 60, 0.22)';
      g.lineWidth = 1;
      for (let y = 6; y < H; y += 12) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
      }
    }

    const floors = Math.max(1, opts.floors);
    const floorH = height / floors;
    for (let f = 0; f < floors; f += 1) {
      const base = f * floorH;
      g.fillStyle = 'rgba(0,0,0,0.16)';
      fillM(g, 0, base + floorH - 0.08, width, base + floorH);

      if (f === 0 && opts.garageDoor) {
        const doorTop = Math.min(3.3, height * 0.62);
        g.fillStyle = '#23262a';
        fillM(g, 0.65, 0.12, width - 0.65, doorTop);
        g.fillStyle = 'rgba(255,255,255,0.06)';
        for (let y = 0.32; y < doorTop; y += 0.36) fillM(g, 0.7, y, width - 0.7, y + 0.045);
        continue;
      }

      if (f === 0 && opts.shop) {
        const top = Math.min(2.45, floorH - 0.45);
        g.fillStyle = '#162024';
        fillM(g, 0.4, 0.15, width - 0.4, top);
        g.fillStyle = '#d9d0c2';
        for (let x = 0.4; x < width - 0.35; x += 1.35) fillM(g, x, 0.15, x + 0.055, top);
        g.fillStyle = '#241c18';
        fillM(g, width * 0.5 - 0.55, 0.05, width * 0.5 + 0.55, 2.1);
        e.fillStyle = '#3d2c20';
        fillM(e, 0.55, 0.3, width - 0.55, top - 0.1);
        continue;
      }

      const winW = opts.haussmann ? 0.58 : 0.7;
      const winH = opts.haussmann ? Math.min(1.9, floorH * 0.58) : Math.min(1.15, floorH * 0.4);
      const y0 = opts.haussmann ? base + floorH * 0.16 : base + Math.max(0.65, floorH * 0.3);
      const step = opts.haussmann ? 1.42 : (opts.hotel ? 1.5 : 1.82);
      for (let x = 0.8; x + winW < width - 0.35; x += step) {
        const lit = opts.rng() < opts.life;
        const shutter = !lit && opts.rng() < (opts.hotel ? 0.04 : 0.15);
        if (lit) {
          const cool = opts.rng() < 0.07;
          g.fillStyle = cool ? '#b7c6d2' : (opts.rng() < 0.5 ? '#ffd7a8' : '#f0bc84');
          fillM(g, x, y0, x + winW, y0 + winH);
          e.fillStyle = cool ? '#7f9cb0' : '#ffb15a';
          fillM(e, x, y0, x + winW, y0 + winH);
        } else if (shutter) {
          g.fillStyle = '#6a5646';
          fillM(g, x, y0, x + winW, y0 + winH);
        } else {
          g.fillStyle = '#12171c';
          fillM(g, x, y0, x + winW, y0 + winH);
        }
      }
    }

    const map = new THREE.CanvasTexture(albedo);
    const emissiveMap = new THREE.CanvasTexture(glow);
    map.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = aniso;
    emissiveMap.anisotropy = aniso;
    return { map, emissiveMap };
  }

  function sideMaterial(width, height, opts) {
    const maps = makeSide(width, height, opts);
    return new THREE.MeshStandardMaterial({
      map: maps.map,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: maps.emissiveMap,
      emissiveIntensity: opts.glow ?? 1.15,
      roughness: opts.roughness ?? 0.9,
      metalness: opts.metalness ?? 0.03,
    });
  }

  function hippedRoof(width, depth, rise) {
    const hw = width / 2;
    const hd = depth / 2;
    const inset = Math.min(rise * 0.42, hw * 0.35, hd * 0.35);
    const tw = Math.max(0.35, hw - inset);
    const td = Math.max(0.35, hd - inset);
    const positions = new Float32Array([
      -hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd,
      -tw, rise, -td, tw, rise, -td, tw, rise, td, -tw, rise, td,
    ]);
    const indices = [
      0, 4, 5, 0, 5, 1,
      1, 5, 6, 1, 6, 2,
      2, 6, 7, 2, 7, 3,
      3, 7, 4, 3, 4, 0,
      4, 7, 6, 4, 6, 5,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function addBalcony(parent, span, faceZ, y, outward) {
    const depth = 0.68;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(span, 0.05, depth), limestone);
    slab.position.set(0, y, faceZ + outward * (depth * 0.5 + 0.02));
    parent.add(slab);
    const railZ = faceZ + outward * (depth + 0.01);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, span, 8), iron);
    top.rotation.z = Math.PI / 2;
    top.position.set(0, y + 0.9, railZ);
    parent.add(top);
    const bars = Math.max(5, Math.round(span / 0.22));
    for (let i = 0; i < bars; i += 1) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.86, 5), iron);
      bar.position.set(-span / 2 + (i / (bars - 1)) * span, y + 0.46, railZ);
      parent.add(bar);
    }
  }

  function shareClone(source) {
    const clone = source.clone(false);
    if (source.geometry) clone.geometry = source.geometry;
    if (source.material) clone.material = source.material;
    for (const child of source.children) clone.add(shareClone(child));
    return clone;
  }

  function cladFace(mesh, faceW, outward) {
    const template = cast.facade.root;
    const size = cast.facade.size;
    const faceH = mesh.userData.h;
    const scaleY = faceH / size.y;
    const moduleW = size.x * scaleY;
    const count = Math.max(1, Math.round(faceW / Math.max(0.01, moduleW)));
    const scaleX = faceW / (count * size.x);
    const depth = size.z * 0.5;
    for (let i = 0; i < count; i += 1) {
      const piece = shareClone(template);
      piece.scale.set(scaleX, scaleY, 1);
      const along = -faceW / 2 + (i + 0.5) * (faceW / count);
      if (outward === 'nz') {
        piece.rotation.y = Math.PI;
        piece.position.set(along, 0, -mesh.userData.d / 2 - depth);
      } else if (outward === 'pz') {
        piece.rotation.y = 0;
        piece.position.set(along, 0, mesh.userData.d / 2 + depth);
      } else if (outward === 'px') {
        piece.rotation.y = Math.PI / 2;
        piece.position.set(mesh.userData.w / 2 + depth, 0, along);
      } else {
        piece.rotation.y = -Math.PI / 2;
        piece.position.set(-mesh.userData.w / 2 - depth, 0, along);
      }
      piece.traverse((node) => {
        if (!node.isMesh) return;
        node.castShadow = false;
        node.receiveShadow = true;
      });
      mesh.add(piece);
    }
  }

  function dressHaussmann(mesh, spec, roofOnly) {
    const rise = Math.min(2.6, Math.max(1.8, spec.h * 0.12));
    const mansard = new THREE.Mesh(hippedRoof(spec.w + 0.15, spec.d + 0.15, rise), zinc);
    mansard.position.y = spec.h / 2;
    mansard.castShadow = true;
    mesh.add(mansard);
    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0xc9baa6, roughness: 0.9 });
    for (let i = 0; i < 2; i += 1) {
      const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.05, 8), chimneyMat);
      chimney.position.set((i === 0 ? -0.22 : 0.18) * spec.w, spec.h / 2 + rise * 0.82, spec.d * 0.06);
      chimney.castShadow = true;
      mesh.add(chimney);
    }
    if (roofOnly) return;

    const corniceY = spec.h / 2 - 0.02;
    const lips = [
      [spec.w + 0.12, 0.2, 0.16, 0, corniceY, spec.d / 2 + 0.05],
      [spec.w + 0.12, 0.2, 0.16, 0, corniceY, -spec.d / 2 - 0.05],
      [0.16, 0.2, spec.d + 0.12, spec.w / 2 + 0.05, corniceY, 0],
      [0.16, 0.2, spec.d + 0.12, -spec.w / 2 - 0.05, corniceY, 0],
    ];
    for (const lip of lips) {
      const piece = new THREE.Mesh(new THREE.BoxGeometry(lip[0], lip[1], lip[2]), limestone);
      piece.position.set(lip[3], lip[4], lip[5]);
      mesh.add(piece);
    }

    const floorH = spec.h / Math.max(1, spec.floors);
    const noble = -spec.h / 2 + floorH * (spec.floors > 3 ? 2.2 : 1.35);
    const span = Math.max(2.4, Math.min(spec.w - 1.2, 8.5));
    addBalcony(mesh, span, -spec.d / 2, noble, -1);
    if (spec.floors > 2) addBalcony(mesh, span * 0.72, -spec.d / 2, noble + floorH, -1);

    if (spec.shop) {
      const awning = new THREE.Mesh(
        new THREE.CylinderGeometry(0.72, 0.72, Math.max(2.2, spec.w - 1.6), 18, 1, true, Math.PI, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x7c2e2a, roughness: 0.58, side: THREE.DoubleSide }),
      );
      awning.rotation.z = Math.PI / 2;
      awning.position.set(0, -spec.h / 2 + 2.35, -spec.d / 2 - 0.08);
      awning.castShadow = true;
      mesh.add(awning);
    }
  }

  function addBuilding(spec) {
    const { h } = spec;
    const common = {
      wall: spec.wall,
      floors: spec.floors,
      life: spec.life ?? 0.3,
      corrugated: !!spec.corrugated,
      brick: !!spec.brick,
      hotel: !!spec.hotel,
      haussmann: !!spec.haussmann,
      aniso,
      glow: spec.glow ?? 2.05,
      roughness: spec.roughness ?? 0.9,
      metalness: spec.metalness ?? 0.03,
    };
    const clad = !!(cast && cast.facade && !spec.corrugated && !spec.garageDoor && (spec.haussmann || spec.hotel || spec.shop));
    const face = (width, salt, flags = {}) => sideMaterial(width, h, {
      ...common,
      rng: mulberry32((spec.seed + salt * 997) >>> 0),
      shop: !!flags.shop,
      garageDoor: !!flags.garageDoor,
    });
    const shell = new THREE.MeshStandardMaterial({ color: 0xb7ab9a, roughness: 0.88, metalness: 0.02 });
    const materials = clad
      ? [shell, shell, roofMat, bottomMat, shell, shell]
      : [
        face(spec.d, 1),
        face(spec.d, 2),
        roofMat,
        bottomMat,
        face(spec.w, 3),
        face(spec.w, 4, { shop: spec.shop, garageDoor: spec.garageDoor }),
      ];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(spec.w, h, spec.d), materials);
    mesh.position.set(spec.x + spec.w / 2, CURB + h / 2, spec.z + spec.d / 2);
    mesh.userData.w = spec.w;
    mesh.userData.d = spec.d;
    mesh.userData.h = h;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (spec.haussmann || (spec.shop && !spec.garageDoor) || spec.hotel) {
      dressHaussmann(mesh, spec, clad);
      if (clad) {
        cladFace(mesh, spec.w, 'nz');
        cladFace(mesh, spec.w, 'pz');
        cladFace(mesh, spec.d, 'nx');
        cladFace(mesh, spec.d, 'px');
      }
    } else if (h > 4.2 && !spec.corrugated) {
      const t = 0.16;
      const ph = 0.5;
      const y = h / 2 + ph / 2;
      const bits = [
        [spec.w + t, ph, t, 0, y, spec.d / 2],
        [spec.w + t, ph, t, 0, y, -spec.d / 2],
        [t, ph, spec.d, spec.w / 2, y, 0],
        [t, ph, spec.d, -spec.w / 2, y, 0],
      ];
      for (const bit of bits) {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(bit[0], bit[1], bit[2]), roofMat);
        parapet.position.set(bit[3], bit[4], bit[5]);
        mesh.add(parapet);
      }
    }
    scene.add(mesh);
    colliders.push({
      minX: spec.x,
      maxX: spec.x + spec.w,
      minZ: spec.z,
      maxZ: spec.z + spec.d,
      h: CURB + h + 0.8,
    });
    return { x: spec.x, z: spec.z, w: spec.w, d: spec.d, h };
  }

  function addSign(text, x, y, z, rotY, opts) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const g = canvas.getContext('2d');
    g.fillStyle = opts.bg;
    g.fillRect(0, 0, 1024, 256);
    g.fillStyle = opts.fg;
    g.font = `700 ${opts.size || 112}px Arial, Helvetica, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 512, 132);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = aniso;
    const mat = opts.glow
      ? new THREE.MeshStandardMaterial({
        color: 0x111111,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: tex,
        emissiveIntensity: 1.7,
        roughness: 0.5,
      })
      : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.04 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(opts.w, opts.h), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    scene.add(mesh);
  }

  function addLabel(id, text, x, z) {
    const el = document.createElement('div');
    el.className = 'place';
    el.textContent = text;
    const obj = new CSS2DObject(el);
    obj.position.set(x, 5.4, z);
    scene.add(obj);
    pois[id] = { id, x, z, el, label: text };
  }

  function practical(x, y, z, color, intensity, distance) {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    scene.add(light);
  }

  function fillHousing(rect, rng, opts = {}) {
    const inner = inset(rect, 2.7);
    const count = inner.w > 34 ? 3 : 2;
    const gap = 1.2;
    const usable = inner.w - gap * (count - 1);
    const weights = Array.from({ length: count }, () => 0.75 + rng() * 0.55);
    const sum = weights.reduce((a, b) => a + b, 0);
    let x = inner.x;
    weights.forEach((weight, index) => {
      const w = (weight / sum) * usable;
      const floors = (opts.floorsMin ?? 5) + Math.floor(rng() * ((opts.floorsMax ?? 6) - (opts.floorsMin ?? 5) + 1));
      const depth = inner.d * (0.62 + rng() * 0.28);
      addBuilding({
        x,
        z: inner.z,
        w,
        d: depth,
        h: floors * 3.2,
        floors,
        wall: opts.wall || ['#e4d8c6', '#d8ccb8', '#efe4d2', '#cbbfaa', '#ddd0bc'][Math.floor(rng() * 5)],
        life: 0.28 + rng() * 0.4,
        shop: rng() < (opts.shopChance ?? 0.7),
        seed: Math.floor(rng() * 1e9) + index * 13,
        haussmann: true,
      });
      x += w + gap;
    });
  }

  function fillWarehouse(rect, rng) {
    const inner = inset(rect, 3.1);
    const h = 7.2 + rng() * 2.4;
    addBuilding({
      x: inner.x,
      z: inner.z,
      w: inner.w,
      d: inner.d * 0.9,
      h,
      floors: 2,
      wall: '#656b64',
      life: 0.1,
      corrugated: true,
      garageDoor: true,
      roughness: 0.72,
      metalness: 0.18,
      seed: 4000 + Math.floor(rng() * 500),
      glow: 0.7,
    });
  }

  addSlab(apron);

  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const rect = blockRect(col, row);
      addSlab(rect);
      const kind = PLAN[row][col];
      const rng = mulberry32(1800 + col * 41 + row * 97);
      if (kind === 'housing') {
        fillHousing(rect, rng);
        if (col === 0 && row === 1) addSign('TABAC', rect.x + 8, CURB + 3.2, rect.z + 2.58, Math.PI, { w: 2.2, h: 0.46, bg: '#6d2420', fg: '#f4ecdf', size: 150 });
        if (col === 1 && row === 1) addSign('PRESSE', rect.x + rect.w * 0.62, CURB + 3.2, rect.z + 2.58, Math.PI, { w: 2.5, h: 0.46, bg: '#1e3a52', fg: '#f4ecdf', size: 140 });
        if (col === 1 && row === 2) addSign('CAFÉ', rect.x + 14, CURB + 3.2, rect.z + 2.58, Math.PI, { w: 2.1, h: 0.46, bg: '#6a3a28', fg: '#f4ecdf', size: 150 });
        if (col === 0 && row === 2) addSign('BOULANGERIE', rect.x + 10, CURB + 3.15, rect.z + 2.58, Math.PI, { w: 3.4, h: 0.46, bg: '#8a3a22', fg: '#f8efe2', size: 92 });
        if (col === 2 && row === 2) addSign('PHARMACIE', rect.x + 12, CURB + 3.15, rect.z + 2.58, Math.PI, { w: 3.1, h: 0.46, bg: '#1c6b4a', fg: '#f4f7f2', size: 100 });
      } else if (kind === 'warehouse') {
        fillWarehouse(rect, rng);
      } else if (kind === 'yard') {
        buildYard(rect);
      } else if (kind === 'bar') {
        buildBar(rect);
      } else if (kind === 'garage') {
        buildGarage(rect);
      } else if (kind === 'hotel') {
        buildHotel(rect);
      } else if (kind === 'station') {
        buildStation(rect);
      }
    }
  }

  function buildBar(rect) {
    const inner = inset(rect, 2.8);
    const w = 22;
    const d = 13;
    const x = inner.x + (inner.w - w) / 2;
    const z = inner.z + inner.d - d;
    addBuilding({
      x, z, w, d, h: 5 * 3.2, floors: 5, wall: '#e6d9c6', life: 0.72, shop: true, haussmann: true, seed: 21, glow: 1.45,
    });
    addSign('BAR DES DOCKS', x + w / 2, CURB + 3.45, z - 0.08, Math.PI, {
      w: 6.4, h: 0.7, bg: '#5c241f', fg: '#f6ead4', size: 92, glow: true,
    });
    const poi = { x: x + w / 2, z: z - 3.2 };
    addLabel('bar', 'Bar des Docks', poi.x, poi.z);
    practical(poi.x, CURB + 2.5, poi.z, 0xffb07a, 42, 16);
  }

  function buildGarage(rect) {
    const inner = inset(rect, 3);
    const w = 20;
    const d = 12;
    const x = inner.x + 2;
    const z = inner.z + inner.d - d - 1;
    addBuilding({
      x, z, w, d, h: 5.5, floors: 1, wall: '#5e564c', life: 0.2, garageDoor: true, seed: 33, roughness: 0.78, metalness: 0.12, glow: 0.8,
    });
    addSign('GARAGE MARTIN', x + w / 2, CURB + 4.55, z - 0.08, Math.PI, {
      w: 7.2, h: 0.7, bg: '#1c1f22', fg: '#f0e2c4', size: 86,
    });
    const poi = { x: x + w / 2, z: z - 4.2 };
    addLabel('garage', 'Garage Martin', poi.x, poi.z);
    practical(poi.x, CURB + 3.2, poi.z + 1.2, 0xffd2a8, 28, 12);
  }

  function buildHotel(rect) {
    const inner = inset(rect, 2.8);
    const wingW = inner.w - 16;
    const wing = addBuilding({
      x: inner.x,
      z: inner.z,
      w: wingW,
      d: 12,
      h: 4 * 3.05,
      floors: 4,
      wall: '#c8bba6',
      life: 0.58,
      shop: true,
      hotel: true,
      seed: 51,
      glow: 1.25,
      haussmann: true,
    });
    addBuilding({
      x: inner.x + inner.w - 14,
      z: inner.z + inner.d - 16,
      w: 14,
      d: 16,
      h: 9 * 3.05,
      floors: 9,
      wall: '#d2c4ae',
      life: 0.64,
      hotel: true,
      seed: 52,
      glow: 1.3,
      haussmann: true,
    });
    addSign('HÔTEL TERMINUS', wing.x + wing.w / 2, CURB + 3.5, wing.z - 0.08, Math.PI, {
      w: 7.4, h: 0.62, bg: '#243038', fg: '#f4ecdf', size: 78,
    });
    const poi = { x: wing.x + wing.w / 2, z: wing.z - 2.2 };
    addLabel('hotel', 'Hôtel Terminus', poi.x, poi.z);
    practical(poi.x, CURB + 2.6, poi.z, 0xffe1c2, 30, 13);
    addBusStop(rect.x + 7, rect.z + 1.25);
  }

  function buildStation(rect) {
    const inner = inset(rect, 3);
    const bw = inner.w * 0.7;
    const bd = 10;
    const bz = inner.z + inner.d - bd;
    addBuilding({
      x: inner.x,
      z: bz,
      w: bw,
      d: bd,
      h: 7.1,
      floors: 2,
      wall: '#c2b8a6',
      life: 0.4,
      hotel: true,
      seed: 77,
      haussmann: true,
    });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(inner.w * 0.8, 0.12, 6.2), roofMat);
    roof.position.set(inner.x + inner.w * 0.4, CURB + 3.4, inner.z + 4.2);
    roof.castShadow = true;
    scene.add(roof);
    for (let i = 0; i < 4; i += 1) {
      const px = inner.x + 2.2 + i * 6.2;
      for (const oz of [1.4, 6.6]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 3.3, 6), metal);
        post.position.set(px, CURB + 1.65, inner.z + oz);
        post.castShadow = true;
        scene.add(post);
        statics.push({ x: px, z: inner.z + oz, radius: 0.18, static: true });
      }
    }
    addSign('GARE DE SABLON', inner.x + bw / 2, CURB + 6.2, bz - 0.08, Math.PI, {
      w: 6.5, h: 0.66, bg: '#1b2428', fg: '#f3ecdf', size: 84,
    });
    addLabel('station', 'Gare de Sablon', inner.x + bw / 2, bz - 2.5);
  }

  function buildYard(rect) {
    const inner = inset(rect, 4);
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(inner.w, 0.02, inner.d),
      new THREE.MeshStandardMaterial({ color: 0x3a3e39, roughness: 0.95 }),
    );
    pad.position.set(inner.x + inner.w / 2, CURB + 0.02, inner.z + inner.d / 2);
    pad.receiveShadow = true;
    scene.add(pad);
    const colors = [0x8d4038, 0x2c4a62, 0xb7a56d, 0x3e4a40];
    const spots = [
      [inner.x + 5, inner.z + inner.d * 0.62, true, 2],
      [inner.x + 12, inner.z + inner.d * 0.62, true, 1],
      [inner.x + 19, inner.z + inner.d * 0.62, true, 2],
      [inner.x + 8, inner.z + 6, false, 1],
      [inner.x + 16, inner.z + 7, false, 1],
    ];
    spots.forEach((spot, index) => {
      addContainer(spot[0], spot[1], spot[2], colors[index % colors.length], spot[3]);
    });
  }

  function addContainer(cx, cz, alongX, color, tiers) {
    const w = alongX ? 6.05 : 2.44;
    const d = alongX ? 2.44 : 6.05;
    const h = 2.5;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0.28 });
    for (let i = 0; i < tiers; i += 1) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w - 0.05, h - 0.05, d - 0.05), mat);
      mesh.position.set(cx, CURB + h / 2 + i * h, cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      h: CURB + h * tiers,
    });
  }

  function addBusStop(x, z) {
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.08, 1.35),
      new THREE.MeshStandardMaterial({ color: 0x2c3134, roughness: 0.4, metalness: 0.55 }),
    );
    roof.position.set(x, CURB + 2.3, z);
    roof.castShadow = true;
    scene.add(roof);
    for (const dx of [-1.35, 1.35]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.25, 6), metal);
      post.position.set(x + dx, CURB + 1.12, z);
      scene.add(post);
      statics.push({ x: x + dx, z, radius: 0.15, static: true });
    }
    addSign('BUS 12', x, CURB + 1.65, z - 0.7, Math.PI, { w: 0.95, h: 0.34, bg: '#14366d', fg: '#f4f7fb', size: 150 });
  }

  const marks = [];
  for (let r = 0; r <= ROWS; r += 1) {
    const z0 = ORIGIN_Z + APRON + r * (BLOCK_D + ROAD);
    for (let i = 0; i < COLS; i += 1) {
      const x0 = ORIGIN_X + i * (BLOCK_W + ROAD) + ROAD + 0.4;
      const x1 = x0 + BLOCK_W - 0.8;
      const mid = (x0 + x1) / 2;
      const len = x1 - x0;
      marks.push({ x: mid, z: z0 + 0.45, sx: len, sz: 0.1 });
      marks.push({ x: mid, z: z0 + ROAD - 0.45, sx: len, sz: 0.1 });
      for (let x = x0 + 1.6; x < x1 - 1; x += 6.4) {
        marks.push({ x, z: z0 + ROAD / 2, sx: 2.05, sz: 0.11 });
      }
    }
  }
  for (let i = 0; i <= COLS; i += 1) {
    const x0 = ORIGIN_X + i * (BLOCK_W + ROAD);
    for (let r = 0; r < ROWS; r += 1) {
      const z0 = ORIGIN_Z + APRON + ROAD + r * (BLOCK_D + ROAD) + 0.4;
      const z1 = z0 + BLOCK_D - 0.8;
      const mid = (z0 + z1) / 2;
      const len = z1 - z0;
      marks.push({ x: x0 + 0.45, z: mid, sx: 0.1, sz: len });
      marks.push({ x: x0 + ROAD - 0.45, z: mid, sx: 0.1, sz: len });
      for (let z = z0 + 1.6; z < z1 - 1; z += 6.4) {
        marks.push({ x: x0 + ROAD / 2, z, sx: 0.11, sz: 2.05 });
      }
    }
  }
  for (let r = 0; r <= ROWS; r += 1) {
    for (let i = 0; i <= COLS; i += 1) {
      const cx = ORIGIN_X + i * (BLOCK_W + ROAD) + ROAD / 2;
      const cz = ORIGIN_Z + APRON + r * (BLOCK_D + ROAD) + ROAD / 2;
      for (let s = 0; s < 4; s += 1) {
        marks.push({ x: cx, z: cz - ROAD / 2 + 0.7 + s * 0.8, sx: ROAD * 0.42, sz: 0.38 });
        marks.push({ x: cx - ROAD / 2 + 0.7 + s * 0.8, z: cz, sx: 0.38, sz: ROAD * 0.42 });
      }
    }
  }
  const markMat = new THREE.MeshBasicMaterial({
    color: 0xd9d3c6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const markMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), markMat, marks.length);
  const dummy = new THREE.Object3D();
  marks.forEach((mark, index) => {
    dummy.position.set(mark.x, 0.03, mark.z);
    dummy.scale.set(mark.sx, 0.012, mark.sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    markMesh.setMatrixAt(index, dummy.matrix);
  });
  scene.add(markMesh);

  const lampSpots = [];
  function consider(x, z, yaw) {
    lampSpots.push({ x, z, yaw });
  }
  for (let i = 0; i <= COLS; i += 1) {
    const xRoad = ORIGIN_X + i * (BLOCK_W + ROAD);
    for (let z = ORIGIN_Z + APRON + ROAD + 6; z < ORIGIN_Z + TOTAL_D - ROAD - 4; z += 24) {
      let blocked = false;
      for (let r = 0; r <= ROWS; r += 1) {
        const z0 = ORIGIN_Z + APRON + r * (BLOCK_D + ROAD);
        if (z > z0 - 1.5 && z < z0 + ROAD + 1.5) blocked = true;
      }
      if (blocked) continue;
      if (i > 0) consider(xRoad - 0.75, z, 0);
      if (i < COLS) consider(xRoad + ROAD + 0.75, z, Math.PI);
    }
  }
  for (let r = 0; r <= ROWS; r += 1) {
    const zRoad = ORIGIN_Z + APRON + r * (BLOCK_D + ROAD);
    for (let x = ORIGIN_X + ROAD + 6; x < ORIGIN_X + TOTAL_W - ROAD - 4; x += 24) {
      let blocked = false;
      for (let i = 0; i <= COLS; i += 1) {
        const x0 = ORIGIN_X + i * (BLOCK_W + ROAD);
        if (x > x0 - 1.5 && x < x0 + ROAD + 1.5) blocked = true;
      }
      if (blocked) continue;
      if (r > 0) consider(x, zRoad - 0.75, -Math.PI / 2);
      if (r < ROWS) consider(x, zRoad + ROAD + 0.75, Math.PI / 2);
    }
  }

  const poleGeo = new THREE.CylinderGeometry(0.05, 0.07, 5.5, 6);
  const armGeo = new THREE.BoxGeometry(0.95, 0.05, 0.05);
  armGeo.translate(0.5, 0, 0);
  const headGeo = new THREE.SphereGeometry(0.14, 10, 8);
  headGeo.translate(0.98, -0.02, 0);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffc48a,
    emissive: 0xffb15a,
    emissiveIntensity: 2.6,
    roughness: 0.35,
  });
  const poolCanvas = document.createElement('canvas');
  poolCanvas.width = 128;
  poolCanvas.height = 128;
  const poolCtx = poolCanvas.getContext('2d');
  const poolGrad = poolCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  poolGrad.addColorStop(0, 'rgba(255, 196, 130, 0.42)');
  poolGrad.addColorStop(0.35, 'rgba(255, 150, 70, 0.14)');
  poolGrad.addColorStop(1, 'rgba(255, 120, 40, 0)');
  poolCtx.fillStyle = poolGrad;
  poolCtx.fillRect(0, 0, 128, 128);
  const poolTex = new THREE.CanvasTexture(poolCanvas);
  poolTex.colorSpace = THREE.SRGBColorSpace;
  const poolGeo = new THREE.CircleGeometry(4.4, 24);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  if (lampSpots.length) {
    const poles = new THREE.InstancedMesh(poleGeo, metal, lampSpots.length);
    const arms = new THREE.InstancedMesh(armGeo, metal, lampSpots.length);
    const heads = new THREE.InstancedMesh(headGeo, headMat, lampSpots.length);
    const pools = new THREE.InstancedMesh(poolGeo, poolMat, lampSpots.length);
    poles.castShadow = false;
    lampSpots.forEach((lamp, index) => {
      dummy.position.set(lamp.x, CURB + 2.75, lamp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(index, dummy.matrix);
      dummy.position.set(lamp.x, CURB + 5.35, lamp.z);
      dummy.rotation.set(0, lamp.yaw, 0);
      dummy.updateMatrix();
      arms.setMatrixAt(index, dummy.matrix);
      heads.setMatrixAt(index, dummy.matrix);
      dummy.position.set(
        lamp.x + Math.cos(lamp.yaw) * 1.5,
        CURB + 0.03,
        lamp.z - Math.sin(lamp.yaw) * 1.5,
      );
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pools.setMatrixAt(index, dummy.matrix);
      lamps.push({
        x: lamp.x + Math.cos(lamp.yaw) * 0.98,
        z: lamp.z - Math.sin(lamp.yaw) * 0.98,
      });
    });
    scene.add(poles, arms, heads, pools);
  }

  function addTree(x, z, scale) {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.13, 1.25, 6),
      new THREE.MeshStandardMaterial({ color: 0x3a3128, roughness: 0.92 }),
    );
    trunk.position.set(x, CURB + 0.62, z);
    trunk.castShadow = true;
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.8 * scale, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x1c2922, roughness: 0.96 }),
    );
    crown.position.set(x, CURB + 1.55 * scale, z);
    crown.scale.y = 0.78;
    crown.castShadow = true;
    scene.add(trunk, crown);
    statics.push({ x, z, radius: 0.26, static: true });
  }

  function addBin(x, z) {
    const bin = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.88, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x24382c, roughness: 0.82 }),
    );
    bin.position.set(x, CURB + 0.44, z);
    bin.castShadow = true;
    scene.add(bin);
    statics.push({ x, z, radius: 0.3, static: true });
  }

  for (let col = 0; col < COLS; col += 1) {
    const rect = blockRect(col, 2);
    addTree(rect.x + 6, rect.z + 1.15, 1);
    addTree(rect.x + rect.w - 8, rect.z + 1.2, 0.9);
    if (col !== 3) addBin(rect.x + 16, rect.z + 1.05);
  }
  addBin(blockRect(1, 0).x + 6, blockRect(1, 0).z + 1.1);
  addBin(blockRect(3, 1).x + 18, blockRect(3, 1).z + 1.05);

  const quayZ = ORIGIN_Z + 1.65;
  for (let x = ORIGIN_X + 5; x < ORIGIN_X + TOTAL_W - 3; x += 9) {
    if (Math.abs(x - (ORIGIN_X + 18)) < 7) continue;
    if (Math.abs(x - (ORIGIN_X + 52)) < 5) continue;
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.72, 6), metal);
    bollard.position.set(x, CURB + 0.36, quayZ);
    bollard.castShadow = true;
    scene.add(bollard);
    statics.push({ x, z: quayZ, radius: 0.22, static: true });
  }

  const wallH = 1.45;
  const quay = new THREE.Mesh(new THREE.BoxGeometry(TOTAL_W + 8, wallH + 0.6, 0.7), concrete);
  quay.position.set(ORIGIN_X + TOTAL_W / 2, (wallH + 0.6) / 2 - 0.6, ORIGIN_Z + 0.2);
  quay.castShadow = true;
  quay.receiveShadow = true;
  scene.add(quay);

  const north = ORIGIN_Z + TOTAL_D;
  const east = ORIGIN_X + TOTAL_W;
  const fences = [
    [ORIGIN_X, east, north + 0.15, 'x'],
    [ORIGIN_X - 0.15, ORIGIN_Z, north, 'z'],
    [east + 0.15, ORIGIN_Z, north, 'z'],
  ];
  for (const fence of fences) {
    if (fence[3] === 'x') {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(fence[1] - fence[0], 0.85, 0.08), fenceMat);
      mesh.position.set((fence[0] + fence[1]) / 2, 0.42, fence[2]);
      scene.add(mesh);
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, fence[2] - fence[1]), fenceMat);
      mesh.position.set(fence[0], 0.42, (fence[1] + fence[2]) / 2);
      scene.add(mesh);
    }
  }

  colliders.push(
    { minX: ORIGIN_X - 8, maxX: ORIGIN_X - 0.15, minZ: ORIGIN_Z - 4, maxZ: north + 8, h: 3 },
    { minX: east + 0.15, maxX: east + 8, minZ: ORIGIN_Z - 4, maxZ: north + 8, h: 3 },
    { minX: ORIGIN_X - 4, maxX: east + 4, minZ: north + 0.05, maxZ: north + 8, h: 3 },
    { minX: ORIGIN_X - 4, maxX: east + 4, minZ: ORIGIN_Z - 0.4, maxZ: ORIGIN_Z + 0.55, h: 1.6 },
  );

  for (let i = 0; i < 6; i += 1) {
    const w = 18 + (i % 3) * 7;
    const h = 14 + (i % 4) * 8;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 14),
      new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.94 }),
    );
    mesh.position.set(ORIGIN_X + 24 + i * 40, h / 2, north + 26);
    scene.add(mesh);
  }

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff261c,
    emissive: 0xff261c,
    emissiveIntensity: 2,
  });
  const craneX = ORIGIN_X + 18;
  const craneZ = ORIGIN_Z + 4.2;
  const crane = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.6, metalness: 0.38 });
  const tower = new THREE.Mesh(new THREE.BoxGeometry(1.25, 16, 1.25), yellow);
  tower.position.y = CURB + 8;
  tower.castShadow = true;
  const jib = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.32, 16), yellow);
  jib.position.set(0, CURB + 16, -5.2);
  jib.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.2, 1.35), metal);
  cab.position.set(0, CURB + 15.1, 0.2);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 6.5, 4), metal);
  cable.position.set(0, CURB + 12.4, -11);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 3.2), metal);
  counter.position.set(0, CURB + 16, 2.1);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), beaconMat);
  beacon.position.set(0, CURB + 16.45, 0);
  crane.add(tower, jib, cab, cable, counter, beacon);
  crane.position.set(craneX, 0, craneZ);
  scene.add(crane);
  colliders.push({ minX: craneX - 0.7, maxX: craneX + 0.7, minZ: craneZ - 0.7, maxZ: craneZ + 0.7, h: 17 });

  addContainer(ORIGIN_X + 34, ORIGIN_Z + 6.2, true, 0x8d4038, 1);
  addContainer(ORIGIN_X + 42, ORIGIN_Z + 6.2, true, 0x2c4a62, 2);
  const quai = { x: ORIGIN_X + 56, z: ORIGIN_Z + 6.4 };
  addLabel('quai', 'Quai 4', quai.x, quai.z);
  addSign('QUAI 4', quai.x, CURB + 2.15, quai.z + 0.2, 0, { w: 1.7, h: 0.42, bg: '#1c2420', fg: '#e7d7b0', size: 150 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), metal);
  post.position.set(quai.x, CURB + 1.1, quai.z);
  scene.add(post);

  const waterMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vPos;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPos;
      uniform float time;
      void main() {
        float a = sin(vPos.x * 0.32 + time * 0.75) * sin(vPos.z * 0.27 - time * 0.5);
        float b = sin(vPos.x * 0.11 - time * 0.28 + vPos.z * 0.07);
        float rip = a * 0.5 + b * 0.5;
        vec3 col = mix(vec3(0.012, 0.03, 0.036), vec3(0.035, 0.06, 0.064), 0.5 + 0.5 * rip);
        col += vec3(0.35, 0.28, 0.18) * smoothstep(0.55, 1.0, rip) * 0.16;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(TOTAL_W + 240, 170), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(ORIGIN_X + TOTAL_W / 2, -0.36, ORIGIN_Z - 62);
  scene.add(water);

  const boat = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x24282c, roughness: 0.55, metalness: 0.35 });
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.15, 18, 12), hullMat);
  hull.scale.set(1.35, 0.48, 4.1);
  hull.position.y = 0.05;
  const cabin = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0x8f8a7e, roughness: 0.7 }),
  );
  cabin.scale.set(1.15, 0.7, 1.6);
  cabin.position.set(0, 0.72, -1.1);
  boat.add(hull, cabin);
  boat.position.set(craneX + 10, -0.15, ORIGIN_Z - 11);
  scene.add(boat);

  const paints = ['blanc', 'marine', 'bordeaux', 'gris', 'noir'];
  for (let col = 0; col < COLS; col += 1) {
    const rect = blockRect(col, 0);
    cars.push({
      x: rect.x + rect.w * 0.32,
      z: rect.z - 2.2,
      yaw: Math.PI / 2,
      paint: paints[col % paints.length],
    });
  }
  const hotel = blockRect(3, 1);
  const loaner = { x: hotel.x + 11, z: hotel.z - 2.25, yaw: Math.PI / 2, paint: 'sable' };
  cars.push(loaner);
  const garage = blockRect(2, 1);
  cars.push({ x: garage.x + 8, z: garage.z - 2.25, yaw: -Math.PI / 2, paint: 'noir' });

  const spawn = { x: loaner.x + 0.3, z: loaner.z - 2.55, yaw: 0 };

  const southCenter = ORIGIN_Z + APRON + ROAD / 2;
  const northCenter = ORIGIN_Z + TOTAL_D - ROAD / 2;
  const westCenter = ORIGIN_X + ROAD / 2;
  const eastCenter = ORIGIN_X + TOTAL_W - ROAD / 2;
  const zS = southCenter - 2.7;
  const zN = northCenter + 2.7;
  const xW = westCenter - 2.7;
  const xE = eastCenter + 2.7;
  const trafficPath = [
    { x: (xW + xE) / 2, z: zS },
    { x: xE, z: zS },
    { x: xE, z: (zS + zN) / 2 },
    { x: xE, z: zN },
    { x: (xW + xE) / 2, z: zN },
    { x: xW, z: zN },
    { x: xW, z: (zS + zN) / 2 },
    { x: xW, z: zS },
  ];
  const traffic = [0, 2, 4, 6].map((wp, index) => {
    const next = trafficPath[(wp + 1) % trafficPath.length];
    const point = trafficPath[wp];
    return {
      x: point.x,
      z: point.z,
      yaw: Math.atan2(next.x - point.x, next.z - point.z),
      wp,
      paint: ['gris', 'marine', 'blanc', 'bordeaux'][index],
    };
  });

  const looks = [
    { coat: 0x243044, skin: 0xc68662, hair: 0x1b140f, pants: 0x1a1c22 },
    { coat: 0x6b2430, skin: 0x8d5524, hair: 0x0c0908, pants: 0x222018 },
    { coat: 0x1e3a4c, skin: 0xe0ac8a, hair: 0x3a2416, pants: 0x2a3140 },
    { coat: 0x3d342c, skin: 0xc68662, hair: 0x111111, pants: 0x1a1c22 },
    { coat: 0x7a6848, skin: 0xa56b42, hair: 0x1a120c, pants: 0x2c2824 },
    { coat: 0x4a2030, skin: 0xf0c8a0, hair: 0x6a3a22, pants: 0x1c1e28 },
    { coat: 0x2a2e28, skin: 0x6b3a28, hair: 0x0a0806, pants: 0x1a1a1a },
    { coat: 0x8d3a2a, skin: 0xd8a07a, hair: 0x2a1a10, pants: 0x243040 },
  ];
  const npcSeeds = [
    { x: ORIGIN_X + 70, z: ORIGIN_Z + 6, axis: 'x', range: 10, look: looks[0] },
    { x: blockRect(0, 1).x + 8, z: blockRect(0, 1).z + 1.15, axis: 'x', range: 6, look: looks[1] },
    { x: blockRect(0, 1).x + 28, z: blockRect(0, 1).z + 1.35, axis: 'x', range: 0, look: looks[2], speed: 0 },
    { x: blockRect(1, 1).x + 12, z: blockRect(1, 1).z + 1.2, axis: 'x', range: 7, look: looks[3] },
    { x: blockRect(1, 2).x + 10, z: blockRect(1, 2).z + 1.2, axis: 'x', range: 8, look: looks[4] },
    { x: blockRect(2, 2).x + 16, z: blockRect(2, 2).z + 1.15, axis: 'x', range: 6, look: looks[5] },
    { x: blockRect(0, 2).x + 14, z: blockRect(0, 2).z + 1.25, axis: 'x', range: 0, look: looks[6], speed: 0 },
    { x: blockRect(2, 1).x + 6, z: blockRect(2, 1).z + 1.3, axis: 'x', range: 5, look: looks[7] },
    { x: blockRect(3, 1).x + 8, z: blockRect(3, 1).z + 1.2, axis: 'x', range: 6, look: looks[2] },
    { x: blockRect(3, 2).x + 10, z: blockRect(3, 2).z + 6, axis: 'z', range: 4, look: looks[0] },
    { x: blockRect(1, 0).x + 12, z: blockRect(1, 0).z + 1.3, axis: 'x', range: 5, look: looks[5] },
    { x: blockRect(3, 2).x + 22, z: blockRect(3, 2).z + 1.2, axis: 'x', range: 0, look: looks[1], speed: 0 },
    { x: ORIGIN_X + 28, z: ORIGIN_Z + 5.2, axis: 'x', range: 9, look: looks[4] },
    { x: ORIGIN_X + 110, z: ORIGIN_Z + 5.6, axis: 'x', range: 8, look: looks[3] },
  ];
  for (const npc of npcSeeds) {
    npcs.push({
      ...npc,
      phase: Math.random() * 5,
      speed: npc.speed ?? 0.26 + Math.random() * 0.16,
    });
  }

  const bar = pois.bar;
  const postcard = {
    x: bar.x - 4,
    y: 8.4,
    z: ORIGIN_Z - 3,
    lookX: bar.x + 6,
    lookY: 3.4,
    lookZ: bar.z,
  };

  function groundY(x, z) {
    if (x >= apron.x && x <= apron.x + apron.w && z >= apron.z && z <= apron.z + apron.d) return CURB;
    for (const block of blocks) {
      if (block === apron) continue;
      if (x >= block.x && x <= block.x + block.w && z >= block.z && z <= block.z + block.d) return CURB;
    }
    return 0;
  }

  return {
    colliders,
    statics,
    lamps,
    pois,
    cars,
    traffic,
    trafficPath,
    npcs,
    spawn,
    postcard,
    groundY,
    map: {
      bounds: {
        minX: ORIGIN_X - 8,
        maxX: east + 8,
        minZ: ORIGIN_Z - 36,
        maxZ: north + 10,
      },
      blocks: blocks.filter((block) => block !== apron),
      apron,
      water: {
        x: water.position.x - (TOTAL_W + 240) / 2,
        z: water.position.z - 85,
        w: TOTAL_W + 240,
        d: 170,
      },
    },
    tick(time) {
      waterMat.uniforms.time.value = time;
      boat.position.y = -0.15 + Math.sin(time * 0.65) * 0.07;
      beaconMat.emissiveIntensity = 0.6 + (Math.sin(time * 2.6) > 0.2 ? 2.4 : 0.15);
    },
  };
}
