// Compila wasm/particles.wat -> js/motion/particles-wasm.js (bytes en base64, para que el
// HTML exportado funcione sin servidor). Uso: npx -y -p wabt@1.0.36 node scripts/build-wasm.mjs
// o con wabt instalado: node scripts/build-wasm.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(process.env.WABT_FROM || import.meta.url);
const wabt = await require('wabt')();
const src = fs.readFileSync(path.join(root, 'wasm/particles.wat'), 'utf8');
const mod = wabt.parseWat('particles.wat', src);
mod.validate();
const { buffer } = mod.toBinary({});
const b64 = Buffer.from(buffer).toString('base64');
fs.writeFileSync(path.join(root, 'js/motion/particles-wasm.js'),
  `// Generado por scripts/build-wasm.mjs desde wasm/particles.wat. No editar a mano.\nglobalThis.ASTRIX_PARTICLES_WASM_B64 = '${b64}';\n`);
console.log(`particles.wasm: ${buffer.length} bytes`);
