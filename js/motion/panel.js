// Astrix Motion en el editor: generación en dos fases (guion → plan), vista previa aislada y reproductor.
import { storyboardSystem, motionSystem, refineSystem, extractJson, validatePlan, storyboardText } from './plan.js';
import { buildStandaloneHtml } from './export.js';

// ---------- HTML del plan (runtime + WASM incrustados) ----------
let sources = null;
async function loadSources() {
  if (!sources) {
    const base = new URL('./', import.meta.url);
    const [runtimeSrc, wasmSrc] = await Promise.all(['runtime.js', 'particles-wasm.js'].map((f) => fetch(new URL(f, base)).then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar ${f}`);
      return r.text();
    })));
    sources = { runtimeSrc, wasmSrc };
  }
  return sources;
}
export async function planHtml(plan, embed) { return buildStandaloneHtml(plan, { ...(await loadSources()), embed }); }

// iframe aislado: sandbox="allow-scripts" SIN allow-same-origin (el código de la IA no ve cookies ni la app)
export async function mountPreview(container, plan, { onState, onError } = {}) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.style.cssText = 'border:0;width:100%;height:100%;display:block;background:#000';
  frame.srcdoc = await planHtml(plan, true);
  const onMsg = (e) => {
    if (e.source !== frame.contentWindow || !e.data?.astrix) return;
    if (e.data.astrix === 'state' || e.data.astrix === 'ready') onState?.(e.data);
    if (e.data.astrix === 'ready') e.data.errors?.forEach((m) => onError?.(m));
    if (e.data.astrix === 'error') onError?.(e.data.message);
  };
  addEventListener('message', onMsg);
  container.innerHTML = '';
  container.append(frame);
  return {
    frame,
    send: (cmd, t) => frame.contentWindow?.postMessage({ astrix: 'cmd', cmd, t }, '*'),
    destroy() { removeEventListener('message', onMsg); frame.remove(); },
  };
}

// ---------- Generación por plan ----------
// claude(system, prompt) -> { text, ... } (lo da ai.js según el motor elegido: Claude Code, Claude API o Hermes)
export async function generateMotion({ claude, prompt, width, height, duration, style, onProgress }) {
  onProgress?.('1/2 · Planeando el guion…');
  const sbOut = await claude(storyboardSystem({ width, height, duration, style }), prompt);
  const storyboard = extractJson(sbOut.text);
  onProgress?.(`2/2 · Construyendo el plan de movimiento (${(storyboard.beats || []).length} beats)…`);
  const dur = +storyboard.duration > 0 ? Math.min(+storyboard.duration, duration * 1.5) : duration;
  const out = await claude(motionSystem({ width, height, duration: dur }),
    `Petición original: ${prompt}\n\nGuion aprobado (JSON):\n${JSON.stringify(storyboard, null, 2)}\n\nEscribe el plan de movimiento completo.`);
  const plan = await repairing(claude, extractJson(out.text), { width, height, duration: dur }, onProgress);
  return { storyboard, plan, metas: [sbOut, out] };
}

export async function refineMotion({ claude, plan, instruction, onProgress }) {
  onProgress?.('Refinando el plan…');
  const out = await claude(refineSystem(plan), `Plan actual:\n${JSON.stringify(plan)}\n\nCambio pedido: ${instruction}`);
  return repairing(claude, extractJson(out.text), plan, onProgress);
}

// Si el plan no valida, se le devuelven los errores a Claude una vez para que lo corrija.
async function repairing(claude, raw, dims, onProgress) {
  let v = validatePlan(raw, dims);
  if (v.plan) return Object.assign(v.plan, { _warnings: v.warnings });
  onProgress?.('Corrigiendo el plan…');
  const out = await claude(refineSystem(dims), `Plan con errores:\n${JSON.stringify(raw)}\n\nErrores del validador:\n- ${v.errors.join('\n- ')}\n\nDevuelve el plan corregido.`);
  v = validatePlan(extractJson(out.text), dims);
  if (!v.plan) throw new Error('Plan no válido: ' + v.errors.join('; '));
  return Object.assign(v.plan, { _warnings: v.warnings });
}

export const cleanPlan = (p) => { const { _warnings, ...rest } = p; return rest; };

// ---------- Descargas ----------
export function download(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export async function downloadHtml(plan, name) { download(`${name}.html`, new Blob([await planHtml(cleanPlan(plan), false)], { type: 'text/html' })); }

// ---------- Reproductor (modal) ----------
export function openMotionPlayer({ plan, storyboard, title, onRefine, onSave }) {
  let current = plan;
  const m = document.createElement('div');
  m.className = 'motionModal';
  m.innerHTML = `
  <div class="mmBox">
    <div class="mmHead"><b></b><span class="muted small mmDims"></span><button class="mmClose" title="Cerrar">✕</button></div>
    <div class="mmMain">
      <div class="mmStage"></div>
      <aside class="mmSide">
        <details open><summary>Guion (plan)</summary><pre class="mmStory"></pre></details>
        <details><summary>Plan de movimiento (JSON editable)</summary><textarea class="mmJson" spellcheck="false"></textarea><button class="mmApply">Aplicar JSON</button></details>
        <div class="mmRefine"><textarea rows="3" placeholder="Pide un cambio: «más lento al final», «partículas doradas», «añade un fondo con shader de olas»…"></textarea><button class="primary mmGo">Refinar con IA</button></div>
        <div class="mmMsgs small"></div>
      </aside>
    </div>
    <div class="mmBar"><button class="mmPlay">⏸</button><input class="mmSeek" type="range" min="0" max="1000" value="0"><span class="mmTime">0.0 s</span>
      <button class="mmHtml">⤓ HTML</button><button class="mmJsonDl">⤓ JSON</button>${onSave ? '<button class="mmSave">Guardar</button>' : ''}</div>
  </div>`;
  document.body.append(m);
  const q = (s) => m.querySelector(s);
  const msgs = q('.mmMsgs');
  const say = (t, cls = '') => { const d = document.createElement('div'); d.className = cls; d.textContent = t; msgs.prepend(d); };
  let pv = null, dur = 1, playing = true;
  async function load(p) {
    current = p;
    q('.mmHead b').textContent = title || p.title || 'Animación';
    q('.mmDims').textContent = `${p.width}×${p.height} · ${p.duration} s · ${p.timeline.length} pistas · ${p.systems.length} sistemas`;
    q('.mmJson').value = JSON.stringify(cleanPlan(p), null, 2);
    pv?.destroy();
    pv = await mountPreview(q('.mmStage'), cleanPlan(p), {
      onState: (s) => { dur = s.duration || dur; if ('t' in s) { q('.mmSeek').value = String(Math.round(s.t / dur * 1000)); q('.mmTime').textContent = `${s.t.toFixed(1)} / ${dur.toFixed(1)} s`; } if ('playing' in s) { playing = s.playing; q('.mmPlay').textContent = playing ? '⏸' : '▶'; } },
      onError: (e) => say('⚠ ' + e, 'err'),
    });
    (p._warnings || []).forEach((w) => say('• ' + w));
  }
  if (!onRefine) q('.mmRefine').style.display = 'none';
  q('.mmStory').textContent = storyboardText(storyboard) || '(sin guion: plan cargado directamente)';
  q('.mmPlay').onclick = () => pv?.send('toggle');
  q('.mmSeek').oninput = (e) => { pv?.send('pause'); pv?.send('seek', e.target.value / 1000 * dur); };
  q('.mmHtml').onclick = () => downloadHtml(current, slugify(current.title));
  q('.mmJsonDl').onclick = () => download(`${slugify(current.title)}.json`, new Blob([JSON.stringify(cleanPlan(current), null, 2)], { type: 'application/json' }));
  q('.mmApply').onclick = () => {
    try {
      const v = validatePlan(JSON.parse(q('.mmJson').value), current);
      if (!v.plan) throw new Error(v.errors.join('; '));
      load(Object.assign(v.plan, { _warnings: v.warnings })); say('JSON aplicado');
    } catch (e) { say('⚠ ' + e.message, 'err'); }
  };
  q('.mmGo').onclick = async () => {
    const ins = q('.mmRefine textarea').value.trim();
    if (!ins || !onRefine) return;
    q('.mmGo').disabled = true;
    try { const p = await onRefine(current, ins, (t) => say(t)); await load(p); say('✓ Refinado'); q('.mmRefine textarea').value = ''; }
    catch (e) { say('⚠ ' + e.message, 'err'); } finally { q('.mmGo').disabled = false; }
  };
  if (onSave) q('.mmSave').onclick = async () => { try { await onSave(current); say('✓ Guardado en la bandeja'); } catch (e) { say('⚠ ' + e.message, 'err'); } };
  const close = () => { pv?.destroy(); m.remove(); removeEventListener('keydown', onKey, true); };
  const onKey = (e) => {
    if (e.target.closest?.('textarea, input[type=text]')) { e.stopPropagation(); return; }
    if (e.key === 'Escape') close();
    else if (e.code === 'Space') { e.preventDefault(); pv?.send('toggle'); }
    e.stopPropagation();
  };
  addEventListener('keydown', onKey, true);
  q('.mmClose').onclick = close;
  m.onclick = (e) => { if (e.target === m) close(); };
  load(current);
  return { close };
}

export const slugify = (s) => (s || 'animacion').toLowerCase().normalize('NFD').replace(/[^\w]+/g, '_').slice(0, 32).replace(/^_|_$/g, '') || 'animacion';
