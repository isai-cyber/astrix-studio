#!/usr/bin/env node
// Servidor MCP (stdio) de Astrix Motion para Hermes Agent u otro cliente MCP.
// Hermes, usando Claude como modelo, PLANEA la animación (guion → plan de movimiento) y la guarda aquí:
// queda como HTML autocontenido y aparece en el editor (Generar IA → Plan → HTML → Cargar de Hermes).
// Sin dependencias: JSON-RPC 2.0 por líneas en stdin/stdout. Los logs van a stderr.
import readline from 'node:readline';
import { MOTION_SCHEMA, MOTION_RULES, validatePlan, storyboardText } from '../js/motion/plan.js';
import { saveMotion, listMotion, MOTION_DIR } from './motion.mjs';

const GUIDE = `# Astrix Motion · animación por plan (HTML/CSS/JS/WebGL/WebAssembly, sin vectores)

Flujo obligatorio:
1. GUION: antes de escribir el plan, escribe un guion por beats (start/end en segundos, qué se ve, cómo se mueve,
   técnica: css | waapi | particles | shader | script). Enséñalo al usuario si la petición es ambigua.
2. PLAN DE MOVIMIENTO: conviértelo en el JSON descrito abajo.
3. Llama a astrix_validate_plan y corrige hasta que no haya errores (los avisos conviene resolverlos).
4. Llama a astrix_save_animation con el plan, el guion y la petición original. Devuelve al usuario la ruta del HTML.

${MOTION_SCHEMA}

${MOTION_RULES}`;

const parsePlan = (p) => (typeof p === 'string' ? JSON.parse(p) : p);

const TOOLS = [
  { name: 'astrix_motion_guide', description: 'Devuelve el flujo de trabajo, el esquema JSON y las reglas del plan de movimiento de Astrix Studio. Llámala antes de crear una animación.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => GUIDE },
  { name: 'astrix_validate_plan', description: 'Valida un plan de movimiento de Astrix (objeto JSON o texto JSON). Devuelve errores y avisos.',
    inputSchema: { type: 'object', properties: { plan: { description: 'Plan de movimiento (objeto o texto JSON)' } }, required: ['plan'] },
    run: async ({ plan }) => {
      const v = validatePlan(parsePlan(plan));
      return JSON.stringify({ valid: !!v.plan, errors: v.errors, warnings: v.warnings }, null, 2);
    } },
  { name: 'astrix_save_animation', description: 'Guarda un plan válido: crea un HTML autocontenido (runtime + WebAssembly) y lo deja en la bandeja del editor de Astrix Studio.',
    inputSchema: { type: 'object', properties: {
      plan: { description: 'Plan de movimiento (objeto o texto JSON)' },
      name: { type: 'string', description: 'Nombre corto del archivo' },
      prompt: { type: 'string', description: 'Petición original del usuario' },
      storyboard: { description: 'Guion por beats (objeto JSON) usado para planear' },
    }, required: ['plan'] },
    run: async ({ plan, name, prompt, storyboard }) => {
      const sb = storyboard ? parsePlan(storyboard) : undefined;
      const r = await saveMotion(parsePlan(plan), { name, prompt, storyboard: sb, source: 'hermes' });
      if (!r.ok) throw new Error('Plan no válido:\n- ' + r.errors.join('\n- '));
      return [`Guardado: ${r.html}`, `Plan: ${r.json}`, r.warnings.length ? `Avisos:\n- ${r.warnings.join('\n- ')}` : '',
        sb ? `Guion:\n${storyboardText(sb)}` : '', 'Ábrelo en el navegador o en Astrix Studio → Generar IA → Plan → HTML → Cargar de Hermes.'].filter(Boolean).join('\n');
    } },
  { name: 'astrix_list_animations', description: 'Lista las animaciones guardadas en la bandeja de Astrix.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => JSON.stringify({ dir: MOTION_DIR, items: await listMotion() }, null, 2) },
];

const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');

async function handle(req) {
  const { id, method, params } = req;
  if (method === 'initialize') {
    return send({ id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} },
      serverInfo: { name: 'astrix-motion', version: '1.0.0' },
      instructions: 'Astrix Motion: crea animaciones por plan (HTML/CSS/JS/WebGL/WASM). Empieza con astrix_motion_guide.' } });
  }
  if (method === 'ping') return send({ id, result: {} });
  if (method === 'tools/list') return send({ id, result: { tools: TOOLS.map(({ run, ...t }) => t) } });
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params?.name);
    if (!tool) return send({ id, error: { code: -32602, message: `Herramienta desconocida: ${params?.name}` } });
    try { return send({ id, result: { content: [{ type: 'text', text: await tool.run(params.arguments || {}) }] } }); }
    catch (e) { return send({ id, result: { content: [{ type: 'text', text: e.message }], isError: true } }); }
  }
  if (id !== undefined) send({ id, error: { code: -32601, message: `Método no soportado: ${method}` } });
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let req; try { req = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: 'JSON no válido' } }); }
  handle(req).catch((e) => console.error('[astrix-mcp]', e));
});
console.error(`[astrix-mcp] listo · bandeja: ${MOTION_DIR}`);
