import './styles.css';
import { Game } from './app';
import { getLevel } from './levels/registry';

const mount = document.getElementById('app')!;
mount.textContent = '';
const game = new Game(mount);
game.load(getLevel(1));
game.start();
// Debug-only: expose the Game instance on window for headless smoke tests
// (playwright drives the gizmo by projecting handle world-position to screen).
(window as unknown as Record<string, unknown>)['__game'] = game;
