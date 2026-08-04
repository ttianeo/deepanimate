// ============================================================
// audio.js — 背景音乐管理器
// 音乐: Kevin MacLeod (incompetech.com), CC-BY 3.0
// 随场景交叉淡入淡出切换, 懒加载
// ============================================================
const BGM = (() => {

  const FILES = {
    intro:   'audio/intro.mp3',   // 神秘舒缓 — 标题
    act1:    'audio/act1.mp3',    // 悬疑 — 贝克街之夜
    act2:    'audio/act2.mp3',    // 古典优雅 — 教堂婚礼
    act3:    'audio/act3.mp3',    // 紧张 — 街头火警
    act4:    'audio/act4.mp3',    // 抒情 — 那个女人
    finale:  'audio/finale.mp3',  // 欢快 — 谢幕
  };

  let ctx = null;
  let master = null;
  const buffers = {};
  let current = null;
  let suspended = false;

  function ensureCtx() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function fade(gain, to, dur) {
    const t = ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, to), t + dur);
  }

  async function getBuffer(name) {
    if (buffers[name]) return buffers[name];
    const res = await fetch(FILES[name]);
    if (!res.ok) throw new Error('BGM fetch failed: ' + FILES[name]);
    const data = await res.arrayBuffer();
    const buf = await ctx.decodeAudioData(data);
    buffers[name] = buf;
    return buf;
  }

  async function play(name) {
    ensureCtx();
    try {
      const buf = await getBuffer(name);
      // 同曲目且正在播放 → 忽略
      if (current && current.name === name && current.gain.gain.value > 0.1) return;
      // 淡出旧曲
      if (current) {
        fade(current.gain, 0.0001, 1.1);
        const old = current.src;
        setTimeout(() => { try { old.stop(); } catch (e) {} }, 1300);
      }
      // 淡入新曲
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      src.connect(gain);
      gain.connect(master);
      src.start();
      fade(gain, 0.30, 1.8);
      current = { name, src, gain };
      if (suspended) suspend();
    } catch (e) {
      console.warn('BGM play failed:', e.message);
    }
  }

  function stop() {
    if (!current) return;
    fade(current.gain, 0.0001, 1.0);
    const old = current.src;
    setTimeout(() => { try { old.stop(); } catch (e) {} }, 1200);
    current = null;
  }

  function suspend() {
    suspended = true;
    if (ctx && master) master.gain.value = 0;
  }

  function resume() {
    suspended = false;
    if (ctx && master) master.gain.value = 0.85;
  }

  function status() {
    return { name: current ? current.name : null, buffers: Object.keys(buffers), ctxState: ctx ? ctx.state : 'none' };
  }

  return { init: ensureCtx, play, stop, suspend, resume, status };
})();
