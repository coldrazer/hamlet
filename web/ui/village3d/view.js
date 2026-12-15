import * as T from "../../vendor/three.module.min.js";
import { Craft, pi, sin, cos, tau, cream, paint, wood, dark, oak } from "./craft.js";
import { landscape } from "./landscape.js";
import { town } from "./town.js";
import { people } from "./people.js";
import { makeRng } from "../../core/rng.js";
import { decorFor } from "../../core/world.js";

const clamp = T.MathUtils.clamp;
function atmosphere(v) {
  const { range: R } = makeRng(512);
  const puffs = new T.InstancedMesh(
    new T.IcosahedronGeometry(0.5),
    new T.MeshBasicMaterial({
      color: 0xfff3d9,
      transparent: true,
      opacity: 0.215,
      depthWrite: false,
    }),
    v.chimneys.length * 8,
  );
  v.scene.add(puffs);
  const matrix = new T.Matrix4();
  const birds = [];
  for (let i = 0; i < 10; i++) {
    let b = new Craft();
    b.rock(0x42382c, 0, 0, 0, 0.06, 0.061, 0.22);
    let body = b.mesh(v.scene, false),
      wings = [];
    for (let a of [-1, 1]) {
      let wing = new Craft();
      wing.face(
        i % 2 ? 0x4e3f34 : cream,
        [0, 0, -0.12],
        [a * 0.18, 0.052, -0.15],
        [a * 0.44, 0, 0.11],
        [0, 0, 0.05],
      );
      wings.push(wing.mesh(body, false));
    }
    birds.push({ body, wings, r: R(5, 12), phase: R(0, tau) });
  }
  v.ticks.push((t) => {
    v.chimneys.forEach(([x, y, z], i) => {
      for (let j = 0; j < 8; j++) {
        let k = (t * 0.235 + i * 0.774 + j / 8) % 1,
          s = 0.186 + k * 0.54;
        matrix
          .makeScale(s, s * 1.07, s)
          .setPosition(
            x + k * k * 2.15 + sin(k * 12 + t) * 0.086,
            y + 2.74 * k,
            z + k * 0.49,
          );
        puffs.setMatrixAt(i * 8 + j, matrix);
      }
    });
    puffs.instanceMatrix.needsUpdate = true;
    birds.forEach(({ body, wings, r, phase }, i) => {
      let a = t * 0.234 + phase;
      body.position.set(
        22 + i * 1.3 + r * cos(a),
        5.92 + 1.7 * sin(i * 3.1 + t * 0.44),
        10 + r * sin(a),
      );
      body.rotation.y = -a + pi;
      wings[0].rotation.z =
        0.15 + sin(t * 8 + phase) * 0.58 * Math.max(0, sin(t * 1.39 + i));
      wings[1].rotation.z = -wings[0].rotation.z;
    });
  });
}
// Hamlet's signposts and notice board (web/core/world.js decor). The page
// draws their words on the overlay; these are the posts they hang from.
function wayfinding(v) {
  const b = new Craft();
  const DIR = { left: -pi / 2, right: pi / 2, up: pi, down: 0 };
  for (const d of decorFor(v.sim.world)) {
    if (d.kind === "sign") {
      b.at(d.x, 0, d.y, 0, () => {
        b.box(wood, 0, 0.62, 0, 0.09, 1.24, 0.09);
        b.rock(dark, 0, 1.27, 0, 0.07, 0.05, 0.07);
        (d.arms || []).forEach(([, dir], i) => {
          b.at(0, 1.08 - i * 0.17, 0, DIR[dir] ?? 0, () => {
            b.box(oak, 0, 0, 0.27, 0.07, 0.12, 0.46);
            b.face(oak, [0.035, 0.06, 0.5], [0.035, -0.06, 0.5], [0.035, 0, 0.58]);
            b.face(oak, [-0.035, -0.06, 0.5], [-0.035, 0.06, 0.5], [-0.035, 0, 0.58]);
          });
        });
      });
    } else if (d.kind === "board") {
      b.at(d.x, 0, d.y, 0, () => {
        for (const s of [-1, 1]) b.box(wood, s * 0.42, 0.62, 0, 0.08, 1.24, 0.08);
        b.box(oak, 0, 0.92, 0, 0.92, 0.6, 0.06);
        b.box(dark, 0, 1.27, 0, 1.06, 0.07, 0.2);
        for (const [x, y, c] of [[-0.24, 0.98, cream], [0.08, 1.02, 0xf6e7b8], [0.27, 0.86, cream], [-0.12, 0.8, 0xf1d9a0]])
          b.box(c, x, y, 0.04, 0.2, 0.18, 0.012);
      });
    }
  }
  b.mesh(v.scene);
}

// Rain streaks around the camera target, and a thicker fog on foggy days.
function weather(v) {
  const N = 900;
  const geo = new T.BufferGeometry();
  const pos = new Float32Array(N * 6);
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  const rain = new T.LineSegments(
    geo,
    new T.LineBasicMaterial({ color: 0x8fa3c2, transparent: true, opacity: 0.5 }),
  );
  rain.frustumCulled = false;
  rain.visible = false;
  v.scene.add(rain);
  const seeds = Array.from({ length: N }, (_, i) => [
    ((i * 97.13) % 36) - 18,
    (i * 53.71) % 14,
    ((i * 31.7) % 30) - 15,
  ]);
  v.weatherTick = (t, kind, reduce) => {
    rain.visible = kind === "rain" && !reduce;
    if (!rain.visible) return;
    for (let i = 0; i < N; i++) {
      const [sx, sy, sz] = seeds[i];
      const y = 14 - ((sy + t * 10) % 14);
      const x = v.x + sx,
        z = v.z + sz;
      pos.set([x, y, z, x - 0.04, y - 0.45, z], i * 6);
    }
    geo.attributes.position.needsUpdate = true;
  };
}

// Height of a villager's head above the ground, in world units (for labels).
export const PERSON_H = 1.45;

// opts: { canvas, phone }. Returns null when WebGL is missing, so the page
// keeps the pixel map. The view takes Hamlet's tile coordinates: tile (x, y)
// sits at world (x, 0, y).
export function createVillage3d(opts = {}) {
  const canvas = opts.canvas;
  let renderer;
  try {
    // globalThis.__hamletTestRenderer lets the stand-in browser test drive this path without WebGL.
    const make =
      opts.makeRenderer ||
      globalThis.__hamletTestRenderer ||
      ((o) => new T.WebGLRenderer(o));
    renderer = make({
      canvas,
      antialias: !opts.phone,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    return null;
  }
  if (!renderer) return null;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 240),
    dir = new T.Vector3(),
    target = new T.Vector3(),
    ray = new T.Raycaster(),
    point = new T.Vector3(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  // Cut a feathered sightline only through scenery in front of the traveller.
  const cursor = { value: new T.Vector4() },
    nightlight = { value: 0 };
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.sight = cursor;
    shader.uniforms.nightlight = nightlight;
    shader.fragmentShader =
      "uniform vec4 sight;uniform float nightlight;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
   if(sight.w>0. && gl_FragCoord.z < sight.z){
    vec2 d=(gl_FragCoord.xy-sight.xy)/sight.w;
    d.x*=1.2;
    float bound=smoothstep(.76,1.27,length(d));
    if(bound<1. && bound<fract(dot(vec2(.751,.563),floor(gl_FragCoord.xy))))discard;
   }
   vec3 lantern=vec3(1.0,.43,.105);
   float pane=step(1.01,vColor.r)*step(vColor.b,.265)*step(.39,vColor.g)*step(vColor.g,.78);
   outgoingLight+=nightlight*pane*lantern*1.32;
   #include <opaque_fragment>
  `,
      );
  };
  const HOME = { yaw: 0.28, pitch: 0.59, zoom: 25.2, x: 25.55, z: 10.8 };
  const v = {
    renderer,
    cam,
    camera: cam,
    ...HOME,
    follow: true,
    whole: false,
    time: 0,
    width: 1,
    height: 1,
    PERSON_H,
    village: true,
  };
  v.goal = { ...HOME };
  function build(sim) {
    if (v.scene) {
      v.scene.traverse((m) => {
        m.geometry?.dispose();
        m.material?.map?.dispose();
        m.material?.dispose();
        if (m.isInstancedMesh) m.dispose();
      });
      v.sun.shadow.dispose();
    }
    const scene = (v.scene = new T.Scene());
    v.sim = sim;
    v.houses = [];
    v.ticks = [];
    v.chimneys = [];
    scene.background = new T.Color(0xe0ebd7);
    scene.fog = new T.Fog(0xe2efdf, 75, 109);
    const hemi = (v.hemi = new T.HemisphereLight(0xfff9f0, 0xffdbbe, 1.89));
    const sun = (v.sun = new T.DirectionalLight(0xffedd0, 2.17));
    sun.target.position.set(23, 0, 14);
    sun.position.set(1, 32, 29);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, {
      left: -34,
      right: 34,
      bottom: -32,
      top: 32,
      near: 1,
      far: 102,
    });
    const map = opts.phone ? 1536 : 3072;
    sun.shadow.mapSize.set(map, map);
    sun.shadow.bias = -0.00021;
    sun.shadow.normalBias = 0.024;
    scene.add(hemi, sun, sun.target);
    landscape(v);
    town(v);
    wayfinding(v);
    atmosphere(v);
    weather(v);
    people(v);
    renderer.shadowMap.needsUpdate = true;
    v.nextShadow = 0;
    v.worldFor = sim.world;
  }
  v.build = build;
  // A new game: rebuild only when the village itself changed.
  v.start = (sim) => {
    if (!v.scene || v.worldFor !== sim.world) build(sim);
    v.sim = sim;
    Object.assign(v, HOME, { follow: true, whole: false, time: 0 });
    const aspect = v.width / v.height;
    if (v.width > 1 && aspect < 1.46) {
      v.zoom = aspect < 0.85 ? 22.9 : 24.5;
    }
    v.goal = { yaw: v.yaw, pitch: v.pitch, zoom: v.zoom, x: v.x, z: v.z };
  };
  v.focus = () => {
    v.whole = false;
    v.follow = true;
    Object.assign(v.goal, { zoom: Math.min(v.goal.zoom, 16), pitch: 0.69 });
  };
  // After a tap to walk, follow again unless the whole village is shown.
  v.focusSoft = () => {
    if (!v.whole) v.follow = true;
  };
  v.overview = () => {
    v.whole = true;
    v.follow = false;
    Object.assign(v.goal, { yaw: 0, pitch: 1.07, x: 23.5, z: 14.5 });
  };
  v.reset = () => {
    v.whole = false;
    Object.assign(v.goal, { yaw: 0, pitch: 0.72, zoom: 21 });
  };
  v.pan = (dx, dy) => {
    v.follow = v.whole = false;
    let f = v.zoom / v.height,
      d = dy / Math.sin(v.pitch);
    v.goal.x = clamp(v.goal.x - f * (dx * cos(v.yaw) + d * sin(v.yaw)), 0, 47);
    v.goal.z = clamp(v.goal.z - f * (-dx * sin(v.yaw) + d * cos(v.yaw)), 0, 29);
  };
  v.scale = (f) => {
    v.whole = false;
    v.goal.zoom = clamp(
      v.goal.zoom * f,
      4.7,
      Math.max(34, Math.min(51, (54 * v.height) / v.width)),
    );
  };
  // Preserve the ground point beneath the wheel cursor while zooming.
  v.zoomAt = (x, y, f) => {
    const previous = v.goal.zoom;
    v.scale(f);
    if (v.follow) return;
    const change = (previous - v.goal.zoom) / v.height;
    const dx = (x - v.width * 0.5) * change,
      dz = ((y - v.height * 0.5) * change) / sin(v.pitch);
    v.goal.x = clamp(v.goal.x + dx * cos(v.yaw) + dz * sin(v.yaw), 0, 47);
    v.goal.z = clamp(v.goal.z + dz * cos(v.yaw) - dx * sin(v.yaw), 0, 29);
  };
  v.rotate = (dx, dy) => {
    v.whole = false;
    v.goal.yaw -= dx * 0.006;
    v.goal.pitch = clamp(v.goal.pitch + dy * 0.005, 0.34, 1.43);
  };
  const ndc = (sx, sy) => ({
    x: (sx / v.width) * 2 - 1,
    y: 1 - (sy / v.height) * 2,
  });
  // The building whose roof or walls are under a screen point, if any.
  v.building = (sx, sy) => {
    if (!v.houses) return null;
    ray.setFromCamera(ndc(sx, sy), cam);
    const hit = ray.intersectObjects(
      v.houses.map((h) => h.mesh),
      false,
    )[0];
    return hit && hit.object.visible
      ? v.houses.find((h) => h.mesh === hit.object).B
      : null;
  };
  // Screen pixels to the tile on the ground beneath them.
  v.unproject = (sx, sy) => {
    ray.setFromCamera(ndc(sx, sy), cam);
    const p = ray.ray.intersectPlane(plane, point);
    return p ? [p.x, p.z] : null;
  };
  // Tile (x, y) at height h, to screen pixels; the third value is depth.
  v.project = (x, y, h = 0) => {
    point.set(x, h, y).project(cam);
    return [
      (1 + point.x) * v.width * 0.5,
      (1 - point.y) * v.height * 0.5,
      point.z,
    ];
  };
  v.pick = (sx, sy, list) => (v.atPoint ? v.atPoint(sx, sy, list) : null);
  // st: { settings, zoom: 'follow'|'fit', selected, talkWith, spectator, focusPoint }
  v.render = (sim, st, now, size) => {
    if (!size || size.w < 2 || size.h < 2) return;
    if (!v.scene || v.worldFor !== sim.world) {
      v.width = size.w;
      v.height = size.h;
      v.start(sim);
    }
    if (v.sim !== sim) v.start(sim);
    const dt = Math.min(0.1, Math.max(0, (now - (v.lastNow ?? now)) / 1000));
    v.lastNow = now;
    let g = v.goal,
      w = Math.round(size.w),
      h = Math.round(size.h),
      aspect = w / h;
    if (w !== v.width || h !== v.height || !v.sized) {
      v.width = w;
      v.height = h;
      v.sized = true;
      renderer.setPixelRatio?.(
        Math.min(
          globalThis.devicePixelRatio || 1,
          opts.phone ? 1.75 : 2.25,
          Math.sqrt(6200000 / (w * h)),
        ),
      );
      renderer.setSize(w, h, false);
    }
    // The page's zoom button switches between the whole village and following.
    if (st.zoom !== v.lastZoom) {
      if (st.zoom === "fit") v.overview();
      else if (v.lastZoom) v.focus();
      v.lastZoom = st.zoom;
    }
    if (v.whole) {
      g.pitch = aspect < 0.85 ? 1.27 : 1.07;
      g.yaw = aspect < 0.85 ? pi / 2 : 0;
      g.zoom =
        aspect < 0.85 ? Math.max(57, 32 / aspect) : Math.max(32, 52 / aspect);
    }
    const reduce = !!st.settings?.reducedMotion;
    // The page gives a spectator's focus in the PR 9 view's half-tile offset.
    const fp = st.focusPoint;
    const tgt = fp ? [fp[0] - 0.5, fp[1] - 0.5] : st.spectator ? null : [sim.player.x, sim.player.y];
    if (tgt && (st.spectator || sim.player.input?.x || sim.player.input?.y)) {
      if (!v.whole) v.follow = true;
    }
    if (v.follow && tgt) {
      g.x = tgt[0];
      g.z = tgt[1];
    }
    for (let k of ["x", "z", "pitch", "yaw", "zoom"])
      v[k] += (g[k] - v[k]) * (reduce ? 1 : 1 - Math.exp(-dt * 10));
    let span = v.zoom / 2;
    Object.assign(cam, {
      left: -span * aspect,
      right: span * aspect,
      top: span,
      bottom: -span,
    });
    cam.updateProjectionMatrix();
    dir.set(sin(v.yaw) * cos(v.pitch), sin(v.pitch), cos(v.yaw) * cos(v.pitch));
    target.set(v.x, 0.8, v.z);
    cam.position.copy(target).addScaledVector(dir, 76);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    const hour = sim.hour(),
      dusk = 1 - T.MathUtils.smoothstep(Math.min(hour - 5, 22 - hour), 1.5, 5),
      night = T.MathUtils.smoothstep(hour, 18.5, 21.75);
    const px = renderer.getPixelRatio?.() || 1;
    const me = st.spectator ? null : sim.player;
    if (me) point.set(me.x, 0.75, me.y).project(cam);
    cursor.value.set(
      (1 + point.x) * 0.5 * w * px,
      (1 + point.y) * 0.5 * h * px,
      0.5 + 0.5 * point.z - 0.0061,
      me && !v.whole ? (1.49 * h * px) / v.zoom : 0,
    );
    nightlight.value = Math.max(night, dusk * 0.57);
    const { sun, hemi } = v;
    if (now >= v.nextShadow && !sim.paused && !sim.gameOver) {
      v.nextShadow = now + 60;
      renderer.shadowMap.needsUpdate = true;
      const angle = (hour - 11) * 0.18 - 0.98;
      sun.position.set(
        23 + 27 * sin(angle),
        19 + 13 * sin(((hour - 6) * pi) / 16),
        14 + 27 * cos(angle),
      );
    }
    const grey = sim.weather === "rain" || sim.weather === "fog" ? 0.6 : 0;
    sun.color.set(0xffedd0).lerp(new T.Color(0xffa451), dusk);
    sun.intensity = (2.17 - night * 1.74) * (1 - grey * 0.45);
    hemi.color.set(0xd2e5ff).lerp(new T.Color(0x7089da), dusk);
    hemi.intensity = 1.88 - night * 0.85;
    v.scene.fog.color
      .set(0xe2efdf)
      .lerp(new T.Color(0xc9ced6), grey)
      .lerp(new T.Color(0x817699), dusk);
    v.scene.background.copy(v.scene.fog.color);
    const fogDay = sim.weather === "fog";
    v.scene.fog.near = fogDay ? 30 : 75;
    v.scene.fog.far = fogDay ? 82 : 109;
    if (!sim.paused && !sim.gameOver) v.time += dt * (reduce ? 0.1 : 1);
    for (const tick of v.ticks) tick(v.time, dt, now);
    v.weatherTick(v.time, sim.weather, reduce);
    v.updatePeople(dt, now, st);
    renderer.render(v.scene, cam);
    v.size = { w, h };
  };
  // A 4K picture of the current view, without the sightline cut-out.
  v.photo = () => {
    let w = v.width,
      h = v.height,
      ratio = renderer.getPixelRatio();
    const saved = cursor.value.w;
    cursor.value.w = 0;
    renderer.setPixelRatio(4096 / Math.max(w, h));
    renderer.render(v.scene, cam);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement("a");
      link.download = "Hamlet.png";
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    });
    cursor.value.w = saved;
    renderer.setPixelRatio(ratio);
    renderer.render(v.scene, cam);
  };
  canvas?.addEventListener?.("webglcontextlost", (e) => {
    e.preventDefault();
    v.lost = true;
    opts.onLost?.();
  });
  canvas?.addEventListener?.("webglcontextrestored", () => {
    v.lost = false;
    renderer.shadowMap.needsUpdate = true;
  });
  v.dispose = () => renderer.dispose?.();
  return v;
}
