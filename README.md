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
3. **How to play**: a short animated lesson per control (U, R, D, aim, pickups). A pixel cube makes the move and a small arena shows what it does to the ship. Doing the move on your own cube ticks the lesson off and moves on to the next one. Then **Start game**.

Reset gyro is also in the HUD during a game.

## Develop

No build step: the repo is the plugin, served as static files.

```sh
npx serve --cors .
```

In acubemy → **Games & Plugins → Developer mode**, enter `http://localhost:3000`.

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
| `cube-view.js` | Pixel-art 3D cube for the orientation step and the tutorial; it can turn a layer |
| `game.js` | The game, drawn as pixel art (low-res canvas scaled up) |
| `sprites.js` | Pixel sprites (ships, pickups, icons) as text grids, and how to draw them |
| `tutorial.js` | The "How to play" lessons: cube and arena cinematics, "try it on your cube" |
| `main.js`, `index.html`, `style.css` | Setup modal, HUD, input wiring, gyro aim |
| `eslint.config.js` | Lint rules (`npm run lint`) |
