// The cube, as acubemy sees it. acubemy owns the Bluetooth connection, the gyro
// calibration and the cube state: this plugin only listens to the SDK's events.

/** True when the page is opened directly in a browser rather than inside acubemy. */
export const standalone = window.parent === window;

/** One call per quarter turn. The SDK sends quarter turns, but a half turn ("R2") is split just in case. */
export function onMove(fn) {
  return acubemy.onMove(({ move, face, prime }) => {
    const turns = move.includes("2") ? 2 : 1;
    for (let i = 0; i < turns; i++) {
      fn({ letter: face, direction: prime ? 1 : 0, notation: move });
    }
  });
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
