'use strict';

/* Animal models for the Seminole route.
   Each animal is built from a few smooth "lofted" shapes: a spine of points with an oval
   cross-section at each one, skinned into a single continuous surface with soft normals and
   painted with vertex colours (darker back, pale belly, dark hooves). That reads as a real
   animal instead of a stack of balls and boxes. Every model faces +Z and stands with its feet
   at y = 0. Deer expose userData.legs / neck / head, birds expose userData.wings, so the
   world's existing animation keeps working. */
(() => {
  const T = THREE;
  const skin = new T.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0 });
  const feather = new T.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: 0, side: T.DoubleSide });
  const hornMat = new T.MeshStandardMaterial({ color: 0x8f7b5c, roughness: .75 });
  const eyeMat = new T.MeshStandardMaterial({ color: 0x0d0b09, roughness: .25, metalness: .1 });

  const color = hex => new T.Color(hex);
  const mix = (a, b, t) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));

  /* Skin a spine. points: [{p:[x,y,z], rx, ry}] in order; rx is the half-width, ry the
     half-height of the oval at that point. paint(t, down, side) returns a THREE.Color, where
     t runs 0..1 along the spine, down is 0 on top and 1 underneath, side is -1..1. */
  const cache = new Map();
  function loft(points, paint, sides = 18, steps = 4, key = null) {
    if (key && cache.has(key)) return cache.get(key);
    const curve = new T.CatmullRomCurve3(points.map(({ p }) => new T.Vector3(...p)), false, 'centripetal');
    const count = (points.length - 1) * steps;
    const rings = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count, at = t * (points.length - 1), k = Math.min(points.length - 2, Math.floor(at)), f = at - k;
      const s = f * f * (3 - 2 * f);
      const rx = points[k].rx + (points[k + 1].rx - points[k].rx) * s;
      const ry = points[k].ry + (points[k + 1].ry - points[k].ry) * s;
      rings.push({ t, center: curve.getPoint(t), tangent: curve.getTangent(t), rx, ry });
    }
    const positions = [], colors = [], index = [];
    // One reference direction per shape (not per ring) so the skin never twists: world up
    // for bodies and wings, world forward for legs that run mostly downward.
    const run = curve.getPoint(1).sub(curve.getPoint(0)).normalize();
    const vertical = Math.abs(run.y) > .7;
    const up = vertical ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0);
    const side = new T.Vector3(), normalUp = new T.Vector3();
    for (const ring of rings) {
      side.crossVectors(up, ring.tangent);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      normalUp.crossVectors(ring.tangent, side).normalize();
      // Flip both together so the frame keeps its handedness (faces stay outward).
      if (vertical ? normalUp.z < 0 : normalUp.y < 0) { side.negate(); normalUp.negate(); }
      for (let j = 0; j < sides; j++) {
        const a = j / sides * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
        positions.push(
          ring.center.x + side.x * c * ring.rx + normalUp.x * sn * ring.ry,
          ring.center.y + side.y * c * ring.rx + normalUp.y * sn * ring.ry,
          ring.center.z + side.z * c * ring.rx + normalUp.z * sn * ring.ry);
        const shade = paint(ring.t, (1 - sn) / 2, c);
        colors.push(shade.r, shade.g, shade.b);
      }
    }
    for (let i = 0; i < rings.length - 1; i++)
      for (let j = 0; j < sides; j++) {
        const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
        index.push(a, b, c, b, d, c);
      }
    // Rounded caps: one centre vertex pushed out a little at each end.
    for (const [ringIndex, start] of [[0, true], [rings.length - 1, false]]) {
      const ring = rings[ringIndex], centre = positions.length / 3;
      const push = ring.tangent.clone().multiplyScalar((start ? -1 : 1) * Math.min(ring.rx, ring.ry) * .7);
      positions.push(ring.center.x + push.x, ring.center.y + push.y, ring.center.z + push.z);
      const shade = paint(ring.t, .5, 0);
      colors.push(shade.r, shade.g, shade.b);
      for (let j = 0; j < sides; j++) {
        const a = ringIndex * sides + j, b = ringIndex * sides + (j + 1) % sides;
        if (start) index.push(centre, b, a); else index.push(centre, a, b);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    if (key) cache.set(key, geometry);
    return geometry;
  }
  const spine = list => list.map(([x, y, z, rx, ry = rx]) => ({ p: [x, y, z], rx, ry }));

  function mesh(parent, geometry, material = skin) {
    const m = new T.Mesh(geometry, material);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  /* ---------------- White-tailed deer ----------------
     About 1.9 m nose to tail and 1.0 m at the shoulder. Tan-brown back, pale belly, white
     throat patch and tail underside, dark nose and hooves. */
  const coat = color(0x8d6a45), coatDark = color(0x6b4e31), coatWarm = color(0x9d7850);
  const belly = color(0xe6dccb), hoof = color(0x221a12), noseCol = color(0x1d1712);

  function deer({ antlers = true } = {}) {
    const group = new T.Group();
    const tone = Math.random() < .5 ? coat : coatWarm, id = tone.getHex();

    // Torso: haunch, waist, deep chest, rising into the withers.
    mesh(group, loft(spine([
      [0, 1.00, -.70, .05, .06],
      [0, 1.00, -.62, .15, .18],
      [0, .98, -.48, .21, .25],
      [0, .95, -.25, .19, .24],
      [0, .93, .02, .185, .235],
      [0, .95, .26, .205, .27],
      [0, 1.00, .44, .18, .25],
      [0, 1.05, .56, .10, .14],
    ]), (t, down) => {
      let c = mix(tone, coatDark, (1 - down) * .25);
      if (down > .72) c = mix(c, belly, (down - .72) / .2);
      return c;
    }, 20, 4, 'deer-body-' + id));

    // Tail: short and flagged, white underneath. Hung on a pivot so it can flag up when running.
    const tailPivot = new T.Group();
    tailPivot.position.set(0, 1.02, -.66);
    group.add(tailPivot);
    mesh(tailPivot, loft(spine([
      [0, 1.02, -.66, .04, .03],
      [0, 1.00, -.76, .06, .035],
      [0, .93, -.84, .045, .03],
      [0, .88, -.86, .01, .01],
    ]), (t, down) => down > .45 ? belly : mix(tone, coatDark, .3), 12, 4, 'deer-tail-' + id)).position.set(0, -1.02, .66);

    // Neck + head hang from a pivot at the withers so grazing nods the whole head.
    const neck = new T.Group();
    neck.position.set(0, 1.10, .46);
    group.add(neck);
    mesh(neck, loft(spine([
      [0, -.08, -.06, .13, .17],
      [0, .08, .06, .10, .13],
      [0, .26, .16, .075, .095],
      [0, .42, .23, .068, .08],
    ]), (t, down) => {
      let c = mix(tone, coatDark, (1 - down) * .2);
      if (down > .62 && t > .55) c = mix(c, belly, .85);
      return c;
    }, 16, 4, 'deer-neck-' + id));

    const head = new T.Group();
    head.position.set(0, .48, .27);
    neck.add(head);
    mesh(head, loft(spine([
      [0, .02, -.10, .055, .06],
      [0, .03, -.02, .08, .085],
      [0, .01, .08, .065, .07],
      [0, -.02, .18, .045, .05],
      [0, -.035, .25, .032, .035],
      [0, -.04, .28, .01, .012],
    ]), (t, down) => t > .86 ? noseCol : down > .7 ? mix(tone, belly, .6) : mix(tone, coatDark, .15),
    16, 4, 'deer-head-' + id));
    const earGeometry = loft(spine([
      [0, 0, 0, .012, .006],
      [0, .07, -.01, .045, .012],
      [0, .14, -.02, .035, .01],
      [0, .18, -.025, .005, .004],
    ]), (t, down) => down > .5 ? mix(tone, belly, .5) : tone, 10, 3, 'deer-ear-' + id);
    const eyeGeometry = new T.SphereGeometry(.016, 10, 8);
    for (const side of [-1, 1]) {
      const ear = mesh(head, earGeometry);
      ear.position.set(side * .05, .07, -.06);
      ear.rotation.set(-.25, side * .4, side * -.9);
      const eye = new T.Mesh(eyeGeometry, eyeMat);
      eye.position.set(side * .06, .045, .05);
      head.add(eye);
    }
    if (antlers) {
      for (const side of [-1, 1]) {
        const beam = new T.CatmullRomCurve3([
          new T.Vector3(side * .035, .07, -.05), new T.Vector3(side * .11, .2, -.1),
          new T.Vector3(side * .16, .29, -.02), new T.Vector3(side * .13, .34, .1),
          new T.Vector3(side * .07, .35, .17)]);
        mesh(head, new T.TubeGeometry(beam, 14, .013, 6, false), hornMat);
        for (const at of [.35, .6, .82]) {
          const base = beam.getPoint(at);
          const tine = new T.CatmullRomCurve3([base, base.clone().add(new T.Vector3(side * -.01, .07, 0)),
            base.clone().add(new T.Vector3(side * -.025, .12, .02))]);
          mesh(head, new T.TubeGeometry(tine, 5, .008, 5, false), hornMat);
        }
      }
    }

    // Legs: muscled upper leg tapering to a slim cannon bone, knee/hock bend, dark hoof.
    const legPaint = (t, down) => t > .86 ? hoof : t > .45 ? mix(coatDark, belly, down * .3) : mix(tone, coatDark, .2);
    const frontGeometry = loft(spine([
      [0, .08, 0, .075, .085],
      [0, -.18, .02, .055, .065],
      [0, -.44, .01, .032, .036],
      [0, -.50, .01, .036, .04],
      [0, -.78, .02, .024, .026],
      [0, -.90, .03, .03, .03],
      [0, -.98, .05, .028, .022],
    ]), legPaint, 10, 4, 'deer-front-leg-' + id);
    const hindGeometry = loft(spine([
      [0, .10, .02, .10, .12],
      [0, -.16, -.05, .08, .09],
      [0, -.40, -.13, .036, .042],
      [0, -.47, -.14, .034, .04],
      [0, -.76, -.06, .024, .026],
      [0, -.90, -.03, .03, .03],
      [0, -.98, -.01, .028, .022],
    ]), legPaint, 10, 4, 'deer-hind-leg-' + id);
    const legs = [];
    for (const [x, z, front] of [[-.12, .36, true], [.12, .36, true], [-.13, -.44, false], [.13, -.44, false]]) {
      const hip = new T.Group();
      hip.position.set(x, .98, z);
      mesh(hip, front ? frontGeometry : hindGeometry);
      group.add(hip);
      legs.push(hip);
    }

    group.userData.legs = legs;
    group.userData.neck = neck;
    group.userData.neckBase = 0;
    group.userData.head = head;
    group.userData.tail = tailPivot;
    return group;
  }

  /* ---------------- Birds ----------------
     Wings are flattened lofts from shoulder to tip, thick along the leading edge, hinged at a
     shoulder pivot so the existing flap animation works. */
  function wing(span, chord, tone, shade, key) {
    return loft(spine([
      [0, 0, 0, chord * .55, .03],
      [span * .3, .01, -.02, chord * .6, .025],
      [span * .65, .015, -.06, chord * .5, .018],
      [span * .9, .01, -.12, chord * .32, .012],
      [span, 0, -.16, chord * .08, .006],
    ]), (t, down) => mix(tone, shade, t * .4 + down * .3), 10, 4, key);
  }

  // Great egret in flight: white body, S-neck, yellow dagger bill, black legs trailing.
  const white = color(0xf5f4ef), whiteShade = color(0xd9d7ce), billCol = color(0xe1b236), legBlack = color(0x1b1b1a);
  function egret() {
    const group = new T.Group();
    mesh(group, loft(spine([
      [0, 0, -.38, .02, .02],
      [0, .01, -.28, .07, .06],
      [0, 0, -.08, .11, .11],
      [0, .01, .12, .10, .10],
      [0, .05, .24, .06, .065],
      [0, .13, .22, .04, .045],
      [0, .20, .30, .035, .04],
      [0, .21, .40, .04, .042],
      [0, .20, .47, .03, .03],
    ]), (t, down) => mix(white, whiteShade, down * .5), 14, 5, 'egret-body'));
    mesh(group, loft(spine([[0, .2, .46, .018, .02], [0, .19, .58, .01, .012], [0, .185, .66, .002, .002]]),
      () => billCol, 8, 3, 'egret-bill'));
    const eyeGeometry = new T.SphereGeometry(.008, 6, 5);
    for (const side of [-1, 1]) {
      const eye = new T.Mesh(eyeGeometry, eyeMat);
      eye.position.set(side * .03, .225, .43);
      group.add(eye);
      mesh(group, loft(spine([[side * .03, -.02, -.22, .012], [side * .03, -.03, -.45, .009], [side * .03, -.035, -.62, .008]]),
        () => legBlack, 6, 2, 'egret-leg-' + side)).castShadow = false;
    }
    const wings = [];
    for (const side of [-1, 1]) {
      const pivot = new T.Group();
      pivot.position.set(side * .06, .04, .05);
      mesh(pivot, wing(.82, .34, white, whiteShade, 'egret-wing'), feather).scale.x = side;
      group.add(pivot);
      wings.push(pivot);
    }
    group.userData.wings = wings;
    return group;
  }

  // Small dark bird for the high flock.
  const crow = color(0x262a30), crowShade = color(0x15171a);
  function bird() {
    const group = new T.Group();
    mesh(group, loft(spine([
      [0, 0, -.2, .02, .015],
      [0, 0, -.1, .05, .04],
      [0, .005, .04, .055, .05],
      [0, .015, .13, .035, .035],
      [0, .01, .19, .006, .006],
    ]), (t, down) => mix(crow, crowShade, down), 10, 3, 'bird-body'));
    const wings = [];
    for (const side of [-1, 1]) {
      const pivot = new T.Group();
      pivot.position.set(side * .03, .01, .03);
      mesh(pivot, wing(.38, .15, crow, crowShade, 'bird-wing'), feather).scale.x = side;
      group.add(pivot);
      wings.push(pivot);
    }
    group.userData.wings = wings;
    return group;
  }


  /* ================= More Central Florida wildlife =================
     Same lofted construction. Standing birds share one rig: legs on hip pivots (userData.legs),
     the neck on a pivot at the chest (userData.neck, nods down to feed), the head at the neck tip
     (userData.head, turns to look). Flyers expose userData.wings. Everything faces +Z. */
  const hex = h => color(h);
  function birdLeg(parent, x, hipY, length, legColor, key) {
    const hip = new T.Group();
    hip.position.set(x, hipY, 0);
    parent.add(hip);
    mesh(hip, loft(spine([
      [0, 0, 0, .028],
      [0, -length * .45, -.03, .016],
      [0, -length * .5, -.03, .02],
      [0, -length * .97, .0, .013],
      [0, -length, .0, .012],
    ]), () => legColor, 7, 3, key));
    // Three forward toes and one back.
    for (const [a, l] of [[-.5, .09], [0, .11], [.5, .09], [Math.PI, .05]])
      mesh(hip, loft(spine([[0, -length, 0, .008], [Math.sin(a) * l, -length - .005, Math.cos(a) * l, .005]]), () => legColor, 5, 2, key + '-toe' + a));
    return hip;
  }
  /* A standing wading bird. spec: legLen, body [length, half-width, half-height], neck (list of
     [y,z,r] points from the chest), head size, bill length / droop, colours. */
  function wader(spec) {
    const group = new T.Group();
    const c = spec.colors, id = spec.id;
    const hipY = spec.legLen, [bl, bw, bh] = spec.body;
    // Body: rounded chest at the front, tapering to the tail.
    mesh(group, loft(spine([
      [0, hipY + bh * .9, bl * .55, bw * .35, bh * .45],
      [0, hipY + bh * 1.05, bl * .4, bw * .9, bh * .95],
      [0, hipY + bh * 1.05, bl * .05, bw, bh],
      [0, hipY + bh * 1.1, -bl * .3, bw * .8, bh * .75],
      [0, hipY + bh * 1.15, -bl * .55, bw * .35, bh * .3],
      [0, hipY + bh * 1.1, -bl * .7, bw * .12, bh * .1],
    ]), (t, down, sideways) => {
      let col = mix(c.back, c.belly, down);
      if (c.tips && t > .62 && down < .55) col = mix(col, c.tips, .7);
      return col;
    }, 16, 4, id + '-body'));
    if (spec.bustle) mesh(group, loft(spine([
      [0, hipY + bh * 1.2, -bl * .3, bw * .7, bh * .5],
      [0, hipY + bh * .7, -bl * .62, bw * .75, bh * .45],
      [0, hipY + bh * .2, -bl * .7, bw * .4, bh * .25],
    ]), (t, down) => mix(c.back, c.tips ?? c.back, .5 + t * .4), 12, 3, id + '-bustle'));
    const legs = [birdLeg(group, -bw * .45, hipY + .02, hipY, c.legs, id + '-leg'), birdLeg(group, bw * .45, hipY + .02, hipY, c.legs, id + '-leg')];
    // Neck on a pivot at the top of the chest.
    const neck = new T.Group();
    const [ny, nz] = [hipY + bh * 1.35, bl * .42];
    neck.position.set(0, ny, nz);
    group.add(neck);
    mesh(neck, loft(spine(spec.neck.map(([y, z, r]) => [0, y, z, r, r * 1.08])), (t, down) => {
      let col = mix(c.neck ?? c.back, c.belly, down * .5);
      if (c.throat && down > .55) col = mix(col, c.throat, .7);
      return col;
    }, 12, 4, id + '-neck'));
    const tip = spec.neck.at(-1);
    const head = new T.Group();
    head.position.set(0, tip[0], tip[1]);
    neck.add(head);
    const hr = spec.head;
    mesh(head, loft(spine([
      [0, 0, -hr * 1.1, hr * .5],
      [0, hr * .15, -hr * .3, hr, hr * 1.05],
      [0, hr * .05, hr * .6, hr * .75, hr * .8],
      [0, -hr * .05, hr * 1.1, hr * .35, hr * .4],
    ]), (t, down, side) => {
      if (c.crown && down < .3 && t > .2 && t < .8) return c.crown;
      if (c.stripe && down < .45 && down > .25) return c.stripe;
      return mix(c.head ?? c.neck ?? c.back, c.face ?? c.belly, down * .8);
    }, 12, 3, id + '-head'));
    const bl2 = spec.bill, droop = spec.droop ?? 0;
    mesh(head, loft(spine([
      [0, 0, hr * .95, hr * .35, hr * .4],
      [0, -droop * .3 - .005, hr + bl2 * .5, hr * .18, hr * .22],
      [0, -droop - .01, hr + bl2, .004, .004],
    ]), () => c.bill, 8, 3, id + '-bill'));
    const eye = new T.SphereGeometry(hr * .16, 8, 6);
    for (const side of [-1, 1]) {
      const e = new T.Mesh(eye, eyeMat);
      e.position.set(side * hr * .78, hr * .2, hr * .45);
      head.add(e);
    }
    group.userData = { legs, neck, head, kind: spec.id };
    return group;
  }

  // Sandhill crane: grey with rusty wash, red crown, white cheek, droopy bustle, black legs.
  const crane = () => wader({
    id: 'crane', legLen: .86, body: [.72, .17, .17], bustle: true, bill: .14,
    neck: [[-.02, -.02, .07], [.12, .06, .05], [.28, .12, .042], [.42, .15, .04]], head: .055,
    colors: { back: hex(0x8f8a82), belly: hex(0xa8a49d), tips: hex(0x7d6e5c), neck: hex(0x9a968f), head: hex(0x9a968f),
      crown: hex(0xc8231f), face: hex(0xe9e6df), bill: hex(0x2a2a28), legs: hex(0x1d1c1b) }
  });
  // Great blue heron: blue-grey, S neck, white face with a black eye stripe, yellow dagger bill.
  const heron = () => wader({
    id: 'heron', legLen: .78, body: [.62, .15, .16], bill: .16,
    neck: [[-.02, -.02, .065], [.12, .1, .045], [.24, .06, .04], [.36, .12, .038], [.44, .2, .04]], head: .055,
    colors: { back: hex(0x6f7d8c), belly: hex(0x8d97a2), tips: hex(0x3f4954), neck: hex(0x8a8f94), throat: hex(0xd9d6cf),
      head: hex(0xe7e5df), stripe: hex(0x1d1f24), face: hex(0xf1efe9), bill: hex(0xd9a43a), legs: hex(0x5c5440) }
  });
  // Great egret: tall, slim, all white, yellow bill, black legs.
  const egretStanding = () => wader({
    id: 'egret-standing', legLen: .7, body: [.5, .11, .12], bill: .13,
    neck: [[-.02, -.02, .045], [.13, .1, .032], [.25, .05, .028], [.36, .1, .027], [.43, .17, .03]], head: .04,
    colors: { back: hex(0xf6f5f0), belly: hex(0xe8e6de), neck: hex(0xf4f3ee), bill: hex(0xe7b532), legs: hex(0x1a1a19) }
  });
  // White ibis: white, red face and long down-curved red bill, black wingtips, pink-red legs.
  const ibis = () => wader({
    id: 'ibis', legLen: .4, body: [.42, .11, .11], bill: .17, droop: .07,
    neck: [[-.02, -.02, .045], [.07, .06, .032], [.14, .11, .03]], head: .04,
    colors: { back: hex(0xf5f4ef), belly: hex(0xe9e7e0), tips: hex(0x1d1d1f), neck: hex(0xf2f1ec), head: hex(0xf0efea),
      face: hex(0xd9433a), bill: hex(0xd94b3c), legs: hex(0xcf4a3e) }
  });

  // Wild turkey: big dark bronze body, bare blue-red head with a wattle; toms can fan the tail.
  function turkey({ tom = false } = {}) {
    const group = new T.Group();
    const bronze = hex(0x3a2e22), sheen = hex(0x5a4630), bar = hex(0x9a8a6a);
    mesh(group, loft(spine([
      [0, .52, .3, .06, .07], [0, .58, .22, .17, .19], [0, .6, .02, .22, .22], [0, .62, -.2, .19, .18], [0, .64, -.34, .09, .08],
    ]), (t, down, side) => {
      const band = Math.sin(t * 40) > .6 ? .25 : 0;
      return mix(mix(sheen, bronze, down), bar, band * (1 - down));
    }, 16, 4, 'turkey-body'));
    if (tom) {
      // Fanned tail: an upright half-disc of feathers, dark with a pale tipped band, slightly cupped.
      const fan = new T.CircleGeometry(.46, 28, 0, Math.PI);
      const positions = fan.attributes.position, colors = [];
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i), y = positions.getY(i), r = Math.hypot(x, y) / .46;
        positions.setZ(i, -r * r * .08);
        const feather = Math.sin(Math.atan2(y, x) * 26) > .6 ? .06 : 0;
        const col = r > .86 ? hex(0xd3c29a) : r > .78 ? hex(0x1c1610) : mix(sheen, bronze, r).offsetHSL(0, 0, -feather);
        colors.push(col.r, col.g, col.b);
      }
      fan.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      fan.computeVertexNormals();
      const tail = new T.Mesh(fan, feather);
      tail.position.set(0, .6, -.3);
      tail.rotation.x = .2;
      tail.castShadow = true;
      group.add(tail);
    } else {
      mesh(group, loft(spine([[0, .62, -.32, .1, .04], [0, .55, -.52, .14, .03], [0, .48, -.6, .1, .02]]), () => bronze, 10, 3, 'turkey-tail'));
    }
    const legs = [-.07, .07].map(x => birdLeg(group, x, .42, .42, hex(0xb59a86), 'turkey-leg'));
    const neck = new T.Group();
    neck.position.set(0, .64, .28);
    group.add(neck);
    mesh(neck, loft(spine([[0, -.02, -.02, .05], [0, .12, .05, .035], [0, .25, .07, .03]]), (t, down) => mix(hex(0x6f7fa8), hex(0xb2382f), t * .6 + down * .3), 10, 3, 'turkey-neck'));
    const head = new T.Group();
    head.position.set(0, .27, .08);
    neck.add(head);
    mesh(head, loft(spine([[0, 0, -.04, .025], [0, .01, .01, .04, .042], [0, 0, .05, .022]]), () => hex(0x7d93c4), 10, 3, 'turkey-head'));
    mesh(head, loft(spine([[0, -.01, .05, .012], [0, -.05, .06, .016], [0, -.08, .05, .008]]), () => hex(0xc0332a), 8, 2, 'turkey-wattle'));
    mesh(head, loft(spine([[0, .005, .05, .012], [0, 0, .085, .006]]), () => hex(0xc9b48a), 6, 2, 'turkey-beak'));
    for (const side of [-1, 1]) { const e = new T.Mesh(new T.SphereGeometry(.008, 6, 5), eyeMat); e.position.set(side * .03, .012, .02); head.add(e); }
    group.userData = { legs, neck, head, kind: 'turkey' };
    return group;
  }

  // Turkey vulture, soaring: dark body, long two-tone wings held in a shallow V, small red head.
  function vulture() {
    const group = new T.Group();
    const dark = hex(0x2b2521), silver = hex(0x8d8a86);
    mesh(group, loft(spine([[0, 0, -.38, .03], [0, 0, -.25, .1, .08], [0, .01, 0, .13, .11], [0, .02, .22, .07, .07], [0, .04, .3, .04]]),
      () => dark, 12, 3, 'vulture-body'));
    mesh(group, loft(spine([[0, .04, .3, .035], [0, .03, .37, .03], [0, .01, .42, .012]]), t => t > .55 ? hex(0xe9dfd0) : hex(0xb4392d), 8, 2, 'vulture-head'));
    const wings = [];
    for (const side of [-1, 1]) {
      const pivot = new T.Group();
      pivot.position.set(side * .08, .02, .02);
      const geometry = loft(spine([
        [0, 0, 0, .26, .03], [.4, .02, -.02, .27, .025], [.8, .03, -.05, .24, .018], [1.05, .03, -.1, .17, .012], [1.15, .02, -.14, .05, .006],
      ]), (t, down, sideways) => down > .5 && sideways > -.2 ? mix(dark, silver, .75) : dark, 10, 4, 'vulture-wing');
      const w = mesh(pivot, geometry, feather);
      w.scale.x = side;
      pivot.rotation.z = side * .22;     // dihedral: the classic shallow V
      group.add(pivot);
      wings.push(pivot);
    }
    group.userData = { wings, kind: 'vulture' };
    return group;
  }

  // Alligator basking: long, low, armoured dark back, pale belly, short splayed legs.
  function alligator() {
    const group = new T.Group();
    const back = hex(0x2c3024), ridge = hex(0x1d2019), bellyCol = hex(0x9c9a7a);
    mesh(group, loft(spine([
      [0, .1, 1.45, .05, .03], [0, .11, 1.2, .13, .06], [0, .13, .9, .17, .09], [0, .16, .55, .24, .13],
      [0, .17, .1, .3, .15], [0, .16, -.35, .26, .13], [0, .13, -.8, .16, .1], [0, .1, -1.3, .09, .08], [0, .07, -1.75, .025, .03],
    ]), (t, down, side) => {
      if (down > .7) return bellyCol;
      const scute = Math.sin(t * 90) > .3 && Math.abs(side) < .5 ? .5 : 0;
      return mix(back, ridge, scute);
    }, 18, 6, 'gator-body'));
    for (const side of [-1, 1]) {
      const eye = new T.Mesh(new T.SphereGeometry(.035, 8, 6), new T.MeshStandardMaterial({ color: 0x8a7a2a, roughness: .4 }));
      eye.position.set(side * .08, .2, .95);
      group.add(eye);
      for (const z of [.55, -.3]) mesh(group, loft(spine([[side * .2, .12, z, .06], [side * .38, .05, z + .08, .04], [side * .44, .01, z + .14, .035]]),
        () => back, 7, 2, 'gator-leg'));
    }
    group.userData = { kind: 'gator' };
    return group;
  }

  // Heron in flight: neck tucked into an S, legs trailing, slow deep wingbeats.
  function heronFlying() {
    const group = egret();
    const tint = hex(0x75838f);
    group.traverse(child => {
      if (!child.isMesh || child.material !== skin && child.material !== feather) return;
      const colors = child.geometry.attributes.color;
      if (!colors || child.userData.tinted) return;
      const geometry = child.geometry.clone();
      const array = geometry.attributes.color.array;
      for (let i = 0; i < array.length; i += 3) {
        const yellow = array[i] > .8 && array[i + 2] < .4;
        if (array[i] > .7 && array[i + 1] > .7 && array[i + 2] > .7) { array[i] = tint.r; array[i + 1] = tint.g; array[i + 2] = tint.b; }
        else if (!yellow) continue;
      }
      child.geometry = geometry;
      child.userData.tinted = true;
    });
    return group;
  }

  globalThis.RidgeWildlife = { deer, egret, bird, crane, heron, egretStanding, ibis, turkey, vulture, alligator, heronFlying };
})();
