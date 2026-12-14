// Utilidades de Astrix Motion para Node (servidor y MCP de Hermes): HTML autocontenido y bandeja de animaciones.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStandaloneHtml } from '../js/motion/export.js';
import { validatePlan } from '../js/motion/plan.js';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Carpeta donde Hermes deja las animaciones para que aparezcan en el editor (pestaña Plan → HTML).
export const MOTION_DIR = path.resolve(process.env.ASTRIX_MOTION_DIR || path.join(os.homedir(), '.astrix', 'motion'));

export function standaloneHtml(plan, { embed = false } = {}) {
  const runtimeSrc = fs.readFileSync(path.join(APP_DIR, 'js/motion/runtime.js'), 'utf8');
  const wasmSrc = fs.readFileSync(path.join(APP_DIR, 'js/motion/particles-wasm.js'), 'utf8');
  return buildStandaloneHtml(plan, { runtimeSrc, wasmSrc, embed });
}

const slug = (s) => (String(s || 'animacion').toLowerCase().normalize('NFD').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'animacion');

// Valida y guarda plan (.json) + HTML exportado (.html). Devuelve rutas.
export async function saveMotion(input, { name, prompt, storyboard, source = 'hermes' } = {}) {
  const { plan, errors, warnings } = validatePlan(input);
  if (!plan) return { ok: false, errors, warnings };
  await fsp.mkdir(MOTION_DIR, { recursive: true });
  const id = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}_${slug(name || plan.title)}`;
  const json = path.join(MOTION_DIR, id + '.json');
  const html = path.join(MOTION_DIR, id + '.html');
  await fsp.writeFile(json, JSON.stringify({ id, source, prompt, storyboard, plan, createdAt: new Date().toISOString() }, null, 2));
  await fsp.writeFile(html, standaloneHtml(plan));
  return { ok: true, id, json, html, warnings };
}

export async function listMotion() {
  let files = [];
  try { files = (await fsp.readdir(MOTION_DIR)).filter((f) => f.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const f of files.sort().reverse().slice(0, 50)) {
    try {
      const j = JSON.parse(await fsp.readFile(path.join(MOTION_DIR, f), 'utf8'));
      out.push({ id: j.id, title: j.plan?.title, prompt: j.prompt, source: j.source, createdAt: j.createdAt, duration: j.plan?.duration });
    } catch { /* archivo corrupto */ }
  }
  return out;
}

export async function readMotion(id) {
  if (!/^[\w-]+$/.test(id || '')) throw Object.assign(new Error('id no válido'), { status: 400 });
  return JSON.parse(await fsp.readFile(path.join(MOTION_DIR, id + '.json'), 'utf8'));
}
