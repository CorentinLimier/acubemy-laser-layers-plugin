// Pixel-art sprites, as text grids: one character per pixel, "." is transparent.
// Ships point up (towards -y); the game rotates them to face where they're going.

const PALETTE = {
  W: "#ffffff",
  C: "#33e6ff", // player hull
  B: "#1d6fa3", // player wings
  K: "#0b1a2e", // cockpit
  O: "#ff9a1f", // engine flame
  Y: "#ffe14d", // flame core, ammo, eyes
  R: "#ff2d4d", // chaser
  D: "#8a1028", // chaser shade
  M: "#c04dff", // shooter
  N: "#5e1d8c", // shooter shade
  L: "#9ef6ff", // light glass / shield highlight
  S: "#3d8bff", // shield
  T: "#16306b", // shield shade
  H: "#ff4f7a", // heart
  P: "#ffb3c6", // heart highlight
  V: "#c2185b", // heart shade
  Q: "#4a2f00", // cartridge outline
  E: "#c9902c", // brass
  F: "#f3c86a", // brass highlight
  G: "#5a6a8a", // engine nozzles
};

const SPRITES = {
  player: [
    ".......W.......",
    "......WCW......",
    "......CLC......",
    ".....CCKCC.....",
    ".....CKKKC.....",
    ".....CCKCC.....",
    "....CCCCCCC....",
    "...BCCCCCCCB...",
    "..BBCCCWCCCBB..",
    ".BBBCCCCCCCBBB.",
    "BBBB.CCCCC.BBBB",
    "BBB..CC.CC..BBB",
    "BB...GG.GG...BB",
  ],
  // Engine flames, drawn under the ship's nozzles, two frames for a flicker.
  flameA: [".....OO.OO.....", ".....YY.YY.....", "......O..O....."],
  flameB: [".....YY.YY.....", "......O..O.....", "..............."],
  chaser: [
    "......R......",
    ".....RRR.....",
    ".....RYR.....",
    "D...RRRRR...D",
    "DR..RRYRR..RD",
    "DRR.RRRRR.RRD",
    "DRRRRRRRRRRRD",
    ".DRRRDDDRRRD.",
    "..D.RD.DR.D..",
    "....O...O....",
  ],
  shooter: [
    "......LLLLL......",
    ".....LLWWLLL.....",
    "....LLLLLLLLL....",
    "..NNMMMMMMMMMNN..",
    ".MMMMMMMMMMMMMMM.",
    "MMYMMMYMMMYMMMYMM",
    ".NMMMMMMMMMMMMMN.",
    "...NNNN...NNNN...",
  ],
  // Pickups and HUD icons
  // Laser cartridge: a glowing yellow energy tip (the laser's colour) on a brass shell.
  ammo: [
    "....QQQ....",
    "...QYWYQ...",
    "..QYYWYYQ..",
    "..QYYYYYQ..",
    "..QQQQQQQ..",
    "..QFEEEEQ..",
    "..QFEEEEQ..",
    "..QFEEEEQ..",
    "..QFEEEEQ..",
    "..QFEEEEQ..",
    ".QQQQQQQQQ.",
    ".QFEEEEEEQ.",
    ".QQQQQQQQQ.",
  ],
  shield: [
    "TTTTTTTTTTTTT",
    "TSSSSSSSSSSST",
    "TSLLLSSSSSSST",
    "TSLLSSSSSSSST",
    "TSLSSSSSSSSST",
    "TSSSSSSSSSSST",
    "TSSSSSSSSSSST",
    ".TSSSSSSSSST.",
    ".TSSSSSSSSST.",
    "..TSSSSSSST..",
    "...TSSSSST...",
    "....TSSST....",
    ".....TST.....",
    "......T......",
  ],
  heart: [
    "..HHH.HHH..",
    ".HPPHHHHHH.",
    "HHPHHHHHHHH",
    "HHHHHHHHHHH",
    "HHHHHHHHHHH",
    ".HHHHHHHHH.",
    "..HHHHHHH..",
    "...HHHHH...",
    "....HHH....",
    ".....H.....",
  ],
  // Full repair, dropped by shooters: a white-rimmed heart that beats between these two frames.
  repairSmall: [
    "...WWW.WWW...",
    "..WHHHWHHHW..",
    ".WHPPHHHHHHW.",
    "WHHPHHHHHHHHW",
    "WHHHHHHHHHHHW",
    "WHHHHHHHHHVHW",
    ".WHHHHHHHVVW.",
    "..WHHHHHVVW..",
    "...WHHHVVW...",
    "....WHVVW....",
    ".....WVW.....",
    "......W......",
  ],
  repairBig: [
    "....WWW...WWW....",
    "...WHHHW.WHHHW...",
    "..WHPPHHWHHHHHW..",
    ".WHPPHHHHHHHHHHW.",
    "WHHPHHHHHHHHHHHHW",
    "WHHHHHHHHHHHHHHHW",
    "WHHHHHHHHHHHHHVHW",
    ".WHHHHHHHHHHHVVW.",
    "..WHHHHHHHHHVVW..",
    "...WHHHHHHHVVW...",
    "....WHHHHHVVW....",
    ".....WHHHVVW.....",
    "......WHVVW......",
    ".......WVW.......",
    "........W........",
  ],
};

// Every row of a sprite must be as wide as the first: catch typos early.
for (const [name, rows] of Object.entries(SPRITES)) {
  if (rows.some((r) => r.length !== rows[0].length)) console.error(`sprite "${name}" has uneven rows`);
}

/** Render a sprite to its own canvas, `scale` screen pixels per sprite pixel. */
export function spriteCanvas(name, scale = 1) {
  const rows = SPRITES[name];
  const canvas = document.createElement("canvas");
  canvas.width = rows[0].length * scale;
  canvas.height = rows.length * scale;
  const ctx = canvas.getContext("2d");
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      ctx.fillStyle = PALETTE[ch];
      ctx.fillRect(x * scale, y * scale, scale, scale);
    });
  });
  return canvas;
}

/** Every sprite on its own canvas, by name, one canvas pixel per sprite pixel. */
export function spriteCanvases() {
  return Object.fromEntries(Object.keys(SPRITES).map((name) => [name, spriteCanvas(name)]));
}

/** A sprite as an image URL, for <img> icons in the HUD and the setup modal. */
export function spriteURL(name, scale = 2) {
  return spriteCanvas(name, scale).toDataURL();
}

/** Give every <img data-icon="name"> under root its sprite. */
export function fillIcons(root) {
  for (const img of root.querySelectorAll("img[data-icon]")) img.src = spriteURL(img.dataset.icon);
}

/**
 * Draw a sprite centred on (x, y), in canvas pixels, optionally rotated, with an optional second
 * image just below it in the sprite's own frame (the player's engine flame).
 */
export function drawSprite(ctx, sprite, x, y, angle = 0, below = null) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  // 16 headings: keeps the pixels steady instead of shimmering at every small turn.
  if (angle) ctx.rotate(Math.round(angle / (Math.PI / 8)) * (Math.PI / 8));
  const left = -Math.floor(sprite.width / 2);
  const top = -Math.floor(sprite.height / 2);
  if (below) ctx.drawImage(below, left, top + sprite.height);
  ctx.drawImage(sprite, left, top);
  ctx.restore();
}

/** A size × size square of colour centred on (x, y), in canvas pixels. */
export function pixel(ctx, x, y, color, size = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x) - Math.floor(size / 2), Math.round(y) - Math.floor(size / 2), size, size);
}
