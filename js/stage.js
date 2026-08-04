// ============================================================
// stage.js — 3D 像素舞台：渲染管线 / 帷幕 / 灯光 / 角色管理
// 低分辨率 canvas + nearest 上采样 = 全局像素风
// ============================================================
const Stage = (() => {

  const V = THREE.Vector3;
  const UP = new V(0, 1, 0);

  let renderer, scene, camera;
  let W = 480, H = 270;
  const PIXEL_H = 270;                 // 内部渲染高度(固定像素网格)

  // ---------- 舞台主体 ----------
  const cast = new Map();              // role -> {sprite, glow, spot, cone, home, cur, h, key, talk, f, enterT}
  let backdrop = null;
  const curtain = { left: null, right: null, valance: null, open: 0, target: 0, speed: 2.2 };
  let fireLight = null;
  const smoke = [];
  const SMOKE_MAX = 26;

  // ---------- 初始化 ----------
  function init(canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b0709');

    camera = new THREE.PerspectiveCamera(44, W / H, 0.1, 60);
    camera.position.set(0, 2.5, 7.8);
    camera.lookAt(0, 1.6, -1.2);

    resize();

    // ---- 舞台地板 ----
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(15, 9),
      new THREE.MeshLambertMaterial({ map: SPR.MISC.floor, color: 0xffffff })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -1);
    floor.receiveShadow = false;
    scene.add(floor);

    // ---- 背景墙 ----
    backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(15, 8.6),
      new THREE.MeshBasicMaterial({ map: SPR.BG.dark })
    );
    backdrop.position.set(0, 4.3, -3.4);
    scene.add(backdrop);

    // ---- 台口帷幕 ----
    const cm = new THREE.MeshBasicMaterial({ map: SPR.MISC.curtain, side: THREE.DoubleSide });
    const mkPanel = (w, h, x, y, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), cm);
      m.position.set(x, y, z);
      scene.add(m);
      return m;
    };
    curtain.left = mkPanel(7.6, 8.2, -0.85, 4.1, 2.6);
    curtain.right = mkPanel(7.6, 8.2, 0.85, 4.1, 2.6);
    curtain.valance = mkPanel(15.6, 1.9, 0, 7.4, 2.6);
    curtain.valance.material.transparent = true;
    curtain.valance.material.opacity = 0.35;
    // 幕杆
    const rodMat = new THREE.MeshBasicMaterial({ color: 0xc9922e });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 15.6, 8), rodMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, 7.5, 2.3);
    scene.add(rod);
    // 台口边框光
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(13.6, 0.22, 0.35),
      new THREE.MeshBasicMaterial({ color: 0x3a2c22 })
    );
    apron.position.set(0, 0.1, 3.1);
    scene.add(apron);
    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(12, 0.08, 0.3),
      new THREE.MeshBasicMaterial({ color: 0xf0c060 })
    );
    foot.position.set(0, 0.16, 3.0);
    scene.add(foot);

    // ---- 基础灯光 ----
    scene.add(new THREE.AmbientLight(0x55443c, 0.85));
    const hemi = new THREE.HemisphereLight(0xffe0c0, 0x202020, 0.55);
    scene.add(hemi);
    const fill = new THREE.SpotLight(0xfff0e0, 0.85, 25, 0.55, 0.5);
    fill.position.set(0, 8, 6);
    fill.target.position.set(0, 1, -1.4);
    scene.add(fill.target);
    scene.add(fill);

    // ---- 火灾光 ----
    fireLight = new THREE.PointLight(0xff7a30, 0, 16, 2);
    fireLight.position.set(2.7, 2.6, -1.6);
    scene.add(fireLight);

    window.addEventListener('resize', resize);
  }

  function resize() {
    const w = Math.max(2, Math.floor(PIXEL_H * window.innerWidth / window.innerHeight));
    W = w; H = PIXEL_H;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }

  // ---------- 角色管理 ----------
  const charTex = {};
  function texFor(key) {
    if (!charTex[key]) {
      const canvas = SPR.CHAR[key];
      const t = new THREE.CanvasTexture(canvas);
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.colorSpace = THREE.SRGBColorSpace;
      charTex[key] = t;
    }
    return charTex[key];
  }

  function enterChar(role, key, x, z, opts = {}) {
    const exist = cast.get(role);
    const h = (opts.h || 3.1);
    if (exist) {
      setSprite(role, key, h, opts);
      exist.cur = new V(x, 0, z);
      exist.home = new V(x, 0, z);
      exist.enterT = 0;
      exist.active = true;
      return exist;
    }
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texFor(key), transparent: true, depthWrite: false }));
    sprite.material.opacity = 0;
    // 脚下投影
    const shadow = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.MISC.shadow, transparent: true, depthWrite: false, opacity: 0.5 }));
    shadow.scale.set(h * 1.05, h * 0.17, 1);
    shadow.position.set(0, 0.03, 0);
    sprite.add(shadow);
    // 地面聚光光斑(说话时亮起)
    const spotGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.MISC.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.08 }));
    spotGlow.scale.set(h * 1.35, h * 0.28, 1);
    spotGlow.position.set(0, 0.05, 0);
    sprite.add(spotGlow);
    // 说话光晕(柔和)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.MISC.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(h * 1.2, h * 1.2, 1);
    glow.material.color.setHex(opts.color || 0xffe0a0);
    glow.material.opacity = 0;
    sprite.add(glow);
    glow.position.z = 0.04;
    glow.visible = false;
    scene.add(sprite);

    const spot = new THREE.SpotLight(0xfff0d8, 0, 18, 0.55, 0.5, 1.1);
    spot.position.set(x + 0.2, 6.8, z + 2.2);
    scene.add(spot);
    scene.add(spot.target);

    // 光柱: apex 在上(灯位), base 在下罩住角色, 顶部亮底部渐隐
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(1.5, 4.2, 16, 1, true),
      new THREE.MeshBasicMaterial({ map: SPR.MISC.cone, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    cone.position.set(x + 0.2, 3.4, z + 0.9);
    scene.add(cone);

    const c = { sprite, shadow, spotGlow, glow, spot, cone, cur: new V(x, 0, z), home: new V(x, 0, z), h, key, role, active: true, enterT: 0, talk: 0, pose: 0, poseT: 0, dodge: 0 };
    cast.set(role, c);
    setSprite(role, key, h, opts);
    return c;
  }

  function setSprite(role, key, h, opts = {}) {
    const c = cast.get(role);
    if (!c) return;
    c.key = key;
    c.h = h || c.h;
    c.sprite.material.map = texFor(key);
    c.sprite.material.needsUpdate = true;
    const ar = SPR.CHAR[key].width / SPR.CHAR[key].height;
    c.sprite.scale.set(ar * c.h, c.h, 1);
    c.sprite.position.set(c.cur.x, c.h / 2, c.cur.z);
    if (opts.color) c.glow.material.color.setHex(opts.color);
  }

  function exitChar(role, opts = {}) {
    const c = cast.get(role);
    if (!c) return;
    if (opts.instant) { detachChar(role); return; }
    c.enterT = 0; c.active = false; c.moveDur = 0.5;
  }

  function detachChar(role) {
    const c = cast.get(role);
    if (!c) return;
    scene.remove(c.sprite, c.spot, c.spot.target, c.cone);
    c.sprite.material.dispose(); c.glow.material.dispose(); c.spotGlow.material.dispose(); c.cone.material.dispose();
    cast.delete(role);
  }

  // 说话者激活
  function setSpeaker(role) {
    for (const [r, c] of cast) {
      const is = r === role;
      c.talk = is ? 1 : 0;
      c.sprite.material.color.setHex(is ? 0xffffff : 0x9a9aa4);
      c.glow.visible = is;
      c.spot.intensity = is ? 1.9 : 0;
      c.cone.material.opacity = is ? 0.55 : 0;
      if (is) c.dodge = Math.min(c.dodge + 0.001, 0.001);
    }
  }

  function setBackdrop(name) {
    backdrop.material.map = SPR.BG[name] || SPR.BG.dark;
    backdrop.material.needsUpdate = true;
  }

  // 帷幕
  function setCurtain(open, speed) {
    curtain.target = open ? 1 : 0;
    if (speed) curtain.speed = speed;
  }
  function forceCurtain(open) {
    curtain.open = open ? 1 : 0;
    const k = curtain.open;
    const openX = 0.85 + k * 9.6;
    curtain.left.position.x = -openX;
    curtain.right.position.x = openX;
    curtain.valance.position.y = 7.4 - k * 0.6;
    curtain.valance.material.opacity = 0.35 + k * 0.65;
    curtain.valance.material.transparent = true;
  }
  function curtainOpen() { return curtain.target === 1 && Math.abs(curtain.open - 1) < 0.02; }
  function curtainClosed() { return curtain.target === 0 && curtain.open < 0.02; }

  // 动作: 倒下 / 起身 / 鞠躬 / 换装
  function act(role, type) {
    const c = cast.get(role);
    if (!c) return;
    if (type === 'fall') {
      const ar = SPR.CHAR.LYING.width / SPR.CHAR.LYING.height;
      c.posePrev = c.key;
      c.sprite.material.map = texFor('LYING');
      c.sprite.material.needsUpdate = true;
      c.sprite.scale.set(ar * c.h * 0.52, c.h * 0.52, 1);
      c.sprite.position.y = c.h * 0.26;
      c.pose = 1; c.poseT = 0;
    } else if (type === 'rise') {
      const k = c.posePrev || 'HOLMES';
      c.sprite.material.map = texFor(k);
      c.sprite.material.needsUpdate = true;
      const ar = SPR.CHAR[k].width / SPR.CHAR[k].height;
      c.sprite.scale.set(ar * c.h, c.h, 1);
      c.sprite.position.y = c.h / 2;
      c.pose = 0;
    } else if (type === 'bow') {
      c.pose = 2; c.poseT = performance.now() / 1000;
    }
  }

  // 移动角色到某 x(用于青年路人过场)
  function moveTo(role, x, z, dur) {
    const c = cast.get(role);
    if (!c) return;
    c.home = new V(x, 0, z);
    c.moveDur = dur || 3;
  }

  // 烟雾
  function emitSmoke(n, x, y, z) {
    for (let i = 0; i < n; i++) {
      if (smoke.length >= SMOKE_MAX) break;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.MISC.smoke, transparent: true, depthWrite: false, opacity: 0 }));
      const size = 0.5 + Math.random() * 0.7;
      s.scale.set(size, size, 1);
      s.position.set(x + (Math.random() - 0.5) * 0.8, y + Math.random() * 0.5, z);
      scene.add(s);
      smoke.push({ s, vx: (Math.random() - 0.5) * 0.25, vy: 0.35 + Math.random() * 0.4, life: 0, max: 2.6 + Math.random() * 1.6, size });
    }
  }

  function setFire(on) { fireLight.intensity = on ? 3 : 0; }

  // ---------- 每帧更新 ----------
  function update(dt) {
    const t = performance.now() / 1000;
    // 帷幕
    const diff = curtain.target - curtain.open;
    if (Math.abs(diff) > 0.001) {
      curtain.open += Math.sign(diff) * Math.min(Math.abs(diff), curtain.speed * dt);
      const k = curtain.open;
      const openX = 0.85 + k * 9.6;
      curtain.left.position.x = -openX;
      curtain.right.position.x = openX;
      curtain.valance.position.y = 7.4 - k * 0.6;
      curtain.valance.material.opacity = 0.35 + k * 0.65;
      curtain.valance.material.transparent = true;
    }
    // 角色
    for (const [role, c] of cast) {
      c.dodge = Math.max(0, c.dodge - dt * 0.25);
      const speakY = Math.sin(t * 6 + role.length) * 0.028;
      const bobY = c.talk ? speakY : 0;
      const slide = c.moveDur ? Math.min(1, c.enterT / c.moveDur) : Math.min(1, c.enterT / 0.5);
      const ease = slide < 1 ? slide * slide * (3 - 2 * slide) : 1;
      if (!c.active && slide >= 1) { detachChar(role); continue; }
      c.enterT += dt;
      const toX = c.home.x + (c.talk ? 0.28 : 0) + (c.dodge ? Math.sin(t * 9) * 0.03 : 0);
      c.cur.x += (toX - c.cur.x) * Math.min(1, dt * 5.2);
      c.cur.z += (c.home.z - c.cur.z) * Math.min(1, dt * 5.2);
      const y = c.h / 2 + bobY - (c.pose === 2 ? Math.abs(Math.sin((t - c.poseT) * 2.0)) * c.h * 0.3 : 0);
      c.sprite.position.set(c.cur.x, c.pose === 1 ? c.h * 0.26 : y, c.cur.z);
      if (!c.active) c.sprite.material.opacity = Math.max(0, c.sprite.material.opacity - dt * 1.6);
      else if (c.sprite.material.opacity < 1) c.sprite.material.opacity = Math.min(1, c.sprite.material.opacity + dt * 1.6);
      // 光晕与地面光斑脉动(柔和)
      if (c.glow.visible) c.glow.material.opacity = 0.10 + 0.03 * Math.sin(t * 4 + role.length);
      c.spotGlow.material.opacity = c.talk ? 0.34 + 0.08 * Math.sin(t * 4 + role.length) : 0.08;
      // 聚光灯与光柱跟随
      c.spot.position.set(c.cur.x + 0.2, 6.8, c.cur.z + 2.2);
      c.spot.target.position.set(c.cur.x, 0, c.cur.z);
      c.cone.position.set(c.cur.x + 0.2, 3.4, c.cur.z + 0.9);
    }
    // 烟雾
    for (let i = smoke.length - 1; i >= 0; i--) {
      const p = smoke[i];
      p.life += dt;
      p.s.position.x += p.vx * dt;
      p.s.position.y += p.vy * dt;
      const k = p.life / p.max;
      p.s.material.opacity = Math.sin(Math.min(1, k) * Math.PI) * 0.55;
      const s = p.size * (1 + k * 2.4);
      p.s.scale.set(s, s, 1);
      if (k >= 1) { scene.remove(p.s); p.s.material.dispose(); smoke.splice(i, 1); }
    }
    // 火光闪烁
    if (fireLight.intensity > 0) fireLight.intensity = (Math.random() * 0.6 + 0.7) * (fireLight.intensity > 2.5 ? 4 : 3);
  }

  function render() {
    renderer.render(scene, camera);
  }

  function clearAll() {
    for (const role of [...cast.keys()]) detachChar(role);
    for (let i = smoke.length - 1; i >= 0; i--) { scene.remove(smoke[i].s); smoke[i].s.material.dispose(); smoke.splice(i, 1); }
  }

  return { init, resize, update, render, enterChar, exitChar, setSprite, setSpeaker, setBackdrop, setCurtain, forceCurtain, curtainOpen, curtainClosed, act, moveTo, emitSmoke, setFire, clearAll, cast };
})();
