"use strict";
// De 3D-wereld van het spel (WebGL2, zonder bibliotheken).
// Assen: x = rechts, y = omhoog, -z = de helling af, naar de Galliërs toe.

const LANE_X = [-3.2, 0, 3.2];
const calmMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function createWorld(canvas) {
  // ---------- Rekenen
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const rand = (lo = 0, hi = 1) => lo + Math.random() * (hi - lo);

  function multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return out;
  }
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
  }
  function ortho(size, near, far) {
    return new Float32Array([1 / size, 0, 0, 0, 0, 1 / size, 0, 0, 0, 0, 2 / (near - far), 0, 0, 0, (far + near) / (near - far), 1]);
  }
  function lookAt(eye, target, up = [0, 1, 0]) {
    const z = norm(sub(eye, target)), x = norm(cross(up, z)), y = cross(z, x);
    return { x, y, z, m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]) };
  }
  // Draaiing als drie assen.
  function rotation(yaw, pitch = 0, roll = 0) {
    const [sy, cy, sp, cp, sr, cr] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch), Math.sin(roll), Math.cos(roll)];
    return [
      [cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr],
      [-cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr],
      [sy * cp, -sp, cy * cp],
    ];
  }
  function noise(x, y) {
    const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return mix(mix(h(i, j), h(i + 1, j), a), mix(h(i, j + 1), h(i + 1, j + 1), a), b);
  }

  // ---------- Terrein
  function ground(x, z) {
    const edge = Math.max(0, Math.abs(x) - 6.5), down = Math.max(z, -58);
    return down * .32 + (noise(x * .6 + 9, z * .6) - .5) * .45
      + (noise(x * .17 + 40, z * .17 + 7) - .5) * 4 * Math.min(1, edge / 4)
      + Math.min(edge * .5, 4.5) * (z > -58 ? 1 : Math.max(.15, 1 + (z + 58) / 25)) - (z > -1 ? 1 : 0);
  }
  const gaulZ = h => -44 + h * 42.5;

  // ---------- Toestand van de wereld
  const player = { lane: 1, x: 0, lean: 0, draw: 0, drawGoal: 0, recoil: 0, hurt: 0 };
  let gauls = [], arrows = [], torches = [], particles = [], flock = [], lostGeese = [0, 0, 0];
  let shake = 0, slow = 0, punch = 0, time = 0, lights = [];
  const camera = { eye: [0, 3.5, 6.4], vp: null, basis: null, width: 1, height: 1 };

  function particle(pos, vel, life, size, color, options = {}) {
    if (particles.length < 1100) particles.push({ pos, vel, life, age: 0, size, color, grow: 0, gravity: 0, opacity: 0, ...options });
  }
  function flame(pos, scale, amount) {
    for (let n = amount; n > 0; n--) if (Math.random() < n) {
      particle(add(pos, [rand(-.08, .08) * scale, rand(-.05, .1) * scale, rand(-.08, .08) * scale]), [rand(-.2, .2), rand(.8, 1.9) * scale, rand(-.2, .2)],
        rand(.25, .6), .3 * scale, [1.5, rand(.45, .75), .12], { grow: -.35 * scale });
      if (Math.random() < .12) particle(pos.slice(), [rand(-.5, .5), rand(1.5, 3), rand(-.5, .5)], rand(.6, 1.6), .035, [2, .8, .2], { gravity: .4 });
      if (Math.random() < .12) particle(add(pos, [0, .5 * scale, 0]), [rand(-.1, .4), rand(.8, 1.4), 0], rand(1, 2), .35 * scale, [.05, .05, .06], { grow: .6 * scale, opacity: .22 });
    }
  }
  function explosion(pos, strength = 1) {
    for (let i = 0; i < 26 * strength; i++) particle(pos.slice(), [rand(-4, 4), rand(1, 6), rand(-4, 4)], rand(.3, .9), .06, [2.2, 1, .3], { gravity: 9 });
    for (let i = 0; i < 14 * strength; i++) particle(pos.slice(), [rand(-1.6, 1.6), rand(.3, 2.4), rand(-1.6, 1.6)], rand(.25, .6), .6, [1.5, .6, .15], { grow: .5 });
    dust(pos, 10 * strength);
  }
  function dust(pos, amount) {
    for (let i = 0; i < amount; i++) particle(add(pos, [rand(-.3, .3), .1, rand(-.3, .3)]), [rand(-1.2, 1.2), rand(.3, 1.5), rand(-1, 1)], rand(.6, 1.5), .35, [.2, .17, .14], { grow: .9, opacity: .4 });
  }

  // ---------- Vormen verzamelen per beeld
  // Per vorm: 3 assen, plaats, halve lengte (capsules), kleur, materiaal, gloed = 20 getallen.
  const SIZE = 20, buckets = { ball: [], box: [], cone: [] };
  const MAT = { plain: 0, stone: 1, ground: 2, plaid: 3, metal: 4, glow: 5, wood: 6, rock: 7, cloth: 8 };
  function push(shape, ax, ay, az, pos, half, color, mat, glow = 0) {
    buckets[shape].push(...ax, ...ay, ...az, ...pos, ...half, ...color, mat, glow);
  }
  const ZERO = [0, 0, 0];
  const scaled = (v, s) => [v[0] * s, v[1] * s, v[2] * s];

  // Tekent in de ruimte van een figuur (plaats, draaiing, schaal).
  function pen(origin, axes, s = 1, pivot = 0) {
    const at = p => {
      const y = p[1] - pivot;
      return [0, 1, 2].map(i => origin[i] + s * (axes[0][i] * p[0] + axes[1][i] * y + axes[2][i] * p[2]));
    };
    const frame = (a, b) => {
      const y = norm(sub(b, a)), ref = Math.abs(dot(y, axes[2])) < .9 ? axes[2] : axes[0];
      const x = norm(cross(y, ref));
      return [x, y, cross(x, y)];
    };
    return {
      at,
      ball: (c, rx, ry, rz, color, mat = 0, glow = 0) => push("ball", scaled(axes[0], rx * s), scaled(axes[1], ry * s), scaled(axes[2], rz * s), at(c), ZERO, color, mat, glow),
      limb(a, b, r, color, mat = 0) {
        const A = at(a), B = at(b), [x, y, z] = frame(A, B);
        push("ball", scaled(x, r * s), scaled(y, r * s), scaled(z, r * s), mix3(A, B, .5), scaled(sub(B, A), .5), color, mat);
      },
      bar(shape, a, b, w, d, color, mat = 0, glow = 0) {
        const A = at(a), B = at(b), [x, y, z] = frame(A, B);
        push(shape, scaled(x, w * s), scaled(y, len(sub(B, A)) / 2), scaled(z, d * s), mix3(A, B, .5), ZERO, color, mat, glow);
      },
    };
  }

  const SKIN = [.62, .4, .28], IRON = [.5, .52, .56], GOLD = [.85, .6, .25], DARK = [.03, .025, .02], WOOD = [.22, .13, .07];

  function legs(p, phase, amp, crouch, hipY, thigh, trousers, trouserMat, shoe) {
    for (const side of [-1, 1]) {
      const ph = phase + (side > 0 ? Math.PI : 0);
      const swing = mix(Math.sin(ph) * .9 * amp + .08 * side * (1 - amp), side > 0 ? 1 : -.1, crouch);
      const bend = mix((.3 + .95 * Math.max(0, Math.cos(ph))) * amp + .08, side > 0 ? 1.75 : 1.5, crouch);
      const hip = [.1 * side, hipY, 0];
      const knee = add(hip, [.03 * side, -Math.cos(swing) * .43, Math.sin(swing) * .43]);
      const foot = add(knee, [0, -Math.cos(swing - bend) * .42, Math.sin(swing - bend) * .42]);
      p.limb(hip, knee, thigh, trousers, trouserMat);
      p.limb(knee, foot, thigh * .72, trousers, trouserMat);
      p.limb(add(foot, [0, 0, -.03]), add(foot, [0, -.02, .14]), .055, shoe);
    }
  }

  function drawGaul(g) {
    const dead = g.dead, crouch = dead ? 0 : g.crouch, amp = dead ? .8 : g.amp, phase = g.phase;
    const size = (g.boss ? 1.45 : 1) * g.look.size;
    const origin = dead ? dead.pos : g.pos;
    const axes = dead ? rotation(dead.yaw, dead.pitch, dead.roll) : rotation(g.yaw || 0, 0, Math.sin(phase) * .05 * amp);
    const p = pen(origin, axes, size, dead ? .95 : 0);
    const { shirt, trousers, hair, shield } = g.look;
    const hipY = mix(.9 + Math.abs(Math.cos(phase)) * .07 * amp, .6, crouch), lean = .3 * amp + .35 * crouch;
    const chest = [0, hipY + .47 * Math.cos(lean), .47 * Math.sin(lean)], head = add(chest, [0, .31, .07]);
    legs(p, phase, amp, crouch, hipY, .095, trousers, MAT.plaid, [.12, .07, .04]);
    // Romp, riem en mantel
    p.limb([0, hipY + .03, 0], add(chest, [0, -.12, -.01]), .165, shirt, MAT.cloth);
    p.ball(add(chest, [0, -.03, 0]), .235, .17, .155, shirt, MAT.cloth);
    p.ball([0, hipY + .05, .01], .18, .045, .18, [.1, .05, .02]);
    p.ball([0, hipY + .05, .18], .05, .045, .02, GOLD, MAT.metal);
    for (let i = -2; i <= 2; i++) {
      const wave = Math.sin(time * 5 + i + phase) * .05;
      p.limb(add(chest, [i * .085, .08, -.13]), [i * .11, hipY - .15, -.22 - .22 * amp + wave], .06, scaled(shirt, .55), MAT.cloth);
    }
    // Hoofd met snor, vlechten en helm
    p.limb(add(chest, [0, .08, 0]), head, .06, SKIN);
    p.ball(head, .1, .135, .115, SKIN);
    p.ball(add(head, [0, -.01, .115]), .018, .03, .025, SKIN);
    for (const side of [-1, 1]) {
      p.ball(add(head, [.037 * side, .025, .103]), .014, .009, .01, DARK);
      p.limb(add(head, [.015 * side, -.045, .115]), add(head, [.07 * side, -.12, .09]), .021, hair);
      p.limb(add(head, [.09 * side, .02, -.02]), add(chest, [.12 * side, .03, .08]), .028, hair);
      const tip = add(head, [.26 * side, .26, -.02]);
      p.limb(add(head, [.1 * side, .08, 0]), add(head, [.19 * side, .11, 0]), .032, [.75, .68, .52]);
      p.bar("cone", add(head, [.18 * side, .1, 0]), tip, .032, .032, [.8, .74, .6]);
    }
    p.limb(add(head, [0, -.1, .07]), add(head, [0, -.2, .07]), .05, hair);
    p.ball(add(head, [0, .065, -.008]), .118, .1, .13, g.boss ? GOLD : IRON, MAT.metal);
    p.ball(add(head, [0, .055, 0]), .128, .022, .14, scaled(GOLD, .8), MAT.metal);
    // Schildarm
    const left = [.2, chest[1] + .02, chest[2]];
    const shieldHand = dead ? add(left, [.35, Math.sin(phase) * .3, .1]) : add(left, [.03, mix(-.2, -.1, crouch) + Math.sin(phase) * .05 * amp, .33]);
    const elbow = add(mix3(left, shieldHand, .5), [.1, -.1, 0]);
    p.limb(left, elbow, .062, SKIN); p.limb(elbow, shieldHand, .048, SKIN);
    const face = add(shieldHand, [-.04, 0, .07]);
    p.ball(face, .25, .46, .035, shield, MAT.wood);
    p.ball(face, .265, .475, .022, IRON, MAT.metal);
    p.ball(add(face, [0, 0, .03]), .07, .09, .05, IRON, MAT.metal);
    // Zwaardarm; haalt uit om een fakkel te gooien
    const right = [-.2, chest[1] + .02, chest[2]], lift = dead ? Math.sin(phase * 1.3) : g.throwing > 0 ? 1.1 : .55 + Math.sin(phase + 1) * .35 * amp - crouch * .7;
    const bend = add(right, [-.16, .12 * lift - .08, -.02]), hand = add(bend, [-.02, .26 * lift, .14]);
    p.limb(right, bend, .062, SKIN); p.limb(bend, hand, .048, SKIN); p.ball(hand, .05, .05, .05, SKIN);
    if (g.torch) {
      p.bar("cone", add(hand, [0, -.2, 0]), add(hand, [0, .35, .03]), .03, .03, WOOD, MAT.wood);
      g.torchTip = p.at(add(hand, [0, .4, .03]));
    } else {
      p.bar("box", add(hand, [0, -.02, 0]), add(hand, [-.03, .72, .16]), .028, .007, [.75, .78, .84], MAT.metal);
      p.bar("box", add(hand, [-.07, .05, 0]), add(hand, [.07, .05, 0]), .016, .02, GOLD, MAT.metal);
    }
    g.handAt = p.at(hand);
    g.headAt = p.at(add(head, [0, .42, 0]));
    g.chestAt = p.at(chest);
  }

  function drawPlayer() {
    const d = player.draw, move = clamp(Math.abs(player.lean) * 2.2), phase = time * 14;
    const p = pen([player.x, 0, 1.75 + player.recoil * .12], rotation(Math.PI, -.04, player.lean * .35 + player.hurt * .25 * Math.sin(time * 40)), 1.04);
    const RED = [.48, .04, .05], hipY = .9 - move * .06 + Math.sin(time * 2) * .006;
    const chest = [0, hipY + .48, .03], head = add(chest, [0, .31, .02]);
    legs(p, phase, move * .8, 0, hipY, .085, SKIN, 0, [.16, .08, .04]);
    // Tuniek met leren stroken, harnas
    p.ball([0, hipY - .06, 0], .2, .22, .18, RED, MAT.cloth);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      p.bar("box", [Math.sin(a) * .17, hipY + .04, Math.cos(a) * .16], [Math.sin(a) * .215, hipY - .25, Math.cos(a) * .2], .035, .012, [.2, .1, .05]);
    }
    p.limb([0, hipY + .1, 0], add(chest, [0, -.1, 0]), .165, GOLD, MAT.metal);
    p.ball(add(chest, [0, -.02, 0]), .235, .18, .165, GOLD, MAT.metal);
    for (const side of [-1, 1]) p.ball(add(chest, [.21 * side, .06, 0]), .09, .075, .1, GOLD, MAT.metal);
    // Mantel in de wind
    for (let i = -3; i <= 3; i++) {
      let prev = add(chest, [i * .06, .1, -.15]);
      for (let k = 1; k <= 4; k++) {
        const f = k / 4, wave = Math.sin(time * 4.2 - k * 1.1 + i * .9) * .06 * f;
        const next = [i * (.06 + .035 * f) + player.lean * .5 * f + wave * .6 + Math.sin(time * 1.7) * .05 * f, chest[1] + .1 - 1.02 * f, -.17 - .16 * f - Math.abs(wave) * 1.3 - move * .25 * f];
        p.limb(prev, next, .055, i % 2 ? RED : scaled(RED, .72), MAT.cloth);
        prev = next;
      }
    }
    // Hoofd en helm met kam
    p.limb(add(chest, [0, .08, 0]), head, .06, SKIN);
    p.ball(head, .1, .135, .115, SKIN);
    p.ball(add(head, [0, .05, -.01]), .12, .115, .135, GOLD, MAT.metal);
    p.ball(add(head, [0, -.07, -.1]), .11, .02, .07, GOLD, MAT.metal);
    for (let i = -6; i <= 6; i++) {
      const a = i * .2;
      p.bar("box", add(head, [0, .05 + Math.cos(a) * .14, Math.sin(a) * .155 - .01]), add(head, [0, .05 + Math.cos(a) * .27, Math.sin(a) * .28 - .01]), .022, .032, [.6, .03, .04], MAT.cloth);
    }
    // Boog: hoe meer letters, hoe verder gespannen
    const ready = .35 + .65 * Math.max(d, player.recoil);
    const bow = [.1, chest[1] - .22 + .28 * ready, .3 + .32 * ready], nock = add(bow, [-.04 - .1 * d, .0, -.16 - .4 * d]);
    const ls = add(chest, [.2, .03, 0]), rs = add(chest, [-.2, .03, 0]);
    const le = add(mix3(ls, bow, .5), [.05, -.06, 0]), re = add(mix3(rs, nock, .5), [-.2 - .12 * d, -.04, -.08 * d]);
    p.limb(ls, le, .058, SKIN); p.limb(le, bow, .045, SKIN); p.limb(rs, re, .058, SKIN); p.limb(re, nock, .045, SKIN);
    let last = null;
    for (let i = -6; i <= 6; i++) {
      const t = i / 6, point = add(bow, [0, t * (.68 - .06 * d), .03 - t * t * (.2 + .16 * d)]);
      if (last) p.limb(last, point, .02 - Math.abs(t) * .008, WOOD, MAT.wood);
      last = point;
    }
    for (const t of [-1, 1]) p.limb(add(bow, [0, t * (.68 - .06 * d), -.17 - .16 * d]), nock, .005, [.7, .66, .55]);
    if (player.recoil < .3) {
      const tip = add(nock, [.03, .01, .8]);
      p.limb(nock, tip, .011, WOOD, MAT.wood);
      player.tip = p.at(tip);
    } else player.tip = null;
    player.bowAt = p.at(add(bow, [0, 0, .3]));
  }

  function drawGoose(pos, yaw, flap, s = 1, spread = 0) {
    const p = pen(pos, rotation(yaw, spread ? -.1 : 0, 0), s), WHITE = [.82, .82, .78], ORANGE = [.85, .35, .06];
    const bob = Math.sin(time * 3 + pos[0] * 5) * .02;
    p.ball([0, .36, 0], .15, .15, .25, WHITE, MAT.cloth);
    p.bar("cone", [0, .38, -.18], [0, .45, -.42], .1, .05, WHITE, MAT.cloth);
    const neck = spread ? [0, .5, .5] : [0, .78 + bob, .25];
    p.limb([0, .42, .17], mix3([0, .42, .17], neck, .5).map((v, i) => v + (i === 2 && !spread ? .06 : 0)), .062, WHITE);
    p.limb(mix3([0, .42, .17], neck, .5).map((v, i) => v + (i === 2 && !spread ? .06 : 0)), neck, .048, WHITE);
    p.ball(add(neck, [0, .02, .03]), .058, .055, .075, WHITE);
    p.bar("cone", add(neck, [0, .01, .08]), add(neck, [0, -.01, .2]), .03, .02, ORANGE);
    for (const side of [-1, 1]) {
      p.ball(add(neck, [.05 * side, .035, .05]), .01, .012, .012, DARK);
      if (spread) {
        const up = Math.sin(flap) * .45, mid = [.45 * side, .42 + up * .7, .02], end = [.95 * side, .42 + up * 1.5, -.12];
        for (let k = 0; k < 4; k++) {
          p.limb([.08 * side, .42, .12 - k * .09], add(mid, [0, 0, .06 - k * .1]), .035, WHITE, MAT.cloth);
          p.limb(add(mid, [0, 0, .06 - k * .1]), add(end, [-.1 * k * side, 0, -k * .09]), .025, scaled(WHITE, .85), MAT.cloth);
        }
      } else {
        p.ball([.13 * side, .39, -.04], .04, .1, .22, scaled(WHITE, .85), MAT.cloth);
        p.limb([.06 * side, .25, 0], [.06 * side, .04, .02], .014, ORANGE);
        p.ball([.06 * side, .02, .05], .045, .012, .06, ORANGE);
      }
    }
  }

  // ---------- Vast decor
  const decor = { ball: [], box: [], cone: [] };
  (function buildDecor() {
    const UP = rotation(0);
    const block = (x, y, z, w, h, d, color = [.42, .37, .31], mat = MAT.stone, yaw = 0) => {
      const r = rotation(yaw);
      push("box", scaled(r[0], w / 2), scaled(r[1], h / 2), scaled(r[2], d / 2), [x, y, z], ZERO, color, mat);
    };
    block(0, -3, 5.2, 44, 6, 10.6);
    for (const x of [-11.2, -8, -4.8, -1.6, 1.6, 4.8, 8, 11.2]) {
      block(x, .42, .25, 1.35, .86, .6);
      block(x, .9, .25, 1.5, .12, .75, [.5, .45, .38]);
    }
    // Zuilen die het beeld omlijsten
    for (const x of [-8.4, 8.4]) {
      block(x, .2, 1.4, 1.5, .4, 1.5, [.62, .58, .5]);
      for (let k = 0; k < 14; k++) {
        const a = k / 14 * Math.PI * 2, p = pen([x, 0, 1.4], UP);
        p.limb([Math.cos(a) * .42, .4, Math.sin(a) * .42], [Math.cos(a) * .36, 7, Math.sin(a) * .36], .1, [.6, .56, .49], MAT.rock);
      }
    }
    // Vuurkorven
    for (const x of [-5.6, 5.6]) {
      const p = pen([x, 0, .9], UP);
      for (const a of [0, 2.1, 4.2]) p.limb([Math.cos(a) * .3, 0, Math.sin(a) * .3], [Math.cos(a + .4) * .1, 1, Math.sin(a + .4) * .1], .025, [.1, .1, .1], MAT.metal);
      p.ball([0, 1.08, 0], .26, .14, .26, [.12, .11, .1], MAT.metal);
    }
    let seed = 7;
    const random = (lo, hi) => { seed = (seed * 16807) % 2147483647; return lo + seed / 2147483647 * (hi - lo); };
    const p = pen(ZERO, UP);
    for (let i = 0; i < 34; i++) { // cipressen
      const side = i % 2 ? 1 : -1, x = side * random(9, 24), z = random(-56, -6), y = ground(x, z), h = random(3.5, 7);
      p.limb([x, y - .3, z], [x, y + 1, z], .12, WOOD, MAT.wood);
      for (let k = 0; k < 3; k++) p.ball([x + random(-.1, .1), y + h * (.35 + k * .18), z], .75 - k * .17, h * .33, .75 - k * .17, [.035, .07, .035], MAT.rock);
    }
    for (let i = 0; i < 60; i++) { // rotsen
      const side = i % 2 ? 1 : -1, x = side * random(5.6, 15), z = random(-55, -2), r = random(.25, 1.3) * (Math.abs(x) < 7 ? .5 : 1);
      const turn = rotation(random(0, 6), random(0, 1), random(0, 1));
      push("ball", scaled(turn[0], r), scaled(turn[1], r * .7), scaled(turn[2], r * .85), [x, ground(x, z) + r * .1, z], ZERO, [.27, .25, .23], MAT.rock);
    }
    for (let i = 0; i < 12; i++) { // palen langs het pad
      const x = (i % 2 ? 1 : -1) * 5.6, z = -5 - i * 3, y = ground(x, z);
      p.bar("cone", [x, y - .2, z], [x * .88, y + 1.5, z - .5], .08, .08, WOOD, MAT.wood);
    }
    for (let i = 0; i < 70; i++) { // Rome in de diepte
      const x = random(-60, 60), z = random(-125, -78), h = random(1.5, 5);
      block(x, -18.6 + h / 2, z, random(3, 7), h, random(3, 7), [.2, .16, .13], MAT.rock, random(0, 3));
      if (i % 3 === 0) push("ball", [.35, 0, 0], [0, .5, 0], [0, 0, .35], [x, -18.6 + h * random(.5, 1), z + 3.6], ZERO, [1, .4, .08], MAT.glow, 3);
    }
    for (const k in buckets) { decor[k] = buckets[k]; buckets[k] = []; }
  })();

  const slopeTorches = [[-5.3, -11], [5.3, -20], [-5.3, -31]].map(([x, z]) => [x, ground(x, z), z]);
  const LOOKS = () => ({
    size: rand(1.28, 1.45),
    shirt: [[.16, .25, .14], [.32, .2, .1], [.14, .18, .3], [.35, .3, .2]][Math.floor(rand(0, 4))],
    trousers: [[.3, .12, .08], [.12, .2, .32], [.25, .24, .1]][Math.floor(rand(0, 3))],
    hair: [[.5, .2, .05], [.55, .38, .15], [.28, .13, .05]][Math.floor(rand(0, 3))],
    shield: [[.35, .05, .04], [.06, .16, .3], [.4, .28, .06], [.08, .22, .1]][Math.floor(rand(0, 4))],
  });
  const army = Array.from({ length: 9 }, (_, i) => {
    const x = (i - 4) * 1.7 + rand(-.4, .4), z = -47 - rand(0, 5);
    return { pos: [x, ground(x, z), z], phase: rand(0, 6), amp: 0, crouch: 0, look: LOOKS(), torch: i % 2 === 0, throwing: 0 };
  });

  // ---------- WebGL
  const gl = canvas.getContext("webgl2", { antialias: true, powerPreference: "high-performance" });
  let renderer = null;
  if (gl) try { renderer = createRenderer(); } catch (error) { console.error(error); }

  function createRenderer() {
    const program = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, "#version 300 es\nprecision highp float;\nprecision highp sampler2DShadow;\n" + source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const cache = {};
      return { p, u: name => name in cache ? cache[name] : (cache[name] = gl.getUniformLocation(p, name)) };
    };
    const NOISE = `
      float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
        return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fbm(vec3 p){ return noise(p)*.55+noise(p*2.1)*.28+noise(p*4.3)*.17; }`;
    const ATMOSPHERE = `
      uniform vec3 uMoon; uniform float uTime;
      vec3 horizon(vec3 d){ float side=exp(-pow((d.x+.25)*1.6,2.)); return mix(vec3(.035,.055,.11),vec3(.34,.1,.025),side*.7); }
      vec3 tone(vec3 c){ c*=.82; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }`;
    const VERTEX = `
      layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;
      layout(location=2) in vec3 iX; layout(location=3) in vec3 iY; layout(location=4) in vec3 iZ;
      layout(location=5) in vec3 iPos; layout(location=6) in vec3 iHalf; layout(location=7) in vec3 iColor; layout(location=8) in vec2 iMat;
      uniform mat4 uVP;
      out vec3 vWorld, vNormal, vColor, vObject; flat out vec2 vMat;
      void main(){
        vec3 side = aPos.y > 0. ? iHalf : -iHalf;
        vWorld = iPos + iX*aPos.x + iY*aPos.y + iZ*aPos.z + side;
        vNormal = iX/dot(iX,iX)*aNormal.x + iY/dot(iY,iY)*aNormal.y + iZ/dot(iZ,iZ)*aNormal.z;
        vObject = vec3(aPos.x*length(iX), aPos.y*length(iY) + sign(aPos.y)*length(iHalf), aPos.z*length(iZ));
        vColor = iColor; vMat = iMat;
        gl_Position = uVP*vec4(vWorld,1.);
      }`;
    const main = program(VERTEX, NOISE + ATMOSPHERE + `
      in vec3 vWorld, vNormal, vColor, vObject; flat in vec2 vMat; out vec4 o;
      uniform vec3 uEye; uniform mat4 uShadowVP; uniform sampler2DShadow uShadow;
      uniform vec3 uLightPos[8]; uniform vec3 uLightColor[8]; uniform int uLights;
      void main(){
        vec3 N=normalize(vNormal), V=normalize(uEye-vWorld), color=vColor; float bump=0., gloss=.12, metal=0., dist=length(uEye-vWorld);
        int m=int(vMat.x+.5);
        if(m==5){ o=vec4(tone(vColor*vMat.y),1.); return; }
        if(m==1){
          vec3 a=abs(N); vec2 uv=a.y>.6?vWorld.xz:(a.x>a.z?vWorld.zy:vWorld.xy);
          vec2 cell=vec2(1.1,.55); float row=floor(uv.y/cell.y); uv.x+=mod(row,2.)*.55; vec2 f=fract(uv/cell)*cell;
          float edge=min(min(f.x,cell.x-f.x),min(f.y,cell.y-f.y)), joint=smoothstep(.0,.045,edge);
          float tint=hash(vec3(floor(uv/cell),3.)), grain=fbm(vWorld*5.);
          color*=(.65+.45*tint)*(.6+.75*grain)*mix(.4,1.,joint); bump=joint*.03+grain*.035; gloss=.18;
          color=mix(color,vec3(.06,.08,.03),smoothstep(.62,.8,fbm(vWorld*1.3))*.6);
        } else if(m==2){
          float g=fbm(vWorld*1.4), d=fbm(vWorld*7.); float path=smoothstep(6.5,3.5,abs(vWorld.x)+g*2.-1.);
          color=mix(vec3(.055,.075,.03),vec3(.2,.15,.1),path)*(.45+.9*d); color=mix(color,vec3(.22,.2,.18),smoothstep(.62,.75,g)*.7); bump=d*.12+g*.15; gloss=.06;
        } else if(m==3){
          vec2 s=vec2(atan(vObject.x,vObject.z)*1.6,vObject.y*9.); vec2 w=smoothstep(.35,.5,abs(fract(s)-.5));
          color=mix(color,color*.35,w.x*.6); color=mix(color,color.bgr*1.3+.04,w.y*.55); bump=noise(vObject*90.)*.004;
        } else if(m==4){ float g=fbm(vObject*18.+vWorld*.01); metal=1.; gloss=.75-g*.25; color*=.75+.5*g; bump=g*.006; }
        else if(m==6){ float g=fbm(vObject*vec3(26.,5.,26.)); color*=.5+g; bump=g*.012; }
        else if(m==7){ float g=fbm(vWorld*3.2); color*=.45+1.1*g; bump=g*.14; gloss=.1; }
        else if(m==8){ float g=fbm(vObject*11.); color*=.7+.6*g; bump=g*.02+noise(vObject*120.)*.002; gloss=.05; }
        else { gloss=.25; color*=.88+.24*noise(vObject*30.); }
        if(bump!=0.&&dist<45.){ vec3 dx=dFdx(vWorld),dy=dFdy(vWorld),r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1);
          N=normalize(abs(det)*N-sign(det)*(dFdx(bump)*r1+dFdy(bump)*r2)*smoothstep(45.,8.,dist)); }
        vec4 sp=uShadowVP*vec4(vWorld+normalize(vNormal)*.05,1.); vec3 sc=sp.xyz*.5+.5; float lit=0.;
        if(sc.x<0.||sc.x>1.||sc.y<0.||sc.y>1.) lit=1.; else for(int i=0;i<4;i++) lit+=.25*texture(uShadow,vec3(sc.xy+vec2(i&1,i>>1)*.0007-.00035,sc.z-.0015));
        float power=mix(12.,90.,gloss); vec3 spec=mix(vec3(.35),color*2.2,metal)*gloss, base=color*(1.-metal*.65);
        vec3 light=base*mix(vec3(.05,.04,.035),vec3(.11,.15,.25),N.y*.5+.5);
        vec3 H=normalize(uMoon+V); light+=lit*vec3(.5,.65,1.)*(base*max(dot(N,uMoon),0.)*1.15+spec*pow(max(dot(N,H),0.),power)*1.6);
        vec3 F=normalize(vec3(.2,.45,1.)); light+=vec3(1.,.72,.45)*(base*max(dot(N,F),0.)*.34+spec*pow(max(dot(N,normalize(F+V)),0.),power)*.5);
        for(int i=0;i<uLights;i++){ vec3 L=uLightPos[i]-vWorld; float d=length(L); L/=d; float fall=1./(1.+d*d*.22);
          light+=uLightColor[i]*fall*(base*max(dot(N,L)*.85+.15,0.)+spec*pow(max(dot(N,normalize(L+V)),0.),power)*1.5); }
        light+=pow(1.-max(dot(N,V),0.),4.)*lit*vec3(.12,.18,.32)*(m==2||m==1?.15:1.);
        vec3 D=-V; float fog=1.-exp(-pow(dist*.0125,1.6)); o=vec4(tone(mix(light,horizon(D)*.8,fog)),1.);
      }`);
    const depth = program(VERTEX, `in vec3 vWorld; void main(){}`);
    const sky = program(`out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p*2.-1.; gl_Position=vec4(vUv,1.,1.); }`, NOISE + ATMOSPHERE + `
      in vec2 vUv; out vec4 o; uniform vec3 uRight,uUp,uForward; uniform vec2 uTan;
      void main(){
        vec3 d=normalize(uForward+uRight*vUv.x*uTan.x+uUp*vUv.y*uTan.y); float y=max(d.y,0.);
        vec3 c=mix(horizon(d),vec3(.012,.022,.06),1.-exp(-y*5.5));
        vec3 cell=floor(d*170.); float star=hash(cell); c+=step(.9975,star)*smoothstep(.06,.3,d.y)*(.35+.4*sin(uTime*2.+star*900.))*vec3(.8,.9,1.);
        float md=dot(d,uMoon); vec3 disc=vec3(1.,.95,.82)*(.75+.35*fbm(d*38.)); c=mix(c,disc*2.2,smoothstep(.99905,.99925,md)); c+=vec3(.3,.38,.55)*(pow(max(md,0.),600.)*.55+pow(max(md,0.),28.)*.2);
        vec2 q=d.xz/(d.y+.16); float cl=fbm(vec3(q*1.3+uTime*.012,uTime*.01)); cl=smoothstep(.45,.85,cl)*smoothstep(.0,.16,d.y);
        c=mix(c,mix(vec3(.05,.06,.1),vec3(.3,.15,.09),exp(-y*6.))+pow(max(md,0.),14.)*vec3(.25,.3,.4),cl*.75);
        o=vec4(tone(c),1.);
      }`);
    const sprites = program(`
      layout(location=0) in vec2 aCorner; layout(location=1) in vec4 iPos; layout(location=2) in vec4 iColor;
      uniform mat4 uVP; uniform vec3 uRight,uUp; out vec2 vUv; out vec4 vColor;
      void main(){ vUv=aCorner; vColor=iColor; gl_Position=uVP*vec4(iPos.xyz+(uRight*aCorner.x+uUp*aCorner.y)*iPos.w,1.); }`,
      `in vec2 vUv; in vec4 vColor; out vec4 o; void main(){ float a=1.-smoothstep(0.,1.,length(vUv)); a*=a; o=vColor*a; }`);

    // Vormen: bol (ook capsule), blok en kegel
    const mesh = (positions, normals, indices) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      [positions, normals].forEach((data, i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
      const instances = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      [3, 3, 3, 3, 3, 3, 2].reduce((offset, n, i) => {
        gl.enableVertexAttribArray(i + 2); gl.vertexAttribPointer(i + 2, n, gl.FLOAT, false, SIZE * 4, offset * 4); gl.vertexAttribDivisor(i + 2, 1);
        return offset + n;
      }, 0);
      return { vao, count: indices.length, instances, n: 0 };
    };
    const lathe = (rings, segments, point) => {
      const pos = [], nor = [], idx = [];
      for (let r = 0; r <= rings; r++) for (let s = 0; s <= segments; s++) { const [p, n] = point(r / rings, s / segments * Math.PI * 2); pos.push(...p); nor.push(...n); }
      for (let r = 0; r < rings; r++) for (let s = 0; s < segments; s++) { const a = r * (segments + 1) + s, b = a + segments + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      return [pos, nor, idx];
    };
    const ball = lathe(13, 16, (t, a) => { const p = [Math.sin(t * Math.PI) * Math.cos(a), Math.cos(t * Math.PI), Math.sin(t * Math.PI) * Math.sin(a)]; return [p, p]; });
    const cone = lathe(1, 12, (t, a) => [[Math.cos(a) * (t ? 1 : .06), t ? -1 : 1, Math.sin(a) * (t ? 1 : .06)], norm([Math.cos(a), .4, Math.sin(a)])]);
    const box = [[], [], []];
    [[0, 1, 2], [1, 2, 0], [2, 0, 1]].forEach(([u, v, w]) => [-1, 1].forEach(s => {
      const start = box[0].length / 3, n = [0, 0, 0]; n[w] = s;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0]; p[u] = a; p[v] = b; p[w] = s; box[0].push(...p); box[1].push(...n); }
      box[2].push(...(s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map(i => i + start));
    }));
    const meshes = { ball: mesh(...ball), box: mesh(...box), cone: mesh(...cone) };

    const land = [[], [], []], W = 90, D = 130;
    for (let j = 0; j <= D; j++) for (let i = 0; i <= W; i++) {
      const x = (i / W - .5) * 130 * (.35 + .65 * Math.abs(i / W - .5) * 2), z = .2 - Math.pow(j / D, 1.5) * 150, e = .15;
      land[0].push(x, ground(x, z), z); land[1].push(...norm([ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)]));
      if (i < W && j < D) { const a = j * (W + 1) + i, b = a + W + 1; land[2].push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const terrain = mesh(...land);
    gl.bindBuffer(gl.ARRAY_BUFFER, terrain.instances);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, .2, .2, .1, MAT.ground, 0]), gl.STATIC_DRAW);
    terrain.n = 1;

    const spriteVao = gl.createVertexArray(), spriteData = gl.createBuffer(); gl.bindVertexArray(spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteData);
    for (const i of [1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16); gl.vertexAttribDivisor(i, 1); }
    const emptyVao = gl.createVertexArray();

    const SHADOW = 2048, shadowMap = gl.createTexture(), shadowBuffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const moon = norm([.36, .42, -.83]), focus = [0, -5, -15];
    const shadowVP = multiply(ortho(27, 1, 110), lookAt(add(focus, moon, 55), focus).m);
    const drawMesh = m => { if (m.n) { gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0, m.n); } };

    return function render() {
      for (const k in meshes) {
        const fixed = decor[k], data = new Float32Array(fixed.length + buckets[k].length);
        data.set(fixed); data.set(buckets[k], fixed.length);
        gl.bindBuffer(gl.ARRAY_BUFFER, meshes[k].instances); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        meshes[k].n = data.length / SIZE;
      }
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u("uVP"), false, shadowVP);
      drawMesh(terrain); Object.values(meshes).forEach(drawMesh);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      const { x, y, z } = camera.basis;
      gl.disable(gl.DEPTH_TEST); gl.useProgram(sky.p); gl.bindVertexArray(emptyVao);
      gl.uniform3fv(sky.u("uRight"), x); gl.uniform3fv(sky.u("uUp"), y); gl.uniform3fv(sky.u("uForward"), scaled(z, -1));
      gl.uniform2f(sky.u("uTan"), camera.tan * camera.aspect, camera.tan); gl.uniform3fv(sky.u("uMoon"), norm([.4, .075, -.9])); gl.uniform1f(sky.u("uTime"), time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.DEPTH_TEST); gl.useProgram(main.p);
      gl.uniformMatrix4fv(main.u("uVP"), false, camera.vp); gl.uniformMatrix4fv(main.u("uShadowVP"), false, shadowVP);
      gl.uniform3fv(main.u("uEye"), camera.eye); gl.uniform3fv(main.u("uMoon"), moon); gl.uniform1f(main.u("uTime"), time);
      gl.uniform1i(main.u("uShadow"), 0);
      const used = lights.slice(0, 8);
      gl.uniform1i(main.u("uLights"), used.length);
      if (used.length) { gl.uniform3fv(main.u("uLightPos"), used.flatMap(l => l.pos)); gl.uniform3fv(main.u("uLightColor"), used.flatMap(l => l.color)); }
      drawMesh(terrain); Object.values(meshes).forEach(drawMesh);

      const data = new Float32Array(particles.length * 8);
      particles.forEach((p, i) => {
        const fade = Math.min(1, (1 - p.age / p.life) * 2.5) * Math.min(1, p.opacity ? p.age * 3 : p.age * 12 + .3), k = p.opacity ? p.opacity * fade : fade;
        data.set([...p.pos, Math.max(.001, p.size + p.grow * p.age), p.color[0] * k, p.color[1] * k, p.color[2] * k, p.opacity * fade], i * 8);
      });
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(sprites.p); gl.bindVertexArray(spriteVao); gl.bindBuffer(gl.ARRAY_BUFFER, spriteData); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.uniformMatrix4fv(sprites.u("uVP"), false, camera.vp); gl.uniform3fv(sprites.u("uRight"), x); gl.uniform3fv(sprites.u("uUp"), y);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, particles.length);
    };
  }

  // ---------- Beweging
  function step(dt) {
    for (const g of gauls) {
      g.throwing = Math.max(0, (g.throwing || 0) - dt);
      if (g.dead) {
        const d = g.dead;
        d.vel[1] -= 13 * dt;
        d.pos = add(d.pos, d.vel, dt);
        d.yaw += d.spin[0] * dt; d.pitch += d.spin[1] * dt; d.roll += d.spin[2] * dt;
        g.phase += dt * 11;
        const floor = ground(d.pos[0], d.pos[2]) + .35;
        if (d.pos[1] < floor) {
          d.pos[1] = floor;
          if (d.vel[1] < -2) { dust(d.pos, 8); shake = Math.max(shake, .12); }
          d.vel = [d.vel[0] * .7, Math.abs(d.vel[1]) * .35, d.vel[2] * .8];
          d.spin = scaled(d.spin, .65);
        }
        continue;
      }
      const before = g.show;
      g.show += (g.h - g.show) * Math.min(1, dt * 7);
      const speed = (g.show - before) / Math.max(dt, .001) * 42.5, running = clamp(Math.abs(speed) / 2);
      g.amp += (running - g.amp) * Math.min(1, dt * 9);
      g.crouch += ((running > .25 ? 0 : g.boss ? .25 : .85) - g.crouch) * Math.min(1, dt * 8);
      g.phase += dt * (3 + clamp(Math.abs(speed) * 2.2, 0, 13)) * (speed < -1 ? -1 : 1);
      const z = gaulZ(g.show), x = LANE_X[g.lane] + Math.sin(g.show * 17 + g.seed) * .75 * (1 - g.show);
      g.yaw = Math.cos(g.show * 17 + g.seed) * .3 * g.amp;
      g.pos = [x, ground(x, z), z];
      if (g.amp > .6 && Math.random() < dt * 9) dust(g.pos, 1);
    }
    for (const a of arrows) {
      a.t += dt / a.time;
      const goal = a.target.chestAt || add(a.target.pos, [0, 1.3, 0]);
      a.before = a.pos || a.from;
      a.pos = add(mix3(a.from, goal, Math.min(1, a.t)), [0, Math.sin(Math.min(1, a.t) * Math.PI) * a.arc, 0]);
      flame(a.pos, .45, 2);
      if (a.t >= 1 && !a.done) {
        a.done = true;
        const g = a.target, power = g.boss ? .8 : 1;
        g.dead = { pos: g.chestAt ? g.chestAt.slice() : add(g.pos, [0, 1, 0]), vel: [rand(-2.2, 2.2), rand(4.5, 6.5) * power, -rand(6, 9) * power], yaw: g.yaw || 0, pitch: 0, roll: 0, spin: [rand(-3, 3), -rand(5, 9), rand(-4, 4)] };
        explosion(g.dead.pos, g.boss ? 2.5 : 1);
        shake = Math.max(shake, g.boss ? .9 : .4); punch = 1; slow = calmMotion ? 0 : g.boss ? 1.1 : .32;
        a.impact();
      }
    }
    arrows = arrows.filter(a => !a.done);
    for (const t of torches) {
      t.t += dt / t.time;
      const k = Math.min(1, t.t);
      t.pos = add(mix3(t.from, t.to, k), [0, Math.sin(k * Math.PI) * 4.2, 0]);
      flame(t.pos, .75, 2);
      if (t.t >= 1 && !t.done) {
        t.done = true;
        explosion(t.to, 1.6);
        shake = Math.max(shake, .55);
        t.land();
      }
    }
    torches = torches.filter(t => !t.done);
    for (const f of flock) {
      f.pos = add(f.pos, f.vel, dt); f.flap += dt * 19;
      f.pos[1] = Math.max(f.pos[1] - dt * 3, ground(f.pos[0], f.pos[2]) + 1.3 + f.height);
      if (Math.random() < dt * 7) particle(f.pos.slice(), [rand(-1, 1), rand(0, 1), rand(-1, 3)], rand(1, 2), .07, [.7, .7, .68], { opacity: .9, gravity: .7 });
    }
    flock = flock.filter(f => f.pos[2] > -60);
    player.x += (LANE_X[player.lane] - player.x) * Math.min(1, dt * 11);
    player.lean += ((LANE_X[player.lane] - player.x) * .45 - player.lean) * Math.min(1, dt * 12);
  }

  // Wat altijd doorgaat, ook bij pauze: vuur, wind, camera.
  function ambient(dt) {
    time += dt;
    player.draw += (player.drawGoal - player.draw) * Math.min(1, dt * 14);
    player.recoil = Math.max(0, player.recoil - dt * 3);
    player.hurt = Math.max(0, player.hurt - dt * 2);
    shake *= Math.exp(-dt * 5); punch *= Math.exp(-dt * 6); slow = Math.max(0, slow - dt);
    for (const p of particles) {
      p.age += dt; p.vel[1] -= p.gravity * dt; p.pos = add(p.pos, p.vel, dt);
    }
    particles = particles.filter(p => p.age < p.life);
    lights = [];
    const flicker = k => 1 + Math.sin(time * 11 + k * 3) * .12 + Math.sin(time * 23 + k) * .08;
    const fire = (pos, scale, strength, k) => { flame(pos, scale, dt * 45 * scale); lights.push({ pos: add(pos, [0, .3, 0]), color: [2.6, 1.1, .3].map(v => v * strength * flicker(k)) }); };
    for (const [i, x] of [-5.6, 5.6].entries()) fire([x, 1.25, .9], 1.1, 1.5, i);
    for (const t of torches) lights.unshift({ pos: t.pos, color: [5, 2, .6] });
    for (const a of arrows) if (a.pos) lights.unshift({ pos: a.pos, color: [4.5, 2, .7] });
    if (player.tip) { flame(player.tip, .28, dt * 40); lights.push({ pos: player.tip, color: [1.2, .55, .18].map(v => v * flicker(5)) }); }
    slopeTorches.forEach((p, i) => fire(add(p, [0, 1.75, 0]), .7, 1.3, i + 3));
    for (const g of [...gauls, ...army]) if (g.torch && !g.dead && g.torchTip) flame(g.torchTip, .45, dt * 22);
    if (Math.random() < dt * 9) particle([rand(-14, 14), rand(-3, 6), rand(-22, 2)], [rand(.4, 1.4), rand(.1, .7), rand(-.2, .4)], rand(2, 5), .022, [1.6, .6, .15]);
  }

  function aimCamera() {
    const { width, height } = camera, aspect = width / height, sway = calmMotion ? 0 : 1;
    const jolt = () => rand(-1, 1) * shake * .3 * sway;
    camera.eye = [player.x * .4 + .5 + Math.sin(time * .6) * .06 * sway + jolt(), 5.3 + Math.sin(time * .9) * .04 * sway + jolt(), 6.5 - punch * .5 * sway];
    const target = [player.x * .22 + .15 + jolt() * .5, -3 + jolt() * .5, -14];
    let tan = Math.tan((58 - player.draw * 4 - punch * 3 * sway) * Math.PI / 360);
    if (tan * aspect < .52) tan = .52 / aspect; // smal scherm: alle drie de banen in beeld
    camera.basis = lookAt(camera.eye, target); camera.aspect = aspect; camera.tan = tan;
    camera.vp = multiply(perspective(2 * Math.atan(tan), aspect, .2, 220), camera.basis.m);
  }

  let quality = Math.min(devicePixelRatio || 1, 1.6), slowFrames = 0, frames = 0;
  function frame(dt, geeseLeft) {
    camera.width = canvas.clientWidth || 1; camera.height = canvas.clientHeight || 1;
    // Te trage computer of telefoon? Dan minder pixels.
    frames++; if (dt > .03) slowFrames++;
    if (frames >= 60) { if (slowFrames > 30 && quality > .6) quality *= .8; frames = slowFrames = 0; }
    ambient(dt);
    aimCamera();
    for (const k in buckets) buckets[k] = [];
    drawPlayer();
    gauls.forEach(drawGaul);
    army.forEach(g => { g.phase += dt * 2; g.crouch = 0; g.amp = .12 + .1 * Math.sin(g.phase); drawGaul(g); });
    [[-6.9, 2.5], [-4.3, 2.9], [6.8, 2.3]].forEach(([x, z], i) => {
      if (i < geeseLeft) { lostGeese[i] = 0; return drawGoose([x, 0, z], Math.PI + Math.sin(time * .7 + i * 2) * .7, 0, .95); }
      lostGeese[i] += dt;
      if (lostGeese[i] < 2.5) drawGoose([x + lostGeese[i] * 1.5, lostGeese[i] * 3.5, z - lostGeese[i] * 6], Math.PI, time * 20, .95, 1);
    });
    for (const f of flock) drawGoose(f.pos, Math.PI, f.flap, 1.15, 1);
    const p = pen(ZERO, rotation(0));
    for (const a of arrows) if (a.pos) { const back = norm(sub(a.before, a.pos)); p.limb(a.pos, add(a.pos, back, .9), .014, WOOD, MAT.wood); }
    for (const t of torches) {
      const a = t.t * 22, dir = [0, Math.cos(a) * .4, Math.sin(a) * .4];
      p.bar("cone", add(t.pos, dir, -1), add(t.pos, dir), .05, .05, WOOD, MAT.wood);
      for (let i = 0; i < 18; i++) { // waar hij neerkomt
        const b = i / 18 * Math.PI * 2 + time * 2, r = .55 + (1 - t.t) * .7;
        p.ball([t.to[0] + Math.cos(b) * r, .04, t.to[2] + Math.sin(b) * r * .8], .06, .03, .06, [1, .12, .02], MAT.glow, 1.3);
      }
    }
    for (const t of slopeTorches) p.bar("cone", add(t, [0, -.2, 0]), add(t, [0, 1.7, 0]), .06, .06, WOOD, MAT.wood);
    if (renderer) {
      const w = Math.round(camera.width * quality), h = Math.round(camera.height * quality);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      renderer();
    }
  }

  function project(point) {
    if (!camera.vp) aimCamera();
    const m = camera.vp, w = m[3] * point[0] + m[7] * point[1] + m[11] * point[2] + m[15];
    return {
      x: ((m[0] * point[0] + m[4] * point[1] + m[8] * point[2] + m[12]) / w * .5 + .5) * camera.width,
      y: (.5 - (m[1] * point[0] + m[5] * point[1] + m[9] * point[2] + m[13]) / w * .5) * camera.height,
      distance: w,
    };
  }

  return {
    supported: !!renderer, player, step, frame, project,
    get timeScale() { return slow > 0 ? .22 : 1; },
    setGauls(list) { gauls = list; },
    dress: climber => Object.assign(climber, { show: climber.h, phase: rand(0, 6), seed: rand(0, 6), amp: 0, crouch: 0, look: LOOKS(), torch: climber.boss || Math.random() < .45, pos: [0, -14, -44] }),
    fire(target, impact) {
      const from = player.tip || player.bowAt || [player.x, 1.5, 1];
      arrows.push({ from, target, t: 0, time: .16 + Math.abs(gaulZ(target.h)) * .006, arc: Math.abs(gaulZ(target.h)) * .03, impact });
      player.recoil = 1; player.drawGoal = 0;
    },
    throwTorch(gaul, lane, seconds, land) {
      gaul.throwing = .5;
      const from = gaul.handAt || add(gaul.pos, [0, 1.8, 0]);
      torches.push({ from, pos: from, to: [LANE_X[lane], .25, 1.75], t: 0, time: seconds, land });
    },
    storm() {
      for (let i = 0; i < 16; i++) flock.push({ pos: [rand(-6.5, 6.5), rand(3, 5.5), rand(6, 13)], vel: [rand(-.8, .8), 0, -rand(21, 27)], flap: rand(0, 6), height: rand(0, 1.8) });
      shake = Math.max(shake, .7);
    },
    hurt() { player.hurt = 1; shake = 1; },
    clear() { arrows = []; torches = []; flock = []; player.drawGoal = 0; player.lane = 1; slow = 0; },
  };
}
