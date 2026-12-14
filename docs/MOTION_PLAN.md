# 🎬 Plan → HTML: animación por plan con Claude y Hermes Agent

Modo de animación que **no usa vectores**: Claude primero **planea** y luego **programa** la animación con
tecnologías web. El resultado es un HTML autocontenido que se reproduce en cualquier navegador.

```
petición ──► 1. GUION (beats: qué se ve, cuándo, cómo se mueve, con qué técnica)
         ──► 2. PLAN DE MOVIMIENTO (JSON ejecutable)
         ──► 3. RUNTIME  js/motion/runtime.js
                 ├─ elementos HTML + CSS (formas, texto cinético, 3D CSS, filtros, blend modes)
                 ├─ Web Animations API (keyframes, stagger, spring/bounce/elastic con linear())
                 ├─ partículas físicas en WebAssembly (wasm/particles.wat)
                 ├─ shaders WebGL estilo Shadertoy
                 └─ scripts JS deterministas sobre canvas
```

Todo va con un **reloj maestro**: se puede pausar y saltar a cualquier segundo; las partículas se
re-simulan en WASM desde 0 de forma determinista (semilla), y los `@keyframes` del CSS también se sincronizan.

## En el editor

Generar IA (`G`) → pestaña **Plan → HTML**. Elige motor (Claude Code, Claude API o **Hermes Agent**), estilo,
duración y variaciones. Cada resultado se ve en un iframe aislado (`sandbox="allow-scripts"`, sin mismo origen y
con CSP sin red). **Abrir** muestra el reproductor con línea de tiempo, el guion, el JSON editable, **Refinar con IA**
(«más lento al final», «partículas doradas»…) y descargas **⤓ HTML** / **⤓ JSON**.

Sin servidor: `motion.html` reproduce cualquier plan `.json` (arrástralo). Ejemplo: `docs/motion/ejemplo-plan.json`.

## Hermes Agent

Hay dos formas de unirlo:

1. **Hermes como motor del editor**: con `hermes` instalado, aparece en el selector de motor. El servidor lo llama
   en modo de consulta única (`hermes chat --query-file … --format stream-json --provider anthropic`).
   Configúralo con `HERMES_BIN`, `HERMES_PROVIDER` y `HERMES_MODEL` en `server/.env`.
2. **Astrix como herramienta de Hermes (MCP)**: Hermes, con Claude como modelo, planea la animación y la guarda con
   el servidor MCP `server/mcp.mjs` (sin dependencias). Instalación:

   ```bash
   ./scripts/install-hermes.sh
   ```

   Copia la skill `astrix-motion` a `~/.hermes/skills` y añade a `~/.hermes/config.yaml`:

   ```yaml
   mcp_servers:
     astrix:
       command: "node"
       args: ["/ruta/a/astrix-studio/server/mcp.mjs"]
       timeout: 60
   ```

   Herramientas: `astrix_motion_guide`, `astrix_validate_plan`, `astrix_save_animation`, `astrix_list_animations`.
   Lo que guarda Hermes queda en `~/.astrix/motion/` (`.json` + `.html`) y aparece en el editor con
   **Plan → HTML → Cargar de Hermes**.

## Formato del plan

El esquema y las reglas viven en `js/motion/plan.js` (`MOTION_SCHEMA`, `MOTION_RULES`) y se comparten entre el
editor, el servidor y el MCP, así que el prompt de Claude y el validador nunca se desincronizan.

## Recompilar el WebAssembly

```bash
npx -y -p wabt@1.0.36 node scripts/build-wasm.mjs
```

Genera `js/motion/particles-wasm.js` (bytes en base64, para que el HTML exportado funcione sin servidor).
