// The cube, as acubemy sees it. acubemy owns the Bluetooth connection, the gyro
// calibration and the cube state: this plugin only listens to the SDK's events.

/** One call per quarter turn (the SDK splits half turns): fn({ letter: "R", direction: 0 = CW, 1 = CCW }). */
export function onMove(fn) {
  return acubemy.onMove(({ face, prime }) => fn({ letter: face, direction: prime ? 1 : 0 }));
}

/** fn(device) now, and again whenever the cube connects, disconnects or changes. */
export function onDevice(fn) {
  fn(acubemy.getDevice());
  return acubemy.onDeviceChange(fn);
}

/** Orientation quaternion { x, y, z, w } in Three.js's frame (Y up, +Z green front, +X red right). */
export function onGyro(fn) {
  return acubemy.onGyro(fn);
}

/** fn(facelets) now, and on every change: 54 letters, faces in U R F D L B order. */
export function onFacelets(fn) {
  fn(acubemy.getFacelets());
  return acubemy.onStateChange(fn);
}

/** Make the cube's current physical orientation acubemy's "white up, green front". */
export function resetGyro() {
  acubemy.calibrateGyro();
}

/** Rotate the vector [x, y, z] by the quaternion q, e.g. a cube axis into acubemy's gyro frame. */
export function rotate(q, [x, y, z]) {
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
