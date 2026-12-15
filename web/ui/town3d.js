// Low-poly 3D town (UI audit follow-up, PR 9).
// A second way to draw the same village: it reads the simulation and never changes it.
// Everything is built from code (boxes, prisms, cones), so there are no model or texture files.
// three.js is passed in, so this file loads nothing until the player picks the 3D look.
import { W, H, T, BUILDINGS, PROPS, idx, riverX, decorFor } from '../core/world.js';
import { personLook } from './sprites.js';
import { hashStr, makeRng } from '../core/rng.js';

export const PERSON_H = 1.05;
const WALL_H = { chapel: 2.3, tavern: 1.9, mill: 2.6, bakery: 1.7, smithy: 1.6, weaver: 1.7 };
const PLASTER = ['#e8dcc2', '#ddcfb2', '#efe4cf', '#d6c6a4', '#e3d3b8'];
const TILE_COLOR = {
  [T.GRASS]: '#5f8a43', [T.PATH]: '#c2a271', [T.WATER]: '#2d5a78', [T.BRIDGE]: '#8a6440', [T.WALL]: '#55703c',
  [T.FIELD]: '#b89d4c', [T.TREE]: '#4d7a3a', [T.PLAZA]: '#b3a68e', [T.DOCK]: '#7a5a3a', [T.PROP]: '#b3a68e',
};

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Light and sky for an hour of the day (0-24): pure numbers so they can be tested.
export function skyAt(hour, weather = 'sun') {
  const keys = [
    [0, '#0b1022', 0.18, 0.05], [5, '#1a1f3a', 0.22, 0.08], [6.5, '#e3a77a', 0.5, 0.5], [8, '#a9cde3', 0.75, 1.0],
    [16, '#a9cde3', 0.75, 1.0], [18.5, '#e08a5a', 0.55, 0.6], [20, '#2a2242', 0.28, 0.12], [24, '#0b1022', 0.18, 0.05],
  ];
  let i = 0;
  while (i < keys.length - 2 && hour >= keys[i + 1][0]) i++;
  const [h0, c0, a0, s0] = keys[i], [h1, c1, a1, s1] = keys[i + 1];
  const t = clamp((hour - h0) / (h1 - h0), 0, 1);
  const mix = (x, y) => { const p = parseInt(x.slice(1), 16), q = parseInt(y.slice(1), 16); const ch = (s) => Math.round(lerp((p >> s) & 255, (q >> s) & 255, t)); return (ch(16) << 16) | (ch(8) << 8) | ch(0); };
  let sky = mix(c0, c1), ambient = lerp(a0, a1, t), sun = lerp(s0, s1, t);
  if (weather === 'rain') { sky = darken(sky, 0.62); sun *= 0.35; ambient *= 0.9; }
  if (weather === 'fog') { sky = towards(sky, 0xc9cbc6, 0.55); sun *= 0.5; }
  if (weather === 'fair') { sky = towards(sky, 0xb7bcc0, 0.4); sun *= 0.75; }
  const night = clamp(1 - sun / 0.45, 0, 1);
  // The sun goes east to west over the day.
  const ang = ((hour - 6) / 12) * Math.PI;
  return { sky, ambient, sun, night, sunDir: [Math.cos(ang) * -1, Math.max(0.15, Math.sin(ang)), 0.55] };
}
function darken(c, k) { return ((Math.round(((c >> 16) & 255) * k)) << 16) | ((Math.round(((c >> 8) & 255) * k)) << 8) | Math.round((c & 255) * k); }
function towards(c, d, k) { const ch = (s) => Math.round(lerp((c >> s) & 255, (d >> s) & 255, k)); return (ch(16) << 16) | (ch(8) << 8) | ch(0); }

// Where the camera sits for a target point, looking north and down.
export function cameraPose({ zoom, target, aspect, fov = 38, pitchDeg = 52, near = false }) {
  const pitch = (pitchDeg * Math.PI) / 180;
  let dist, tx, tz;
  if (zoom === 'fit') {
    // Far enough that the whole 48 by 30 village fits on screen.
    const vf = Math.tan(((fov / 2) * Math.PI) / 180);
    const byW = (W * 0.56) / (vf * aspect), byH = (H * 0.62) / vf;
    dist = Math.max(byW, byH);
    tx = W / 2; tz = H / 2 + 1;
  } else {
    dist = near ? 11 : 14;
    tx = clamp(target[0], 5, W - 5); tz = clamp(target[1], 4, H - 3);
  }
  return { pos: [tx, Math.sin(pitch) * dist, tz + Math.cos(pitch) * dist], look: [tx, 0, tz], dist };
}

// ---------- building blocks ----------
// All static pieces are baked into a few big meshes with colours in the vertices: a handful of draw calls for the whole town.
function makeBaker(THREE) {
  const pos = [], nor = [], col = [];
  const tmp = new THREE.Color();
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  return {
    add(geom, matrix, color) {
      const g = geom.index ? geom.toNonIndexed() : geom;
      const p = g.attributes.position, q = g.attributes.normal;
      nm.getNormalMatrix(matrix);
      tmp.set(color);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(matrix); pos.push(v.x, v.y, v.z);
        n.fromBufferAttribute(q, i).applyMatrix3(nm).normalize(); nor.push(n.x, n.y, n.z);
        col.push(tmp.r, tmp.g, tmp.b);
      }
      if (g !== geom) g.dispose();
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return g;
    },
    get count() { return pos.length / 3; },
  };
}

// A gabled roof: ridge along x, length L, depth D, ridge height r, with overhang.
function roofGeometry(THREE, L, D, r, o = 0.18) {
  const x0 = -L / 2 - o, x1 = L / 2 + o, z0 = -D / 2 - o, z1 = D / 2 + o;
  const P = [
    // south slope
    x0, 0, z1, x1, 0, z1, x1, r, 0, x0, 0, z1, x1, r, 0, x0, r, 0,
    // north slope
    x1, 0, z0, x0, 0, z0, x0, r, 0, x1, 0, z0, x0, r, 0, x1, r, 0,
    // gables
    x0, 0, z0, x0, 0, z1, x0, r, 0,
    x1, 0, z1, x1, 0, z0, x1, r, 0,
    // underside
    x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z0, x1, 0, z1, x0, 0, z1,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

function M(THREE, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  return m;
}

function jitter(hex, rng, k = 0.06) {
  const n = parseInt(hex.slice(1), 16);
  const f = 1 + (rng.next() * 2 - 1) * k;
  const ch = (s) => clamp(Math.round(((n >> s) & 255) * f), 0, 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

// ---------- the static town ----------
export function buildTown(THREE, world, seed = 1, opts = {}) {
  const rng = makeRng((seed ^ 0x3d3d) >>> 0);
  const tiles = world.tiles;
  const group = new THREE.Group();
  group.name = 'town';
  const box = new THREE.BoxGeometry(1, 1, 1);
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const solid = makeBaker(THREE); // buildings, props, bridge
  const glow = makeBaker(THREE); // windows and lamps: light up at night
  const tileAt = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? tiles[idx(x, y)] : T.TREE);

  // Ground: one quad per tile, corners dip where water is near, a little roll elsewhere.
  const cornerH = (cx, cy) => {
    let water = false;
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const t = tileAt(cx + dx, cy + dy); if (t === T.WATER || t === T.BRIDGE) water = true; }
    if (water) return -0.42;
    const h = (hashStr(`${cx},${cy}`) % 1000) / 1000;
    const t = tileAt(cx, cy);
    return t === T.PATH || t === T.PLAZA ? h * 0.02 : h * 0.09;
  };
  const gp = [], gc = [];
  const c = new THREE.Color();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = tiles[idx(x, y)];
    c.set(jitter(TILE_COLOR[t] || '#5f8a43', rng, t === T.PLAZA ? 0.04 : 0.07));
    const a = [x, cornerH(x, y), y], b = [x + 1, cornerH(x + 1, y), y], d = [x, cornerH(x, y + 1), y + 1], e = [x + 1, cornerH(x + 1, y + 1), y + 1];
    for (const p of [a, d, b, b, d, e]) { gp.push(...p); gc.push(c.r, c.g, c.b); }
  }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
  gg.computeVertexNormals();
  const ground = new THREE.Mesh(gg, lit);
  ground.receiveShadow = true;
  ground.name = 'ground';
  group.add(ground);
  // A wide skirt so the edge of the map fades into fog instead of a void.
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(W + 120, H + 120), new THREE.MeshLambertMaterial({ color: 0x3f6a33 }));
  skirt.rotation.x = -Math.PI / 2; skirt.position.set(W / 2, -0.05, H / 2);
  skirt.name = 'skirt';
  group.add(skirt);

  // River surface: a separate gently moving sheet.
  const rx0 = Math.min(...Array.from({ length: H }, (_, y) => riverX(y))) - 2, rx1 = Math.max(...Array.from({ length: H }, (_, y) => riverX(y))) + 3;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(rx1 - rx0, H + 40, (rx1 - rx0) * 2, (H + 40) * 2), new THREE.MeshLambertMaterial({ color: 0x3f7fa8, transparent: true, opacity: 0.86, flatShading: true }));
  water.rotation.x = -Math.PI / 2; water.position.set((rx0 + rx1) / 2, -0.16, H / 2);
  water.name = 'water';
  group.add(water);

  // Bridge and dock decks.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = tiles[idx(x, y)];
    if (t === T.BRIDGE) {
      solid.add(box, M(THREE, x + 0.5, 0.06, y + 0.5, 0, 1.02, 0.12, 1.3), jitter('#8a6440', rng));
      solid.add(box, M(THREE, x + 0.5, 0.3, y - 0.1, 0, 1.02, 0.08, 0.08), 0x5e4128);
      solid.add(box, M(THREE, x + 0.5, 0.3, y + 1.1, 0, 1.02, 0.08, 0.08), 0x5e4128);
    } else if (t === T.DOCK) {
      solid.add(box, M(THREE, x + 0.5, 0.0, y + 0.5, 0, 1.02, 0.1, 0.9), jitter('#7a5a3a', rng));
      solid.add(box, M(THREE, x + 0.9, -0.25, y + 0.9, 0, 0.1, 0.6, 0.1), 0x4a3424);
    }
  }

  // Buildings.
  const roofs = [];
  for (const b of BUILDINGS) {
    const brng = makeRng(hashStr(b.id) >>> 0);
    const wh = WALL_H[b.id] || 1.45;
    const cx = b.x + b.w / 2, cz = b.y + b.h / 2;
    const isMill = b.id === 'mill';
    // Stone footing, then plaster walls.
    solid.add(box, M(THREE, cx, 0.08, cz, 0, b.w + 0.08, 0.2, b.h + 0.08), jitter('#7d7466', brng, 0.04));
    const wallCol = b.id === 'chapel' ? 0xd9d4c4 : b.id === 'smithy' ? 0x8f8678 : isMill ? 0xc9b48a : jitter(PLASTER[hashStr(b.id) % PLASTER.length], brng, 0.03);
    solid.add(box, M(THREE, cx, 0.18 + wh / 2, cz, 0, b.w - 0.04, wh, b.h - 0.04), wallCol);
    // Timber corner posts and a beam, for the half-timbered look.
    if (b.id !== 'chapel' && b.id !== 'smithy') {
      for (const [px, pz] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) solid.add(box, M(THREE, px + (px === b.x ? 0.04 : -0.04), 0.18 + wh / 2, pz + (pz === b.y ? 0.04 : -0.04), 0, 0.14, wh, 0.14), 0x5a3e28);
      solid.add(box, M(THREE, cx, 0.18 + wh * 0.55, b.y + b.h - 0.01, 0, b.w, 0.1, 0.06), 0x5a3e28);
    }
    // Roof: ridge along the longer side.
    const along = b.w >= b.h;
    const L = along ? b.w : b.h, D = along ? b.h : b.w;
    const r = Math.min(1.6, D * 0.42 + 0.3);
    const roofG = roofGeometry(THREE, L, D, r);
    solid.add(roofG, M(THREE, cx, 0.18 + wh, cz, along ? 0 : Math.PI / 2), jitter(b.roof, brng, 0.04));
    roofG.dispose();
    roofs.push({ id: b.id, top: 0.18 + wh + r });
    // Door on the side that faces the door tile.
    const [dx, dy] = b.door;
    const side = dy >= b.y + b.h ? 'S' : dy < b.y ? 'N' : dx < b.x ? 'Wd' : 'E';
    const dpos = side === 'S' ? [dx + 0.5, b.y + b.h + 0.02] : side === 'N' ? [dx + 0.5, b.y - 0.02] : side === 'Wd' ? [b.x - 0.02, dy + 0.5] : [b.x + b.w + 0.02, dy + 0.5];
    solid.add(box, M(THREE, dpos[0], 0.18 + 0.42, dpos[1], side === 'S' || side === 'N' ? 0 : Math.PI / 2, 0.5, 0.84, 0.06), 0x4a2f1c);
    // Windows: two per long wall, skipping the door spot.
    for (const face of ['S', 'N']) {
      const z = face === 'S' ? b.y + b.h + 0.015 : b.y - 0.015;
      const n = Math.max(1, Math.floor(b.w / 2));
      for (let i = 0; i < n; i++) {
        const wx = b.x + ((i + 0.5) * b.w) / n;
        if (face === side && Math.abs(wx - dpos[0]) < 0.7) continue;
        glow.add(box, M(THREE, wx, 0.18 + wh * 0.6, z, 0, 0.34, 0.3, 0.04), 0xffd27a);
        solid.add(box, M(THREE, wx, 0.18 + wh * 0.6 - 0.18, z, 0, 0.44, 0.05, 0.07), 0x5a3e28);
      }
    }
    // Chimneys on homes, bakery, smithy and tavern.
    if (b.id.startsWith('cott') || ['bakery', 'smithy', 'tavern', 'farm', 'herbs'].includes(b.id)) {
      const off = along ? [L * 0.28, -D * 0.12] : [-D * 0.12, L * 0.28];
      solid.add(box, M(THREE, cx + off[0], 0.18 + wh + r * 0.75, cz + off[1], 0, 0.3, r * 0.9 + 0.3, 0.3), 0x6d6257);
    }
    // Chapel tower and spire.
    if (b.id === 'chapel') {
      const tx = cx, tz = b.y + b.h - 0.8;
      solid.add(box, M(THREE, tx, 0.18 + (wh + 1.3) / 2, tz, 0, 1.2, wh + 1.3, 1.2), 0xe2ddcf);
      const spire = new THREE.ConeGeometry(0.95, 1.9, 4);
      solid.add(spire, M(THREE, tx, 0.18 + wh + 1.3 + 0.95, tz, Math.PI / 4), 0x7e8a96);
      spire.dispose();
      glow.add(box, M(THREE, tx, 0.18 + wh + 0.7, tz + 0.61, 0, 0.3, 0.5, 0.04), 0xffd27a);
    }
  }

  // Props: well, market stalls, water wheel.
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  let wheel = null, sails = null;
  for (const p of PROPS) {
    const x = p.x + 0.5, z = p.y + 0.5;
    if (p.kind === 'well') {
      solid.add(cyl, M(THREE, x, 0.22, z, 0, 0.42, 0.44, 0.42), 0x8c857a);
      solid.add(cyl, M(THREE, x, 0.45, z, 0, 0.32, 0.04, 0.32), 0x2d5a78);
      for (const s of [-1, 1]) solid.add(box, M(THREE, x + s * 0.36, 0.7, z, 0, 0.07, 0.9, 0.07), 0x5a3e28);
      const rg = roofGeometry(THREE, 0.9, 0.7, 0.35, 0.06);
      solid.add(rg, M(THREE, x, 1.12, z), 0x8a4a2e);
      rg.dispose();
      glow.add(box, M(THREE, x + 0.36, 1.0, z + 0.1, 0, 0.1, 0.12, 0.1), 0xffc864);
    } else if (p.kind === 'stall') {
      const awn = [0xd65a4a, 0x4a8ad6, 0xe0b040, 0x5aa86a][hashStr(p.id) % 4];
      solid.add(box, M(THREE, x, 0.4, z, 0, 0.9, 0.08, 0.6), 0x8a6440);
      for (const sx of [-0.4, 0.4]) for (const sz of [-0.25, 0.25]) solid.add(box, M(THREE, x + sx, 0.45, z + sz, 0, 0.06, 0.9, 0.06), 0x5a3e28);
      solid.add(box, M(THREE, x, 0.95, z + 0.05, 0, 1.0, 0.05, 0.75, -0.25), awn);
      for (let i = 0; i < 3; i++) solid.add(box, M(THREE, x - 0.25 + i * 0.25, 0.5, z, 0, 0.16, 0.12, 0.16), [0xd8a040, 0xb85a3a, 0x7aa84a][(i + hashStr(p.id)) % 3]);
    } else if (p.kind === 'wheel') {
      wheel = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.07, 4, 10), lit);
      const paddles = makeBaker(THREE);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; paddles.add(box, M(THREE, 0, Math.sin(a) * 0.62, Math.cos(a) * 0.62, 0, 0.3, 0.08, 0.36, a), 0x6b4a30); }
      paddles.add(cyl, M(THREE, 0, 0, 0, 0, 0.1, 0.4, 0.1, 0, Math.PI / 2), 0x3a2a1a);
      const pm = new THREE.Mesh(paddles.build(), lit);
      setColor(THREE, rim.geometry, 0x6b4a30);
      wheel.add(rim, pm);
      rim.rotation.y = Math.PI / 2;
      wheel.position.set(x + 0.7, 0.35, z);
      wheel.name = 'waterwheel';
      group.add(wheel);
    }
  }
  // Mill sails on the mill's front.
  const mill = BUILDINGS.find((b) => b.id === 'mill');
  if (mill) {
    sails = new THREE.Group();
    const sb = makeBaker(THREE);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      sb.add(box, M(THREE, Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0, 0, 1.9, 0.08, 0.05, 0, a), 0x5a3e28);
      sb.add(box, M(THREE, Math.cos(a + 0.12) * 1.05, Math.sin(a + 0.12) * 1.05, 0.02, 0, 1.5, 0.34, 0.02, 0, a), 0xe9e0cc);
    }
    sails.add(new THREE.Mesh(sb.build(), lit));
    sails.position.set(mill.x + mill.w / 2, 0.18 + (WALL_H.mill) + 0.3, mill.y + mill.h + 0.25);
    sails.name = 'sails';
    group.add(sails);
  }

  // Town decor (PR 10): the same pieces the pixel map draws, as small low-poly shapes.
  // Lamps glow at night; signposts carry an arm per district they point to.
  const cone = new THREE.ConeGeometry(1, 1, 6);
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const ARM_DIR = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const decor = opts.decor || decorFor(world);
  for (const d of decor) {
    const x = d.x + 0.5, z = d.y + 0.5, r = (hashStr(`${d.kind}${d.x},${d.y}`) % 628) / 100;
    switch (d.kind) {
      case 'lamp':
        solid.add(box, M(THREE, x, 0.7, z, 0, 0.07, 1.4, 0.07), 0x2f2a26);
        solid.add(box, M(THREE, x, 1.58, z, 0, 0.24, 0.05, 0.24), 0x2f2a26);
        glow.add(box, M(THREE, x, 1.45, z, 0, 0.18, 0.2, 0.18), 0xffc864);
        break;
      case 'sign': {
        solid.add(box, M(THREE, x, 0.6, z, 0, 0.08, 1.2, 0.08), 0x5a3e28);
        (d.arms || []).forEach(([, dir], i) => {
          const [ax, az] = ARM_DIR[dir] || [1, 0];
          solid.add(box, M(THREE, x + ax * 0.28, 1.05 - i * 0.17, z + az * 0.28, az ? Math.PI / 2 : 0, 0.5, 0.12, 0.04), 0xd9c08a);
        });
        break;
      }
      case 'grave': solid.add(box, M(THREE, x, 0.22, z, r * 0.05, 0.36, 0.44, 0.1), 0x9a958c); break;
      case 'yew': solid.add(cone, M(THREE, x, 0.7, z, 0, 0.32, 1.4, 0.32), 0x2a4a2a); break;
      case 'herbbed': case 'flowerbed':
        solid.add(box, M(THREE, x, 0.06, z, 0, 0.8, 0.12, 0.6), 0x5a4030);
        for (let i = 0; i < 3; i++) solid.add(ico, M(THREE, x - 0.25 + i * 0.25, 0.18, z, r + i, 0.1, 0.1, 0.1), d.kind === 'herbbed' ? 0x6ea84a : [0xd85a6a, 0xe8c84a, 0x9a6ad6][i]);
        break;
      case 'dyerack':
        for (const s2 of [-0.35, 0.35]) solid.add(box, M(THREE, x + s2, 0.45, z, 0, 0.06, 0.9, 0.06), 0x5a3e28);
        solid.add(box, M(THREE, x, 0.88, z, 0, 0.8, 0.05, 0.05), 0x5a3e28);
        [0xb84a4a, 0x4a6ab8, 0xd8b040].forEach((col, i) => solid.add(box, M(THREE, x - 0.22 + i * 0.22, 0.6, z, 0, 0.16, 0.5, 0.02), col));
        break;
      case 'woodpile': for (let i = 0; i < 3; i++) solid.add(cyl, M(THREE, x, 0.09 + i * 0.14, z, 0, 0.08, 0.7 - i * 0.1, 0.08, 0, Math.PI / 2), 0x7a5232); break;
      case 'anvil': solid.add(box, M(THREE, x, 0.15, z, 0, 0.2, 0.3, 0.2), 0x5a4a3a); solid.add(box, M(THREE, x, 0.34, z, 0, 0.44, 0.1, 0.18), 0x3a3a40); break;
      case 'barrel': solid.add(cyl, M(THREE, x, 0.24, z, 0, 0.2, 0.48, 0.2), 0x7a5232); solid.add(cyl, M(THREE, x, 0.36, z, 0, 0.21, 0.04, 0.21), 0x3a3a3a); break;
      case 'crate': solid.add(box, M(THREE, x, 0.2, z, r * 0.2, 0.4, 0.4, 0.4), 0x9a7448); break;
      case 'bench': solid.add(box, M(THREE, x, 0.26, z, 0, 0.8, 0.06, 0.26), 0x7a5232); for (const s2 of [-0.32, 0.32]) solid.add(box, M(THREE, x + s2, 0.12, z, 0, 0.06, 0.24, 0.22), 0x4a3424); break;
      case 'board':
        for (const s2 of [-0.35, 0.35]) solid.add(box, M(THREE, x + s2, 0.55, z, 0, 0.07, 1.1, 0.07), 0x5a3e28);
        solid.add(box, M(THREE, x, 0.85, z, 0, 0.8, 0.5, 0.05), 0x8a6440);
        solid.add(box, M(THREE, x - 0.15, 0.88, z + 0.03, 0, 0.22, 0.26, 0.01), 0xefe6d2);
        solid.add(box, M(THREE, x + 0.18, 0.82, z + 0.03, 0, 0.2, 0.2, 0.01), 0xefe6d2);
        break;
      case 'cart':
        solid.add(box, M(THREE, x, 0.38, z, 0, 0.9, 0.24, 0.55), 0x8a6440);
        for (const s2 of [-0.3, 0.3]) solid.add(cyl, M(THREE, x, 0.24, z + s2, 0, 0.24, 0.05, 0.24, Math.PI / 2), 0x4a3424);
        break;
      case 'timber': for (let i = 0; i < 3; i++) solid.add(box, M(THREE, x, 0.07 + i * 0.12, z - 0.1 + (i % 2) * 0.2, 0, 0.9, 0.11, 0.14), 0xa07a4a); break;
      case 'sawhorse': solid.add(box, M(THREE, x, 0.4, z, 0, 0.8, 0.08, 0.1), 0x8a6440); for (const s2 of [-0.3, 0.3]) solid.add(box, M(THREE, x + s2, 0.2, z, 0, 0.06, 0.42, 0.3), 0x5a3e28); break;
      case 'washing':
        for (const s2 of [-0.42, 0.42]) solid.add(box, M(THREE, x + s2, 0.5, z, 0, 0.05, 1.0, 0.05), 0x5a3e28);
        [0xefe6d2, 0x8ab0d6, 0xd6a08a].forEach((col, i) => solid.add(box, M(THREE, x - 0.25 + i * 0.25, 0.78, z, 0, 0.18, 0.26, 0.02), col));
        break;
      case 'boat': solid.add(box, M(THREE, x, -0.08, z, 0.3, 0.42, 0.14, 0.95), 0x6b4a30); solid.add(box, M(THREE, x, -0.01, z, 0.3, 0.32, 0.03, 0.2), 0x8a6440); break;
      case 'haystack': solid.add(cone, M(THREE, x, 0.36, z, r, 0.42, 0.72, 0.42), 0xd8b85a); break;
      case 'scarecrow':
        solid.add(box, M(THREE, x, 0.55, z, 0, 0.06, 1.1, 0.06), 0x5a3e28);
        solid.add(box, M(THREE, x, 0.85, z, 0, 0.6, 0.06, 0.06), 0x5a3e28);
        solid.add(box, M(THREE, x, 0.78, z, 0, 0.26, 0.3, 0.12), 0x8a5a3a);
        solid.add(ico, M(THREE, x, 1.12, z, 0, 0.12, 0.12, 0.12), 0xd8b85a);
        solid.add(cone, M(THREE, x, 1.26, z, 0, 0.18, 0.14, 0.18), 0x5a4030);
        break;
      case 'fence':
        solid.add(box, M(THREE, x, 0.3, z, 0, 1.0, 0.05, 0.05), 0x7a5a3a);
        solid.add(box, M(THREE, x, 0.16, z, 0, 1.0, 0.05, 0.05), 0x7a5a3a);
        solid.add(box, M(THREE, x - 0.45, 0.22, z, 0, 0.07, 0.44, 0.07), 0x5a3e28);
        break;
      case 'sheep':
        solid.add(ico, M(THREE, x, 0.3, z, r, 0.26, 0.2, 0.2), 0xf0ece0);
        solid.add(box, M(THREE, x + 0.24, 0.34, z, 0, 0.12, 0.12, 0.12), 0x2f2a26);
        break;
      case 'reeds': for (let i = 0; i < 3; i++) solid.add(cone, M(THREE, x - 0.2 + i * 0.2, 0.2, z + (i % 2) * 0.15, 0, 0.04, 0.5, 0.04), 0x6a8a3a); break;
      default: break;
    }
  }

  const solidMesh = new THREE.Mesh(solid.build(), lit);
  solidMesh.castShadow = true; solidMesh.receiveShadow = true; solidMesh.name = 'buildings';
  group.add(solidMesh);
  const glowMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffb84a, emissiveIntensity: 0 });
  const glowMesh = new THREE.Mesh(glow.build(), glowMat);
  glowMesh.name = 'windows';
  group.add(glowMesh);

  // Trees: instanced trunks, round crowns and pines.
  const treeSpots = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tiles[idx(x, y)] === T.TREE) treeSpots.push([x, y]);
  const trunkG = new THREE.CylinderGeometry(0.07, 0.11, 0.6, 5);
  const roundG = new THREE.IcosahedronGeometry(0.5, 0);
  const pineG = new THREE.ConeGeometry(0.45, 1.3, 6);
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x5a3e28, flatShading: true }), treeSpots.length);
  const leafMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const pines = treeSpots.filter(([x, y]) => hashStr(`t${x},${y}`) % 3 === 0);
  const rounds = treeSpots.filter(([x, y]) => hashStr(`t${x},${y}`) % 3 !== 0);
  const roundM = new THREE.InstancedMesh(roundG, leafMat, Math.max(1, rounds.length));
  const pineM = new THREE.InstancedMesh(pineG, leafMat, Math.max(1, pines.length));
  const greens = ['#3f6e35', '#4b7d3a', '#36602f', '#5a8a42', '#2f5a33'];
  treeSpots.forEach(([x, y], i) => {
    const h = hashStr(`t${x},${y}`);
    const ox = ((h >>> 4) % 100) / 100 * 0.4 - 0.2, oz = ((h >>> 11) % 100) / 100 * 0.4 - 0.2;
    trunks.setMatrixAt(i, M(THREE, x + 0.5 + ox, 0.3, y + 0.5 + oz));
  });
  rounds.forEach(([x, y], i) => {
    const h = hashStr(`t${x},${y}`), s = 0.85 + ((h >>> 7) % 40) / 100;
    const ox = ((h >>> 4) % 100) / 100 * 0.4 - 0.2, oz = ((h >>> 11) % 100) / 100 * 0.4 - 0.2;
    roundM.setMatrixAt(i, M(THREE, x + 0.5 + ox, 0.75 + 0.25 * s, y + 0.5 + oz, h % 6, s, s * 1.1, s));
    roundM.setColorAt(i, c.set(greens[h % greens.length]));
  });
  pines.forEach(([x, y], i) => {
    const h = hashStr(`t${x},${y}`), s = 0.85 + ((h >>> 7) % 40) / 100;
    const ox = ((h >>> 4) % 100) / 100 * 0.4 - 0.2, oz = ((h >>> 11) % 100) / 100 * 0.4 - 0.2;
    pineM.setMatrixAt(i, M(THREE, x + 0.5 + ox, 0.55 + 0.65 * s, y + 0.5 + oz, h % 6, s, s, s));
    pineM.setColorAt(i, c.set(greens[(h >>> 3) % 3 + 2]));
  });
  for (const m of [trunks, roundM, pineM]) { m.castShadow = true; m.name = 'trees'; group.add(m); }
  if (!rounds.length) roundM.count = 0;
  if (!pines.length) pineM.count = 0;

  // Wheat tufts on the fields and a few flowers on the grass.
  const tuftG = new THREE.ConeGeometry(0.09, 0.4, 4);
  const fieldSpots = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tiles[idx(x, y)] === T.FIELD) for (let k = 0; k < 3; k++) fieldSpots.push([x + 0.2 + k * 0.3, y + 0.3 + ((x + k) % 2) * 0.4]);
  const tufts = new THREE.InstancedMesh(tuftG, new THREE.MeshLambertMaterial({ color: 0xd6b85a, flatShading: true }), Math.max(1, fieldSpots.length));
  fieldSpots.forEach(([x, z], i) => tufts.setMatrixAt(i, M(THREE, x, 0.2, z, i)));
  tufts.count = fieldSpots.length; tufts.name = 'wheat';
  group.add(tufts);
  const flowerSpots = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tiles[idx(x, y)] === T.GRASS && hashStr(`f${x},${y}`) % 5 === 0) flowerSpots.push([x, y]);
  const flowerG = new THREE.OctahedronGeometry(0.06, 0);
  const flowers = new THREE.InstancedMesh(flowerG, new THREE.MeshLambertMaterial({ flatShading: true }), Math.max(1, flowerSpots.length));
  const fcol = ['#f2e9d8', '#e8c64a', '#d86a8a', '#9a7ad8'];
  flowerSpots.forEach(([x, y], i) => { const h = hashStr(`f${x},${y}`); flowers.setMatrixAt(i, M(THREE, x + 0.2 + (h % 60) / 100, 0.12, y + 0.2 + ((h >>> 6) % 60) / 100)); flowers.setColorAt(i, c.set(fcol[h % 4])); });
  flowers.count = flowerSpots.length; flowers.name = 'flowers';
  group.add(flowers);

  // Festival bunting across the plaza, shown only on festival days.
  const bunting = makeBaker(THREE);
  const flagG = new THREE.ConeGeometry(0.12, 0.25, 3);
  const flagCols = [0xe05a5a, 0xf0c050, 0x5ab0e0, 0x80c060];
  for (let i = 0; i < 18; i++) bunting.add(flagG, M(THREE, 14.5 + i * 0.5, 1.75 - Math.sin((i / 17) * Math.PI) * 0.3, 11.2, 0, 1, 1, 1, Math.PI, 0), flagCols[i % 4]);
  for (let i = 0; i < 18; i++) bunting.add(flagG, M(THREE, 14.5 + i * 0.5, 1.75 - Math.sin((i / 17) * Math.PI) * 0.3, 19.8, 0, 1, 1, 1, Math.PI, 0), flagCols[(i + 2) % 4]);
  const buntMesh = new THREE.Mesh(bunting.build(), lit);
  buntMesh.name = 'bunting'; buntMesh.visible = false;
  group.add(buntMesh);

  box.dispose(); cyl.dispose(); flagG.dispose();
  return { group, ground, water, wheel, sails, glowMat, bunting: buntMesh, roofs, solidVerts: solid.count };
}

function setColor(THREE, geom, hex) {
  const n = geom.attributes.position.count, cc = new THREE.Color(hex), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; }
  geom.setAttribute('color', new THREE.BufferAttribute(a, 3));
}

// ---------- people ----------
export function buildPerson(THREE, p) {
  const look = personLook(p);
  const pal = look.pal;
  const has = (k) => pal[k] && pal[k] !== '#000000';
  const g = new THREE.Group();
  g.name = 'person:' + p.id;
  const mat = (col) => new THREE.MeshLambertMaterial({ color: col, flatShading: true });
  const body = new THREE.Group();
  g.add(body);
  // Legs swing from the hip.
  const legG = new THREE.BoxGeometry(0.11, 0.34, 0.12);
  legG.translate(0, -0.17, 0);
  const legs = [-0.07, 0.07].map((x) => { const l = new THREE.Mesh(legG, mat(pal.l)); l.position.set(x, 0.36, 0); l.castShadow = true; body.add(l); return l; });
  const robe = has('r');
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, robe ? 0.24 : 0.19, robe ? 0.62 : 0.42, 6), mat(robe ? pal.r : pal.b));
  torso.position.y = robe ? 0.36 + 0.06 : 0.36 + 0.2;
  torso.castShadow = true;
  body.add(torso);
  if (robe) { const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.16, 6), mat(pal.b)); sh.position.y = 0.66; body.add(sh); }
  if (has('a')) { const ap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.03), mat(pal.a)); ap.position.set(0, 0.5, 0.17); body.add(ap); }
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 1), mat(pal.s));
  head.position.y = 0.88;
  head.castShadow = true;
  body.add(head);
  if (look.style !== 'bald') {
    const hair = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 1), mat(pal.h));
    hair.scale.set(1.02, look.style === 'long' ? 1.0 : 0.62, 1.04);
    hair.position.set(0, look.style === 'long' ? 0.9 : 0.95, -0.025);
    body.add(hair);
  }
  if (look.beard) { const bd = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.05), mat(pal.h)); bd.position.set(0, 0.8, 0.12); body.add(bd); }
  if (has('c')) {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 8), mat(pal.c));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.14, 8), mat(pal.c));
    brim.position.y = 1.01; top.position.y = 1.08;
    body.add(brim, top);
  }
  // Eyes, so you can tell which way someone faces.
  const eyeM = mat('#1a1410');
  for (const x of [-0.05, 0.05]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.02), eyeM); e.position.set(x, 0.9, 0.135); body.add(e); }
  // Soft blob shadow (works without shadow maps, so phones get it too).
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.28, 10), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02;
  g.add(blob);
  // Ring for the player, the friend and whoever is picked.
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.4, 20), new THREE.MeshBasicMaterial({ color: 0xf0b45a, transparent: true, opacity: 0.9, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false;
  g.add(ring);
  // Thinking marker: a blue ball for the fast lane, a pink diamond for the strong lane.
  const fast = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0x3fd0ff, transparent: true }));
  const strong = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: 0xff5ad9, transparent: true }));
  for (const m of [fast, strong]) { m.position.y = 1.35; m.visible = false; g.add(m); }
  const zz = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.02), new THREE.MeshBasicMaterial({ color: 0xf1e6d2 }));
  zz.position.set(0.2, 1.2, 0); zz.visible = false;
  g.add(zz);
  return { g, body, legs, ring, fast, strong, zz, yaw: 0, lx: p.x, ly: p.y };
}

// ---------- the view ----------
// opts: { canvas, phone, reducedMotion }. Returns null if WebGL is not available.
export function createTown3d(THREE, opts) {
  let renderer;
  try {
    // globalThis.__hamletTestRenderer lets the stand-in browser test drive this path without WebGL.
    const make = opts.makeRenderer || globalThis.__hamletTestRenderer || ((o) => new THREE.WebGLRenderer(o));
    renderer = make({ canvas: opts.canvas, antialias: !opts.phone, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, opts.phone ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (!opts.phone) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  const view = makeView(THREE, opts);
  view.renderer = renderer;
  const render = view.render;
  view.render = (sim, st, now, size) => {
    if (size.w < 2 || size.h < 2) return;
    const cw = Math.round(size.w), ch = Math.round(size.h);
    if (view._w !== cw || view._h !== ch) { renderer.setSize(cw, ch, false); view._w = cw; view._h = ch; }
    render(sim, st, now, size);
    renderer.render(view.scene, view.camera);
  };
  view.dispose = () => { renderer.dispose(); view.scene.traverse((o) => { o.geometry?.dispose?.(); }); };
  return view;
}

// The scene, camera and per-frame update, without a renderer (so it can be tested in node).
export function makeView(THREE, opts = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1.6, 0.3, 220);
  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x4a5a32, 0.8);
  const sun = new THREE.DirectionalLight(0xfff1d8, 1.0);
  sun.castShadow = !opts.phone;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
  sun.shadow.bias = -0.0008;
  scene.add(hemi, sun, sun.target);
  scene.fog = new THREE.Fog(0xa9cde3, 26, 70);
  scene.background = new THREE.Color(0xa9cde3);
  // Rain: falling streaks around the camera target.
  const RAIN = 700;
  const rainG = new THREE.BufferGeometry();
  const rp = new Float32Array(RAIN * 6);
  rainG.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rainG, new THREE.LineBasicMaterial({ color: 0xb4c8e6, transparent: true, opacity: 0.45 }));
  rain.frustumCulled = false; rain.visible = false;
  scene.add(rain);
  const seeds = Array.from({ length: RAIN }, (_, i) => [((i * 97.13) % 28) - 14, ((i * 53.71) % 12), ((i * 31.7) % 24) - 14]);

  const view = { scene, camera, town: null, people: new Map(), worldFor: null, simFor: null, target: null, opts };
  const v3 = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  view.build = (sim) => {
    if (view.town) { scene.remove(view.town.group); view.town.group.traverse((o) => o.geometry?.dispose?.()); }
    view.town = buildTown(THREE, sim.world, sim.seed, opts);
    scene.add(view.town.group);
    view.worldFor = sim.world;
  };

  view.render = (sim, st, now, size) => {
    if (view.worldFor !== sim.world) view.build(sim);
    if (view.simFor !== sim) { for (const p of view.people.values()) scene.remove(p.g); view.people.clear(); view.simFor = sim; view.target = null; }
    const reduced = !!st.settings?.reducedMotion;
    const hour = sim.hour();
    const sky = skyAt(hour, sim.weather);
    scene.background.setHex(sky.sky);
    scene.fog.color.setHex(sky.sky);
    hemi.intensity = sky.ambient * 1.25;
    sun.intensity = sky.sun * 1.6;
    sun.color.setHex(hour > 17 || hour < 8 ? 0xffc89a : 0xfff1d8);
    view.town.glowMat.emissiveIntensity = sky.night * 1.4;
    view.town.bunting.visible = sim.weather === 'festival';
    // Moving parts.
    const t = now / 1000;
    if (view.town.wheel && !reduced) view.town.wheel.rotation.x = -t * 0.9;
    if (view.town.sails && !reduced) view.town.sails.rotation.z = t * 0.5;
    if (!reduced) {
      const wp = view.town.water.geometry.attributes.position;
      for (let i = 0; i < wp.count; i++) wp.setZ(i, Math.sin(wp.getX(i) * 1.7 + t * 1.3) * 0.03 + Math.cos(wp.getY(i) * 1.3 + t) * 0.03);
      wp.needsUpdate = true;
    }
    // Camera: follow the player (or the spectator focus), or show the whole map.
    const tgt = st.focusPoint || [sim.player.x + 0.5, sim.player.y + 0.5];
    if (!view.target || reduced) view.target = [...tgt];
    else { view.target[0] = lerp(view.target[0], tgt[0], 0.1); view.target[1] = lerp(view.target[1], tgt[1], 0.1); }
    camera.aspect = size.w / size.h;
    const pose = cameraPose({ zoom: st.zoom, target: view.target, aspect: camera.aspect, near: size.w < 500, pitchDeg: 52 });
    camera.position.set(...pose.pos);
    // Fog starts past the target so the village stays clear and the edges melt away.
    scene.fog.near = pose.dist * (sim.weather === 'fog' ? 0.55 : 1.15) + (sim.weather === 'fog' ? 0 : 4);
    scene.fog.far = pose.dist * (sim.weather === 'fog' ? 1.7 : 3.2) + 10;
    camera.lookAt(...pose.look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Sun and its shadow box travel with the view.
    sun.target.position.set(pose.look[0], 0, pose.look[2]);
    sun.position.set(pose.look[0] + sky.sunDir[0] * 25, sky.sunDir[1] * 25, pose.look[2] + sky.sunDir[2] * 25);
    const half = st.zoom === 'fit' ? 28 : 15;
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
    sun.shadow.camera.updateProjectionMatrix();
    // Rain.
    rain.visible = sim.weather === 'rain' && !reduced;
    if (rain.visible) {
      for (let i = 0; i < RAIN; i++) {
        const [sx, sy, sz] = seeds[i];
        const y = 12 - ((sy + t * 9) % 12);
        const x = pose.look[0] + sx, z = pose.look[2] + sz;
        rp.set([x, y, z, x - 0.05, y - 0.4, z], i * 6);
      }
      rainG.attributes.position.needsUpdate = true;
    }
    // People.
    const list = [...sim.villagers, ...(st.spectator ? [] : [sim.player]), ...(sim.companion ? [sim.companion] : [])];
    const seen = new Set();
    for (const p of list) {
      seen.add(p.id);
      let r = view.people.get(p.id);
      if (!r) { r = buildPerson(THREE, p); view.people.set(p.id, r); scene.add(r.g); }
      const dx = p.x - r.lx, dy = p.y - r.ly;
      if (Math.abs(dx) + Math.abs(dy) > 0.002) r.yaw = Math.atan2(dx, dy);
      r.lx = p.x; r.ly = p.y;
      const turn = ((r.yaw - r.body.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      r.body.rotation.y += reduced ? turn : turn * 0.25;
      r.g.position.set(p.x + 0.5, 0, p.y + 0.5);
      const moving = p.path && p.path.length && !reduced;
      const ph = now / 140 + (hashStr(p.id) % 7);
      r.legs[0].rotation.x = moving ? Math.sin(ph) * 0.6 : 0;
      r.legs[1].rotation.x = moving ? -Math.sin(ph) * 0.6 : 0;
      r.body.position.y = moving ? Math.abs(Math.sin(ph)) * 0.04 : 0;
      r.body.rotation.z = p.asleep ? 0.0 : 0;
      r.zz.visible = !!p.asleep;
      if (p.asleep && !reduced) { r.zz.position.y = 1.15 + ((t * 0.4 + (hashStr(p.id) % 10) / 10) % 1) * 0.3; }
      const sel = st.selected === p;
      r.ring.visible = sel || p.isPlayer || p.isCompanion;
      r.ring.material.color.setHex(p.isCompanion ? 0x5ab0f0 : sel && !p.isPlayer ? 0xf1e6d2 : 0xf0b45a);
      const lane = st.laneOf ? st.laneOf(p, now) : null;
      r.fast.visible = lane === 'fast';
      r.strong.visible = lane === 'strong';
      const pulse = p.thinking && !reduced ? 0.55 + 0.45 * Math.sin(now / 110) : 1;
      r.fast.material.opacity = r.strong.material.opacity = pulse;
      if (lane === 'strong' && !reduced) r.strong.rotation.y = t * 2;
      if (st.colors) { r.fast.material.color.set(st.colors.fast); r.strong.material.color.set(st.colors.strong); }
    }
    for (const [id, r] of view.people) if (!seen.has(id)) { scene.remove(r.g); view.people.delete(id); }
    view.size = size;
  };

  // World tile point (x, y) at height h above the ground, to screen pixels.
  view.project = (x, y, h = 0) => {
    v3.set(x + 0.5, h, y + 0.5).project(camera);
    const s = view.size || { w: 1, h: 1 };
    return [(v3.x + 1) / 2 * s.w, (1 - v3.y) / 2 * s.h, v3.z];
  };
  // Screen pixels to the world tile under them (on the ground).
  view.unproject = (sx, sy) => {
    const s = view.size || { w: 1, h: 1 };
    ray.setFromCamera(new THREE.Vector2((sx / s.w) * 2 - 1, -(sy / s.h) * 2 + 1), camera);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return [hit.x - 0.5, hit.z - 0.5];
  };
  // The person under a screen point, judged by their projected body.
  view.pick = (sx, sy, people) => {
    let best = null, bd = Infinity;
    for (const p of people) {
      const [fx, fy, fz] = view.project(p.x, p.y, 0), [hx, hy] = view.project(p.x, p.y, PERSON_H);
      if (fz > 1) continue;
      // Distance from the tap to the line from feet to head (figures lean near the screen edges).
      const hgt = Math.max(8, Math.hypot(hx - fx, hy - fy)), wid = Math.max(10, hgt * 0.55);
      const ux = (hx - fx) / hgt, uy = (hy - fy) / hgt;
      const along = (sx - fx) * ux + (sy - fy) * uy;
      if (along < -4 || along > hgt + 4) continue;
      const d = Math.abs((sx - fx) * uy - (sy - fy) * ux);
      if (d > wid / 2) continue;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  return view;
}
