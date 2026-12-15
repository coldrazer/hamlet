import * as T from "../../vendor/three.module.min.js";
import {
  Craft,
  wood,
  dark,
  oak,
  cream,
  pi,
  tau,
  cos,
  sin,
  gold,
  tint,
} from "./craft.js";
import { hashStr } from "../../core/rng.js";
import { idx, T as Tile } from "../../core/world.js";
const outfit = new T.MeshLambertMaterial({
  vertexColors: true,
  side: T.DoubleSide,
});
const ringGeo = new T.RingGeometry(0.427, 0.49, 42);
function character(v, p) {
  const group = new T.Group(),
    id = hashStr(p.id),
    you = p.isPlayer;
  v.scene.add(group);
  const main = you ? 0x197389 : p.color,
    skin = [0xf5b67c, 0xf7c694, 0xad603a, 0xde9462, 0x924a2e][id % 5];
  const hair = you
    ? 0x643527
    : ["hester", "maud", "aldous"].includes(p.id)
      ? 0xe8ded0
      : [0x422521, 0x663222, 0xd57b26, 0x482528, 0xad4022, 0x6d4226][id % 6];
  const apron = ["wren", "odile", "garrick", "bram", "nils", "mabel"].includes(
    p.id,
  );
  const dress = [
    "sela",
    "liesel",
    "hester",
    "ines",
    "aldous",
    "agnes",
    "maud",
  ].includes(p.id);
  const hat = ["pip", "tobin", "mabel", "tamsin", "juniper"].includes(p.id);
  let scale = p.id === "rook" ? 0.79 : you ? 1.09 : 0.94 + (id % 7) * 0.018;
  group.scale.setScalar(scale);
  let b = new Craft();
  b.cyl(main, 0, 0.18, 0, 0.218, 0.405, 0.241, 8);
  b.cyl(tint(main, 0.8), 0, -0.029, 0, 0.26, 0.147, 0.2, 8);
  b.cyl(dark, 0, 0.058, 0, 0.232, 0.088, 0.233);
  b.box(gold, 0, 0.062, 0.219, 0.098, 0.076, 0.035);
  if (dress) b.cyl(tint(main, 0.76), 0, -0.138, 0, 0.304, 0.327, 0.207, 9);
  if (apron) {
    let c = p.id === "garrick" || p.id === "bram" ? wood : cream;
    b.box(c, 0, 0.229, 0.207, 0.222, 0.223, 0.047);
    b.box(c, 0, -0.032, 0.23, 0.364, 0.244, 0.052, 0.0);
  }
  if (you) {
    b.cyl(0xd54127, 0, 0.36, 0, 0.28, 0.12, 0.229, 9);
    b.box(0xb42d23, -0.15, 0.17, 0.19, 0.112, 0.32, 0.08, 0.09, 0, -0.33);
    b.box(oak, 0, 0.17, -0.219, 0.411, 0.41, 0.19);
    b.box(wood, 0, 0.258, -0.294, 0.436, 0.161, 0.091);
    b.box(gold, 0, 0.184, -0.35, 0.08, 0.068, 0.033);
  }
  let torso = b.mesh(group, false);
  b = new Craft();
  b.box(skin, 0, 0.15, 0.006, 0.406, 0.364, 0.37);
  for (let s of [-1, 1]) {
    b.box(0x261b1c, s * 0.101, 0.15, 0.202, 0.043, 0.076, 0.026);
    b.box(skin, s * 0.211, 0.13, 0.007, 0.058, 0.112, 0.087);
    b.box(hair, s * 0.107, 0.219, 0.195, 0.087, 0.023, 0.022);
    b.box(hair, s * 0.184, 0.258, -0.041, 0.08, 0.178, 0.312);
  }
  b.box(hair, 0, 0.19, -0.167, 0.429, 0.305, 0.104);
  b.box(hair, 0, 0.337, 0, 0.445, 0.148, 0.414);
  b.box(hair, -0.117, 0.287, 0.186, 0.22, 0.083, 0.084, 0.0, 0.0, 0.23);
  if (dress && p.id !== "aldous")
    b.rock(hair, 0, 0.328, -0.215, 0.176, 0.164, 0.144, 1, true);
  if (["aldous", "garrick", "nils", "hugo", "bram"].includes(p.id)) {
    b.box(hair, 0, 0.002, 0.079, 0.433, 0.133, 0.303);
    b.box(hair, 0, 0.061, 0.197, 0.218, 0.055, 0.091);
  }
  if (hat || you) {
    let c = you ? 0x22647a : 0xefad44;
    b.cyl(c, 0, 0.361, 0.019, 0.376, 0.055, 0.389, 10);
    b.cyl(c, 0, 0.47, 0, 0.263, 0.205, 0.185, 9);
    b.cyl(you ? 0x932a1d : wood, 0, 0.412, 0, 0.259, 0.06, 0.242, 9);
    if (you)
      b.rock(gold, 0.233, 0.565, 0.044, 0.059, 0.202, 0.062, -0.56, true);
  } else if (
    ["odile", "corwin", "hugo", "elric", "sela", "rook"].includes(p.id)
  ) {
    let c = p.id === "odile" ? cream : main;
    b.cyl(c, 0, 0.365, 0, 0.303, 0.075, 0.299, 9);
    b.rock(c, 0, 0.415, 0, 0.301, 0.171, 0.287, 0, true);
  }
  let head = b.mesh(torso, false);
  head.position.y = 0.43;
  let parts = [];
  for (const s of [-1, 1]) {
    b = new Craft();
    b.box(0x453337, 0, -0.113, 0, 0.152, 0.253, 0.157);
    let thigh = b.mesh(group, false);
    thigh.position.set(0.109 * s, 0.492, 0);
    b = new Craft();
    b.box(wood, 0, -0.095, 0, 0.151, 0.217, 0.146);
    b.box(dark, 0, -0.212, 0.046, 0.162, 0.103, 0.255);
    b.box(0x875035, 0, -0.057, 0, 0.171, 0.064, 0.17);
    let shin = b.mesh(thigh, false);
    shin.position.y = -0.23;
    b = new Craft();
    b.cyl(main, 0, -0.102, 0, 0.084, 0.231, 0.102, 7);
    b.cyl(cream, 0, -0.204, 0, 0.09, 0.053);
    let arm = b.mesh(torso, false);
    arm.position.set(0.264 * s, 0.303, 0);
    b = new Craft();
    b.cyl(skin, 0, -0.068, 0, 0.067, 0.141, 0.076);
    b.box(skin, 0, -0.16, 0, 0.127, 0.128, 0.139);
    let hand = b.mesh(arm, false);
    hand.position.y = -0.213;
    parts.push({ s, thigh, shin, arm, hand });
  }
  group.traverse((m) => {
    if (m.isMesh) {
      m.material = outfit;
      m.castShadow = true;
    }
  });
  const disc = new T.Mesh(
    new T.CircleGeometry(0.327, 16),
    new T.MeshBasicMaterial({
      color: 0x3d2119,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );
  disc.rotation.x = -pi / 2;
  disc.position.y = 0.022;
  group.add(disc);
  // Every figure carries a ring; it shows for you, the second player and the picked villager.
  const ring = new T.Mesh(
    ringGeo,
    new T.MeshBasicMaterial({ color: 0xffda63, side: T.DoubleSide }),
  );
  if (you) v.ring = ring;
  ring.rotation.x = -pi / 2;
  ring.position.y = 0.031;
  ring.visible = !!you;
  group.add(ring);
  return {
    group,
    torso,
    head,
    parts,
    x: p.x,
    z: p.y,
    phase: id % 50,
    a: you ? 0.46 : sin(id) * 1.92,
    weight: 0,
    scale,
    id,
    ring,
  };
}
// Hamlet's own HUD (names, bubbles, lane marks, way-marker) is drawn by
// web/main.js on the overlay canvas, so this module only moves the bodies.
// st: { talkWith, selected, spectator } from the page, read each frame.
export function people(v) {
  const actors = new Map();
  v.actors = actors;
  // The person nearest a screen point (pixels), judged around the chest.
  v.atPoint = (x, y, list) => {
    let hit = null,
      d = Infinity;
    for (const p of list) {
      const a = actors.get(p.id);
      if (!a || !a.group.visible) continue;
      const [X, Y] = v.project(a.group.position.x, a.group.position.z, 0.75);
      const dist = Math.hypot(x - X, (y - Y) * 0.59);
      if (dist < Math.max(12, (v.height / v.zoom) * 0.48) && dist < d) {
        hit = p;
        d = dist;
      }
    }
    return hit;
  };
  v.updatePeople = (dt, now, st = {}) => {
    const sim = v.sim,
      t = v.time,
      sm = 1 - Math.exp(-dt * 13),
      spoken = sim.bubbles || [];
    const all = [
      ...(st.spectator ? [] : [sim.player]),
      ...(sim.companion ? [sim.companion] : []),
      ...sim.villagers,
    ];
    const here = new Set(all.map((p) => p.id));
    for (const [id, a] of actors) if (!here.has(id)) a.group.visible = false;
    for (let p of all) {
      if (!actors.has(p.id)) actors.set(p.id, character(v, p));
      let a = actors.get(p.id),
        { group, torso, head, parts } = a,
        dx = p.x - a.x,
        dz = p.y - a.z,
        dist = Math.hypot(dx, dz);
      let moving = dist > 0.0001 && dist < 2.1;
      const talking = spoken.some((b) => b.who === p.id),
        other =
          st.talkWith === p
            ? sim.player
            : p.isPlayer
              ? st.talkWith
              : null;
      if (!sim.paused) {
        a.weight += ((moving ? 1 : 0) - a.weight) * sm;
        if (moving) a.phase += dist * (p.isPlayer ? 4.12 : 5.13);
        let angle = moving
          ? Math.atan2(dx, dz)
          : other
            ? Math.atan2(other.x - p.x, other.y - p.y)
            : a.a;
        a.a += Math.atan2(sin(angle - a.a), cos(angle - a.a)) * sm;
      }
      a.x = p.x;
      a.z = p.y;
      let ox = 0,
        oz = 0;
      if (!p.isPlayer)
        for (let o of all) {
          if (p === o) continue;
          let d = sim.distTo(p, o);
          if (d >= 0.72) continue;
          let theta =
            d > 0.01
              ? Math.atan2(p.x - o.x, p.y - o.y)
              : p.id > o.id
                ? 1.92
                : -1.22;
          ox += sin(theta) * (0.72 - d) * (o.isPlayer ? 1 : 0.51);
          oz += cos(theta) * (0.72 - d) * (o.isPlayer ? 1 : 0.51);
        }
      a.ox = (a.ox ?? ox) + (ox - (a.ox ?? ox)) * sm;
      a.oz = (a.oz ?? oz) + (oz - (a.oz ?? oz)) * sm;
      const x = p.x + a.ox,
        z = p.y + a.oz,
        tile = sim.world.tiles[idx(Math.round(p.x), Math.round(p.y))];
      let y =
        tile === Tile.DOCK
          ? 0.091
          : Math.abs(z - 15) < 0.58 && x > 32.4 && x < 37.64
            ? 0.092 + 0.19 * sin((pi * (x - 32.46)) / 5.0)
            : 0;
      a.lift = y;
      group.visible = true;
      group.position.set(x, y, z);
      group.rotation.y = a.a;
      // A ring marks you, the second player and whoever is picked.
      if (a.ring) {
        a.ring.visible = !!(p.isPlayer || p.isCompanion || st.selected === p);
        a.ring.material.color.setHex(
          p.isCompanion ? 0x5ab0f0 : p.isPlayer ? 0xffda63 : 0xf1e6d2,
        );
      }
      let k = a.weight,
        ph = a.phase,
        breathe = sin(2.47 * t + a.id),
        swing = sin(ph) * k;
      let bob = k * (0.042 - 0.042 * cos(2 * ph));
      torso.position.y = 0.524 + bob + 0.012 * breathe;
      torso.rotation.set(0.19 * k, 0.14 * swing, 0.025 * breathe * (1 - k));
      head.rotation.set(
        0.04 * breathe + (talking ? 0.104 * sin(t * 7) : 0),
        0.26 * sin(t * 1.42 + a.id) * (1 - k),
        0.034 * cos(t * 2 + a.id),
      );
      for (let { s, thigh, shin, arm, hand } of parts) {
        let step = sin(ph) * s,
          flex = Math.max(0, cos(ph) * s);
        thigh.position.y = 0.49 + bob;
        thigh.rotation.x =
          (-step * (p.isPlayer ? 0.83 : 0.64) - flex * 0.49) * k;
        shin.rotation.x = 0.051 + k * (0.069 + flex * 1.08);
        arm.rotation.z = s * (0.107 + 0.043 * breathe);
        arm.rotation.x =
          0.59 * swing * s -
          0.061 +
          (talking && s === 1 ? -0.6 + 0.18 * sin(t * 6) : 0);
        hand.rotation.x = -0.27 - 0.19 * k + (talking && s === 1 ? -0.93 : 0);
      }
    }
  };
}
