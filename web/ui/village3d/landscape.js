import * as THREE from "../../vendor/three.module.min.js";
import {
  Craft,
  pi,
  tau,
  sin,
  cos,
  wood,
  dark,
  oak,
  cream,
  slate,
  gold,
  tint,
} from "./craft.js";
import { makeRng } from "../../core/rng.js";
import { BUILDINGS, PROPS, T, W, H, idx, riverX } from "../../core/world.js";
import { barrel } from "./town.js";
let R, pick, int, chance;
const river = (z) => 36 + 1.32 * sin(z / 3.5) + 0.14 * sin(z * 1.83);
const bank = (z, s) =>
  river(z) + s * (1.73 + 0.13 * cos(z * 1.27 + s) + 0.052 * sin(5 * z));
const height = (x, z) => {
  let far = Math.max(0, -z - 1, z - 31, -x - 1, x - 49),
    dist = Math.abs(x - river(z));
  return (
    Math.min(1, Math.max(0, (dist - 2.5) * 0.15)) *
    Math.min(1, far * 0.09) *
    (3.8 +
      2.6 * sin(x * 0.31 + z * 0.26) +
      1.7 * cos(z * 0.36 - x * 0.21) +
      0.51 * sin(x * 1.06 + z * 0.87) +
      far * 0.116)
  );
};
function floorTexture(world) {
  const c = document.createElement("canvas");
  c.width = 4096;
  c.height = 3072;
  const p = c.getContext("2d");
  p.scale(64, 64);
  p.translate(8, 9);
  p.fillStyle = "#91b450";
  p.fillRect(-8, -9, 64, 48);
  function shade(x, z, w, d, col) {
    p.save();
    p.translate(x, z);
    p.scale(w, d);
    let g = p.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, col);
    g.addColorStop(1, "#41503800");
    p.fillStyle = g;
    p.fillRect(-1, -1, 2, 2);
    p.restore();
  }
  for (let i = 0; i < 850; i++)
    shade(
      R(-8, 56),
      R(-9, 39),
      R(0.6, 5),
      R(0.6, 4),
      pick(["#eeda3466", "#426d3955", "#5b984555", "#d9ec5722"]),
    );
  function rect(x, z, w, h, r, c) {
    p.fillStyle = c;
    p.beginPath();
    p.roundRect(x, z, w, h, r);
    p.fill();
  }
  const tile = (x, z) => world.sim.world.tiles[idx(x, z)];
  for (let pass = 0; pass < 2; pass++)
    for (let z = 1; z < 29; z++)
      for (let x = 1; x < 47; x++) {
        let t = tile(x, z);
        if (t === T.PATH || t === T.BRIDGE) {
          let w = pass ? 0.55 : 0.68;
          rect(x - w, z - w, w * 2, w * 2, 0.43, pass ? "#e4bc7f" : "#c4aa62");
          for (let [i, j] of [
            [1, 0],
            [0, 1],
          ])
            if ([T.PATH, T.PLAZA, T.BRIDGE].includes(tile(x + i, z + j)))
              rect(
                x - w,
                z - w,
                w * 2 + i,
                w * 2 + j,
                0.42,
                pass ? "#e4bc7f" : "#c4aa62",
              );
          if (!pass)
            for (let i = 0; i < 25; i++) {
              let a = R(0, tau);
              rect(
                x + 0.68 * cos(a),
                z + 0.68 * sin(a),
                0.078,
                0.08,
                0.04,
                "#c3aa64",
              );
            }
        }
      }
  for (let i = 0; i < 55000; i++) {
    let x = R(-3, 50),
      z = R(-4, 34);
    p.fillStyle = pick(["#fff89735", "#57401820", "#56322410"]);
    p.fillRect(x, z, R(0.02, 0.14), R(0.02, 0.071));
  }
  rect(13.31, 10.39, 10.39, 9.24, 0.85, "#b29673");
  let colors = [
    "#dcc29a",
    "#d6bb93",
    "#ebd2a7",
    "#d2b28a",
    "#e1c7a0",
    "#dbc19f",
    "#c8ac87",
  ];
  for (let j = 0; j < 32; j++)
    for (let i = 0; i < 21; i++) {
      let x = 13.39 + i * 0.48 + (j % 2) * 0.225,
        z = 10.46 + j * 0.283;
      if ((i === 0 || i === 20) && (j === 0 || j === 31)) continue;
      rect(x, z, 0.469, 0.273, 0.052, pick(colors));
    }
  p.save();
  p.translate(18.5, 15);
  for (let i = 0; i < 12; i++) {
    let r = 3.64 - i * 0.299,
      n = 4 * Math.ceil(r * 3.44);
    p.lineWidth = 0.298;
    p.strokeStyle = "#96785e";
    p.beginPath();
    p.arc(0, 0, r, 0, tau);
    p.stroke();
    p.lineWidth = 0.28;
    for (let k = 0; k < n; k++) {
      p.strokeStyle =
        i === 0 || i === 2 || i === 9
          ? pick(["#c28b65", "#b67c54", "#b88360"])
          : pick(colors);
      p.beginPath();
      p.arc(
        0,
        0,
        r,
        (tau * k) / n + 0.011 / r,
        (tau * (k + 1)) / n - 0.011 / r,
      );
      p.stroke();
    }
  }
  p.restore();
  rect(38.56, 16.58, 7.91, 9.82, 0.46, "#a47937");
  for (let i = 0; i < 23; i++)
    rect(38.65 + i * 0.34, 16.69, 0.18, 9.53, 0.13, "#c39344");
  for (let z = -8; z < 39; z += 0.24)
    for (let k of [-1, 1]) shade(bank(z, k), z, 0.86, 0.39, "#5b6c3577");
  for (let B of BUILDINGS) {
    let x = B.x - 0.5,
      z = B.y - 0.5;
    for (let k = 0; k < 14; k++)
      rect(
        x - k * 0.051,
        z - k * 0.05,
        B.w + k * 0.102,
        B.h + k * 0.1,
        0.27 + k * 0.04,
        "#40271911",
      );
  }
  for (let i = 0; i < world.sim.world.tiles.length; i++)
    if (world.sim.world.tiles[i] === T.TREE)
      shade(i % 48, Math.floor(i / 48), 2, 1.84, "#203621ee");
  for (let P of PROPS) shade(P.x, P.y, 1.5, 1.41, "#2e1e15c9");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
function land(world) {
  const m = new THREE.MeshLambertMaterial({
    map: floorTexture(world),
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  for (let s of [-1, 1]) {
    let b = new Craft(),
      water = new Craft(),
      rocks = new Craft();
    for (let j = -168; j < 244; j++) {
      let z = j * 0.4,
        Z = z + 0.4,
        x = bank(z, s),
        X = bank(Z, s);
      let color = tint(0x46c5bc, R(0.91, 1.03));
      for (let a = 0; a < 5; a++) {
        let u = a / 5,
          v = (a + 1) / 5;
        const P = (r, t, k) => [river(r) * (1 - k) + t * k, -0.214, r];
        let c = tint(
          [0x238c9c, 0x2699a7, 0x29a5aa, 0x3eb6b1, 0x6cc6b0][a],
          R(0.93, 1.055),
        );
        water.face(c, P(z, x, u), P(Z, X, u), P(Z, X, v), P(z, x, v));
      }
      b.face(
        0xb58559,
        [x, 0.01, z],
        [X, 0.01, Z],
        [X - s * 0.13, -0.27, Z],
        [x - s * 0.13, -0.27, z],
      );
      const corner = (r, t, i) => {
        let a = t + s * (i < 3 ? i * 0.4 : 1.2 + (i - 3) * 1.4);
        return [a, height(a, r), r];
      };
      for (let i = 0; i < 79; i++) {
        let A = corner(z, x, i),
          B = corner(Z, X, i),
          C = corner(Z, X, i + 1),
          D = corner(z, x, i + 1);
        let col =
          A[0] < -7 || A[0] > 55 || z < -8 || z > 38 ? 0xa7bca7 : 0xffffff;
        b.face(tint(col, R(0.95, 1.04)), A, B, C);
        b.face(tint(col, R(0.96, 1.04)), C, D, A);
      }
      if (z > -18 && z < 50) {
        let r = R(0.1, 0.4);
        rocks.rock(
          pick([0x847962, 0x868273, 0xb6a385, 0x817766]),
          x + s * R(-0.23, 0.04),
          -0.08,
          z,
          r,
          r * 0.8,
          r * 1.2,
          R(0, pi),
          true,
        );
        if (chance(0.31) && Math.abs(z - 15) > 1)
          for (let i = 0; i < 9; i++) {
            let a = x + R(-0.17, 0.18),
              l = z + R(-0.25, 0.25);
            rocks.face(
              pick([0x547c35, 0xc0be45, 0x70983a]),
              [a - 0.043, -0.17, l],
              [a + 0.043, -0.17, l],
              [a + R(-0.18, 0.18), R(0.19, 0.69), l + 0.09],
            );
          }
      }
    }
    let mesh = b.mesh(world.scene, false, m),
      uv = [],
      ps = mesh.geometry.attributes.position;
    for (let j = 0; j < ps.count; j++)
      uv.push((ps.getX(j) + 8) / 64, 1 - (ps.getZ(j) + 9) / 48);
    mesh.geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    water.mesh(world.scene, false);
    rocks.mesh(world.scene);
  }
  const foam = new Craft();
  for (let i = 0; i < 460; i++) {
    let z = R(-10, 41),
      x = river(z) + R(-1.54, 1.54);
    foam.box(
      pick([0x80d6cd, 0xabe6d6, 0xddfff2]),
      x,
      -0.195,
      z,
      R(0.015, 0.05),
      0.007,
      R(0.07, 0.47),
      0,
      R(-0.26, 0.26),
    );
  }
  let f = foam.mesh(world.scene, false),
    base = f.geometry.attributes.position.array.slice(),
    a = f.geometry.attributes.position;
  world.ticks.push((t) => {
    for (let i = 0; i < a.count; i += 24) {
      let dist = ((t * 0.79 + i * 0.024) % 2.01) - 1;
      for (let j = i; j < i + 24; j++) {
        a.setZ(j, base[j * 3 + 2] + dist * 0.49);
        a.setY(
          j,
          -0.209 + 0.017 * sin(t * 2.5 + i * 4) - 0.031 * Math.pow(dist, 8),
        );
      }
    }
    a.needsUpdate = true;
  });
}
function tree(b, x, y, z, h, fir) {
  if (fir) {
    b.cyl(wood, x, y + h * 0.21, z, h * 0.041, h * 0.42, h * 0.026, 6);
    let c = pick([0x285942, 0x366744, 0x366e58, 0x446529, 0x54773c, 0x276255]);
    for (let i = 0; i < 4; i++) {
      let r = h * (0.242 - i * 0.038);
      b.cyl(
        tint(c, 0.79 + i * 0.235),
        x,
        y + h * (0.41 + 0.144 * i),
        z,
        r,
        h * (0.402 - i * 0.026),
        0,
        8,
        0,
        i,
      );
    }
  } else {
    const c = pick([
      0x7e9c23, 0x77a33b, 0x689534, 0xb3ba37, 0xe49722, 0x569534, 0xa9b82b,
      0x9cb931,
    ]);
    b.cyl(wood, x, y + h * 0.29, z, 0.057 * h, h * 0.58, 0.035 * h, 7);
    for (let i = 0; i < 6; i++) {
      let a = i * 2.4,
        r = h * R(0.17, 0.26),
        X = x + cos(a) * r * 0.85,
        Z = z + sin(a) * r * 0.85,
        Y = y + h * R(0.49, 0.76);
      b.beam(wood, [x, y + h * 0.23, z], [X, Y, Z], h * 0.047);
      b.rock(tint(c, R(0.7, 1.16)), X, Y, Z, r, r * 1.15, r, a, true);
    }
    b.rock(
      tint(c, 1.12),
      x,
      y + h * 0.819,
      z,
      h * 0.258,
      h * 0.255,
      h * 0.241,
      3,
      true,
    );
  }
}
function plant(b, x, z, s, flower) {
  let c = pick([0x81992e, 0x628738, 0x3f753f, 0x638928]);
  for (let i = 0; i < 4; i++) {
    let a = i * 2,
      l = s * R(0.7, 1.38);
    b.face(
      tint(c, 1 + i * 0.18),
      [x - 0.37 * s * cos(a), 0, z + 0.37 * s * sin(a)],
      [x + 0.37 * s * cos(a), 0, z - 0.37 * s * sin(a)],
      [x + l * sin(a) * 0.65, l, z + l * cos(a) * 0.65],
    );
  }
  if (flower) b.rock(flower, x, s * 1.15, z, 0.075, 0.063, 0.075, x);
}
function foliage(world) {
  let b = new Craft(),
    g = new Craft();
  for (let z = 0; z < H; z++)
    for (let x = 0; x < W; x++) {
      let t = world.sim.world.tiles[idx(x, z)];
      if (t === T.TREE) {
        // Keep low shrubs on blocked tiles, with tall trees only behind the village.
        if ((z === 0 || (x > 29 && x < 35 && z < 7)) && chance(0.6))
          tree(b, x, 0, z, R(2.4, 3.6), chance(0.46));
        for (let i = 0; i < 4; i++)
          b.rock(
            pick([0x749434, 0x59863f, 0x9daf39]),
            x + R(-0.62, 0.62),
            0.205,
            z + R(-0.6, 0.6),
            0.44,
            0.48,
            0.45,
            i,
            true,
          );
      }
      if (t === T.GRASS || t === T.TREE) {
        for (let i = 0; i < 6; i++)
          plant(g, x + R(-0.5, 0.5), z + R(-0.5, 0.5), R(0.072, 0.24));
        if (chance(0.19)) {
          let color = pick([0xfdf3da, 0xffba1b, 0xf45546, 0xffebe0, 0xab82ed]);
          for (let i = 0; i < 11; i++)
            plant(
              g,
              x + R(-0.42, 0.42),
              z + R(-0.4, 0.4),
              R(0.13, 0.36),
              color,
            );
        }
        if (chance(0.18))
          b.rock(
            pick([0x759524, 0x8ba536, 0x507c3e]),
            x,
            0.12,
            z,
            0.39,
            0.33,
            0.31,
            z,
            true,
          );
      }
    }
  b.mesh(world.scene);
  g.mesh(world.scene, false);
  for (let sector = 0; sector < 8; sector++) {
    let forest = new Craft();
    for (let i = 0; i < 250; i++) {
      let x = R(-22, 70),
        z = R(-28, 56);
      if ((x > -3 && x < W + 3 && z > -1 && z < H) || Math.abs(x - river(z)) < 2)
        continue;
      // At the opening camera angle, each unit of height covers about 1.5 tiles.
      // Account for the hillside too, so the southern forest stays below Cottage Lane.
      const y = height(x, z) - 0.24, h = R(2.55, 6.6);
      if (z >= H && z - 1.6 * (y + h) < H - 1) continue;
      tree(forest, x, y, z, h, chance(0.89));
    }
    forest.mesh(world.scene, sector < 3);
  }
  let corn = new Craft();
  for (let i = 0; i < 23; i++)
    for (let j = 0; j < 33; j++) {
      let x = 38.83 + 0.337 * i,
        z = 16.91 + j * 0.283;
      for (let a = 0; a < 3; a++) {
        let h = R(0.36, 0.71),
          X = x + R(-0.09, 0.09),
          Z = z + R(-0.1, 0.1),
          c = pick([0xf4bc38, 0xffda56, 0xe7a137, 0xffde73]);
        corn.face(
          c,
          [X - 0.06, 0, Z],
          [X + 0.06, 0, Z],
          [X + 0.13, h, Z + 0.1],
        );
        corn.rock(c, X + 0.088, h * 0.84, Z + 0.066, 0.055, 0.148, 0.058, 0.17);
      }
    }
  let mat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
    clock = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.clock = clock;
    sh.vertexShader =
      "uniform float clock;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ntransformed.x += position.y*0.19*sin(position.x*1.35+clock*2.7+position.z*.82);",
      );
  };
  world.ticks.push((t) => (clock.value = t));
  corn.mesh(world.scene, false, mat);
}
function bridge(b) {
  for (let i = 0; i < 19; i++) {
    let x = 32.46 + i * 0.278;
    b.box(
      tint(oak, R(0.84, 1.18)),
      x,
      0.025 + 0.19 * sin((pi * i) / 18),
      15,
      0.266,
      0.13,
      1.65,
    );
  }
  for (let a of [-1, 1])
    for (let i = 0; i < 5; i++) {
      let x = 32.5 + 1.25 * i,
        y = 0.21 * sin((pi * i) / 4),
        z = 15 + a * 0.77;
      b.box(wood, x, y + 0.21, z, 0.18, 1.36, 0.18);
      b.box(0xd7aa69, x, y + 0.91, z, 0.23, 0.11, 0.23);
      if (i < 4)
        for (let h of [0.33, 0.74, -0.02])
          b.beam(
            h < 0 ? wood : oak,
            [x, y + h, z],
            [x + 1.25, h + 0.21 * sin((pi * (i + 1)) / 4), z],
            0.105,
            h < 0 ? 0.23 : 0.11,
          );
    }
  for (let i = 0; i < 18; i++)
    b.box(
      tint(oak, R(0.69, 1.13)),
      31.76 + 0.31 * i,
      0.016,
      24,
      0.292,
      0.148,
      1.58,
    );
  for (let i = 0; i < 4; i++)
    for (let a of [-1, 1])
      b.cyl(wood, 32 + i * 1.61, 0.04, 24 + a * 0.71, 0.135, 1.1);
  barrel(b, 32.46, 23.6, 0.91, 0.1);
}
function stall(b, x, z, col) {
  b.at(x, 0, z, 0, () => {
    b.box(wood, 0, 0.36, 0, 2.25, 0.72, 1.16);
    for (let j = 0; j < 12; j++)
      b.box(
        tint(oak, R(0.82, 1.16)),
        (j - 5.5) * 0.184,
        0.37,
        0,
        0.17,
        0.69,
        1.22,
      );
    for (let a of [-1, 1]) {
      for (let k of [-1, 1])
        b.box(wood, a * 1.04, 0.95, k * 0.51, 0.079, 1.91, 0.087);
      b.box(wood, 0, 0.72, a * 0.62, 2.32, 0.1, 0.082);
    }
    for (let i = 0; i < 9; i++) {
      let c = i % 2 ? cream : col,
        X = (i - 4) * 0.289;
      for (let a of [-1, 1]) {
        b.box(c, X, 1.92, a * 0.424, 0.292, 0.06, 0.97, a * 0.457);
        b.box(c, X, 1.63, a * 0.85, 0.29, 0.19, 0.044);
        b.cyl(c, X, 1.538, a * 0.85, 0.144, 0.043, 0.144, 8, pi / 2);
      }
    }
    for (let i = 0; i < 4; i++) {
      let c = pick([0xb6301d, 0x8aaa2e, 0xe8741e, 0xfbb529]);
      for (let j = 0; j < 14; j++)
        b.rock(
          tint(c, R(0.85, 1.28)),
          (i - 1.5) * 0.53 + R(-0.181, 0.18),
          R(0.79, 0.93),
          R(-0.49, 0.5),
          0.099,
          0.101,
          0.092,
          j,
        );
    }
  });
}
function ducks(world) {
  for (let i = 0; i < 4; i++) {
    const body = new Craft(),
      color = i ? 0xffd569 : cream;
    body.rock(color, 0, 0, 0, 0.206, 0.166, 0.343, 0.11, true);
    body.rock(color, 0, 0.16, 0.206, 0.136, 0.142, 0.146, 0.05, true);
    body.box(0xe27c1d, 0, 0.136, 0.351, 0.143, 0.055, 0.124);
    for (let a of [-1, 1]) {
      body.rock(dark, a * 0.097, 0.191, 0.295, 0.023, 0.024, 0.024);
      body.rock(
        tint(color, 0.83),
        a * 0.165,
        0.045,
        -0.035,
        0.071,
        0.115,
        0.235,
        0.26,
      );
    }
    let duck = body.mesh(world.scene);
    duck.scale.setScalar(i ? 0.66 : 1);
    const wake = new Craft();
    for (let a of [-1, 1])
      wake.beam(0xa7e1d0, [0, -0.04, -0.17], [a * 0.27, -0.04, -0.71], 0.019);
    const ripples = wake.mesh(duck, false);
    const place = (t) => {
      const z = 9 + 3.71 * sin(t * 0.176 - i * 0.171);
      return [
        river(z) +
          0.71 * cos(t * 0.176 - i * 0.171) +
          0.16 * sin(t * 0.81 + i * 3),
        z,
      ];
    };
    world.ticks.push((t) => {
      const [x, z] = place(t),
        [X, Z] = place(t + 0.15);
      duck.position.set(x, -0.151 + 0.018 * cos(t * 3 + i), z);
      duck.rotation.y = Math.atan2(X - x, Z - z);
      duck.rotation.x = 0.079 * sin(t * 2.2 + i);
      ripples.scale.z = 0.8 + 0.16 * sin(t * 4 + i);
    });
  }
}
function details(world) {
  let b = new Craft();
  const lights = [];
  const glow = document.createElement("canvas");
  glow.width = glow.height = 96;
  const ctx = glow.getContext("2d"),
    radial = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [p, c] of [
    [0, "#fffbbc"],
    [0.15, "#ffb346ae"],
    [0.43, "#ff842349"],
    [1, "#ff811500"],
  ])
    radial.addColorStop(p, c);
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, 96, 96);
  const spriteMap = new THREE.CanvasTexture(glow);
  const glowMat = new THREE.SpriteMaterial({
    map: spriteMap,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const pool = new THREE.MeshBasicMaterial({
    map: spriteMap,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  world.ticks.push((t) => {
    const k =
      1 -
      THREE.MathUtils.smoothstep(
        Math.min(world.sim.hour() - 5, 22 - world.sim.hour()),
        1.9,
        4,
      );
    glowMat.opacity = k * 0.76;
    pool.opacity = k * 0.71;
    lights.forEach((l, i) =>
      l.scale.setScalar(2.92 + 0.11 * sin(i * 3 + t * 6) + 0.04 * sin(t * 11)),
    );
  });
  bridge(b);
  stall(b, 15.5, 12, 0xd6382d);
  stall(b, 21.5, 18, 0x23868a);
  b.at(20, 0, 13, 0, () => {
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 12; i++)
        b.at(0, 0, 0, ((i + j * 0.5) * pi) / 6, () =>
          b.box(
            pick([0xb79e81, 0xc9b899, 0xa19887]),
            0,
            0.145 + j * 0.269,
            0.713,
            0.376,
            0.254,
            0.229,
          ),
        );
    b.cyl(0x1c6360, 0, 0.53, 0, 0.64, 0.04, 0.64, 16);
    for (let a of [-1, 1]) {
      b.box(wood, a * 0.69, 1.39, 0, 0.14, 1.72, 0.16);
      b.box(0x964736, 0, 2.21, a * 0.41, 2, 0.11, 1.022, a * 0.562);
      b.box(wood, 0, 1.93, a * 0.84, 2.07, 0.14, 0.107);
    }
    b.cyl(oak, 0, 1.55, 0, 0.106, 1.99, 0.106, 8, 0, 0, pi / 2);
    b.box(oak, 0, 1.05, 0, 0.03, 1.06, 0.03);
    barrel(b, 0.56, 0.62, 0.72, 0.813);
  });
  for (let [x, z, n, ang] of [
    [38.66, 16.65, 6, 0],
    [38.56, 16.65, 7, -pi / 2],
    [46.3, 19.91, 5, -pi / 2],
    [38.67, 26.46, 6, 0],
    [1.3, 25, 7, 0],
    [12.72, 9.13, 3, 0],
    [25.69, 8.56, 4, 0],
    [27, 4.54, 4, 0],
    [14.23, 5.99, 2, 0],
    [19.36, 22.1, 3, -pi / 2],
    [31.21, 10, 3, -pi / 2],
    [24.23, 17, 3, -pi / 2],
  ])
    b.at(x, 0, z, ang, () => {
      for (let i = 0; i <= n; i++) {
        b.box(oak, i * 1.22, 0.4, 0, 0.132, 0.8, 0.13);
        b.cyl(wood, i * 1.22, 0.84, 0, 0.11, 0.128, 0, 4);
        if (i < n)
          for (let y of [0.25, 0.59])
            b.box(0xb57741, i * 1.22 + 0.61, y, 0, 1.22, 0.114, 0.079);
      }
    });
  for (let [x, z] of [
    [13.82, 11.1],
    [23.35, 11.1],
    [13.82, 19.17],
    [23.35, 19.17],
    [32.31, 14.18],
    [37.69, 15.81],
    [18.89, 8.72],
    [4.86, 14.43],
    [41.44, 12.32],
  ]) {
    const light = new THREE.Sprite(glowMat);
    light.position.set(x, 2.38, z + 0.12);
    world.scene.add(light);
    lights.push(light);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(5.3, 5.3), pool);
    ground.rotation.x = -pi / 2;
    ground.position.set(x, 0.036, z);
    world.scene.add(ground);
    b.box(wood, x, 1.09, z, 0.146, 2.18, 0.146);
    b.box(dark, x, 2.1, z, 0.45, 0.12, 0.45);
    b.box(tint(gold, 1.08), x, 2.37, z, 0.306, 0.46, 0.306);
    b.cyl(dark, x, 2.7, z, 0.38, 0.28, 0.063, 4);
    b.rock(gold, x, 2.9, z, 0.071, 0.108, 0.071);
  }
  for (let [x, z, X, Z] of [
    [13.82, 11.1, 23.35, 11.1],
    [13.82, 19.17, 13.82, 11.1],
    [23.35, 11.1, 28, 13.67],
  ]) {
    let n = Math.round(Math.hypot(X - x, Z - z) / 0.56);
    const P = (f, h = 0) => [
      x + (X - x) * f,
      2.7 - 0.61 * sin(f * pi) + h,
      z + (Z - z) * f,
    ];
    for (let i = 0; i < n; i++) {
      b.beam(wood, P(i / n), P((i + 1) / n), 0.024);
      b.face(
        [0xe74a30, cream, 0x15838b, 0xffac1b][i % 4],
        P((i + 0.09) / n),
        P((i + 0.84) / n),
        P((i + 0.48) / n, -0.487),
      );
    }
  }
  for (let [x, z] of [
    [14.45, 12.87],
    [16.93, 11.78],
    [22.72, 18.91],
    [20.18, 18.41],
    [29.18, 16.32],
    [28.68, 16.25],
    [9.31, 12.82],
    [40, 6.78],
  ])
    barrel(b, x, z, R(0.82, 1.26));
  b.mesh(world.scene);
  let boat = new Craft();
  boat.box(wood, 0, 0, 0, 0.73, 0.13, 1.94);
  for (let a of [-1, 1]) {
    boat.box(oak, a * 0.389, 0.15, 0, 0.09, 0.39, 1.99, 0, 0, -a * 0.21);
    boat.box(oak, 0, 0.15, a * 0.93, 0.79, 0.36, 0.11);
    boat.box(wood, 0, 0.26, a * 0.52, 0.84, 0.09, 0.22);
  }
  let skiff = boat.mesh(world.scene, false);
  world.ticks.push((t) => {
    skiff.position.set(36.89, -0.153 + 0.037 * sin(t * 2), 26.15);
    skiff.rotation.set(0.046 * sin(t * 1.3), 0.29, 0.073 * cos(t * 1.7));
  });
}
export function landscape(world) {
  ({ range: R, pick, int, chance } = makeRng(798));
  land(world);
  foliage(world);
  details(world);
  ducks(world);
}
