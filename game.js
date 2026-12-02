import { spriteCanvas } from "./sprites.js";

// Pixel art: the canvas is drawn at 1/PX resolution and scaled up without smoothing.
// Game logic stays in screen pixels; only drawing converts to game pixels.
const PX = 2;

const MAX_SPEED = 760;
const DRAG_PER_SEC = 4.6; // exponential velocity decay rate
const MOVE_IMPULSE = 480;

const ATTACK_SAFETY_CD = 150;
const ARMOR_DURATION = 3000;
const BEAM_HALF_WIDTH = 16;
const LASER_VISUAL_MS = 220;

const MAX_PICKUPS = 6;
const PICKUP_SPAWN_MIN = 4200;
const PICKUP_SPAWN_JITTER = 1600;
const AMMO_PER_PICKUP = 2;

const START_AMMO = 3;

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function len(v) {
  return Math.hypot(v.x, v.y);
}
function norm(v) {
  const l = len(v) || 1;
  return { x: v.x / l, y: v.y / l };
}

/**
 * Movement mapping: U (top layer) steers left/right, R steers up/down.
 * U  (CW,  "U")  -> left    U' (CCW, "U'") -> right
 * R  (CW,  "R")  -> up      R' (CCW, "R'") -> down
 * D or D' fires a laser toward the current aim (consumes ammo) — either
 * direction does the exact same thing. Armor pickups grant an instant 3s
 * shield on collection, no button needed. L and F/B are unused.
 */
const MOVE_VECTORS = {
  U: [
    { x: -1, y: 0 },
    { x: 1, y: 0 },
  ], // [CW, CCW]
  R: [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
  ],
};

export class Game {
  canvas;
  ctx;
  cb;
  cssW = 0;
  cssH = 0;
  stars = [];
  ring = [];

  state = "idle";
  player;
  enemies = [];
  projectiles = [];
  orbs = [];
  pickups = [];
  laserBeam = null;
  particles = [];
  floats = [];
  enemyId = 0;
  pickupId = 0;

  wave = 1;
  kills = 0;
  scoreFloat = 0;
  runStartAt = 0;
  waveStartAt = 0;
  nextSpawnAt = 0;
  nextPickupAt = 0;

  shakeUntil = 0;
  shakeMag = 0;

  countdownValue = 3;
  countdownNextAt = 0;

  rafHandle = 0;
  lastFrameTime = 0;
  lastReportedShieldSeconds = -1;

  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    this.ctx = ctx;
    this.cb = callbacks;
    this.spr = Object.fromEntries(
      ["player", "flameA", "flameB", "chaser", "shooter", "ammo", "shield", "heart"].map((n) => [n, spriteCanvas(n)])
    );
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  /** Best score of this session (kept until the plugin is closed) */
  static highScore = 0;

  get currentState() {
    return this.state;
  }

  /** Debug/testing helper */
  debugState() {
    return {
      hp: this.player?.hp,
      ammo: this.player?.ammo,
      shieldSecondsLeft: this.player ? Math.max(0, Math.ceil((this.player.invulnerableUntil - performance.now()) / 1000)) : 0,
      score: Math.floor(this.scoreFloat),
      wave: this.wave,
      kills: this.kills,
      enemyCount: this.enemies.length,
      pickupCount: this.pickups.length,
      pickups: this.pickups.map((pk) => ({ kind: pk.kind, x: pk.x, y: pk.y })),
      playerPos: this.player ? { x: this.player.x, y: this.player.y } : null,
      nearestEnemy: this.nearestEnemy(),
    };
  }

  /** Debug/testing helper: grant resources without waiting on pickup RNG */
  debugGrant(ammo, shieldSeconds) {
    if (!this.player) return;
    this.player.ammo += ammo;
    this.cb.onAmmo?.(this.player.ammo);
    if (shieldSeconds > 0) {
      this.player.invulnerableUntil = performance.now() + shieldSeconds * 1000;
    }
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.cssW = rect?.width ?? window.innerWidth;
    this.cssH = rect?.height ?? window.innerHeight;
    this.canvas.width = Math.ceil(this.cssW / PX);
    this.canvas.height = Math.ceil(this.cssH / PX);
    this.canvas.style.width = `${this.canvas.width * PX}px`;
    this.canvas.style.height = `${this.canvas.height * PX}px`;
    this.makeBackdrop();
    if (this.state === "idle") this.render(performance.now());
  }

  /** Stars and the arena ring, in game pixels, recomputed when the size changes. */
  makeBackdrop() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const tones = ["#2b2550", "#4a4380", "#8d87c9", "#e6e8ff"];
    this.stars = Array.from({ length: Math.round((w * h) / 360) }, () => ({
      x: Math.floor(Math.random() * w),
      y: Math.floor(Math.random() * h),
      color: tones[Math.floor(Math.random() ** 2.2 * tones.length)],
      twinkle: Math.random() < 0.08 ? Math.random() * 6 : -1,
    }));
    const c = this.center;
    const cx = Math.round(c.x / PX);
    const cy = Math.round(c.y / PX);
    const r = Math.round(this.arenaRadius / PX);
    const seen = new Set();
    this.ring = [];
    const steps = Math.ceil(2 * Math.PI * r * 2);
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      for (const [rr, outer] of [
        [r, false],
        [r + 3, true],
      ]) {
        const x = Math.round(cx + Math.cos(a) * rr);
        const y = Math.round(cy + Math.sin(a) * rr);
        const key = `${x},${y},${outer}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (outer && (x + y) % 3 !== 0) continue; // dotted outer ring
        this.ring.push({ x, y, outer });
      }
    }
  }

  get width() {
    return this.cssW;
  }
  get height() {
    return this.cssH;
  }
  get center() {
    return { x: this.width / 2, y: this.height / 2 };
  }
  get arenaRadius() {
    return Math.min(this.width, this.height) * 0.44;
  }

  startCountdown() {
    this.reset();
    this.state = "countdown";
    this.countdownValue = 3;
    this.countdownNextAt = performance.now() + 700;
    this.cb.onState?.(this.state);
    this.loop(performance.now());
  }

  reset() {
    const c = this.center;
    this.player = {
      x: c.x,
      y: c.y,
      vx: 0,
      vy: 0,
      radius: 16,
      hp: 100,
      maxHp: 100,
      facing: { x: 0, y: -1 },
      invulnerableUntil: 0,
      ammo: START_AMMO,
      nextAttackAt: 0,
    };
    this.enemies = [];
    this.projectiles = [];
    this.orbs = [];
    this.pickups = [];
    this.laserBeam = null;
    this.particles = [];
    this.floats = [];
    this.wave = 1;
    this.kills = 0;
    this.scoreFloat = 0;
    this.nextSpawnAt = 0;
    this.nextPickupAt = 1500;
    this.lastReportedShieldSeconds = -1;
    this.cb.onHp?.(this.player.hp, this.player.maxHp);
    this.cb.onScore?.(0);
    this.cb.onWave?.(this.wave);
    this.cb.onKills?.(0);
    this.cb.onAmmo?.(this.player.ammo);
    this.cb.onShieldSeconds?.(0);
  }

  stop() {
    this.state = "idle";
    cancelAnimationFrame(this.rafHandle);
  }

  nearestEnemy() {
    let best = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  /** Set where the player is aiming (from the gyro tilt), as a direction vector */
  setAim(x, y) {
    if (!this.player) return;
    const l = Math.hypot(x, y);
    if (l < 0.001) return;
    this.player.facing = { x: x / l, y: y / l };
  }

  /** Feed a cube move into the game */
  handleMove(letter, direction, timestamp) {
    if (this.state !== "playing") return;
    const now = timestamp || performance.now();

    const moveVectors = MOVE_VECTORS[letter];
    if (moveVectors) {
      const dir = moveVectors[direction];
      this.player.vx += dir.x * MOVE_IMPULSE;
      this.player.vy += dir.y * MOVE_IMPULSE;
      this.cb.onAction?.("move");
      return;
    }

    if (letter === "D") {
      // D and D' are the exact same action — direction is ignored.
      this.fireLaser(now);
      return;
    }
  }

  fireLaser(now) {
    const p = this.player;
    if (p.ammo <= 0 || now < p.nextAttackAt) {
      this.cb.onAction?.("empty");
      return;
    }
    p.nextAttackAt = now + ATTACK_SAFETY_CD;
    p.ammo--;
    this.cb.onAmmo?.(p.ammo);
    this.cb.onAction?.("attack");

    const facing = norm(p.facing);
    const c = this.center;
    const r = this.arenaRadius;
    const ocx = p.x - c.x;
    const ocy = p.y - c.y;
    const b = 2 * (ocx * facing.x + ocy * facing.y);
    const cc = ocx * ocx + ocy * ocy - r * r;
    const disc = Math.max(0, b * b - 4 * cc);
    const t = (-b + Math.sqrt(disc)) / 2;
    const endX = p.x + facing.x * t;
    const endY = p.y + facing.y * t;

    this.laserBeam = { x1: p.x, y1: p.y, x2: endX, y2: endY, expiresAt: now + LASER_VISUAL_MS };
    this.shake(120, 6);
    this.spawnParticles(p.x + facing.x * 24, p.y + facing.y * 24, "#ffe14d", 14);

    for (const e of [...this.enemies]) {
      const vx = e.x - p.x;
      const vy = e.y - p.y;
      const tProj = vx * facing.x + vy * facing.y;
      if (tProj < -e.radius) continue;
      const perpX = vx - facing.x * tProj;
      const perpY = vy - facing.y * tProj;
      const perpDist = Math.hypot(perpX, perpY);
      if (perpDist <= BEAM_HALF_WIDTH + e.radius) {
        this.spawnFloatText(e.x, e.y - 20, "ZAP", "#ffe14d");
        this.killEnemy(e);
      }
    }
  }

  killEnemy(e) {
    this.enemies = this.enemies.filter((x) => x !== e);
    this.kills++;
    this.scoreFloat += 20 + this.wave * 3;
    this.cb.onKills?.(this.kills);
    this.cb.onScore?.(Math.floor(this.scoreFloat));
    this.spawnParticles(e.x, e.y, e.type === "shooter" ? "#c04dff" : "#ff2d4d", 10);
    this.spawnParticles(e.x, e.y, "#ff9a1f", 8);
    if (Math.random() < 0.16) {
      this.orbs.push({ x: e.x, y: e.y, heal: 10, life: 9000 });
    }
    [10, 25, 50, 100, 200].forEach((m) => {
      if (this.kills === m) {
        this.cb.onMilestone?.(`${m} KILLS!`);
        this.shake(140, 5);
      }
    });
  }

  shake(durationMs, magnitude) {
    this.shakeUntil = performance.now() + durationMs;
    this.shakeMag = Math.max(this.shakeMag, magnitude);
  }

  spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 220;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 350 + Math.random() * 300,
        color,
        size: 2 + Math.random() * 3.5,
      });
    }
  }

  spawnFloatText(x, y, text, color) {
    this.floats.push({ x, y, text, color, life: 0, maxLife: 550 });
  }

  spawnEnemy(now) {
    if (this.enemies.length >= 40) return;
    const angle = Math.random() * Math.PI * 2;
    const c = this.center;
    const r = this.arenaRadius + 50;
    const x = c.x + Math.cos(angle) * r;
    const y = c.y + Math.sin(angle) * r;

    const w = this.wave;
    // Shooters from wave 2, more often each wave: 12%, 17%, 22%… up to 32%.
    const canShoot = w >= 2 && Math.random() < Math.min(0.32, 0.12 + 0.05 * (w - 2));
    const type = canShoot ? "shooter" : "chaser";

    if (type === "chaser") {
      this.enemies.push({
        id: this.enemyId++,
        type,
        x,
        y,
        hp: 22 + w * 5,
        maxHp: 22 + w * 5,
        speed: Math.min(230, 85 + w * 7),
        radius: 15,
        contactTickAt: 0,
        nextShotAt: 0,
        knockVx: 0,
        knockVy: 0,
        spawnGraceUntil: now + 200,
      });
    } else {
      this.enemies.push({
        id: this.enemyId++,
        type,
        x,
        y,
        hp: 16 + w * 4,
        maxHp: 16 + w * 4,
        speed: Math.min(120, 50 + w * 4),
        radius: 13,
        contactTickAt: 0,
        nextShotAt: now + 900 + Math.random() * 600,
        knockVx: 0,
        knockVy: 0,
        spawnGraceUntil: now + 200,
      });
    }
  }

  spawnPickup(now) {
    if (this.pickups.length >= MAX_PICKUPS) return;
    const c = this.center;
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * (this.arenaRadius - 40);
    const x = c.x + Math.cos(angle) * dist;
    const y = c.y + Math.sin(angle) * dist;
    const kind = Math.random() < 0.6 ? "ammo" : "armor";
    this.pickups.push({ id: this.pickupId++, kind, x, y, bornAt: now });
  }

  update(now, dtMs) {
    const dt = Math.min(0.05, dtMs / 1000);
    const p = this.player;

    // wave progression
    if (now - this.waveStartAt > 20000) {
      this.waveStartAt = now;
      this.wave++;
      this.cb.onWave?.(this.wave);
      this.cb.onMilestone?.(`WAVE ${this.wave}`);
    }

    // enemy spawning
    if (now >= this.nextSpawnAt) {
      // Spawns speed up over 14 waves instead of 10, from a slightly calmer start.
      const interval = lerp(1450, 380, Math.min(this.wave - 1, 14) / 14);
      this.spawnEnemy(now);
      // Double spawns from wave 4, ramping 10%, 20%, 30%, then 35%.
      if (this.wave >= 4 && Math.random() < Math.min(0.35, 0.1 * (this.wave - 3))) this.spawnEnemy(now);
      this.nextSpawnAt = now + interval + (Math.random() * 140 - 70);
    }

    // pickup spawning
    if (now >= this.nextPickupAt) {
      this.spawnPickup(now);
      this.nextPickupAt = now + PICKUP_SPAWN_MIN + Math.random() * PICKUP_SPAWN_JITTER;
    }

    // score trickle
    this.scoreFloat += dt * 6;
    this.cb.onScore?.(Math.floor(this.scoreFloat));

    // player physics
    const drag = Math.exp(-DRAG_PER_SEC * dt);
    p.vx *= drag;
    p.vy *= drag;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > MAX_SPEED) {
      p.vx = (p.vx / speed) * MAX_SPEED;
      p.vy = (p.vy / speed) * MAX_SPEED;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const c = this.center;
    const distFromCenter = Math.hypot(p.x - c.x, p.y - c.y);
    const maxDist = this.arenaRadius - p.radius;
    if (distFromCenter > maxDist) {
      const n = norm({ x: p.x - c.x, y: p.y - c.y });
      p.x = c.x + n.x * maxDist;
      p.y = c.y + n.y * maxDist;
      p.vx *= 0.3;
      p.vy *= 0.3;
    }

    // enemies
    for (const e of this.enemies) {
      if (now < e.spawnGraceUntil) continue;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (e.type === "chaser") {
        e.x += (dx / dist) * e.speed * dt;
        e.y += (dy / dist) * e.speed * dt;
      } else {
        const desired = 230;
        const push = dist < desired ? -1 : dist > desired + 60 ? 1 : 0;
        e.x += (dx / dist) * e.speed * dt * push;
        e.y += (dy / dist) * e.speed * dt * push;
        if (now >= e.nextShotAt) {
          e.nextShotAt = now + Math.max(700, 1700 - this.wave * 60);
          const dir = norm({ x: dx, y: dy });
          this.projectiles.push({
            x: e.x,
            y: e.y,
            vx: dir.x * (220 + this.wave * 8),
            vy: dir.y * (220 + this.wave * 8),
            radius: 6,
            damage: 10 + this.wave,
            ttl: 3000,
          });
        }
      }

      // knockback decay
      e.x += e.knockVx * dt;
      e.y += e.knockVy * dt;
      e.knockVx *= Math.exp(-8 * dt);
      e.knockVy *= Math.exp(-8 * dt);

      // contact damage
      if (dist < e.radius + p.radius && now >= e.contactTickAt) {
        e.contactTickAt = now + 500;
        this.hitPlayer(10);
      }
    }

    // projectiles
    for (const pr of this.projectiles) {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.ttl -= dtMs;
      const d = Math.hypot(pr.x - p.x, pr.y - p.y);
      if (d < pr.radius + p.radius) {
        pr.ttl = 0;
        this.hitPlayer(pr.damage);
      }
    }
    this.projectiles = this.projectiles.filter((pr) => pr.ttl > 0);

    // heal orbs
    for (const o of this.orbs) {
      o.life -= dtMs;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d < 40) {
        o.life = 0;
        p.hp = Math.min(p.maxHp, p.hp + o.heal);
        this.cb.onHp?.(p.hp, p.maxHp);
        this.spawnFloatText(p.x, p.y - 30, `+${o.heal} HP`, "#ff4f7a");
      }
    }
    this.orbs = this.orbs.filter((o) => o.life > 0);

    // ammo / armor pickups
    for (const pk of this.pickups) {
      const d = Math.hypot(pk.x - p.x, pk.y - p.y);
      if (d < 34) {
        if (pk.kind === "ammo") {
          p.ammo += AMMO_PER_PICKUP;
          this.cb.onAmmo?.(p.ammo);
          this.spawnFloatText(p.x, p.y - 30, `+${AMMO_PER_PICKUP} AMMO`, "#ffe14d");
        } else {
          p.invulnerableUntil = now + ARMOR_DURATION;
          this.spawnFloatText(p.x, p.y - 30, "SHIELD!", "#9ef6ff");
        }
        this.spawnParticles(pk.x, pk.y, pk.kind === "ammo" ? "#ffe14d" : "#3d8bff", 12);
        pk.x = Infinity; // mark collected
      }
    }
    this.pickups = this.pickups.filter((pk) => pk.x !== Infinity);

    // shield countdown (only reports on whole-second changes to avoid spamming the HUD)
    const shieldSecs = Math.max(0, Math.ceil((p.invulnerableUntil - now) / 1000));
    if (shieldSecs !== this.lastReportedShieldSeconds) {
      this.lastReportedShieldSeconds = shieldSecs;
      this.cb.onShieldSeconds?.(shieldSecs);
    }

    // particles / floats
    this.particles.forEach((pt) => {
      pt.life += dtMs;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.exp(-3 * dt);
      pt.vy *= Math.exp(-3 * dt);
    });
    this.particles = this.particles.filter((pt) => pt.life < pt.maxLife);
    this.floats.forEach((f) => (f.life += dtMs));
    this.floats = this.floats.filter((f) => f.life < f.maxLife);
  }

  hitPlayer(dmg) {
    const now = performance.now();
    const p = this.player;
    if (now < p.invulnerableUntil) return;
    p.hp -= dmg;
    this.cb.onHp?.(Math.max(0, p.hp), p.maxHp);
    this.cb.onPlayerHit?.();
    this.shake(160, 7);
    this.spawnParticles(p.x, p.y, "#ff2d4d", 8);
    if (p.hp <= 0) {
      this.gameOver();
    }
  }

  gameOver() {
    this.state = "gameover";
    const score = Math.floor(this.scoreFloat);
    const best = Math.max(Game.highScore, score);
    Game.highScore = best;
    this.cb.onState?.(this.state);
    this.cb.onGameOver?.(score, best, this.wave, this.kills, performance.now() - this.runStartAt);
  }

  updateCountdown(now) {
    if (now >= this.countdownNextAt) {
      this.countdownValue--;
      this.countdownNextAt = now + 700;
      if (this.countdownValue <= 0) {
        this.state = "playing";
        this.runStartAt = now;
        this.waveStartAt = now;
        this.nextSpawnAt = now + 400;
        this.lastFrameTime = now;
        this.cb.onState?.(this.state);
      }
    }
  }

  loop = (now) => {
    if (this.state === "idle") return;
    const dt = Math.min(48, now - (this.lastFrameTime || now));
    this.lastFrameTime = now;

    if (this.state === "countdown") {
      this.updateCountdown(now);
    } else if (this.state === "playing") {
      this.update(now, dt);
    }

    this.render(now);

    if (this.state === "countdown" || this.state === "playing") {
      this.rafHandle = requestAnimationFrame(this.loop);
    }
  };

  render(now) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#07060f";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Screen shake, in whole game pixels.
    if (now < this.shakeUntil) {
      const falloff = Math.min(1, (this.shakeUntil - now) / 220);
      const m = (this.shakeMag * falloff) / PX;
      ctx.translate(Math.round((Math.random() * 2 - 1) * m), Math.round((Math.random() * 2 - 1) * m));
    } else {
      this.shakeMag = 0;
    }

    this.drawBackdrop(now);

    if (this.state === "playing" || this.state === "countdown") {
      this.drawPickups(now);
      this.drawOrbs(now);
      this.drawEnemies(now);
      this.drawProjectiles();
      this.drawLaser(now);
      this.drawPlayer(now);
      this.drawParticles();
      this.drawFloats();
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.state === "countdown") this.drawCountdown();
  }

  /** Draw a sprite centred on a point given in screen pixels, optionally rotated. */
  drawSprite(sprite, x, y, angle = 0) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(Math.round(x / PX), Math.round(y / PX));
    // 16 headings: keeps the pixels steady instead of shimmering at every small turn.
    if (angle) ctx.rotate(Math.round(angle / (Math.PI / 8)) * (Math.PI / 8));
    ctx.drawImage(sprite, -Math.floor(sprite.width / 2), -Math.floor(sprite.height / 2));
    ctx.restore();
  }

  pixel(x, y, color, size = 1) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x) - Math.floor(size / 2), Math.round(y) - Math.floor(size / 2), size, size);
  }

  drawBackdrop(now) {
    for (const s of this.stars) {
      if (s.twinkle >= 0 && Math.sin(now / 400 + s.twinkle) < -0.3) continue;
      this.pixel(s.x, s.y, s.color);
    }
    for (const p of this.ring) this.pixel(p.x, p.y, p.outer ? "#3b2a7a" : "#7c5cff");
  }

  drawPlayer(now) {
    const ctx = this.ctx;
    const p = this.player;
    const f = norm(p.facing);
    const gx = p.x / PX;
    const gy = p.y / PX;

    // Aim: a dotted line from the nose, ending in a small cross.
    for (let d = 14; d <= 26; d += 3) this.pixel(gx + f.x * d, gy + f.y * d, "#ffe14d", 2);
    const ax = gx + f.x * 31;
    const ay = gy + f.y * 31;
    this.pixel(ax, ay, "#ffffff", 2);
    for (const [dx, dy] of [
      [-3, 0],
      [3, 0],
      [0, -3],
      [0, 3],
    ])
      this.pixel(ax + dx, ay + dy, "#ffe14d", 2);

    // Ship + flickering engine flame, turned to face the aim.
    const ship = this.spr.player;
    const flame = Math.floor(now / 90) % 2 ? this.spr.flameA : this.spr.flameB;
    ctx.save();
    ctx.translate(Math.round(gx), Math.round(gy));
    ctx.rotate(Math.round((Math.atan2(f.y, f.x) + Math.PI / 2) / (Math.PI / 8)) * (Math.PI / 8));
    const left = -Math.floor(ship.width / 2);
    const top = -Math.floor(ship.height / 2);
    ctx.drawImage(flame, left, top + ship.height);
    ctx.drawImage(ship, left, top);
    ctx.restore();

    // Shield bubble, blinking in its last second.
    const shieldLeft = p.invulnerableUntil - now;
    if (shieldLeft > 0 && (shieldLeft > 1000 || Math.floor(now / 100) % 2)) {
      const r = 15;
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2 + now / 600;
        this.pixel(gx + Math.cos(a) * r, gy + Math.sin(a) * r, i % 4 === 0 ? "#9ef6ff" : "#3d8bff");
      }
    }
  }

  drawEnemies(now) {
    for (const e of this.enemies) {
      if (e.type === "shooter") {
        const bob = Math.sin(now / 250 + e.id) > 0 ? 0 : PX;
        this.drawSprite(this.spr.shooter, e.x, e.y + bob);
      } else {
        const angle = Math.atan2(this.player.y - e.y, this.player.x - e.x) + Math.PI / 2;
        this.drawSprite(this.spr.chaser, e.x, e.y, angle);
      }
    }
  }

  drawProjectiles() {
    for (const pr of this.projectiles) {
      this.pixel(pr.x / PX, pr.y / PX, "#c04dff", 4);
      this.pixel(pr.x / PX, pr.y / PX, "#ffd6ff", 2);
    }
  }

  drawLaser(now) {
    const beam = this.laserBeam;
    if (!beam || now > beam.expiresAt) return;
    const fresh = beam.expiresAt - now > LASER_VISUAL_MS / 2;
    const x1 = beam.x1 / PX;
    const y1 = beam.y1 / PX;
    const dx = beam.x2 / PX - x1;
    const dy = beam.y2 / PX - y1;
    const steps = Math.ceil(Math.hypot(dx, dy));
    for (let i = 0; i <= steps; i++) {
      const x = x1 + (dx * i) / steps;
      const y = y1 + (dy * i) / steps;
      this.pixel(x, y, fresh ? "#ff9a1f" : "#ffe14d", fresh ? 7 : 4);
    }
    for (let i = 0; i <= steps; i++) this.pixel(x1 + (dx * i) / steps, y1 + (dy * i) / steps, fresh ? "#ffffff" : "#ffe14d", 2);
  }

  drawPickups(now) {
    for (const pk of this.pickups) {
      const bob = Math.sin(now / 220 + pk.id) > 0 ? 0 : PX;
      this.drawSprite(pk.kind === "ammo" ? this.spr.ammo : this.spr.shield, pk.x, pk.y + bob);
    }
  }

  drawOrbs(now) {
    for (const o of this.orbs) {
      if (o.life < 2000 && Math.floor(now / 120) % 2) continue; // about to vanish
      this.drawSprite(this.spr.heart, o.x, o.y);
    }
  }

  drawParticles() {
    for (const pt of this.particles) {
      const t = pt.life / pt.maxLife;
      this.pixel(pt.x / PX, pt.y / PX, pt.color, t < 0.5 && pt.size > 3.5 ? 3 : 2);
    }
  }

  drawFloats() {
    const ctx = this.ctx;
    ctx.font = "8px 'Press Start 2P', monospace";
    ctx.textAlign = "center";
    for (const f of this.floats) {
      const t = f.life / f.maxLife;
      const x = Math.round(f.x / PX);
      const y = Math.round(f.y / PX - t * 15);
      ctx.fillStyle = "#07060f";
      ctx.fillText(f.text, x + 1, y + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, x, y);
    }
  }

  drawCountdown() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.font = "32px 'Press Start 2P', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const text = this.countdownValue > 0 ? String(this.countdownValue) : "GO!";
    ctx.fillStyle = "#3b2a7a";
    ctx.fillText(text, Math.round(w / 2) + 3, Math.round(h / 2) + 3);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, Math.round(w / 2), Math.round(h / 2));
    ctx.textBaseline = "alphabetic";
  }
}
