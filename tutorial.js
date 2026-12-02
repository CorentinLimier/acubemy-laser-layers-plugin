import { rotate } from "./cube.js";
import { axisAngle, createCubeView, STICKER_COLORS } from "./cube-view.js";
import { drawSprite, fillIcons, pixel, spriteCanvases } from "./sprites.js";

// The "How to play" step: short looping cinematics, one per control. On the left, a pixel cube
// turns a layer; on the right, a little arena shows what that does to the ship. Under each one,
// "try it on your cube": doing the moves for real ticks them off, then the next lesson starts.
// A real move also takes over the arena for a few seconds (live mode): the player's own moves
// and tilt fly the ship, until they stop and the lesson's loop comes back.

const W = 96; // arena canvas pixels
const H = 64;
const ZOOM = 3; // screen pixels per canvas pixel, for both the arena and the cube
const TURN = 0.35; // seconds a quarter turn takes on screen
const SLIDE = 0.5; // seconds the ship takes to glide after a move
const LABEL = 1.1; // seconds a move's label stays up
const FADE = 0.2; // seconds of fade at each end of a loop

// Live mode: the game's physics, scaled to the little arena.
const LIVE_IMPULSE = 90; // arena pixels per second added by a move
const LIVE_DRAG = 4.6; // exponential velocity decay rate, as in the game
const LIVE_IDLE = 4; // seconds without input before the lesson's loop comes back
const PUSH = { U: [-1, 0], "U'": [1, 0], R: [0, -1], "R'": [0, 1] }; // same directions as the game
const TARGET_SPOTS = [
  [48, 10],
  [84, 22],
  [12, 14],
  [82, 52],
  [14, 50],
];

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
    start: [48, 40],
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
    start: [48, 44],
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
    start: [48, 44],
    targets: true,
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
    start: [44, 40],
    targets: true,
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
    start: [14, 40],
    pickups: true,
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
  const spr = spriteCanvases();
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
  const arenaCaption = $(".tut-arena-caption");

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
  let live = null; // live mode state, see startLive
  let realQuat = { x: 0, y: 0, z: 0, w: 1 }; // the player's cube, from the gyro
  let realLean = [0, 0]; // where its top leans: (right, toward the player)
  let wasLevel = false; // the cube has been held level since this lesson opened

  function show(i) {
    index = i;
    const scene = SCENES[i];
    startedAt = performance.now();
    tried = new Set();
    stopLive(startedAt);
    wasLevel = false;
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
    if (live && now / 1000 - live.last > LIVE_IDLE) stopLive(now);
    if (live) {
      drawLive(now / 1000);
      return;
    }
    const scene = SCENES[index];
    const t = ((now - startedAt) / 1000) % scene.duration;

    // The cube: its layer part-way through the scene's turns, and its lean.
    const face = scene.moves[0]?.move[0];
    const angle = scene.moves.reduce((sum, m) => sum + (isPrime(m.move) ? -1 : 1) * (Math.PI / 2) * easeInOut(progress(t, m.at, TURN)), 0);
    cube.setTurn(face, angle);
    if (scene.lean) cube.setQuaternion(leanQuat(scene.lean(t)));

    // The label of the move being made.
    const labels = [...scene.moves.map((m) => ({ at: m.at, text: m.move, face: m.move[0] })), ...(scene.labels ?? [])];
    // The newest label wins when two overlap.
    showLabel(labels.filter((l) => t >= l.at && t < l.at + LABEL).reduce((a, b) => (!a || b.at > a.at ? b : a), null));

    arena.clear();
    scene.draw(arena, t);
    cinema.style.opacity = String(clamp01(Math.min(t, scene.duration - t) / FADE));
  }

  function showLabel(label) {
    moveChip.classList.toggle("hidden", !label);
    if (!label) return;
    moveChip.textContent = label.text;
    moveChip.style.setProperty("--c", label.face ? STICKER_COLORS[label.face] : "var(--line)");
    moveChip.classList.toggle("dark-text", label.face === "U" || label.face === "D");
  }

  // ---- live mode: the player's own cube flies the arena ship ----

  function startLive(now) {
    const scene = SCENES[index];
    live = {
      x: scene.start[0],
      y: scene.start[1],
      vx: 0,
      vy: 0,
      facing: -Math.PI / 2,
      prev: now,
      last: now,
      turn: null, // the last real move: { move, at }
      shots: [], // { at, x, y, dx, dy }
      target: scene.targets ? { spot: 0, x: TARGET_SPOTS[0][0], y: TARGET_SPOTS[0][1], diedAt: -Infinity } : null,
      pickups: scene.pickups ? ["ammo", "shield", "heart"].map((kind, i) => ({ kind, x: 36 + 22 * i, y: 40, gotAt: null })) : [],
    };
    cinema.classList.add("live");
    arenaCaption.textContent = "YOUR SHIP · LIVE";
  }

  function stopLive(now) {
    live = null;
    startedAt = now; // the lesson's loop starts over
    cube.setQuaternion(leanQuat([0, 0]));
    cinema.classList.remove("live");
    arenaCaption.textContent = "YOUR SHIP";
  }

  function fire(now) {
    const [dx, dy] = [Math.cos(live.facing), Math.sin(live.facing)];
    live.shots.push({ at: now, x: live.x, y: live.y, dx, dy });
    const tg = live.target;
    if (!tg || now - tg.diedAt < 0.8) return;
    const [vx, vy] = [tg.x - live.x, tg.y - live.y];
    const along = vx * dx + vy * dy;
    if (along > 0 && Math.abs(vx * dy - vy * dx) < 8) tg.diedAt = now;
  }

  function drawLive(now) {
    const dt = Math.min(0.05, now - live.prev);
    live.prev = now;

    // Ship: the game's impulse-and-drag physics, kept inside the arena; aimed by the real tilt.
    const decay = Math.exp(-LIVE_DRAG * dt);
    live.vx *= decay;
    live.vy *= decay;
    live.x += live.vx * dt;
    live.y += live.vy * dt;
    if (live.x < 8 || live.x > W - 8) [live.x, live.vx] = [Math.min(W - 8, Math.max(8, live.x)), 0];
    if (live.y < 8 || live.y > H - 8) [live.y, live.vy] = [Math.min(H - 8, Math.max(8, live.y)), 0];
    if (Math.hypot(...realLean) > 0.1) live.facing = Math.atan2(realLean[1], realLean[0]);

    // Cube: the real orientation, and the layer just turned nudging the way it went.
    cube.setQuaternion(realQuat);
    const turn = live.turn;
    const p = turn ? progress(now, turn.at, 0.3) : 1;
    cube.setTurn(turn && p < 1 ? turn.move[0] : null, turn ? (isPrime(turn.move) ? -0.6 : 0.6) * Math.sin(Math.PI * p) : 0);
    showLabel(turn && now - turn.at < LABEL ? { text: turn.move, face: turn.move[0] } : null);

    arena.clear();
    const tg = live.target;
    if (tg) {
      const dead = now - tg.diedAt;
      if (dead < 0.8) arena.sparkle(tg.x, tg.y, dead, "chaser");
      else {
        if (tg.diedAt > -Infinity) {
          // Shot: respawn somewhere else, away from the ship.
          tg.spot = (tg.spot + 1) % TARGET_SPOTS.length;
          if (Math.hypot(TARGET_SPOTS[tg.spot][0] - live.x, TARGET_SPOTS[tg.spot][1] - live.y) < 20) tg.spot = (tg.spot + 1) % TARGET_SPOTS.length;
          [tg.x, tg.y] = TARGET_SPOTS[tg.spot];
          tg.diedAt = -Infinity;
        }
        arena.enemy("chaser", tg.x, tg.y, now, {});
      }
    }
    for (const pk of live.pickups) {
      if (pk.gotAt === null && Math.hypot(pk.x - live.x, pk.y - live.y) < 9) pk.gotAt = now;
      if (pk.gotAt === null) arena.pickup(pk.kind, pk.x, pk.y, now);
      else arena.sparkle(pk.x, pk.y, now - pk.gotAt, pk.kind);
      arena.light(pk.kind, pk.gotAt !== null);
    }
    // All collected: put them back after a moment.
    if (live.pickups.length && live.pickups.every((pk) => pk.gotAt !== null && now - pk.gotAt > 2)) for (const pk of live.pickups) pk.gotAt = null;
    live.shots = live.shots.filter((s) => now - s.at < 0.3);
    for (const s of live.shots) arena.laser(s.x, s.y, s.dx, s.dy, now - s.at);
    const shield = live.pickups.find((pk) => pk.kind === "shield");
    arena.ship(live.x, live.y, now, [], live.facing, { shield: !!shield && shield.gotAt !== null && now - shield.gotAt < 3 });
    cinema.style.opacity = "1";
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
    advanceTimer = setTimeout(() => index === from && frame && show(index + 1), 2000); // time to see the move land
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
    /** A real move on the player's cube: ticks the lesson's try, and flies the arena ship. */
    handleMove(letter, direction) {
      if (!frame) return;
      const move = letter + (direction ? "'" : "");
      markTried(letter === "D" ? "D" : move);
      if (!PUSH[move] && letter !== "D") return;
      const now = performance.now() / 1000;
      if (!live) startLive(now);
      live.last = now;
      live.turn = { move, at: now };
      if (PUSH[move]) {
        live.vx += PUSH[move][0] * LIVE_IMPULSE;
        live.vy += PUSH[move][1] * LIVE_IMPULSE;
      } else fire(now);
    },
    /**
     * The real cube's orientation. A clear lean ticks off "Tilt", but only one that starts
     * after the lesson opened: the cube must have been level first. In the Aim lesson,
     * leaning also takes over the arena.
     */
    handleGyro(q) {
      realQuat = q;
      const [x, , z] = rotate(q, [0, 1, 0]);
      realLean = [x, z];
      if (!frame) return;
      const amount = Math.hypot(x, z);
      if (amount < 0.15) wasLevel = true;
      else if (wasLevel && amount > 0.35) markTried("Tilt");
      if (amount > 0.15 && SCENES[index].tries.includes("Tilt")) {
        const now = performance.now() / 1000;
        if (!live) startLive(now);
        live.last = now;
      }
    },
  };
}
