const TRACKS = [
  'Marée basse — Les Lampadaires',
  'Quai 4 — Nuit de cale',
  'Service de nuit — Martin & Fils',
  'Dernier bus — Ligne 12',
  'Café noir — Orage tardif',
];

export function createHud(map) {
  const hud = document.getElementById('hud');
  const sms = document.getElementById('sms-text');
  const meta = document.getElementById('sms-meta');
  const pay = document.getElementById('sms-pay');
  const clock = document.getElementById('clock');
  const cash = document.getElementById('cash');
  const cluster = document.getElementById('cluster');
  const gear = document.getElementById('gear');
  const speed = document.getElementById('speed');
  const radio = document.getElementById('radio');
  const prompt = document.getElementById('prompt');
  const look = document.getElementById('look-hint');
  const canvas = document.getElementById('minimap');
  const ctx = canvas.getContext('2d');
  let track = 0;
  let trackTime = 0;

  function show(on) {
    hud.classList.toggle('on', on);
    hud.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  function project(x, z, w, h) {
    const u = (x - map.bounds.minX) / (map.bounds.maxX - map.bounds.minX);
    const v = (z - map.bounds.minZ) / (map.bounds.maxZ - map.bounds.minZ);
    return [u * w, (1 - v) * h];
  }

  function rect(x, z, rw, rd, color) {
    const [x0, y0] = project(x, z + rd, canvas.width, canvas.height);
    const [x1, y1] = project(x + rw, z, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }

  function drawMap(state) {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1a1e1c';
    ctx.fillRect(0, 0, w, h);
    rect(map.water.x, map.water.z, map.water.w, map.water.d, '#17343c');
    rect(map.apron.x, map.apron.z, map.apron.w, map.apron.d, '#3a4038');
    for (const block of map.blocks) {
      rect(block.x, block.z, block.w, block.d, '#2c332c');
    }
    for (const car of state.cars) {
      const [cx, cy] = project(car.x, car.z, w, h);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(car.yaw);
      ctx.fillStyle = car.driven ? '#e0a45a' : 'rgba(231,225,212,0.55)';
      ctx.fillRect(-1.7, -3.4, 3.4, 6.8);
      ctx.restore();
    }
    if (state.target) {
      const [tx, ty] = project(state.target.x, state.target.z, w, h);
      ctx.fillStyle = '#d4654a';
      ctx.beginPath();
      ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const [px, py] = project(state.x, state.z, w, h);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.yaw);
    ctx.fillStyle = '#e7e1d4';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  return {
    show,
    update(state, dt) {
      sms.textContent = state.message;
      meta.textContent = state.distance == null ? '' : `${state.distance} m`;
      pay.textContent = state.pay ? `${state.pay} €` : '';
      clock.textContent = state.clock;
      cash.textContent = `${state.cash} €`;
      cluster.hidden = !state.driving;
      if (state.driving) {
        const kmh = Math.round(Math.abs(state.speed) * 3.6);
        speed.textContent = String(kmh);
        if (state.speed > 0.6) gear.textContent = 'D';
        else if (state.speed < -0.6) gear.textContent = 'R';
        else gear.textContent = 'N';
        trackTime += dt;
        if (trackTime > 18) {
          trackTime = 0;
          track = (track + 1) % TRACKS.length;
        }
        radio.textContent = state.muted ? 'Son coupé' : TRACKS[track];
      }
      prompt.textContent = state.prompt;
      look.classList.toggle('hide', state.locked || !state.started || state.driving);
      drawMap(state);
      for (const place of state.places) {
        place.el.classList.toggle('on', place.id === state.targetId);
      }
    },
  };
}
