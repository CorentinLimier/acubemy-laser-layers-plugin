import { rotate } from "./cube.js";

// A pixel-art 3D cube, turned by a gyro quaternion and painted with the cube's stickers, so the
// player sees how acubemy thinks the cube is held; the tutorial also turns its layers. Rasterised
// by hand on a 64 px canvas (no anti-aliasing: every pixel is one solid colour) and scaled up
// without smoothing, like the game.

export const STICKER_COLORS = {
  U: "#f2f5f8", // white
  R: "#ff2d4d", // red
  F: "#22c55e", // green
  D: "#ffd400", // yellow
  L: "#ff8a00", // orange
  B: "#2d8cff", // blue
};

const SIZE = 64; // canvas pixels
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
const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
const STICKER_HALF = 0.38; // half a sticker: the body shows in the gaps between them

// The 26 cubies: centre, and for each face it shows, the facelet index of that sticker.
const CUBIES = [];
for (const x of [-1, 0, 1]) {
  for (const y of [-1, 0, 1]) {
    for (const z of [-1, 0, 1]) {
      if (!x && !y && !z) continue;
      const pos = [x, y, z];
      const stickers = FACES.map((face, f) => {
        if (dot(pos, face.normal) !== 1) return -1;
        const d = add(add(pos, scale(face.normal, 0.5)), scale(face.origin, -1));
        return f * 9 + Math.floor(dot(d, face.row)) * 3 + Math.floor(dot(d, face.col));
      });
      CUBIES.push({ pos, stickers });
    }
  }
}

/**
 * Draw the cube in `container`, `scale` screen pixels per canvas pixel. `yaw` turns the camera
 * around the cube (radians, negative shows the R face), without touching the gyro frame.
 */
export function createCubeView(container, { scale: zoom = 4, yaw = 0 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  canvas.className = "cv-canvas";
  canvas.style.width = `${SIZE * zoom}px`;
  canvas.style.height = `${SIZE * zoom}px`;
  container.replaceChildren(canvas);
  const ctx = canvas.getContext("2d");
  const camera = axisAngle([0, 1, 0], yaw);

  let facelets = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
  let quat = { x: 0, y: 0, z: 0, w: 1 };
  let turn = null; // { face, angle }: a layer part-way through a turn
  let pending = 0;

  function schedule() {
    if (!pending) pending = requestAnimationFrame(draw);
  }

  function draw() {
    pending = 0;
    // A turn spins its layer about the face's outward normal; clockwise (seen from that face) is negative.
    const axis = turn && FACES[FACE_INDEX[turn.face]].normal;
    const spin = turn && axisAngle(axis, -turn.angle);
    const toView = (p, moving) => rotateX(rotate(camera, rotate(quat, moving ? rotate(spin, p) : p)), PITCH);
    const project = ([x, y, z]) => {
      const k = FOCAL / (CAMERA_Z - z);
      return [SIZE / 2 + x * k, SIZE / 2 - y * k];
    };

    // Painter's algorithm: the farthest cubies first, each covered by the ones in front of it.
    const cubies = CUBIES.map((c) => {
      const moving = !!axis && dot(c.pos, axis) === 1;
      const [x, y, z] = toView(c.pos, moving);
      return { ...c, moving, depth: Math.hypot(x, y, z - CAMERA_Z) };
    }).sort((a, b) => b.depth - a.depth);

    const image = ctx.createImageData(SIZE, SIZE);
    const filled = new Uint8Array(SIZE * SIZE);
    const fill = (quad, color) => {
      const xs = quad.map((p) => p[0]);
      const ys = quad.map((p) => p[1]);
      for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(SIZE - 1, Math.ceil(Math.max(...ys))); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(SIZE - 1, Math.ceil(Math.max(...xs))); x++) {
          if (!inQuad([x + 0.5, y + 0.5], quad)) continue;
          put(image, x, y, color);
          filled[y * SIZE + x] = 1;
        }
      }
    };

    for (const cubie of cubies) {
      FACES.forEach((face, f) => {
        const centre = add(cubie.pos, scale(face.normal, 0.5));
        const c = toView(centre, cubie.moving);
        const n = toView(face.normal, cubie.moving);
        if (dot(n, [-c[0], -c[1], CAMERA_Z - c[2]]) <= 0) return; // facing away
        const lit = dot(n, LIGHT);
        const shade = SHADES[lit > 0.55 ? 0 : lit > -0.1 ? 1 : 2];
        const square = (h) =>
          [
            [-h, -h],
            [h, -h],
            [h, h],
            [-h, h],
          ].map(([u, v]) => project(toView(add(centre, add(scale(face.col, u), scale(face.row, v))), cubie.moving)));
        fill(square(0.5), BODY);
        const k = cubie.stickers[f];
        if (k >= 0) fill(square(STICKER_HALF), darken(STICKER_COLORS[facelets[k]] ?? "#444444", shade));
      });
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
    /** Show a layer turned by `angle` radians, clockwise as seen from that face ("U", "R", ...); null for none. */
    setTurn(face, angle = 0) {
      turn = face ? { face, angle } : null;
      schedule();
    },
  };
}

/** The quaternion turning by `angle` radians about the unit vector `axis`. */
export function axisAngle([x, y, z], angle) {
  const s = Math.sin(angle / 2);
  return { x: x * s, y: y * s, z: z * s, w: Math.cos(angle / 2) };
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
