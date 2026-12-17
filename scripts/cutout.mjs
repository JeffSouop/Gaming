import { PNG } from 'pngjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const srcDir = '/Users/audreyjordansouop/.cursor/projects/Users-audreyjordansouop-Developer-Gaming/assets';
const outDir = new URL('../public/textures/', import.meta.url);

function readPng(path) {
  return PNG.sync.read(readFileSync(path));
}

function fromJpeg(name) {
  const pngPath = `/tmp/${name}.png`;
  execFileSync('sips', ['-s', 'format', 'png', `${srcDir}/${name}.jpg`, '--out', pngPath]);
  return readPng(pngPath);
}

function keyMagenta(png) {
  const { data, width, height } = png;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];
      const dist = Math.hypot(r - 255, g, b - 255);
      const chroma = g < 80 && r > 120 && b > 70 && (r - g) > 70 && (b - g) > 40;
      const a = (chroma || dist < 150) ? 0 : 255;
      data[i + 3] = a;
      if (a > 16) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  const pad = 2;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const cropped = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const s = ((y + minY) * width + (x + minX)) * 4;
      const d = (y * w + x) * 4;
      cropped.data[d] = data[s];
      cropped.data[d + 1] = data[s + 1];
      cropped.data[d + 2] = data[s + 2];
      cropped.data[d + 3] = data[s + 3];
    }
  }
  return bleed(cropped);
}

function bleed(png) {
  const { data, width, height } = png;
  const src = Buffer.from(data);
  const opaque = (x, y) => src[(y * width + x) * 4 + 3] > 200;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (src[i + 3] > 200) continue;
      let found = false;
      for (let radius = 1; radius <= 10 && !found; radius += 1) {
        for (let dy = -radius; dy <= radius && !found; dy += 1) {
          for (let dx = -radius; dx <= radius; dx += 1) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height || !opaque(nx, ny)) continue;
            const s = (ny * width + nx) * 4;
            data[i] = src[s];
            data[i + 1] = src[s + 1];
            data[i + 2] = src[s + 2];
            found = true;
            break;
          }
        }
      }
      data[i + 3] = 0;
    }
  }
  return png;
}

function lift(png, gain, bias) {
  const { data } = png;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, Math.round(data[i] * gain + bias));
    data[i + 1] = Math.min(255, Math.round(data[i + 1] * gain + bias));
    data[i + 2] = Math.min(255, Math.round(data[i + 2] * gain + bias));
    data[i + 3] = 255;
  }
  return png;
}

const cutDir = new URL('cut/', outDir);
mkdirSync(cutDir, { recursive: true });

const cutouts = [
  'lina-back', 'lina-front', 'lina-side',
  'ped-manteau', 'ped-camel', 'ped-casquette', 'ped-rouge',
  'car-rear', 'car-front', 'car-side',
];
for (const name of cutouts) {
  const png = keyMagenta(fromJpeg(name));
  writeFileSync(new URL(`${name}.png`, cutDir), PNG.sync.write(png));
  console.log(name, png.width, png.height);
}

for (const name of ['facade-pierre', 'facade-commerce', 'trottoir']) {
  execFileSync('sips', ['-s', 'format', 'jpeg', `${srcDir}/${name}.jpg`, '--out', new URL(`${name}.jpg`, outDir).pathname]);
}

const asphalt = lift(fromJpeg('asphalt'), 1.55, 28);
writeFileSync(new URL('asphalt.png', outDir), PNG.sync.write(asphalt));
console.log('asphalt', asphalt.width, asphalt.height);
