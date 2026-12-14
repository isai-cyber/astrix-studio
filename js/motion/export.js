// Construye el HTML autocontenido de una animación por plan (runtime + WASM + plan en un solo archivo).
// Módulo puro: lo usan el navegador (vista previa en iframe aislado y descarga) y el servidor MCP de Hermes.

// CSP del documento generado: sin red salvo Google Fonts e imágenes/medios https.
// El código que escribe la IA corre aquí dentro (y en el editor además va en un iframe sandbox sin mismo origen).
const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com data:',
  'img-src data: blob: https:',
  'media-src data: blob: https:',
  "connect-src 'none'",
].join('; ');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Evita que "</script>" dentro del JSON o del código cierre la etiqueta.
const safeScript = (s) => String(s).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

export function buildStandaloneHtml(plan, { runtimeSrc, wasmSrc, embed = false } = {}) {
  if (!runtimeSrc || !wasmSrc) throw new Error('buildStandaloneHtml: falta el runtime o el WASM');
  const boot = embed
    ? `const ctl = AstrixMotion.mount(document.getElementById('host'), plan, { autoplay: true, onError: (m) => parent.postMessage({ astrix: 'error', message: m }, '*') });
AstrixMotion.bridge(ctl);`
    : `AstrixMotion.mount(document.getElementById('host'), plan, { autoplay: true, controls: true });`;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="generator" content="Astrix Studio · Motion">
<title>${esc(plan.title || 'Animación Astrix')}</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#host{position:fixed;inset:0}</style>
</head>
<body>
<div id="host"></div>
<script type="application/json" id="astrix-plan">${safeScript(JSON.stringify(plan))}</script>
<script>${safeScript(wasmSrc)}</script>
<script>${safeScript(runtimeSrc)}</script>
<script>
const plan = JSON.parse(document.getElementById('astrix-plan').textContent);
try { ${boot} } catch (e) { ${embed ? "parent.postMessage({ astrix: 'error', message: e.message }, '*');" : ''} document.body.insertAdjacentHTML('beforeend', '<pre style="color:#f88;padding:20px">' + String(e.message).replace(/</g, '&lt;') + '</pre>'); }
</script>
</body>
</html>`;
}
