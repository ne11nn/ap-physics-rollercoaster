import './styles.css';
import { Game } from './app';
import { getLevel } from './levels/registry';

const mount = document.getElementById('app')!;
mount.textContent = '';
const game = new Game(mount);
game.load(getLevel(1));
game.start();
