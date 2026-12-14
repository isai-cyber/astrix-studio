// Astrix Motion · runtime de animación por plan (HTML + CSS + Web Animations + Canvas/WebGL + WebAssembly).
// Script clásico y autocontenido (sin imports): se incrusta tal cual en el HTML exportado y en el iframe
// aislado (sandbox="allow-scripts") donde se reproduce lo que genera la IA.
// Uso: AstrixMotion.mount(hostElement, plan, { autoplay, controls, embed }) -> controlador
(function () {
  'use strict';

  // ---------------- Utilidades ----------------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const range = (v, d) => (Array.isArray(v) ? [num(v[0], d[0]), num(v[1] ?? v[0], d[1])] : typeof v === 'number' ? [v, v] : d);
  function rng(seed) { // mulberry32: emisión determinista para poder saltar a cualquier segundo
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------------- Easing ----------------
  // Acepta cualquier easing CSS, más: spring(masa, rigidez, amortiguación), bounce, elastic, back-in/out.
  let linearSupported = null;
  function supportsLinear() {
    if (linearSupported === null) { try { linearSupported = CSS.supports('animation-timing-function', 'linear(0, 1)'); } catch { linearSupported = false; } }
    return linearSupported;
  }
  function sampled(fn, n = 40) {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(+fn(i / n).toFixed(4));
    return `linear(${pts.join(', ')})`;
  }
  function springFn(m = 1, k = 100, c = 10) {
    const w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m));
    // duración "visual" normalizada a 1: se asume asentado a ~6/(z*w0) s
    const T = Math.min(10, 6 / Math.max(0.05, z * w0));
    return (t) => {
      const s = t * T;
      if (t >= 1) return 1;
      if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * s) * (Math.cos(wd * s) + (z * w0 / wd) * Math.sin(wd * s)); }
      return 1 - Math.exp(-w0 * s) * (1 + w0 * s);
    };
  }
  const NAMED = {
    bounce: (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; },
    elastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
  };
  const CUBIC = {
    'back-out': 'cubic-bezier(0.34, 1.56, 0.64, 1)', 'back-in': 'cubic-bezier(0.36, 0, 0.66, -0.56)', 'back-in-out': 'cubic-bezier(0.68, -0.6, 0.32, 1.6)',
    'expo-out': 'cubic-bezier(0.16, 1, 0.3, 1)', 'expo-in': 'cubic-bezier(0.7, 0, 0.84, 0)', 'expo-in-out': 'cubic-bezier(0.87, 0, 0.13, 1)',
    'circ-out': 'cubic-bezier(0, 0.55, 0.45, 1)', 'quart-out': 'cubic-bezier(0.25, 1, 0.5, 1)', 'smooth': 'cubic-bezier(0.45, 0, 0.55, 1)',
  };
  function easing(e) {
    if (!e || typeof e !== 'string') return 'ease';
    const s = e.trim();
    if (CUBIC[s]) return CUBIC[s];
    const m = /^spring\(([^)]*)\)$/.exec(s);
    if (m || s === 'spring' || NAMED[s]) {
      if (!supportsLinear()) return s === 'bounce' ? 'ease-out' : CUBIC['back-out'];
      if (NAMED[s]) return sampled(NAMED[s]);
      const [mm, k, c] = (m ? m[1].split(',').map(Number) : []);
      return sampled(springFn(num(mm, 1), num(k, 100), num(c, 10)), 60);
    }
    return s;
  }

  // ---------------- DOM ----------------
  const TAGS = new Set(['div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'img', 'canvas', 'section', 'ul', 'li', 'strong', 'em', 'small', 'button', 'figure', 'figcaption', 'blockquote', 'video']);
  function buildElement(spec, parent, ids) {
    const tag = TAGS.has(String(spec.tag || 'div').toLowerCase()) ? String(spec.tag || 'div').toLowerCase() : 'div';
    const el = document.createElement(tag);
    if (spec.id) { el.id = String(spec.id); ids.set(el.id, el); }
    if (spec.class) el.className = String(spec.class);
    if (spec.style && typeof spec.style === 'object') {
      for (const [k, v] of Object.entries(spec.style)) {
        if (v == null) continue;
        if (k.startsWith('--')) el.style.setProperty(k, String(v));
        else el.style[k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = typeof v === 'number' && !/opacity|zIndex|z-index|flex|fontWeight|font-weight|lineHeight|line-height|order|scale/.test(k) ? v + 'px' : String(v);
      }
    }
    if (spec.attrs && typeof spec.attrs === 'object') {
      for (const [k, v] of Object.entries(spec.attrs)) if (/^(src|alt|title|width|height|data-[\w-]+|aria-[\w-]+|role|muted|loop|playsinline)$/.test(k) && !/^\s*javascript:/i.test(String(v))) el.setAttribute(k, String(v));
    }
    if (tag === 'video') { el.muted = true; el.playsInline = true; }
    if (spec.text != null) {
      const text = String(spec.text);
      if (spec.split === 'chars' || spec.split === 'words') {
        const parts = spec.split === 'words' ? text.split(/(\s+)/) : Array.from(text);
        let i = 0;
        for (const p of parts) {
          if (/^\s+$/.test(p)) { el.append(document.createTextNode(p)); continue; }
          const s = document.createElement('span');
          s.className = spec.split === 'words' ? 'word' : 'char';
          s.style.display = 'inline-block'; s.style.setProperty('--i', String(i++));
          s.textContent = p === ' ' ? ' ' : p;
          el.append(s);
        }
        el.style.setProperty('--n', String(i));
      } else el.textContent = text;
    }
    for (const c of Array.isArray(spec.children) ? spec.children : []) buildElement(c, el, ids);
    parent.append(el);
    return el;
  }

  // ---------------- Partículas (WebAssembly) ----------------
  let wasmModule = null;
  function particleModule() {
    if (wasmModule) return wasmModule;
    const b64 = globalThis.ASTRIX_PARTICLES_WASM_B64;
    if (!b64) throw new Error('Falta el módulo WASM de partículas');
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    wasmModule = new WebAssembly.Module(bin);
    return wasmModule;
  }
  const spriteCache = new Map();
  function sprite(color, shape) {
    const key = color + shape;
    if (spriteCache.has(key)) return spriteCache.get(key);
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    if (shape === 'glow' || shape === 'spark') {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, '#fff'); gr.addColorStop(shape === 'spark' ? 0.08 : 0.2, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    } else if (shape === 'square') { g.fillStyle = color; g.fillRect(8, 8, 48, 48); }
    else { g.fillStyle = color; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill(); }
    spriteCache.set(key, c);
    return c;
  }

  function ParticleSystem(spec, canvas, W, H) {
    const inst = new WebAssembly.Instance(particleModule(), {});
    const cap = Math.min(inst.exports.capacity(), num(spec.max, 2000));
    const mem = new Float32Array(inst.exports.memory.buffer);
    const em = spec.emitter || {};
    const fo = spec.forces || {};
    const colors = (Array.isArray(spec.colors) && spec.colors.length ? spec.colors : ['#ffffff']).map(String);
    const shape = ['circle', 'square', 'glow', 'spark'].includes(spec.shape) ? spec.shape : 'glow';
    const g = canvas.getContext('2d');
    const DT = 1 / 60;
    const start = num(spec.start, 0), end = num(spec.end, Infinity);
    let simT = 0, next = 0, acc = 0, rand;
    const p = {
      x: num(em.x, W / 2), y: num(em.y, H / 2), rate: num(em.rate, 60), burst: num(em.burst, 0),
      angle: num(em.angle, -90), spread: num(em.spread, 360), speed: range(em.speed, [100, 300]),
      life: range(em.life, [1, 2]), size: range(em.size, [2, 6]), box: Array.isArray(em.box) ? em.box : null,
      gx: num((fo.gravity || [])[0], 0), gy: num((fo.gravity || [])[1], 0), drag: num(fo.drag, 0),
      ax: num((fo.attractor || [])[0], W / 2), ay: num((fo.attractor || [])[1], H / 2), attract: num(fo.attract, 0),
      swirl: num(fo.swirl, 0), floor: num(fo.floor, 0), bounce: num(fo.bounce, 0.4),
    };
    function reset() { inst.exports.reset(cap); simT = 0; next = 0; acc = 0; rand = rng(num(spec.seed, 7)); }
    function spawn() {
      const i = next; next = (next + 1) % cap;
      const o = i * 8;
      const a = (p.angle + (rand() - 0.5) * p.spread) * Math.PI / 180;
      const sp = lerp(p.speed[0], p.speed[1], rand());
      mem[o] = p.x + (p.box ? (rand() - 0.5) * p.box[0] : 0);
      mem[o + 1] = p.y + (p.box ? (rand() - 0.5) * (p.box[1] ?? p.box[0]) : 0);
      mem[o + 2] = Math.cos(a) * sp; mem[o + 3] = Math.sin(a) * sp;
      mem[o + 4] = 0; mem[o + 5] = lerp(p.life[0], p.life[1], rand());
      mem[o + 6] = lerp(p.size[0], p.size[1], rand()); mem[o + 7] = 1;
    }
    function stepOnce() {
      const t = simT;
      if (t >= start && t < end) {
        if (p.burst && t - start < DT) for (let i = 0; i < p.burst; i++) spawn();
        acc += p.rate * DT;
        while (acc >= 1) { spawn(); acc -= 1; }
      }
      inst.exports.step(cap, DT, p.gx, p.gy, p.drag, p.ax, p.ay, p.attract, p.swirl, p.floor, p.bounce);
      simT += DT;
    }
    reset();
    return {
      update(t) {
        if (t < simT - DT * 0.5 || t - simT > 2) { // retroceso o salto largo: re-simula desde 0 (barato en WASM)
          reset();
        }
        while (simT + DT <= t + 1e-6) stepOnce();
      },
      draw() {
        g.clearRect(0, 0, W, H);
        g.globalCompositeOperation = spec.blend === 'normal' ? 'source-over' : (spec.blend || 'lighter');
        const fade = spec.fade !== false, shrink = !!spec.shrink;
        for (let i = 0; i < cap; i++) {
          const o = i * 8;
          if (mem[o + 7] <= 0) continue;
          const k = mem[o + 4] / mem[o + 5];
          const col = colors[Math.min(colors.length - 1, Math.floor(k * colors.length))];
          const s = mem[o + 6] * (shrink ? 1 - k : 1) * (shape === 'glow' || shape === 'spark' ? 3 : 1);
          g.globalAlpha = fade ? clamp(1 - k, 0, 1) : 1;
          g.drawImage(sprite(col, shape), mem[o] - s, mem[o + 1] - s, s * 2, s * 2);
        }
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      },
    };
  }

  // ---------------- Shader (WebGL, estilo Shadertoy) ----------------
  function ShaderSystem(spec, canvas) {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false, alpha: true });
    if (!gl) throw new Error('WebGL no disponible');
    const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const fs = `precision highp float;uniform vec3 iResolution;uniform float iTime;\n${String(spec.glsl || '')}\nvoid main(){vec4 c=vec4(0.);mainImage(c,gl_FragCoord.xy);gl_FragColor=c;}`;
    function sh(type, src) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('GLSL: ' + gl.getShaderInfoLog(s));
      return s;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('GLSL: ' + gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, 'iResolution'), uTime = gl.getUniformLocation(prog, 'iTime');
    let t = 0;
    return {
      update(time) { t = time - num(spec.start, 0); },
      draw() {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform3f(uRes, canvas.width, canvas.height, 1); gl.uniform1f(uTime, Math.max(0, t));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  // ---------------- Script libre ----------------
  // El código es el cuerpo de una función que recibe `api` y devuelve { update(t, dt) }.
  // Debe ser determinista respecto a t (para poder pausar y saltar en la línea de tiempo).
  function ScriptSystem(spec, canvas, stage, ids, W, H) {
    const api = {
      width: W, height: H, stage, canvas, ctx: canvas ? canvas.getContext('2d') : null,
      el: (id) => ids.get(id) || stage.querySelector(id), all: (sel) => Array.from(stage.querySelectorAll(sel)),
      rand: rng, lerp, clamp, ease: { inOut: (t) => t * t * (3 - 2 * t), out: (t) => 1 - (1 - t) ** 3, in: (t) => t * t * t },
    };
    const factory = new Function('api', String(spec.code || ''));
    const obj = factory(api) || {};
    const fn = typeof obj === 'function' ? obj : obj.update;
    let last = 0;
    return {
      update(t) { if (fn) fn(t, t - last, api); last = t; },
      draw() {},
    };
  }

  // ---------------- Montaje ----------------
  function mount(host, plan, opts = {}) {
    const W = num(plan.width, 1920), H = num(plan.height, 1080);
    const D = Math.max(0.1, num(plan.duration, 5));
    const loop = plan.loop !== false;
    const errors = [];
    const report = (msg) => { errors.push(msg); if (opts.onError) opts.onError(msg); else console.warn('[Astrix Motion]', msg); };

    host.innerHTML = '';
    const viewport = document.createElement('div');
    viewport.className = 'astrix-viewport';
    viewport.style.cssText = 'position:absolute;inset:0;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#000';
    const stage = document.createElement('div');
    stage.className = 'astrix-stage';
    stage.style.cssText = `position:relative;width:${W}px;height:${H}px;overflow:hidden;flex:none;transform-origin:center center;`;
    stage.style.background = plan.background || '#0b0b1e';
    viewport.append(stage);
    host.append(viewport);

    if (Array.isArray(plan.fonts) && plan.fonts.length && opts.allowFonts !== false) {
      const l = document.createElement('link'); l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?' + plan.fonts.map((f) => 'family=' + encodeURIComponent(String(f)).replace(/%20/g, '+').replace(/%3A/g, ':').replace(/%40/g, '@').replace(/%3B/g, ';').replace(/%2C/g, ',')).join('&') + '&display=swap';
      document.head.append(l);
    }
    if (plan.css) { const st = document.createElement('style'); st.textContent = String(plan.css); document.head.append(st); }

    const fit = () => { const k = Math.min(viewport.clientWidth / W, viewport.clientHeight / H) || 1; stage.style.transform = `scale(${k})`; };
    new ResizeObserver(fit).observe(viewport); fit();

    // Capas: canvases de fondo, elementos, canvases de frente
    const ids = new Map();
    const back = document.createElement('div'); back.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    const world = document.createElement('div'); world.className = 'astrix-world'; world.style.cssText = 'position:absolute;inset:0;';
    const front = document.createElement('div'); front.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    stage.append(back, world, front);
    for (const e of Array.isArray(plan.elements) ? plan.elements : []) {
      try { buildElement(e, world, ids); } catch (err) { report('Elemento ' + (e && e.id) + ': ' + err.message); }
    }

    // Línea de tiempo → Web Animations API (pausadas; las mueve el reloj maestro)
    // Solo la PRIMERA pista de cada elemento rellena hacia atrás (fill both); las siguientes solo hacia
    // delante. Si no, una pista de salida (p. ej. a los 5 s) impondría su estado inicial desde t=0 y
    // taparía la entrada. Se crean ordenadas por inicio: la más tardía queda encima en la composición.
    const tl = Array.isArray(plan.timeline) ? plan.timeline : [];
    const jobs = [];
    tl.forEach((tr, n) => {
      try {
        const targets = Array.from(stage.querySelectorAll(String(tr.target || '')));
        if (!targets.length) { report(`timeline[${n}]: "${tr.target}" no coincide con ningún elemento`); return; }
        const kfs = Array.isArray(tr.keyframes) ? tr.keyframes : (tr.from || tr.to) ? [tr.from || {}, tr.to || {}] : null;
        if (!kfs) { report(`timeline[${n}]: faltan keyframes`); return; }
        const stagger = num(tr.stagger, 0);
        const iters = tr.iterations === 'infinite' || tr.iterations === Infinity ? Infinity : num(tr.iterations, 1);
        targets.forEach((el, i) => jobs.push({ n, el, kfs, tr, iters, delay: (num(tr.start, 0) + i * stagger) * 1000 }));
      } catch (err) { report(`timeline[${n}]: ${err.message}`); }
    });
    const first = new Map();
    for (const j of jobs) if (!first.has(j.el) || j.delay < first.get(j.el)) first.set(j.el, j.delay);
    jobs.sort((a, b) => a.delay - b.delay || a.n - b.n);
    for (const j of jobs) {
      try {
        const a = j.el.animate(j.kfs, {
          duration: Math.max(1, num(j.tr.duration, 1) * 1000), delay: j.delay,
          easing: easing(j.tr.easing), iterations: j.iters, direction: j.tr.direction || 'normal',
          fill: j.delay === first.get(j.el) ? 'both' : 'forwards', composite: j.tr.composite || 'replace',
        });
        a.pause();
      } catch (err) { report(`timeline[${j.n}]: ${err.message}`); }
    }

    // Sistemas (partículas WASM, shaders, scripts)
    const systems = [];
    for (const s of Array.isArray(plan.systems) ? plan.systems : []) {
      try {
        let canvas = null;
        if (s.type !== 'script' || s.canvas) {
          canvas = document.createElement('canvas');
          const res = s.type === 'shader' ? clamp(num(s.resolution, 0.5), 0.1, 1) : 1;
          canvas.width = Math.round(W * res); canvas.height = Math.round(H * res);
          canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
          if (s.opacity != null) canvas.style.opacity = String(s.opacity);
          if (s.blendMode) canvas.style.mixBlendMode = String(s.blendMode);
          const layer = s.layer || (s.type === 'shader' ? 'back' : 'front');
          const target = layer === 'back' ? back : layer === 'front' ? front : ids.get(layer) || front;
          if (target !== back && target !== front && getComputedStyle(target).position === 'static') target.style.position = 'relative';
          target.append(canvas);
        }
        const sys = s.type === 'particles' ? ParticleSystem(s, canvas, W, H)
          : s.type === 'shader' ? ShaderSystem(s, canvas)
          : s.type === 'script' ? ScriptSystem(s, canvas, stage, ids, W, H) : null;
        if (!sys) { report(`Sistema desconocido: ${s.type}`); continue; }
        systems.push({ spec: s, sys, canvas });
      } catch (err) { report(`Sistema ${s.id || s.type}: ${err.message}`); }
    }

    // Reloj maestro
    let t = 0, playing = false, lastNow = 0, raf = 0;
    const listeners = new Set();
    function render() {
      const ms = t * 1000;
      // Incluye también las animaciones CSS (@keyframes de plan.css): todas siguen al reloj maestro.
      for (const a of document.getAnimations()) { try { if (a.playState !== 'paused') a.pause(); a.currentTime = ms; } catch { /* animación terminada */ } }
      for (const v of stage.querySelectorAll('video')) { if (Math.abs(v.currentTime - t) > 0.15) v.currentTime = t % (v.duration || D); }
      for (const { spec, sys, canvas } of systems) {
        const on = t >= num(spec.start, 0) - 1e-6 && t <= num(spec.end, D) + (spec.type === 'particles' ? 10 : 0);
        if (canvas) canvas.style.visibility = on ? 'visible' : 'hidden';
        try { sys.update(t); if (on) sys.draw(); } catch (err) { report(`Sistema ${spec.id || spec.type}: ${err.message}`); spec.start = Infinity; }
      }
      for (const l of listeners) l({ t, duration: D, playing });
    }
    function frame(now) {
      raf = 0;
      if (!playing) return;
      const dt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
      t += dt;
      if (t >= D) { if (loop) t = t % D; else { t = D; playing = false; } }
      render();
      if (playing) raf = requestAnimationFrame(frame);
    }
    const ctl = {
      duration: D, width: W, height: H, errors,
      play() { if (playing) return; if (!loop && t >= D) t = 0; playing = true; lastNow = performance.now(); raf = requestAnimationFrame(frame); render(); },
      pause() { playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; render(); },
      toggle() { playing ? ctl.pause() : ctl.play(); },
      seek(sec) { t = clamp(num(sec, 0), 0, D); render(); },
      get time() { return t; }, get playing() { return playing; },
      onTick(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      destroy() { ctl.pause(); host.innerHTML = ''; },
    };

    if (opts.controls) addControls(host, ctl);
    render();
    if (opts.autoplay !== false) ctl.play();
    return ctl;
  }

  // Controles mínimos para el HTML exportado (barra inferior, espacio = play/pausa)
  function addControls(host, ctl) {
    const bar = document.createElement('div');
    bar.style.cssText = 'position:absolute;left:0;right:0;bottom:0;display:flex;gap:10px;align-items:center;padding:10px 14px;background:linear-gradient(transparent,rgba(0,0,0,.6));font:12px system-ui;color:#fff;opacity:0;transition:opacity .2s;z-index:10';
    bar.innerHTML = '<button style="all:unset;cursor:pointer;width:22px;text-align:center">⏸</button><input type="range" min="0" max="1000" value="0" style="flex:1"><span>0.0s</span>';
    const [btn, sl, lab] = bar.children;
    btn.onclick = () => ctl.toggle();
    sl.oninput = () => { ctl.pause(); ctl.seek(sl.value / 1000 * ctl.duration); };
    ctl.onTick(({ t, playing }) => { sl.value = String(Math.round(t / ctl.duration * 1000)); lab.textContent = t.toFixed(1) + 's'; btn.textContent = playing ? '⏸' : '▶'; });
    host.addEventListener('mousemove', () => { bar.style.opacity = '1'; clearTimeout(bar._h); bar._h = setTimeout(() => (bar.style.opacity = '0'), 1800); });
    addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); ctl.toggle(); } });
    host.append(bar);
  }

  // Puente con la ventana padre (cuando corre dentro del iframe del editor)
  function bridge(ctl) {
    if (window.parent === window) return;
    let lastSent = 0;
    ctl.onTick(({ t, duration, playing }) => {
      const now = performance.now();
      if (now - lastSent < 60 && playing) return;
      lastSent = now;
      parent.postMessage({ astrix: 'state', t, duration, playing }, '*');
    });
    addEventListener('message', (e) => {
      const m = e.data;
      if (!m || m.astrix !== 'cmd') return;
      if (m.cmd === 'play') ctl.play(); else if (m.cmd === 'pause') ctl.pause();
      else if (m.cmd === 'toggle') ctl.toggle(); else if (m.cmd === 'seek') ctl.seek(m.t);
    });
    parent.postMessage({ astrix: 'ready', duration: ctl.duration, errors: ctl.errors }, '*');
  }

  globalThis.AstrixMotion = { mount, bridge, easing, version: 1 };
})();
