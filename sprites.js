// Pixel-art sprites, as text grids: one character per pixel, "." is transparent.
// Ships point up (towards -y); the game rotates them to face where they're going.

export const PALETTE = {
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
  Q: "#4a2f00", // cartridge outline
  E: "#c9902c", // brass
  F: "#f3c86a", // brass highlight
  G: "#5a6a8a", // engine nozzles
};

export const SPRITES = {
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

/** A sprite as an image URL, for <img> icons in the HUD and the setup modal. */
export function spriteURL(name, scale = 2) {
  return spriteCanvas(name, scale).toDataURL();
}
