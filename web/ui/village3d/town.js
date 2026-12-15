import {
  Craft,
  pi,
  tau,
  sin,
  cos,
  wood,
  dark,
  oak,
  plaster,
  cream,
  gold,
  slate,
  tint,
} from "./craft.js";
import { BUILDINGS } from "../../core/world.js";
import { makeRng } from "../../core/rng.js";
let R, pick, int;
const red = 0xc24b2e,
  blue = 0x446580,
  green = 0x38766b,
  stone = 0xaaa08b;
const roofs = [
  red,
  slate,
  0xb95735,
  0x587664,
  blue,
  slate,
  0xac3828,
  0xad6737,
  0xbb492f,
  0xdf853a,
  0xb74d34,
  slate,
  0xbc4834,
  0xcc652a,
  blue,
  0x976144,
  red,
  0xb8452b,
];
export function barrel(b, x, z, s = 1, y = 0) {
  b.cyl(oak, x, y + 0.235 * s, z, 0.187 * s, 0.47 * s, 0.187 * s, 10);
  for (let i of [0.065, 0.36])
    b.cyl(dark, x, y + i * s, z, 0.197 * s, 0.048 * s, 0.197 * s, 10);
  b.cyl(wood, x, y + 0.47 * s, z, 0.17 * s, 0.02 * s);
}
function flowerBox(b, x, y, z, w) {
  b.box(wood, x, y, z, w, 0.15, 0.22);
  for (let i = 0; i < 10; i++) {
    let X = x + R(-0.45, 0.45) * w;
    b.rock(pick([0x659435, 0x417946]), X, y + 0.115, z, 0.13, 0.12, 0.14, i);
    b.rock(
      pick([0xee4261, 0xf96132, cream, gold]),
      X,
      y + R(0.18, 0.26),
      z + 0.066,
      0.067,
      0.066,
      0.064,
      i,
    );
  }
}
function windowPane(b, x, y, z, s = 0.67, shutter = green, flowers = false) {
  b.box(wood, x, y, z, s + 0.12, s * 1.25 + 0.11, 0.11);
  b.box(0x26373c, x, y, z + 0.06, s, s * 1.25, 0.04);
  b.box(
    tint(pick([0xffbd5c, 0xffdc83, 0x598489, 0xf9ae57]), 1.075),
    x,
    y,
    z + 0.085,
    s * 0.8,
    s * 1.05,
    0.015,
  );
  b.box(wood, x, y, z + 0.1, s * 0.075, s * 1.23, 0.04);
  b.box(wood, x, y + 0.09, z + 0.1, s, 0.047, 0.045);
  b.box(dark, x, y - s * 0.68, z + 0.04, s + 0.22, 0.08, 0.22);
  if (shutter)
    for (let a of [-1, 1]) {
      let X = x + a * (s * 0.72 + 0.067);
      b.box(shutter, X, y, z + 0.02, s * 0.37, s * 1.25, 0.096);
      for (const j of [-1, 1])
        b.box(
          tint(shutter, 0.62),
          X,
          y + j * s * 0.43,
          z + 0.08,
          s * 0.4,
          0.057,
          0.04,
        );
    }
  if (flowers) flowerBox(b, x, y - s * 0.69, z + 0.16, s + 0.17);
}
function door(b, x, z, color = oak, w = 1, h = 1.5) {
  b.box(dark, x, h / 2, z, w + 0.24, h + 0.15, 0.19);
  for (let j = 0; j < 6; j++)
    b.box(
      tint(color, R(0.8, 1.1)),
      x + w * ((j + 0.5) / 6 - 0.5),
      h / 2,
      z + 0.12,
      w / 6 - 0.009,
      h,
      0.09,
    );
  for (let j of [0.37, 1.11]) b.box(wood, x, j, z + 0.18, w, 0.083, 0.06);
  b.rock(gold, x + w * 0.31, 0.78, z + 0.23, 0.06, 0.06, 0.06);
  b.box(stone, x, 0.055, z + 0.19, w + 0.32, 0.11, 0.44);
  for (const a of [-1, 1]) {
    b.box(dark, x + a * 0.61 * w, h + 0.21, z + 0.14, 0.076, 0.11, 0.61);
    b.beam(
      wood,
      [x + a * 0.61 * w, h - 0.1, z + 0.09],
      [x + a * 0.61 * w, h + 0.2, z + 0.43],
      0.07,
    );
  }
  b.box(wood, x, h + 0.34, z + 0.25, w + 0.54, 0.085, 0.76, 0.24);
  b.box(oak, x, h + 0.25, z + 0.62, w + 0.57, 0.11, 0.08);
}
function roof(b, w, d, h, rise, c, detail = true) {
  let r = w / 2,
    half = d / 2,
    over = detail ? 0.27 : 0.13,
    L = Math.hypot(r + over, rise),
    a = Math.atan2(rise, r + over);
  for (let sign of [-1, 1]) {
    let z = sign * half;
    b.face(plaster, [-r, h, z], [r, h, z], [0, h + rise, z]);
    for (let i = -2; i <= 2; i++) {
      let len = rise * (1 - Math.abs(i) * 0.29);
      b.box(wood, i * r * 0.29, h + len / 2, z, 0.09, len, 0.11);
    }
    b.box(wood, 0, h, z, w, 0.14, 0.14);
    b.at(
      0,
      h + rise - 0.01,
      0,
      0,
      () => {
        b.box(
          tint(c, 0.63),
          (sign * L) / 2,
          0,
          0,
          L + 0.09,
          0.16,
          d + over * 2,
        );
        let rows = Math.ceil(L / (detail ? 0.3 : 0.22)),
          dz = d + over * 2 + 0.04;
        for (let i = 0; i < rows; i++) {
          let x = (sign * L * (i + 0.5)) / rows;
          b.box(
            tint(c, R(0.88, 1.12)),
            x,
            0.087,
            0,
            L / rows + 0.021,
            0.088,
            dz,
            0,
            0,
            sign * 0.081,
          );
          if (detail)
            for (let j = 0; j < dz * 0.98; j++) {
              const z = R(-dz / 2 + 0.18, dz / 2 - 0.18);
              b.box(
                tint(c, R(0.76, 1.26)),
                x,
                0.136,
                z,
                L / rows - 0.016,
                0.015,
                R(0.16, 0.34),
                0,
                0,
                sign * 0.081,
              );
            }
        }
        for (let f of [-1, 1])
          b.box(
            wood,
            (sign * L) / 2,
            -0.012,
            f * (half + over + 0.012),
            L + 0.1,
            0.17,
            0.091,
          );
        b.box(wood, sign * L, -0.052, 0, 0.13, 0.15, dz + 0.08);
      },
      0,
      -sign * a,
    );
  }
  b.box(
    tint(c, 1.18),
    0,
    h + rise + 0.105,
    0,
    0.21,
    0.135,
    d + 2 * over + 0.22,
  );
}
function spire(b, x, z, y, r, h, c) {
  for (let i = 0; i < 3; i++)
    b.cyl(
      tint(c, 1 + i * 0.09),
      x,
      y + (h * (i + 0.5)) / 3,
      z,
      r * (1 - i * 0.31),
      h / 3 + 0.034,
      Math.max(0.01, r * (1 - (i + 1) * 0.34)),
      8,
    );
  b.cyl(wood, x, y + h + 0.18, z, 0.045, 0.55);
  b.rock(gold, x, y + h + 0.13, z, 0.134, 0.14, 0.135, 1, true);
}
function chapel(b, world, cx, cz) {
  const wall = 0xf4dfbb;
  b.box(wall, 0, 1.66, -0.2, 4.5, 3.32, 4.98);
  b.box(stone, 0, 0.27, -0.2, 4.77, 0.54, 5.17);
  b.at(0, 0, -0.2, 0, () => roof(b, 4.6, 5, 3.36, 2.24, slate));
  for (let a of [-1, 1])
    b.at(a * 2.25, 0, -0.2, (a * pi) / 2, () => {
      for (let i of [-2.28, -0.77, 0.77, 2.28]) {
        b.box(stone, i, 1.52, 0, 0.25, 3.04, 0.42);
        b.box(0xded2af, i, 0.58, 0.16, 0.38, 1.16, 0.46);
      }
      for (const i of [-1.52, 0, 1.52])
        for (let j of [-1, 1]) {
          b.box(wood, i + j * 0.19, 1.86, 0.02, 0.37, 1.64, 0.12);
          b.box(0x417790, i + j * 0.19, 1.85, 0.1, 0.244, 1.41, 0.06);
          b.box(gold, i + j * 0.19, 2.19, 0.135, 0.245, 0.09, 0.041);
        }
    });
  const x = -0.43,
    z = 1.69;
  b.at(x, 0, z, 0, () => {
    b.box(wall, 0, 2.94, 0, 2.24, 5.88, 2.31);
    for (let a of [-1, 1])
      for (let k of [-1, 1])
        b.box(stone, a * 1.066, 2.84, k * 1.1, 0.19, 5.7, 0.19);
    door(b, 0, 1.17, 0x794238, 1.21, 1.96);
    for (let y of [3.03, 5.26, 5.84])
      b.box(0xb7ae98, 0, y, 0, 2.48, 0.16, 2.52);
    for (let a = 0; a < 4; a++)
      b.at(0, 4.14, 0, (a * pi) / 2, () => {
        b.cyl(wood, 0, 0, 1.179, 0.846, 0.14, 0.846, 16, pi / 2);
        b.cyl(cream, 0, 0, 1.264, 0.715, 0.052, 0.715, 24, pi / 2);
        for (let i = 0; i < 12; i++)
          b.box(
            wood,
            0.59 * sin((i * pi) / 6),
            0.59 * cos((i * pi) / 6),
            1.308,
            0.052,
            0.13,
            0.022,
            0,
            0,
            (-i * pi) / 6,
          );
        for (let minute of [true, false]) {
          let strip = new Craft();
          strip.box(
            dark,
            0,
            minute ? 0.253 : 0.164,
            0,
            minute ? 0.051 : 0.075,
            minute ? 0.527 : 0.361,
            0.036,
          );
          let hand = strip.mesh(world.scene, false);
          hand.position.set(
            cx + x + 1.34 * sin((a * pi) / 2),
            4.14,
            cz + z + 1.34 * cos((a * pi) / 2),
          );
          hand.rotation.order = "YXZ";
          hand.rotation.y = (a * pi) / 2;
          world.ticks.push(() => {
            hand.rotation.z = (-world.sim.hour() * tau) / (minute ? 1 : 12);
          });
        }
        b.rock(gold, 0, 0, 1.39, 0.094, 0.094, 0.07);
        for (let j of [-1, 1])
          b.box(wood, j * 0.83, 2.29, 0.82, 0.19, 1.05, 0.21);
      });
    b.cyl(gold, 0, 6.31, 0, 0.49, 0.62, 0.21);
    b.cyl(gold, 0, 6.02, 0, 0.56, 0.12, 0.51);
    b.box(wood, 0, 6.89, 0, 2.36, 0.18, 2.36);
    spire(b, 0, 0, 6.94, 1.71, 3.12, 0x336376);
    b.box(gold, 0, 10.46, 0, 0.068, 0.86, 0.07);
    b.box(gold, 0, 10.58, 0, 0.56, 0.067, 0.067);
  });
  for (let a of [-1, 1]) {
    b.box(stone, 2.04 * a, 1.75, 2.25, 0.37, 3.5, 0.44);
    spire(b, 2.04 * a, 2.25, 3.5, 0.48, 1.21, slate);
  }
}
function mill(b, world, x, z) {
  b.cyl(plaster, 0, 2.06, 0, 2.06, 4.12, 1.42, 12);
  b.cyl(stone, 0, 0.32, 0, 2.16, 0.64, 2.03, 12);
  for (let y of [2.45, 3.97]) b.cyl(wood, 0, y, 0, y > 3 ? 1.6 : 1.9, 0.16);
  door(b, -0.4, 1.83, green);
  for (let i = 0; i < 8; i++)
    b.at(0, 0, 0, (tau * i) / 8, () =>
      windowPane(b, 0, 3.21, 1.54, 0.49, null),
    );
  spire(b, 0, 0, 4.05, 2.05, 1.99, red);
  b.cyl(wood, 0, 4.1, 1.61, 0.2, 1.44, 0.2, 10, pi / 2);
  let sails = new Craft();
  sails.cyl(dark, 0, 0, 0, 0.33, 0.55, 0.33, 10, pi / 2);
  sails.cyl(gold, 0, 0, 0.31, 0.175, 0.12, 0.175, 10, pi / 2);
  for (let i = 0; i < 4; i++)
    sails.at(
      0,
      0,
      0,
      0,
      () => {
        sails.box(wood, 0, 1.71, 0, 0.13, 3.48, 0.15);
        sails.face(
          cream,
          [0, 0.77, 0],
          [0.49, 0.96, 0],
          [0.91, 3.39, 0],
          [0, 3.39, 0],
        );
        sails.beam(oak, [0.49, 0.96, 0.025], [0.91, 3.39, 0.025], 0.064);
        for (let j = 0; j <= 7; j++)
          sails.box(
            oak,
            0.25 + j * 0.03,
            0.96 + j * 0.346,
            0.042,
            0.51 + j * 0.06,
            0.049,
            0.052,
          );
      },
      0,
      (i * pi) / 2,
    );
  let rotor = sails.mesh(world.scene, true);
  rotor.position.set(x, 4.1, z + 2.37);
  let w = new Craft();
  for (let i = 0; i < 16; i++)
    w.at(
      0,
      0,
      0,
      0,
      () => {
        w.box(oak, 0, 1.28, 0, 0.13, 0.44, 0.81);
        for (let k of [-1, 1]) {
          w.box(wood, 0, 1.19, k * 0.38, 0.51, 0.106, 0.1);
          if (i % 2 === 0) w.box(wood, 0, 0.6, k * 0.38, 0.104, 1.2, 0.083);
        }
      },
      0,
      (i * pi) / 8,
    );
  w.cyl(wood, 0, 0, 0, 0.17, 2.8, 0.17, 8, pi / 2);
  let wheel = w.mesh(world.scene, true);
  wheel.position.set(38.45, 1.04, z);
  wheel.rotation.y = pi / 2;
  world.ticks.push((t) => {
    rotor.rotation.z = 0.48 - t * 0.29;
    wheel.rotation.z = t * 0.66;
  });
}
function house(b, B, index, world, x, z) {
  const tall = ["tavern", "weaver", "bakery", "quill", "farm"].includes(B.id),
    w = B.w - 0.32,
    d = B.h - 0.37,
    h = tall ? 3.18 : 2.06,
    roofC = roofs[index],
    paint = pick([cream, plaster, 0xf0c48c, 0xf4daaf]),
    shutters = pick([green, blue, 0x99362a, wood]),
    side = B.door[1] < B.y ? -1 : 1,
    dx = B.door[0] - x;
  const front = index % 3 === 1 || (w < 4 && index % 2 === 1);
  b.box(paint, 0, h / 2, 0, w, h, d);
  b.box(stone, 0, 0.205, 0, w + 0.14, 0.41, d + 0.14);
  if (front) roof(b, w, d, h, Math.min(2.18, w * 0.46), roofC);
  else b.at(0, 0, 0, pi / 2, () => roof(b, d, w, h, d * 0.54, roofC));
  for (let i = 0; i < 4; i++)
    b.at(
      0,
      0,
      0,
      (i * pi) / 2,
      () => {
        let W = i % 2 ? d : w,
          Z = (i % 2 ? w : d) / 2,
          hasDoor = (i === 0 && side > 0) || (i === 2 && side < 0);
        for (const a of [-1, 1])
          b.box(wood, a * (W / 2 - 0.034), h * 0.5, Z, 0.16, h, 0.14);
        for (const y of [0.41, h - 0.09, ...(tall ? [1.86] : [])])
          b.box(wood, 0, y, Z, W + 0.16, 0.13, 0.115);
        if (hasDoor) door(b, dx * side, Z, shutters);
        const count = W > 4.8 ? 3 : 2;
        for (let j = 0; j < count; j++) {
          let X = ((j - (count - 1) * 0.5) * (W - 0.21)) / count;
          if (!hasDoor || Math.abs(X - dx * side) > 1.18)
            windowPane(b, X, 1.15, Z, 0.6, shutters, (i + j + index) % 3 !== 0);
          if (tall) windowPane(b, X, 2.47, Z, 0.56, shutters, i === 0);
          if (j > 0)
            b.box(
              wood,
              X - (W - 0.21) / count / 2,
              (h + 1.85) / 2,
              Z,
              0.101,
              h - 1.85,
              0.12,
            );
        }
        if ((i % 2 === 0) === front)
          windowPane(b, 0, h + 0.52, Z + 0.04, 0.49, null);
        for (let a of [-1, 1])
          b.beam(
            wood,
            [a * (W * 0.5 - 0.11), h - 0.73, Z + 0.021],
            [a * (W * 0.5 - 0.75), h - 0.12, Z + 0.021],
            0.106,
          );
      },
      0,
    );
  if (!front && B.h > 2)
    for (let j of w > 4.5 ? [-1, 1] : [0]) {
      b.at(j * w * 0.265, h + 0.04, d * 0.336, 0, () => {
        b.box(paint, 0, 0.32, 0, 1.11, 0.65, 0.9);
        roof(b, 1.14, 0.91, 0.66, 0.61, roofC, false);
        windowPane(b, 0, 0.34, 0.46, 0.425, null);
      });
    }
  let cx = w * 0.29,
    cz = -0.47,
    cy = h + (front ? w * 0.42 : d * 0.59) + 0.33;
  b.box(0xad7556, cx, cy - 1.02, cz, 0.51, 2.04, 0.5);
  for (let Y of [cy - 0.29, cy]) b.box(0xe9b088, cx, Y, cz, 0.62, 0.115, 0.59);
  b.box(dark, cx, cy + 0.07, cz, 0.39, 0.031, 0.39);
  if (index % 2 === 0 || index === 1)
    world.chimneys.push([x + cx, cy + 0.06, z + cz]);
  if (index <= 7 || index === 17) {
    let S = dx < 0 ? w * 0.5 - 0.2 : -w * 0.5 + 0.19,
      Z = side * (d * 0.5 + 0.34);
    b.box(wood, S, 1.95, Z, 0.09, 0.107, 0.9);
    b.box(wood, S, 1.43, Z + side * 0.26, 0.094, 0.68, 0.75);
    b.box(shutters, S, 1.43, Z + side * 0.26, 0.113, 0.56, 0.63);
    b.cyl(gold, S, 1.43, Z + side * 0.26, 0.16, 0.125, 0.16, 6, 0, 0, pi / 2);
    barrel(b, S * 0.71, Z, 1.26);
  }
  if (B.id === "tavern" || B.id === "bakery") {
    let X = w * 0.23;
    for (let j = 0; j < 9; j++) {
      let xx = X + (j - 4) * 0.256;
      b.box(
        j % 2 ? cream : roofC,
        xx,
        1.86,
        d / 2 + 0.37,
        0.259,
        0.061,
        0.95,
        0.265,
      );
      b.box(j % 2 ? cream : roofC, xx, 1.66, d / 2 + 0.82, 0.259, 0.184, 0.044);
    }
    for (let a of [-1, 1])
      b.box(wood, X + a * 1.06, 0.87, d / 2 + 0.78, 0.076, 1.74, 0.075);
    barrel(b, X + 0.52, d / 2 + 0.56, 1.33);
  }
  if (B.id === "tavern") {
    b.cyl(plaster, w * 0.45, 1.97, -0.99, 1.1, 3.94, 1.1, 10);
    b.cyl(wood, w * 0.45, 3.86, -0.99, 1.16, 0.23);
    spire(b, w * 0.45, -0.99, 4, 1.42, 2.28, 0x354f64);
  }
}
export function town(world) {
  ({ range: R, pick, int } = makeRng(958));
  BUILDINGS.forEach((B, i) => {
    let x = B.x + (B.w - 1) / 2,
      z = B.y + (B.h - 1) / 2,
      b = new Craft();
    if (B.id === "chapel") chapel(b, world, x, z);
    else if (B.id === "mill") mill(b, world, x, z);
    else house(b, B, i, world, x, z);
    let mesh = b.mesh(world.scene);
    mesh.position.set(x, 0, z);
    world.houses.push({ B, mesh });
  });
}
