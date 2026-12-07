import { Application } from 'pixi.js';
import { HomeScreen } from './screens/HomeScreen';
import './style.css';

const GAME_WIDTH = 1920;
const GAME_HEIGHT = 1080;

async function main() {
    const app = new Application();
    await app.init({
        width: GAME_WIDTH, height: GAME_HEIGHT,
        background: '#000000', antialias: true,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
    });
    const container = document.createElement('div');
    container.id = 'game-container';
    document.body.appendChild(container);
    container.appendChild(app.canvas);
    function resize() {
        const scale = Math.min(window.innerWidth / GAME_WIDTH, window.innerHeight / GAME_HEIGHT);
        app.canvas.style.width = `${GAME_WIDTH * scale}px`;
        app.canvas.style.height = `${GAME_HEIGHT * scale}px`;
    }
    window.addEventListener('resize', resize);
    resize();
    const homeScreen = new HomeScreen(app.ticker);
    await homeScreen.init();
    app.stage.addChild(homeScreen);
    app.ticker.start();
}
main().catch(console.error);
