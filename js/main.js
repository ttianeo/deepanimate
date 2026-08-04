// ============================================================
// main.js — 引擎：状态机 / 台词推进 / 双语切换 / 舞台动作 / 音效
// ============================================================
(() => {

  const $ = id => document.getElementById(id);
  const el = {
    canvas: $('stage-canvas'), dialogue: $('dialogue'), speaker: $('dial-speaker'), text: $('dial-text'),
    letterOv: $('letter-overlay'), letterT: $('letter-title'), letterB: $('letter-body'),
    title: $('title-screen'), act: $('act-card'), actT: $('act-title'), actS: $('act-sub'),
    end: $('end-card'), endT: $('end-title'), endS: $('end-sub'),
    hint: $('hint'), fade: $('fade'), loading: $('loading'),
    btnLang: $('btn-lang'), btnAuto: $('btn-auto'), btnSound: $('btn-sound'), btnRestart: $('btn-restart'),
  };

  let lang = 'zh';
  let auto = false;
  let soundOn = true;
  let sceneIdx = 0, lineIdx = 0;
  let state = 'loading';
  let inLines = false;
  let advanceLocked = false;
  let autoTimer = null;
  let nextAction = null;      // 当前行待执行的动作
  let fadeResolve = null;
  let titlePromise = null;    // 点击标题/幕间卡后 resolve

  const HEIGHTS = { KING: 2.7, KING_CROWN: 2.7, HOLMES: 2.35, GROOM: 2.3, CLERGY: 2.35, IRENE: 2.25, WATSON: 2.25, MAID: 2.1, NORTON: 2.3, YOUTH: 2.1, CROWD: 2.1, LYING: 1.08 };

  // ---------------- 音效(WebAudio 程序合成) ----------------
  const Sfx = (() => {
    let ctx = null, master = null, noiseBuf = null;
    function ensure() {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
    }
    function ok() { return soundOn && ctx; }
    function noise(sec, freq, q, vol, sweepTo) {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      if (sweepTo) f.frequency.linearRampToValueAtTime(sweepTo, ctx.currentTime + sec);
      const g = ctx.createGain(); g.gain.setValueAtTime(vol, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + sec);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(); src.stop(ctx.currentTime + sec);
    }
    function tone(freq, sec, vol, type = 'triangle', freq2) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
      if (freq2) o.frequency.exponentialRampToValueAtTime(freq2, ctx.currentTime + sec);
      const g = ctx.createGain(); g.gain.setValueAtTime(vol, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + sec);
      o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + sec);
    }
    // 重复脉冲(马蹄/脚步)
    function thump(freq, sec, vol, n, gap, type = 'sine') {
      for (let i = 0; i < n; i++) {
        setTimeout(() => { if (ok()) { tone(freq, sec, vol, type, freq * 0.9); } }, i * gap);
      }
    }
    return {
      init() { ensure(); },
      click() { if (ok()) { ensure(); tone(700, 0.06, 0.12, 'square'); } },
      curtain() { if (ok()) { ensure(); noise(1.3, 420, 0.8, 0.30, 180); } },
      bell() { if (ok()) { ensure(); tone(880, 0.9, 0.16, 'triangle', 660); tone(1320, 0.7, 0.08, 'sine'); } },
      alarm() { if (ok()) { ensure(); for (let i = 0; i < 4; i++) setTimeout(() => { if (ok()) { tone(940, 0.35, 0.2, 'square', 620); } }, i * 320); noise(1.6, 900, 1, 0.25, 2000); } },
      applause() { if (ok()) { ensure(); for (let i = 0; i < 8; i++) setTimeout(() => { if (ok()) noise(0.4, 1400 + Math.random() * 800, 1.5, 0.14, 2500); }, i * 300); } },
      swish() { if (ok()) { ensure(); noise(0.3, 1200, 0.9, 0.12, 300); } },
      // 马蹄声(近/远)
      hooves(far = false) { if (ok()) { ensure(); thump(far ? 70 : 95, 0.12, far ? 0.10 : 0.22, 6, 150); noise(0.9, 500, 1.2, far ? 0.05 : 0.10); } },
      // 马车轮声
      carriage() { if (ok()) { ensure(); noise(2.2, 300, 1.0, 0.14, 150); setTimeout(() => { if (ok()) thump(80, 0.1, 0.10, 8, 260); }, 200); } },
      // 人群嘈杂
      crowd() { if (ok()) { ensure(); noise(2.0, 900, 0.6, 0.10); setTimeout(() => { if (ok()) noise(1.6, 1300, 0.5, 0.06); }, 400); setTimeout(() => { if (ok()) noise(1.2, 700, 0.6, 0.08); }, 800); } },
      // 倒地闷响
      thud() { if (ok()) { ensure(); tone(120, 0.25, 0.3, 'sine', 50); noise(0.2, 300, 0.8, 0.15); } },
      // 脚步声(路过)
      steps() { if (ok()) { ensure(); thump(90, 0.1, 0.16, 5, 260); } },
      // 教堂钟声
      churchBell() { if (ok()) { ensure(); tone(392, 2.2, 0.18, 'sine'); setTimeout(() => { if (ok()) tone(262, 2.6, 0.15, 'sine'); }, 400); setTimeout(() => { if (ok()) tone(196, 3.0, 0.14, 'sine'); }, 900); } },
      // 纸张声
      paper() { if (ok()) { ensure(); noise(0.5, 4000, 2.5, 0.10, 900); setTimeout(() => { if (ok()) noise(0.4, 3500, 2.0, 0.08, 800); }, 300); } },
    };
  })();

  // ---------------- 文本 ----------------
  function T(obj) { return obj ? (obj[lang] ?? obj.zh ?? obj.en) : ''; }

  function renderLangUI() {
    document.body.classList.toggle('lang-en', lang === 'en');
    el.btnLang.textContent = lang === 'zh' ? 'EN' : '中文';
    el.btnAuto.textContent = (auto ? '⏸ 自动' : '自动 ▶');
    el.btnAuto.classList.toggle('off', !auto);
    el.btnSound.textContent = soundOn ? '音效 ▶' : '音效 ×';
    el.btnSound.classList.toggle('off', !soundOn);
    const cc = document.getElementById('curtain-call');
    if (cc) cc.textContent = T({ en: 'CURTAIN CALL', zh: '谢 幕' });
    renderCurrentLine();
  }

  function renderCurrentLine() {
    const sc = PLAY.scenes[sceneIdx];
    if (!sc || !inLines) return;
    const ln = sc.lines[lineIdx];
    if (!ln) return;
    const sp = PLAY.speakers[ln.s];
    if (ln.s === 'LETTER') {
      el.speaker.textContent = T({ en: sp.en || 'THE LETTER', zh: sp.zh || '信' });
      el.text.textContent = T(ln.t);
    } else if (ln.s === 'DIR') {
      el.speaker.textContent = '';
      el.text.textContent = T(ln.t);
      el.text.classList.add('dir');
    } else {
      el.text.classList.remove('dir');
      el.speaker.textContent = T({ en: sp.en, zh: sp.zh });
      el.speaker.style.color = sp.color;
      el.text.textContent = T(ln.t);
    }
  }

  // ---------------- 舞台动作 ----------------
  function runAction(a) {
    const sc = PLAY.scenes[sceneIdx];
    const roles = PLAY.roles;
    switch (a) {
      case 'kingin':
        if (Stage.cast.has('KING')) { Stage.setSprite('KING', 'KING_CROWN', 2.7); Sfx.bell(); Sfx.hooves(); }
        else {
          Stage.enterChar('KING', 'KING', roles.KING.x, roles.KING.z, { h: 2.7, color: 0xffb0a0 });
          Sfx.bell(); Sfx.hooves();
        }
        break;
      case 'mask':
        Stage.setSprite('KING', 'KING_CROWN', 2.7);
        Sfx.swish();
        break;
      case 'depart':
        Sfx.hooves(true);
        break;
      case 'church':
        Sfx.churchBell();
        break;
      case 'groom':
        Stage.enterChar('HOLMES', 'GROOM', roles.HOLMES.x, roles.HOLMES.z, { h: 2.3 });
        break;
      case 'undress':
        Stage.setSprite('HOLMES', 'HOLMES', 2.35); Sfx.swish();
        break;
      case 'costume':
        Stage.setSprite('HOLMES', 'CLERGY', 2.35); Sfx.swish();
        break;
      case 'crowd':
        Stage.enterChar('CROWD1', 'CROWD', 3.7, -1.7, { h: 2.1 });
        Stage.enterChar('CROWD2', 'CROWD', 4.5, -1.9, { h: 2.1 });
        Stage.setSpeaker(null);
        Sfx.crowd();
        break;
      case 'fall':
        Stage.act('HOLMES', 'fall');
        Stage.emitSmoke(3, 0.6, 1.4, -0.8);
        Sfx.swish();
        Sfx.thud();
        break;
      case 'carry':
        Stage.exitChar('IRENE');
        Stage.moveTo('HOLMES', 0.4, -0.5, 1.6);
        break;
      case 'fire':
        Stage.emitSmoke(12, 1.6, 1.8, -1.2);
        Stage.emitSmoke(10, 2.2, 1.6, -1.2);
        Stage.emitSmoke(8, 1.0, 1.5, -1.2);
        Stage.setFire(true);
        Sfx.alarm();
        break;
      case 'falsed':
        Stage.setFire(false);
        Stage.act('HOLMES', 'rise');
        Stage.emitSmoke(6, 1.6, 1.8, -1.2);
        break;
      case 'youth':
        Stage.enterChar('YOUTH', 'YOUTH', 6.6, -0.3, { h: 2.1 });
        Stage.moveTo('YOUTH', -6.6, -0.3, 3.4);
        Sfx.steps();
        break;
      case 'brougham':
        Sfx.bell();
        Sfx.carriage();
        break;
      case 'villa':
        Stage.setBackdrop('villa');
        Stage.enterChar('MAID', 'MAID', roles.MAID.x, roles.MAID.z, { h: 2.1 });
        break;
      case 'find':
        Sfx.paper();
        break;
      case 'bow':
        for (const role of Stage.cast.keys()) Stage.act(role, 'bow');
        Sfx.applause();
        break;
    }
  }

  // ---------------- 台词推进 ----------------
  function setSpeakerFor(ln) {
    if (ln.s === 'DIR') { Stage.setSpeaker(null); return; }
    if (ln.s === 'LETTER') { Stage.setSpeaker(null); return; }
    if (ln.s === 'YOUTH') Stage.setSpeaker('YOUTH');
    else Stage.setSpeaker(Stage.cast.has(ln.s) ? ln.s : null);
  }

  function showLetter(ln) {
    const isIrene = (ln.t.en || '').startsWith('MY DEAR');
    Sfx.paper();
    el.letterT.textContent = isIrene
      ? T({ en: 'IRENE NORTON to SHERLOCK HOLMES', zh: '艾琳·诺顿 致 歇洛克·福尔摩斯' })
      : T({ en: 'THE MYSTERIOUS NOTE', zh: '神秘来函' });
    el.letterB.textContent = T(ln.t);
    el.letterOv.classList.remove('hidden');
    el.dialogue.classList.add('hidden');
    el.hint.classList.remove('hidden');
  }

  function hideLetter() { el.letterOv.classList.add('hidden'); }

  function startLine() {
    const sc = PLAY.scenes[sceneIdx];
    const ln = sc.lines[lineIdx];
    inLines = true;
    nextAction = ln.a || null;
    if (ln.a) runAction(ln.a);
    setSpeakerFor(ln);
    if (ln.s === 'LETTER') { showLetter(ln); }
    else {
      hideLetter();
      el.dialogue.classList.remove('hidden');
      el.hint.classList.remove('hidden');
      renderCurrentLine();
    }
    // 自动播放
    scheduleAuto(ln);
  }

  function scheduleAuto(ln) {
    clearTimeout(autoTimer);
    if (!auto || !ln) return;
    let dur;
    if (ln.s === 'LETTER') dur = Math.min(16000, 7000 + T(ln.t).length * 60);
    else if (ln.s === 'DIR') dur = Math.min(12000, 5000 + T(ln.t).length * 45);
    else dur = Math.min(12000, 3400 + T(ln.t).length * 40);
    autoTimer = setTimeout(advance, dur);
  }

  function advance() {
    if (advanceLocked) return;
    Sfx.click();
    const sc = PLAY.scenes[sceneIdx];
    if (!sc) return;
    if (nextAction === 'youth') Stage.exitChar('YOUTH');
    lineIdx++;
    if (lineIdx >= sc.lines.length) { endScene(); return; }
    startLine();
  }

  // ---------------- 场景与幕 ----------
  const waitFrames = ms => new Promise(r => setTimeout(r, ms));

  async function fadeToBlack() {
    el.fade.classList.add('on');
    await waitFrames(580);
  }
  async function fadeFromBlack() {
    el.fade.classList.remove('on');
    await waitFrames(580);
  }
  function waitCurtain(target) {
    return new Promise(res => {
      const deadline = performance.now() + 4000;
      const poll = () => {
        const done = target ? Stage.curtainOpen() : Stage.curtainClosed();
        if (done) { res(); return; }
        if (performance.now() > deadline) { Stage.forceCurtain(target); res(); return; }
        setTimeout(poll, 16);
      };
      poll();
    });
  }
  function waitTap() {
    return new Promise(res => { titlePromise = res; });
  }

  async function loadScene(idx) {
    const sc = PLAY.scenes[idx];
    sceneIdx = idx; lineIdx = 0;
    advanceLocked = true;
    // 闭幕 → 换景
    Stage.setCurtain(false); Sfx.curtain();
    await waitCurtain(false);
    await fadeToBlack();
    Stage.clearAll();
    Stage.setBackdrop(sc.bg);
    const sprites = sc.sprites || {};
    for (const role of sc.cast) {
      const key = sprites[role] || role;
      const r = PLAY.roles[role];
      Stage.enterChar(role, key, r.x, r.z, { h: HEIGHTS[key] || 3.2 });
    }
    await fadeFromBlack();
    Stage.setCurtain(true); Sfx.curtain();
    await waitCurtain(true);
    // 幕间卡
    el.actT.textContent = T(sc.card);
    el.actS.textContent = T(sc.sub);
    el.act.classList.remove('hidden');
    // 场景背景音乐(交叉淡入)
    BGM.play('act' + (idx + 1));
    await waitTap();
    el.act.classList.add('hidden');
    advanceLocked = false;
    startLine();
  }

  // 谢幕阵容: [角色, 精灵, x, z]
  const BOW_CAST = [
    ['HOLMES', 'HOLMES', -3.4, -1.0],
    ['WATSON', 'WATSON', -2.2, -1.0],
    ['IRENE', 'IRENE', -1.0, -1.0],
    ['NORTON', 'NORTON', 0.2, -1.0],
    ['KING', 'KING_CROWN', 1.4, -1.0],
    ['MAID', 'MAID', 2.6, -1.0],
  ];

  async function endPlay() {
    advanceLocked = true;
    inLines = false;
    hideLetter();
    el.dialogue.classList.add('hidden');
    el.hint.classList.add('hidden');
    await waitFrames(1400);           // 最后一句停留
    // ---- 谢幕: 演员重新登台 ----
    Stage.setCurtain(false); Sfx.curtain();
    await waitCurtain(false);
    await fadeToBlack();
    Stage.clearAll();
    Stage.setBackdrop('dark');
    for (const [role, key, x, z] of BOW_CAST) {
      Stage.enterChar(role, key, x, z, { h: HEIGHTS[key] || 2.5 });
      Stage.cast.get(role).sprite.material.color.setHex(0xffffff);
    }
    await fadeFromBlack();
    Stage.setCurtain(true); Sfx.curtain();
    await waitCurtain(true);
    // 谢幕背景音乐
    BGM.play('finale');
    // 谢幕字幕
    const cc = document.createElement('div');
    cc.id = 'curtain-call';
    cc.textContent = T({ en: 'CURTAIN CALL', zh: '谢 幕' });
    document.body.appendChild(cc);
    // 两次鞠躬 + 掌声
    for (let round = 0; round < 2; round++) {
      for (const [role] of BOW_CAST) Stage.act(role, 'bow');
      if (round === 0) Sfx.applause();
      await waitFrames(2400);
    }
    cc.remove();
    // ---- 落幕 ----
    BGM.stop();
    Stage.setCurtain(false); Sfx.curtain();
    await waitCurtain(false);
    await fadeToBlack();
    Stage.clearAll();
    await fadeFromBlack();
    el.endT.textContent = T(PLAY.end);
    el.endS.textContent = T(PLAY.subtitle);
    el.end.classList.remove('hidden');
    advanceLocked = false;
    state = 'end';
  }

  async function endScene() {
    inLines = false;
    hideLetter();
    el.dialogue.classList.add('hidden');
    el.hint.classList.add('hidden');
    if (sceneIdx + 1 < PLAY.scenes.length) {
      await loadScene(sceneIdx + 1);
    } else {
      await endPlay();
    }
  }

  // ---------------- 输入 ----------------
  function onAdvanceInput() {
    if (titlePromise) { const r = titlePromise; titlePromise = null; r(); return; }
    if (advanceLocked) return;
    if (state === 'title') { begin(); return; }
    if (inLines) advance();
  }

  let started = false;
  function begin() {
    if (started) return;
    started = true;
    state = 'playing';
    Sfx.init();
    BGM.init();
    BGM.play('intro');
    el.title.classList.add('hidden');
    loadScene(0);
  }

  el.canvas.addEventListener('click', onAdvanceInput);
  el.title.addEventListener('click', onAdvanceInput);
  el.act.addEventListener('click', onAdvanceInput);
  el.end.addEventListener('click', () => location.reload());
  el.letterOv.addEventListener('click', e => { if (e.target === el.letterOv) onAdvanceInput(); });
  el.dialogue.addEventListener('click', onAdvanceInput);

  window.addEventListener('keydown', e => {
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); onAdvanceInput(); }
    if (e.key === 'r' || e.key === 'R') location.reload();
  });

  el.btnLang.addEventListener('click', () => { lang = lang === 'zh' ? 'en' : 'zh'; renderLangUI(); Sfx.click(); });
  el.btnAuto.addEventListener('click', () => {
    auto = !auto;
    if (auto) scheduleAuto(PLAY.scenes[sceneIdx] ? PLAY.scenes[sceneIdx].lines[lineIdx] : null);
    else clearTimeout(autoTimer);
    renderLangUI(); Sfx.click();
  });
  el.btnSound.addEventListener('click', () => {
    soundOn = !soundOn;
    renderLangUI();
    if (soundOn) { Sfx.init(); BGM.resume(); }
    else BGM.suspend();
  });
  el.btnRestart.addEventListener('click', () => location.reload());

  // ---------------- 主循环 ----------------
  let last = performance.now();
  function loop() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    Stage.update(dt);
    Stage.render();
    requestAnimationFrame(loop);
  }

  // ---------------- 启动 ----------------
  Stage.init(el.canvas);
  Stage.setCurtain(false, 4);
  loop();

  setTimeout(() => {
    el.loading.classList.add('hidden');
    el.title.classList.remove('hidden');
    state = 'title';
    renderLangUI();
  }, 350);
})();
