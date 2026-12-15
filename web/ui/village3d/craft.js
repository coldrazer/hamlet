// Local model space: +Y up, +Z towards the front door. Batch by material.
import * as T from "../../vendor/three.module.min.js";
export const pi = Math.PI,
  tau = 2 * pi,
  sin = Math.sin,
  cos = Math.cos;
export const wood = 0x623a29,
  dark = 0x3b2926,
  oak = 0xa86938,
  gold = 0xfab54f,
  plaster = 0xffe4b0,
  slate = 0x435773,
  cream = 0xfff1ca;
export const tint = (c, s) => new T.Color(c).multiplyScalar(s);
const cube = new T.BoxGeometry(),
  stone = new T.DodecahedronGeometry(1),
  ico = new T.IcosahedronGeometry(1),
  cache = {};
const vec = new T.Vector3(),
  norm = new T.Vector3(),
  m = new T.Matrix4(),
  q = new T.Quaternion(),
  rot = new T.Euler(),
  pos = new T.Vector3(),
  size = new T.Vector3(),
  up = new T.Vector3(0, 1, 0),
  nm = new T.Matrix3();
export const paint = new T.MeshLambertMaterial({
  vertexColors: true,
  side: T.DoubleSide,
});
export class Craft {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.i = [];
    this.base = new T.Matrix4();
  }
  at(x, y, z, ry, build, rx = 0, rz = 0) {
    const last = this.base;
    this.base = last
      .clone()
      .multiply(
        new T.Matrix4()
          .makeRotationFromEuler(new T.Euler(rx, ry, rz, "YXZ"))
          .setPosition(x, y, z),
      );
    build();
    this.base = last;
  }
  add(g, c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const col = c.isColor ? c : new T.Color(c),
      a = g.attributes,
      start = this.p.length / 3;
    if (rx.isQuaternion) q.copy(rx);
    else q.setFromEuler(rot.set(rx, ry, rz, "YXZ"));
    m.compose(pos.set(x, y, z), q, size.set(w, h, d)).premultiply(this.base);
    nm.getNormalMatrix(m);
    for (let j = 0; j < a.position.count; j++) {
      vec.fromBufferAttribute(a.position, j).applyMatrix4(m);
      norm.fromBufferAttribute(a.normal, j).applyNormalMatrix(nm);
      this.p.push(vec.x, vec.y, vec.z);
      this.n.push(norm.x, norm.y, norm.z);
      this.c.push(col.r, col.g, col.b);
      if (!g.index) this.i.push(start + j);
    }
    if (g.index) for (const k of g.index.array) this.i.push(start + k);
  }
  box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    this.add(cube, c, x, y, z, w, h, d, rx, ry, rz);
  }
  rock(c, x, y, z, w, h, d, angle = 0, fine = false) {
    this.add(
      fine ? stone : ico,
      c,
      x,
      y,
      z,
      w,
      h,
      d,
      angle * 0.31,
      angle,
      angle * 0.6,
    );
  }
  cyl(c, x, y, z, r, h, rt = r, n = 8, rx = 0, ry = 0, rz = 0) {
    const key = n + ":" + (rt / r).toFixed(3);
    const g = (cache[key] ??= new T.CylinderGeometry(
      rt / r,
      1,
      1,
      n,
      1,
      false,
      pi / n,
    ));
    this.add(g, c, x, y, z, r, h, r, rx, ry, rz);
  }
  beam(c, a, b, w, d = w) {
    const dv = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      h = dv.length();
    this.box(
      c,
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      w,
      h,
      d,
      q.setFromUnitVectors(up, dv.normalize()),
    );
  }
  face(c, ...pts) {
    const col = c.isColor ? c : new T.Color(c),
      start = this.p.length / 3;
    const v = pts.map((a) => new T.Vector3(...a).applyMatrix4(this.base));
    const n = new T.Triangle().set(v[0], v[1], v[2]).getNormal(norm);
    for (const p of v) {
      this.p.push(p.x, p.y, p.z);
      this.n.push(n.x, n.y, n.z);
      this.c.push(col.r, col.g, col.b);
    }
    this.i.push(start, start + 1, start + 2);
    if (v.length === 4) this.i.push(start, start + 2, start + 3);
  }
  mesh(parent, shadow = true, mat = paint) {
    const geo = new T.BufferGeometry();
    for (const [k, a] of [
      ["position", this.p],
      ["normal", this.n],
      ["color", this.c],
    ])
      geo.setAttribute(k, new T.Float32BufferAttribute(a, 3));
    geo.setIndex(this.i);
    const mesh = new T.Mesh(geo, mat);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}
