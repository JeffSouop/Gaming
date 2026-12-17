const HELD = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export function createInput(canvas) {
  const down = new Set();
  const once = new Set();
  const state = { orbit: 0, mouseIdle: 10, locked: false };

  window.addEventListener('keydown', (event) => {
    if (HELD.includes(event.code)) event.preventDefault();
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    down.add(event.code);
    once.add(event.code);
  });

  window.addEventListener('keyup', (event) => {
    down.delete(event.code);
  });

  window.addEventListener('blur', () => {
    down.clear();
  });

  window.addEventListener('mousemove', (event) => {
    if (document.pointerLockElement !== canvas) return;
    state.orbit -= event.movementX * 0.0022;
    state.mouseIdle = 0;
  });

  document.addEventListener('pointerlockchange', () => {
    state.locked = document.pointerLockElement === canvas;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    state,
    has(code) {
      return down.has(code);
    },
    take(code) {
      if (!once.has(code)) return false;
      once.delete(code);
      return true;
    },
    clear() {
      once.clear();
    },
    endFrame() {
      once.clear();
    },
    forward() {
      return this.has('KeyW') || this.has('ArrowUp');
    },
    back() {
      return this.has('KeyS') || this.has('ArrowDown');
    },
    left() {
      return this.has('KeyA') || this.has('ArrowLeft');
    },
    right() {
      return this.has('KeyD') || this.has('ArrowRight');
    },
  };
}
