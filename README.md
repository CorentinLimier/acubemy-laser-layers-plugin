# Laser Layers — acubemy plugin

Arena brawler for smart cubes with a gyroscope. Twist to move, tilt to aim, scavenge to survive.

| Input | Action |
| --- | --- |
| **U / U'** | move left / right |
| **R / R'** | move up / down |
| **D / D'** | fire the laser toward your aim (costs 1 ammo) |
| **Tilt the cube** like a plate | aim |

A setup modal opens first:

1. **Connect**: waits until a cube is connected in acubemy. A cube that sends no gyro data stops here:
   the game needs a gyroscope to aim.
2. **Orientation**: a live 3D cube shows how acubemy thinks the cube is held.
   Hold it white on top, green in front, and press **Reset gyro** if the picture doesn't match.
3. **How to play**: the controls, then **Start game**.

Reset gyro is also in the HUD during a game.

## Develop

No build step: the repo is the plugin, served as static files.

```sh
npx serve --cors .
```

In acubemy → **Games & Plugins → Developer mode**, enter `http://localhost:3000`.
Opened directly in a browser, `window.__laserLayers.game` is available in the console.

```sh
npm install      # dev tools only: ESLint
npm run lint
```

## Publish

Push to the default branch of a public GitHub repo: acubemy loads `index.html` (see `acubemy-plugin.json`) from it.

## Files

| File | Purpose |
| --- | --- |
| `cube.js` | Thin wrapper over the acubemy SDK (moves, device, gyro, stickers, reset gyro) |
| `cube-view.js` | Live 3D cube (CSS) for the orientation step |
| `game.js` | The game, drawn as pixel art (low-res canvas scaled up) |
| `sprites.js` | Pixel sprites (ships, pickups, icons) as text grids |
| `main.js`, `index.html`, `style.css` | Setup modal, HUD, input wiring, gyro aim |
| `eslint.config.js` | Lint rules (`npm run lint`) |
