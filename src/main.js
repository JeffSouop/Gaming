import { loadLook } from './look.js';
import { createGame } from './game.js';

const canvas = document.getElementById('view');
const play = document.getElementById('play');
const error = document.getElementById('boot-error');

async function boot() {
  const look = await loadLook();
  const game = await createGame(canvas, look);
  play.disabled = false;
  play.textContent = 'Descendre sur le quai';

  const start = () => {
    play.blur();
    game.start();
  };

  

  play.addEventListener('click', start);
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Enter') start();
  });

  const loop = (now) => {
    game.frame(now);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

boot().catch((err) => {
  console.error(err);
  error.hidden = false;
  error.textContent = err instanceof Error ? err.message : 'Erreur de démarrage';
  play.textContent = "Ça ne s'allume pas";
});
