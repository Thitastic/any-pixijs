import { Application, Container } from 'pixi.js';
import { HomeScreen } from './screens/HomeScreen';
import { TestScreen } from './screens/TestScreen';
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

    let currentScreen: Container | null = null;
    let isTransitioning = false;

    async function switchScreen(createNext: () => Container & { init(): Promise<void> }) {
        if (isTransitioning) return;
        isTransitioning = true;
        try {
            const nextScreen = createNext();
            await nextScreen.init();

            if (currentScreen) {
                app.stage.removeChild(currentScreen);
                currentScreen.destroy();
            }

            currentScreen = nextScreen;
            app.stage.addChild(nextScreen);
        } finally {
            isTransitioning = false;
        }
    }

    const showHomeScreen = () =>
        switchScreen(() => new HomeScreen(app.ticker, {
            onOpenMainStage: () => { void showTestScreen(); },
        }));

    const showTestScreen = () =>
        switchScreen(() => new TestScreen(app.ticker, {
            onBack: () => { void showHomeScreen(); },
        }));

    await showHomeScreen();
    app.ticker.start();
}

main().catch(console.error);