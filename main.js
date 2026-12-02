import { onDevice, onFacelets, onGyro, onMove, resetGyro, rotate } from "./cube.js";
import { createCubeView } from "./cube-view.js";
import { fillIcons } from "./sprites.js";
import { createTutorial } from "./tutorial.js";
import { Game, lerp } from "./game.js";

const $ = (sel) => document.querySelector(sel);

const canvas = $("#game-canvas");
const hud = $("#hud");
const setup = $("#setup");
const screenGameOver = $("#screen-gameover");
const btnRetry = $("#btn-retry");
const btnMenu = $("#btn-menu");
const btnHudResetGyro = $("#btn-hud-reset-gyro");
const btnResetGyro = $("#btn-reset-gyro");
const btnOrientNext = $("#btn-orient-next");
const orientStatus = $("#orient-status");
const vignetteHit = $("#vignette-hit");
const milestoneBanner = $("#milestone-banner");

const hpFill = $("#hp-fill");
const hudScore = $("#hud-score");
const hudWave = $("#hud-wave");
const hudKills = $("#hud-kills");
const ammoCount = $("#ammo-count");
const armorCount = $("#armor-count");
const pillAmmo = $("#pill-ammo");
const pillArmor = $("#pill-armor");
const finalScore = $("#final-score");
const finalBest = $("#final-best");
const finalWave = $("#final-wave");
const finalKills = $("#final-kills");

// Pixel icons in the HUD and the modal are the game's own sprites.
fillIcons(document);

/** Restart a CSS animation, even if it is still playing. */
function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

let lastShieldSeconds = 0;

const game = new Game(canvas, {
  onHp: (hp, maxHp) => {
    hpFill.style.width = `${Math.max(0, (hp / maxHp) * 100)}%`;
  },
  onScore: (score) => {
    hudScore.textContent = String(score);
  },
  onWave: (wave) => {
    hudWave.textContent = String(wave);
  },
  onKills: (kills) => {
    hudKills.textContent = String(kills);
  },
  onAmmo: (ammo) => {
    ammoCount.textContent = ammo > 0 ? String(ammo) : "EMPTY";
    pillAmmo.classList.toggle("empty", ammo <= 0);
    replay(pillAmmo, "pulse");
  },
  onShieldSeconds: (seconds) => {
    armorCount.textContent = seconds > 0 ? `${seconds}s` : "OFF";
    pillArmor.classList.toggle("active", seconds > 0);
    if (seconds > lastShieldSeconds) replay(pillArmor, "pulse"); // just picked up armor
    lastShieldSeconds = seconds;
  },
  onGameOver: (score, best, wave, kills) => {
    finalScore.textContent = String(score);
    finalBest.textContent = String(best);
    finalWave.textContent = String(wave);
    finalKills.textContent = String(kills);
    hud.classList.add("hidden");
    screenGameOver.classList.remove("hidden");
  },
  onMilestone: (text) => {
    milestoneBanner.textContent = text;
    replay(milestoneBanner, "show");
  },
  onPlayerHit: () => replay(vignetteHit, "flash"),
});

// --- Cube state ---
let device = { connected: false, deviceName: null, hasGyro: false };
let gyroSeen = false; // acubemy has sent at least one gyro sample
let lastQuat = { x: 0, y: 0, z: 0, w: 1 };

// acubemy may report hasGyro late: a gyro sample proves it too.
const hasGyro = () => device.hasGyro || gyroSeen;

// --- Setup modal: connect → orientation → how to play ---
// Laser Layers aims with the gyro, so a cube without one stops at the "nogyro" step.
let step = "connect";

function showStep(next) {
  step = next;
  const pill = step === "nogyro" ? "connect" : step;
  for (const el of setup.querySelectorAll("section[data-step]")) el.classList.toggle("hidden", el.dataset.step !== step);
  for (const el of setup.querySelectorAll("li[data-step]")) el.classList.toggle("active", el.dataset.step === pill);
  if (step === "orient") cubeView.setQuaternion(lastQuat);
  if (step === "howto") tutorial.start();
  else tutorial.stop();
  renderSetup();
}

/** Where the modal should be given the cube: none → connect, no gyro → nogyro, else orientation. */
function firstStep() {
  if (!device.connected) return "connect";
  return hasGyro() ? "orient" : "nogyro";
}

const setupOpen = () => !setup.classList.contains("hidden");

function openSetup() {
  screenGameOver.classList.add("hidden");
  hud.classList.add("hidden");
  setup.classList.remove("hidden");
  showStep(firstStep());
}

function renderSetup() {
  $("#nogyro-name").textContent = device.deviceName ?? "Your cube";
  renderOrientStatus();
}

// How far (degrees) the cube is from "white up, green front", per acubemy's gyro.
function angleFromHome(q) {
  return (2 * Math.acos(Math.min(1, Math.abs(q.w) / (Math.hypot(q.x, q.y, q.z, q.w) || 1))) * 180) / Math.PI;
}

function renderOrientStatus() {
  if (step !== "orient") return;
  if (!gyroSeen) {
    orientStatus.textContent = "Waiting for gyro data from acubemy…";
    orientStatus.className = "status-line";
    return;
  }
  const ok = angleFromHome(lastQuat) < 20;
  orientStatus.textContent = ok ? "✓ White on top, green in front: you're set" : "Not there yet: turn the cube, or reset the gyro";
  orientStatus.className = ok ? "status-line ok" : "status-line";
}

btnResetGyro.addEventListener("click", resetGyro);
btnHudResetGyro.addEventListener("click", resetGyro);
btnOrientNext.addEventListener("click", () => showStep("howto"));

// --- Game flow ---
function startGame() {
  tutorial.stop();
  setup.classList.add("hidden");
  screenGameOver.classList.add("hidden");
  // The HUD was hidden: showing it again would replay the last run's milestone banner.
  milestoneBanner.classList.remove("show");
  hud.classList.remove("hidden");
  resetAimSmoothing();
  game.startCountdown();
}

btnRetry.addEventListener("click", startGame);
btnMenu.addEventListener("click", openSetup);

// --- Gyro-based aim ---
// acubemy reports the orientation in Three.js's frame (Y up, +Z = green front toward the
// player, +X = red right), relative to the pose set by "reset gyro" (white up, green
// front). Tilting the cube like a tray tips its up axis: where that axis leans on the
// horizontal plane is the aim. Leaning right (+X) aims right; leaning toward the player
// (+Z) aims down the screen, leaning away (-Z) aims up.

let smoothedRaw = { x: 0, y: -1 }; // pre-sensitivity, smoothed tilt

const AIM_SENSITIVITY = 15;
const AIM_DEADZONE_RAW = 0.02; // filters sensor noise, independent of sensitivity
const AIM_SMOOTHING = 0.32; // fraction moved toward each new sample; lower = smoother but laggier

function resetAimSmoothing() {
  smoothedRaw = { x: 0, y: -1 };
}

const cubeView = createCubeView($("#cube-view"));
const tutorial = createTutorial($('section[data-step="howto"]'), { onBack: () => showStep("orient"), onStart: startGame });

onGyro((q) => {
  lastQuat = q;
  if (!gyroSeen) {
    gyroSeen = true;
    if (setupOpen() && step === "nogyro") showStep("orient");
  }
  if (setupOpen() && step === "orient") {
    cubeView.setQuaternion(q);
    renderOrientStatus();
  }
  tutorial.handleGyro(q);

  const [upX, , upZ] = rotate(q, [0, 1, 0]);
  smoothedRaw = {
    x: lerp(smoothedRaw.x, upX, AIM_SMOOTHING),
    y: lerp(smoothedRaw.y, upZ, AIM_SMOOTHING),
  };
  if (Math.hypot(smoothedRaw.x, smoothedRaw.y) < AIM_DEADZONE_RAW) return;
  game.setAim(smoothedRaw.x * AIM_SENSITIVITY, smoothedRaw.y * AIM_SENSITIVITY);
});

onFacelets((facelets) => cubeView.setFacelets(facelets));

// --- Cube connection, through acubemy ---
onDevice((d) => {
  device = d;
  if (!d.connected) gyroSeen = false;
  if (!setupOpen()) return; // in game: carry on
  // Before the game: follow the cube (connected or not, gyro or not).
  if (!d.connected || step === "connect" || step === "nogyro") showStep(firstStep());
  else renderSetup();
});

onMove((move) => {
  game.handleMove(move.letter, move.direction);
  tutorial.handleMove(move.letter, move.direction);
});

showStep(firstStep());
