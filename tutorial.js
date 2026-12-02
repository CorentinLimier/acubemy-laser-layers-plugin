import { rotate } from "./cube.js";
import { axisAngle, createCubeView, STICKER_COLORS } from "./cube-view.js";
import { drawSprite, fillIcons, pixel, spriteCanvas } from "./sprites.js";

// The "How to play" step: short looping cinematics, one per control. On the left, a pixel cube
// turns a layer; on the right, a little arena shows what that does to the ship. Under each one,
// "try it on your cube": doing the moves for real ticks them off, then the next lesson starts.

const W = 96; // arena canvas pixels
const H = 64;
const ZOOM = 3; // screen pixels per canvas pixel, for both the arena and the cube
const TURN = 0.35; // seconds a quarter turn takes on screen
const SLIDE = 0.5; // seconds the ship takes to glide after a move
const LABEL = 1.1; // seconds a move's label stays up
const FADE = 0.2; // seconds of fade at each end of a loop

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const progress = (t, at, dur) => clamp01((t - at) / dur);
const easeOut = (p) => 1 - (1 - p) ** 3;
const easeInOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
/** When a move's turn is over: that's when the game acts on it. */
const done = (m) => m.at + TURN;

// ---- the lessons ----
// moves: the turns the cube makes; `push` is how far (arena pixels) the move sends the ship.
// tries: what the player does on the real cube to tick the lesson off ("D" accepts D and D').

const SCENES = [
  {
    tab: "U",
    title: "Turn U to slide",
    text: "The ship follows the front row of the layer you turn: <b>U</b> slides it left, <b>U'</b> slides it right.",
    tries: ["U", "U'"],
    duration: 4.2,
    moves: [
      { at: 0.5, move: "U", push: [-26, 0] },
      { at: 2.3, move: "U'", push: [26, 0] },
    ],
    draw(a, t) {
      a.ship(48, 40, t, this.moves);
    },
  },
  {
    tab: "R",
    title: "Turn R to fly up and down",
    text: "Same with the right layer: <b>R</b> pushes the ship up, <b>R'</b> pushes it down. It drifts and slows down on its own, so keep turning.",
    tries: ["R", "R'"],
    duration: 4.2,
    moves: [
      { at: 0.5, move: "R", push: [0, -20] },
      { at: 2.3, move: "R'", push: [0, 20] },
    ],
    draw(a, t) {
      a.ship(48, 44, t, this.moves);
    },
  },
  {
    tab: "D",
    title: "Turn D to fire",
    text: "Turn the bottom layer, <b>either way</b>, to fire your laser. It destroys every ship in its path, and each shot costs one <b>ammo</b> (the yellow bars).",
    tries: ["D"],
    duration: 4.4,
    moves: [
      { at: 0.5, move: "D" },
      { at: 2.4, move: "D'" },
    ],
    draw(a, t) {
      const [first, second] = this.moves.map(done);
      a.enemy("chaser", 48, 11, t, { until: first });
      a.enemy("shooter", 48, 10, t, { from: 1.5, until: second });
      a.laser(48, 44, 0, -1, t - first);
      a.laser(48, 44, 0, -1, t - second);
      a.ship(48, 44, t);
      a.ammo(3 - this.moves.filter((m) => t >= done(m)).length);
    },
  },
  {
    tab: "AIM",
    title: "Tilt to aim",
    text: "Tilt the cube like a tray: the laser fires the way it leans. Lean it right to shoot right, away from you to shoot up.",
    tries: ["Tilt"],
    duration: 5.4,
    moves: [
      { at: 1.45, move: "D" },
      { at: 3.25, move: "D'" },
    ],
    labels: [
      { at: 0.4, text: "TILT ▸" },
      { at: 2.2, text: "TILT ▴" },
    ],
    // How the cube leans over time, as (right, toward the player) on the horizontal plane.
    lean(t) {
      const keys = [
        [0.4, [0, 0]],
        [1.0, [0.55, 0]],
        [2.2, [0.55, 0]],
        [2.8, [0, -0.55]],
        [4.3, [0, -0.55]],
        [4.8, [0, 0]],
      ];
      if (t <= keys[0][0]) return keys[0][1];
      for (let i = 1; i < keys.length; i++) {
        const [t1, v1] = keys[i];
        const [t0, v0] = keys[i - 1];
        if (t <= t1) {
          const p = easeInOut((t - t0) / (t1 - t0));
          return [v0[0] + (v1[0] - v0[0]) * p, v0[1] + (v1[1] - v0[1]) * p];
        }
      }
      return keys[keys.length - 1][1];
    },
    draw(a, t) {
      const [lx, lz] = this.lean(t);
      const aim = Math.hypot(lx, lz) > 0.05 ? [lx, lz] : [0, -1];
      const [first, second] = this.moves.map(done);
      a.enemy("chaser", 84, 40, t, { until: first });
      a.enemy("chaser", 44, 9, t, { until: second });
      a.laser(44, 40, 1, 0, t - first);
      a.laser(44, 40, 0, -1, t - second);
      a.ship(44, 40, t, [], Math.atan2(aim[1], aim[0]));
    },
  },
  {
    tab: "BONUS",
    title: "Fly over pickups",
    text: `Fly over them to collect them. Repairs are dropped by some of the ships you destroy.
      <span class="pickup-legend">
        <span data-pickup="ammo"><img class="icon" data-icon="ammo" alt="" /><b>AMMO</b>+2 shots</span>
        <span data-pickup="shield"><img class="icon" data-icon="shield" alt="" /><b>SHIELD</b>3 s, no damage</span>
        <span data-pickup="heart"><img class="icon" data-icon="heart" alt="" /><b>REPAIR</b>+10 hull</span>
      </span>`,
    tries: [],
    duration: 4.6,
    moves: [
      { at: 0.4, move: "U'", push: [22, 0] },
      { at: 1.4, move: "U'", push: [22, 0] },
      { at: 2.4, move: "U'", push: [22, 0] },
    ],
    draw(a, t) {
      // Each pickup is collected as the ship arrives on it.
      const got = this.moves.map((m) => done(m) + SLIDE * 0.5);
      ["ammo", "shield", "heart"].forEach((kind, i) => {
        const x = 36 + 22 * i;
        if (t < got[i]) a.pickup(kind, x, 40, t);
        else a.sparkle(x, 40, t - got[i], kind);
        a.light(kind, t >= got[i]);
      });
      a.ship(14, 40, t, this.moves, -Math.PI / 2, { shield: t >= got[1] });
      a.ammo(t >= got[0] ? 3 : 1);
      a.hull(t >= got[2] ? 0.8 : 0.6);
    },
  },
];

// ---- the arena: what one frame of a lesson draws ----

const STARS = Array.from({ length: 36 }, (_, i) => {
  const r = (n) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1; // fixed pseudo-random
  return { x: Math.floor(r(1) * W), y: Math.floor(r(2) * H), color: r(3) > 0.7 ? "#8d87c9" : "#3b2a7a" };
});

function createArena(canvas, root) {
  const ctx = canvas.getContext("2d");
  const spr = Object.fromEntries(
    ["player", "flameA", "flameB", "chaser", "shooter", "ammo", "shield", "heart"].map((n) => [n, spriteCanvas(n)])
  );
  const dot = (x, y, color, size) => pixel(ctx, x, y, color, size);
  // Where the ship is (before or after it glides) as the moves push it around.
  const shipAt = (x, y, t, moves) =>
    moves.reduce(
      ([sx, sy], m) => {
        const p = easeOut(progress(t, done(m), SLIDE));
        return m.push ? [sx + m.push[0] * p, sy + m.push[1] * p] : [sx, sy];
      },
      [x, y]
    );

  return {
    clear() {
      ctx.fillStyle = "#07060f";
      ctx.fillRect(0, 0, W, H);
      for (const s of STARS) dot(s.x, s.y, s.color);
    },

    ship(x0, y0, t, moves = [], facing = -Math.PI / 2, { shield = false } = {}) {
      const [x, y] = shipAt(x0, y0, t, moves);
      // Speed lines behind the ship while it glides.
      for (const m of moves) {
        const p = progress(t, done(m), SLIDE);
        if (!m.push || p <= 0 || p >= 0.7) continue;
        const [dx, dy] = m.push.map((v) => v / Math.hypot(...m.push));
        for (const side of [-4, 0, 4]) {
          for (let d = 9; d < 15; d++) dot(x - dx * d - dy * side, y - dy * d + dx * side, "#1d6fa3");
        }
      }
      // Aim: a dotted line from the nose, ending in a small cross, like in the game.
      const [fx, fy] = [Math.cos(facing), Math.sin(facing)];
      for (let d = 11; d <= 17; d += 3) dot(x + fx * d, y + fy * d, "#ffe14d");
      dot(x + fx * 21, y + fy * 21, "#ffffff");
      for (const [cx, cy] of [
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 2],
      ])
        dot(x + fx * 21 + cx, y + fy * 21 + cy, "#ffe14d");
      const flame = Math.floor(t * 11) % 2 ? spr.flameA : spr.flameB;
      drawSprite(ctx, spr.player, x, y, facing + Math.PI / 2, flame);
      if (shield && Math.floor(t * 8) % 4) {
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2 + t * 1.6;
          dot(x + Math.cos(a) * 11, y + Math.sin(a) * 11, i % 4 ? "#3d8bff" : "#9ef6ff");
        }
      }
    },

    /** An enemy, from `from` (sliding in from above) until it is shot at `until` (then it explodes). */
    enemy(kind, x, y, t, { from = -1, until = Infinity }) {
      if (t < from) return;
      if (t >= until) {
        this.sparkle(x, y, t - until, kind);
        return;
      }
      const yy = y - 20 * (1 - easeOut(progress(t, from, 0.4)));
      drawSprite(ctx, spr[kind], x, yy + (kind === "shooter" && Math.floor(t * 4) % 2 ? 1 : 0));
    },

    pickup(kind, x, y, t) {
      drawSprite(ctx, spr[kind], x, y + (Math.floor(t * 4.5) % 2 ? 1 : 0));
    },

    /** A burst of pixels `age` seconds after something blew up or was picked up. */
    sparkle(x, y, age, kind) {
      if (age < 0 || age > 0.6) return;
      const colors = {
        chaser: ["#ff2d4d", "#ff9a1f"],
        shooter: ["#c04dff", "#ff9a1f"],
        ammo: ["#ffe14d", "#ffffff"],
        shield: ["#3d8bff", "#9ef6ff"],
        heart: ["#ff4f7a", "#ffb3c6"],
      }[kind];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + i * 0.7;
        const r = age * 36 * (0.6 + (i % 3) * 0.25);
        dot(x + Math.cos(a) * r, y + Math.sin(a) * r, colors[i % 2], age < 0.25 ? 2 : 1);
      }
    },

    /** The laser from (x, y) along (dx, dy), `age` seconds after the shot. */
    laser(x, y, dx, dy, age) {
      if (age < 0 || age > 0.25) return;
      const fresh = age < 0.12;
      for (let d = 0; d < 110; d++) dot(x + dx * d, y + dy * d, fresh ? "#ff9a1f" : "#ffe14d", fresh ? 4 : 2);
      if (fresh) for (let d = 0; d < 110; d++) dot(x + dx * d, y + dy * d, "#ffffff", 2);
    },

    /** Ammo left, as yellow bars in the bottom-left corner. */
    ammo(n) {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = "#ffe14d";
        ctx.fillRect(3 + i * 4, H - 8, 2, 5);
      }
    },

    /** The hull bar in the top-left corner. */
    hull(fraction) {
      ctx.fillStyle = "#3b2a7a";
      ctx.fillRect(3, 3, 24, 3);
      ctx.fillStyle = "#ff4f7a";
      ctx.fillRect(3, 3, Math.round(24 * fraction), 3);
    },

    /** Highlight a pickup in the lesson's legend once the ship has it. */
    light(kind, on) {
      root.querySelector(`[data-pickup="${kind}"]`)?.classList.toggle("lit", on);
    },
  };
}

// ---- the step itself ----

/** The quaternion leaning the cube's top toward (right, toward the player) by that many radians. */
function leanQuat([lx, lz]) {
  const angle = Math.hypot(lx, lz);
  return angle ? axisAngle([lz / angle, 0, -lx / angle], angle) : { x: 0, y: 0, z: 0, w: 1 };
}

const isPrime = (move) => move.endsWith("'");

/** Wire the "How to play" step inside `root`. onBack leaves it backwards, onStart starts the game. */
export function createTutorial(root, { onBack, onStart }) {
  const $ = (sel) => root.querySelector(sel);
  const tabs = $(".tut-tabs");
  const cinema = $(".cinema");
  const moveChip = $(".tut-move");
  const title = $(".tut-title");
  const text = $(".tut-text");
  const tryList = $(".tut-try-list");
  const tryBox = $(".tut-try");
  const btnBack = $(".tut-back");
  const btnNext = $(".tut-next");
  const btnSkip = $(".tut-skip");

  const canvas = $(".tut-arena");
  canvas.width = W;
  canvas.height = H;
  canvas.style.width = `${W * ZOOM}px`;
  canvas.style.height = `${H * ZOOM}px`;
  const arena = createArena(canvas, root);
  const cube = createCubeView($(".tut-cube"), { scale: ZOOM, yaw: -0.55 });

  tabs.innerHTML = SCENES.map((s, i) => `<li><button data-scene="${i}">${s.tab}</button></li>`).join("");
  tabs.addEventListener("click", (e) => {
    const i = e.target.closest("[data-scene]")?.dataset.scene;
    if (i !== undefined) show(Number(i));
  });

  let index = 0;
  let startedAt = 0;
  let frame = 0;
  let tried = new Set();
  let advanceTimer = 0;

  function show(i) {
    index = i;
    const scene = SCENES[i];
    startedAt = performance.now();
    tried = new Set();
    clearTimeout(advanceTimer);
    for (const b of tabs.querySelectorAll("button")) b.classList.toggle("active", Number(b.dataset.scene) === i);
    title.textContent = scene.title;
    text.innerHTML = scene.text;
    fillIcons(text);
    tryBox.classList.toggle("hidden", !scene.tries.length);
    tryBox.classList.remove("all-done");
    tryList.innerHTML = scene.tries.map((m) => `<span class="try-chip" data-try="${m}">${m}</span>`).join("");
    const last = i === SCENES.length - 1;
    btnNext.textContent = last ? "▶ START GAME" : "Next ▸";
    btnSkip.classList.toggle("hidden", last);
    cube.setQuaternion(leanQuat([0, 0]));
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const scene = SCENES[index];
    const t = ((now - startedAt) / 1000) % scene.duration;

    // The cube: its layer part-way through the scene's turns, and its lean.
    const face = scene.moves[0]?.move[0];
    const angle = scene.moves.reduce((sum, m) => sum + (isPrime(m.move) ? -1 : 1) * (Math.PI / 2) * easeInOut(progress(t, m.at, TURN)), 0);
    cube.setTurn(face, angle);
    if (scene.lean) cube.setQuaternion(leanQuat(scene.lean(t)));

    // The label of the move being made.
    const labels = [...scene.moves.map((m) => ({ at: m.at, text: m.move, face: m.move[0] })), ...(scene.labels ?? [])];
    const label = labels.filter((l) => t >= l.at && t < l.at + LABEL).pop();
    moveChip.classList.toggle("hidden", !label);
    if (label) {
      moveChip.textContent = label.text;
      moveChip.style.setProperty("--c", label.face ? STICKER_COLORS[label.face] : "var(--line)");
      moveChip.classList.toggle("dark-text", label.face === "U" || label.face === "D");
    }

    arena.clear();
    scene.draw(arena, t);
    cinema.style.opacity = String(clamp01(Math.min(t, scene.duration - t) / FADE));
  }

  /** Tick off a try; once the lesson's are all done, move on to the next lesson. */
  function markTried(name) {
    const scene = SCENES[index];
    if (!scene.tries.includes(name) || tried.has(name)) return;
    tried.add(name);
    $(`[data-try="${name}"]`)?.classList.add("done");
    if (tried.size < scene.tries.length) return;
    tryBox.classList.add("all-done");
    const from = index;
    advanceTimer = setTimeout(() => index === from && frame && show(index + 1), 1200);
  }

  btnBack.addEventListener("click", () => (index ? show(index - 1) : onBack()));
  btnNext.addEventListener("click", () => (index < SCENES.length - 1 ? show(index + 1) : onStart()));
  btnSkip.addEventListener("click", onStart);

  return {
    /** Start from the first lesson. */
    start() {
      show(0);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      clearTimeout(advanceTimer);
    },
    /** A real move on the player's cube. */
    handleMove(letter, direction) {
      if (frame) markTried(letter === "D" ? "D" : letter + (direction ? "'" : ""));
    },
    /** The real cube's orientation: a clear lean ticks off "Tilt". */
    handleGyro(q) {
      const [x, , z] = rotate(q, [0, 1, 0]);
      if (frame && Math.hypot(x, z) > 0.35) markTried("Tilt");
    },
  };
}
