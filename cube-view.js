// A pixel-art 3D cube, turned by the gyro quaternion and painted with the cube's stickers, so the
// player sees how acubemy thinks the cube is held. Rasterised by hand on a 64 px canvas (no
// anti-aliasing: every pixel is one solid colour) and scaled up without smoothing, like the game.

export const STICKER_COLORS = {
  U: "#f2f5f8", // white
  R: "#ff2d4d", // red
  F: "#22c55e", // green
  D: "#ffd400", // yellow
  L: "#ff8a00", // orange
  B: "#2d8cff", // blue
};

const SIZE = 64; // canvas pixels
const SCALE = 4; // screen pixels per canvas pixel
const BODY = "#0b0b14";
const OUTLINE = "#7c5cff";

// Camera: in front of the cube and a little above it (26°, like a Three.js camera at (0, 4.2, 8.5)).
const PITCH = (26 * Math.PI) / 180;
const CAMERA_Z = 10;
const FOCAL = 85; // fills the canvas at any angle (corner reach √3·1.5 stays inside)
// Light from the upper left, in front: faces turned away from it get darker shades.
const LIGHT = normalize([-0.45, 0.8, 0.6]);
const SHADES = [1, 0.86, 0.68];

// The cube spans -1.5..1.5 on each axis (one unit per sticker), in Three.js's frame: +Y = U (white),
// +Z = F (green, toward the viewer), +X = R (red). For each face, in acubemy's facelet order
// (U R F D L B): the corner of its first sticker, and the directions of its columns and rows, so
// sticker k of the face sits at origin + col * colDir + row * rowDir.
const FACES = [
  { normal: [0, 1, 0], origin: [-1.5, 1.5, -1.5], col: [1, 0, 0], row: [0, 0, 1] }, // U, B at the top
  { normal: [1, 0, 0], origin: [1.5, 1.5, 1.5], col: [0, 0, -1], row: [0, -1, 0] }, // R
  { normal: [0, 0, 1], origin: [-1.5, 1.5, 1.5], col: [1, 0, 0], row: [0, -1, 0] }, // F
  { normal: [0, -1, 0], origin: [-1.5, -1.5, 1.5], col: [1, 0, 0], row: [0, 0, -1] }, // D, F at the top
  { normal: [-1, 0, 0], origin: [-1.5, 1.5, -1.5], col: [0, 0, 1], row: [0, -1, 0] }, // L
  { normal: [0, 0, -1], origin: [1.5, 1.5, -1.5], col: [-1, 0, 0], row: [0, -1, 0] }, // B
];
const GAP = 0.12; // body showing between stickers, in sticker units

export function createCubeView(container) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  canvas.className = "cv-canvas";
  canvas.style.width = `${SIZE * SCALE}px`;
  canvas.style.height = `${SIZE * SCALE}px`;
  container.replaceChildren(canvas);
  const ctx = canvas.getContext("2d");

  let facelets = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
  let quat = { x: 0, y: 0, z: 0, w: 1 };
  let pending = 0;

  function schedule() {
    if (!pending) pending = requestAnimationFrame(draw);
  }

  function draw() {
    pending = 0;
    const toView = (p) => rotateX(rotate(quat, p), PITCH);
    const project = ([x, y, z]) => {
      const k = FOCAL / (CAMERA_Z - z);
      return [SIZE / 2 + x * k, SIZE / 2 - y * k];
    };

    // The visible faces (at most 3), each as screen quads: the whole face, then its 9 stickers.
    const faces = [];
    FACES.forEach((face, f) => {
      const n = toView(face.normal);
      const centre = toView(face.normal.map((v) => v * 1.5));
      const toCamera = [-centre[0], -centre[1], CAMERA_Z - centre[2]];
      if (dot(n, toCamera) <= 0) return; // facing away
      const lit = dot(n, LIGHT);
      const shade = SHADES[lit > 0.55 ? 0 : lit > -0.1 ? 1 : 2];
      const at = (c, r) => project(toView(add(face.origin, add(scale(face.col, c), scale(face.row, r)))));
      const stickers = [];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const a = GAP;
          const b = 1 - GAP;
          stickers.push({
            quad: [at(c + a, r + a), at(c + b, r + a), at(c + b, r + b), at(c + a, r + b)],
            color: darken(STICKER_COLORS[facelets[f * 9 + r * 3 + c]] ?? "#444444", shade),
          });
        }
      }
      faces.push({ quad: [at(0, 0), at(3, 0), at(3, 3), at(0, 3)], stickers });
    });

    // Rasterise: each pixel centre takes the colour of the sticker (or body) it falls in.
    const image = ctx.createImageData(SIZE, SIZE);
    const filled = new Uint8Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const p = [x + 0.5, y + 0.5];
        const face = faces.find((fc) => inQuad(p, fc.quad));
        if (!face) continue;
        const sticker = face.stickers.find((s) => inQuad(p, s.quad));
        put(image, x, y, sticker ? sticker.color : BODY);
        filled[y * SIZE + x] = 1;
      }
    }
    // 1-pixel outline around the cube.
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (filled[y * SIZE + x]) continue;
        const near = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => x + dx >= 0 && x + dx < SIZE && y + dy >= 0 && y + dy < SIZE && filled[(y + dy) * SIZE + (x + dx)]);
        if (near) put(image, x, y, OUTLINE);
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  schedule();
  return {
    /** 54 letters, faces in U R F D L B order. */
    setFacelets(next) {
      facelets = next;
      schedule();
    },
    /** Gyro quaternion in Three.js's frame (Y up, Z toward the viewer). */
    setQuaternion(q) {
      quat = q;
      schedule();
    },
  };
}

// ---- small vector helpers ----

function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function scale(a, k) {
  return [a[0] * k, a[1] * k, a[2] * k];
}
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function normalize(a) {
  const l = Math.hypot(...a);
  return scale(a, 1 / l);
}

/** Rotate vector v by quaternion q. */
function rotate(q, [x, y, z]) {
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  const qx = q.x / n;
  const qy = q.y / n;
  const qz = q.z / n;
  const qw = q.w / n;
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + (qy * tz - qz * ty), y + qw * ty + (qz * tx - qx * tz), z + qw * tz + (qx * ty - qy * tx)];
}

/** The camera looks down at the cube: tip the scene toward the viewer about X. */
function rotateX([x, y, z], a) {
  return [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
}

/** Point inside a convex quad (either winding). */
function inQuad(p, quad) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    if (cross === 0) continue;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

function darken(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function put(image, x, y, hex) {
  const n = parseInt(hex.slice(1), 16);
  const i = (y * SIZE + x) * 4;
  image.data[i] = (n >> 16) & 255;
  image.data[i + 1] = (n >> 8) & 255;
  image.data[i + 2] = n & 255;
  image.data[i + 3] = 255;
}
