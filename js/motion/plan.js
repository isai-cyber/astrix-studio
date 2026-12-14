// Astrix Motion · prompts y validación del "plan de movimiento".
// Módulo puro (sin DOM): lo usan el panel del editor, el servidor y el servidor MCP para Hermes Agent.
//
// Flujo por plan (no por vectores):
//   1) GUION  — Claude escribe un plan por escenas/beats (qué pasa, cuándo y con qué técnica).
//   2) PLAN DE MOVIMIENTO — Claude convierte el guion en JSON ejecutable: elementos HTML, CSS,
//      línea de tiempo (Web Animations), y sistemas (partículas WASM, shaders WebGL, scripts JS).
//   3) RUNTIME — js/motion/runtime.js lo monta y lo reproduce (con scrubbing determinista).

export const MOTION_SCHEMA = `Plan de movimiento (JSON, versión 1):
{
  "version": 1,
  "title": "texto corto",
  "width": <px>, "height": <px>, "duration": <segundos>, "loop": true|false,
  "background": "<cualquier background CSS: color, gradiente…>",
  "fonts": ["Inter:wght@400;800"],            // opcional, familias de Google Fonts
  "css": "<CSS global: clases, variables, @keyframes, filtros, blend modes, 3D…>",
  "elements": [                                // árbol DOM; se posiciona con CSS
    {"id": "titulo", "tag": "h1", "class": "…", "text": "Hola", "split": "chars"|"words",
     "style": {"position": "absolute", "left": "50%", "top": "40%", "transform": "translate(-50%,-50%)", …},
     "attrs": {"src": "https://… (solo en img/video)"},
     "children": [ …mismo formato… ]}
  ],
  "timeline": [                                // cada pista = Element.animate() controlado por el reloj maestro
    {"target": "<selector CSS, ej. #titulo .char>", "start": <s>, "duration": <s>,
     "keyframes": [{"opacity": 0, "transform": "translateY(60px) rotate(-8deg)"}, {"offset": 0.7, …}, {"opacity": 1, "transform": "none"}],
     "easing": "<easing CSS | spring(masa,rigidez,amortiguación) | bounce | elastic | back-out | expo-out | smooth>",
     "stagger": <s entre elementos que coinciden>, "iterations": 1|"infinite", "direction": "normal"|"alternate"}
  ],
  "systems": [
    {"type": "particles", "id": "chispas", "start": 0, "end": 4, "layer": "front"|"back"|"<id de elemento>",
     "emitter": {"x": 960, "y": 540, "rate": 120, "burst": 0, "angle": -90, "spread": 60, "speed": [200, 500],
                 "life": [0.6, 1.4], "size": [2, 6], "box": [ancho, alto]},
     "forces": {"gravity": [0, 600], "drag": 0.5, "attractor": [x, y], "attract": 0, "swirl": 0, "floor": 0, "bounce": 0.4},
     "colors": ["#fff", "#ffd166", "#ef476f"], "shape": "glow"|"spark"|"circle"|"square",
     "blend": "lighter"|"normal", "fade": true, "shrink": false, "seed": 1, "max": 2000},
    {"type": "shader", "id": "fondo", "layer": "back", "start": 0, "end": <s>, "resolution": 0.5, "opacity": 1,
     "glsl": "void mainImage(out vec4 fragColor, in vec2 fragCoord){ vec2 uv = fragCoord/iResolution.xy; … iTime … }"},
    {"type": "script", "id": "orbitas", "canvas": true, "layer": "front",
     "code": "<cuerpo de función JS que recibe api y devuelve {update(t, dt)}>"}
  ]
}`;

export const MOTION_RULES = `Reglas del plan de movimiento:
- Es animación HTML/CSS/JS, NO vectorial: nada de <svg>, <path> ni dibujos vectoriales. Construye las formas con elementos HTML + CSS
  (border-radius, gradientes, box-shadow, clip-path, filtros, mix-blend-mode, transform 3D, backdrop-filter, texto con background-clip),
  partículas (WebAssembly), shaders WebGL o canvas desde un script.
- Coordenadas en píxeles del escenario (width × height); (0,0) arriba a la izquierda. Usa position:absolute para colocar.
- Todo el tiempo en SEGUNDOS. Ninguna pista debe pasarse de "duration" salvo las de iterations "infinite".
- Las pistas de "timeline" usan propiedades animables por Web Animations: transform, opacity, filter, clip-path, background-position,
  color, letter-spacing, width/height, border-radius, box-shadow, variables CSS registradas, etc.
- Varias pistas sobre el mismo elemento y la misma propiedad se pisan: combina las transformaciones en una sola pista con offsets,
  o anima un elemento contenedor y otro interior.
- "split": "chars" divide el texto en <span class="char" style="--i:n">; luego anima "#id .char" con "stagger".
- Los @keyframes del "css" también siguen al reloj maestro (se pausan y se posicionan solos), úsalos para ciclos (parpadeo, flotar).
- Shaders: GLSL ES 1.0 estilo Shadertoy, uniforms iTime (s desde "start") e iResolution; define solo mainImage.
- Scripts: deben ser DETERMINISTAS respecto a t (no uses Math.random ni Date; usa api.rand(semilla) que devuelve un generador).
  api = {width, height, stage, canvas, ctx (2D si "canvas": true), el(id), all(selector), rand(seed), lerp, clamp, ease:{in,out,inOut}}.
  Sin red, sin fetch, sin acceso a la página padre.
- Partículas: máximo 6000 entre todos los sistemas. "burst" emite de golpe al empezar; "rate" es por segundo.
- Aplica los principios de animación: anticipación, arcos, acción superpuesta, squash & stretch, entradas y salidas escalonadas,
  timing con ritmo (contraste de rápido/lento) y una jerarquía clara (qué mira el espectador en cada momento).
- Si "loop" es true, el último estado debe enlazar con el primero.
- No uses logotipos ni marcas registradas; imágenes externas solo si el usuario dio la URL.`;

export function storyboardSystem({ width, height, duration, style }) {
  return `Eres director de motion graphics. Antes de animar, PLANEAS.
Escenario: ${width}×${height} px · duración objetivo: ${duration} s · estilo: ${style || 'libre, moderno y con buen gusto'}.
Técnicas disponibles: elementos HTML + CSS (formas, texto cinético, 3D CSS, filtros), Web Animations (keyframes con easing y stagger),
partículas físicas en WebAssembly, shaders WebGL (fondos, distorsiones, luz) y scripts JS deterministas sobre canvas.
No se usan vectores SVG.
Responde ÚNICAMENTE con JSON válido (sin markdown):
{"title": "…", "duration": <s>, "loop": true|false, "mood": "…", "palette": ["#hex", …], "fonts": ["Familia:wght@…"],
 "concept": "una o dos frases con la idea",
 "beats": [{"start": <s>, "end": <s>, "what": "qué ve el espectador", "motion": "cómo se mueve (easing, ritmo, dirección)",
            "technique": "css|waapi|particles|shader|script", "elements": ["ids previstos"]}],
 "notes": "transiciones, jerarquía visual y cómo enlaza el loop"}`;
}

export function motionSystem({ width, height, duration }) {
  return `Eres un desarrollador creativo senior (motion design en la web). Conviertes un guion en un plan de movimiento ejecutable.
Escenario fijo: ${width}×${height} px. Duración: ${duration} s.
Responde ÚNICAMENTE con el JSON del plan (sin markdown ni comentarios).
${MOTION_SCHEMA}
${MOTION_RULES}`;
}

export function refineSystem({ width, height }) {
  return `Eres un desarrollador creativo senior. Recibes un plan de movimiento de Astrix Studio y una instrucción de cambio.
Devuelve el plan COMPLETO modificado (mismo formato, ${width}×${height} px), ÚNICAMENTE el JSON.
Cambia solo lo necesario y conserva ids y estructura cuando puedas.
${MOTION_SCHEMA}
${MOTION_RULES}`;
}

// Saca el primer objeto JSON de una respuesta (tolera ```json y texto alrededor).
export function extractJson(text) {
  const t = String(text || '').replace(/```(?:json)?/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('La respuesta no contiene JSON');
  return JSON.parse(t.slice(a, b + 1));
}

// Valida y normaliza. Devuelve { plan, errors, warnings }; errors vacíos = se puede reproducir.
export function validatePlan(input, defaults = {}) {
  const errors = [], warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { plan: null, errors: ['El plan debe ser un objeto JSON'], warnings };
  const plan = { version: 1, ...input };
  const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  plan.width = pos(plan.width) ? Math.round(plan.width) : defaults.width || 1920;
  plan.height = pos(plan.height) ? Math.round(plan.height) : defaults.height || 1080;
  if (!pos(plan.duration)) { warnings.push('duration ausente: se usa ' + (defaults.duration || 5) + ' s'); plan.duration = defaults.duration || 5; }
  if (plan.duration > 120) { warnings.push('duration recortada a 120 s'); plan.duration = 120; }
  for (const k of ['elements', 'timeline', 'systems']) {
    if (plan[k] == null) plan[k] = [];
    else if (!Array.isArray(plan[k])) errors.push(`"${k}" debe ser una lista`);
  }
  if (plan.css != null && typeof plan.css !== 'string') errors.push('"css" debe ser texto');
  const ids = new Set();
  const walk = (list, path) => (Array.isArray(list) ? list : []).forEach((e, i) => {
    if (!e || typeof e !== 'object') { errors.push(`${path}[${i}] no es un objeto`); return; }
    if (String(e.tag || '').toLowerCase() === 'svg') errors.push(`${path}[${i}]: no se permiten SVG (animación por plan, no vectores)`);
    if (e.id) { if (ids.has(e.id)) warnings.push(`id repetido: ${e.id}`); ids.add(e.id); }
    walk(e.children, `${path}[${i}].children`);
  });
  walk(plan.elements, 'elements');
  if (/<svg|<path\b/i.test(plan.css || '')) warnings.push('El CSS menciona SVG; el runtime solo construye HTML');
  (Array.isArray(plan.timeline) ? plan.timeline : []).forEach((t, i) => {
    if (!t || !t.target) errors.push(`timeline[${i}]: falta "target"`);
    else if (!Array.isArray(t.keyframes) && !(t.from || t.to)) errors.push(`timeline[${i}]: falta "keyframes"`);
    else if (t.iterations !== 'infinite' && (Number(t.start) || 0) + (Number(t.duration) || 1) * (Number(t.iterations) || 1) > plan.duration + 0.05)
      warnings.push(`timeline[${i}] (${t.target}) termina después de "duration"`);
  });
  let particles = 0;
  (Array.isArray(plan.systems) ? plan.systems : []).forEach((s, i) => {
    if (!s || !['particles', 'shader', 'script'].includes(s.type)) { errors.push(`systems[${i}]: type debe ser particles, shader o script`); return; }
    if (s.type === 'particles') particles += Math.min(8192, Number(s.max) || 2000);
    if (s.type === 'shader' && !/mainImage/.test(s.glsl || '')) errors.push(`systems[${i}]: el shader debe definir mainImage`);
    if (s.type === 'script') {
      if (typeof s.code !== 'string' || !s.code.trim()) errors.push(`systems[${i}]: falta "code"`);
      else if (/Math\.random|Date\.now|new Date|fetch\(|XMLHttpRequest|parent\.|top\./.test(s.code)) warnings.push(`systems[${i}]: el script usa algo no determinista o de red; puede fallar al saltar en la línea de tiempo`);
    }
  });
  if (particles > 6000) warnings.push(`Demasiadas partículas (${particles}); puede ir lento`);
  if (!plan.elements.length && !plan.systems.length) errors.push('El plan no tiene elementos ni sistemas');
  return { plan: errors.length ? null : plan, errors, warnings };
}

// Resumen legible del guion (para la tarjeta del editor y para Hermes).
export function storyboardText(sb) {
  if (!sb) return '';
  const beats = (sb.beats || []).map((b) => `${(+b.start || 0).toFixed(1)}–${(+b.end || 0).toFixed(1)} s · [${b.technique || '?'}] ${b.what}${b.motion ? ` — ${b.motion}` : ''}`);
  return [sb.title && `«${sb.title}»`, sb.concept, ...beats, sb.notes && `Notas: ${sb.notes}`].filter(Boolean).join('\n');
}
