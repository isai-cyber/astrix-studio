---
name: astrix-motion
description: Crea animaciones y motion graphics por plan con Astrix Studio — HTML, CSS, Web Animations, partículas en WebAssembly, shaders WebGL y scripts JS, sin vectores. Úsala cuando el usuario pida una animación, intro, logo animado, texto cinético, fondo animado o motion graphics para web o video.
version: 1.0.0
author: Astrix Studio
license: MIT
tags: [animacion, motion-graphics, html, css, webgl, webassembly, astrix]
platforms: [linux, macos, windows]
requires: Servidor MCP "astrix" configurado en ~/.hermes/config.yaml (scripts/install-hermes.sh)
metadata:
  hermes:
    tags: [animacion, motion-graphics, html, css, webgl, webassembly, astrix]
    related_skills: []
---

# Astrix Motion

Animación **por plan**, no por vectores. Tú (con Claude como modelo) diriges y programas; el runtime de
Astrix monta el resultado con HTML + CSS + Web Animations + Canvas/WebGL + WebAssembly.

## Flujo

1. Llama a `mcp_astrix_astrix_motion_guide` (esquema y reglas actualizadas). No improvises el formato.
2. **Guion**: escribe un plan por beats en JSON
   `{"title","duration","loop","mood","palette","concept","beats":[{"start","end","what","motion","technique","elements"}],"notes"}`.
   Elige técnica por beat: `css`/`waapi` para formas y texto, `particles` (física WASM) para chispas, polvo, confeti, lluvia,
   `shader` para fondos de luz, nebulosas, olas o distorsiones, `script` para sistemas generativos deterministas en canvas.
   Si la petición es ambigua (formato, duración, texto exacto, marca), pregunta antes de seguir.
3. **Plan de movimiento**: convierte el guion en el JSON del esquema. Escenario por defecto 1920×1080
   (1080×1920 para reels/shorts, 1080×1080 cuadrado).
4. Valida con `mcp_astrix_astrix_validate_plan`; corrige errores y avisos hasta que salga limpio.
5. Guarda con `mcp_astrix_astrix_save_animation` pasando `plan`, `storyboard`, `prompt` y `name`.
6. Responde con la ruta del `.html` y un resumen del guion. El usuario también lo ve en Astrix Studio:
   Generar IA → **Plan → HTML** → **Cargar de Hermes**, donde puede refinarlo y exportarlo.

## Criterios de calidad

- Jerarquía clara: un foco por momento; entradas escalonadas (`stagger`), salidas más rápidas que las entradas.
- Easing con intención: `spring(1,120,10)` para elementos que llegan, `expo-out` para revelados, `back-in` para salidas.
- Combina capas: fondo (shader o gradiente animado) · medio (formas y texto) · frente (partículas, destellos).
- Scripts deterministas en función de `t` (usa `api.rand(semilla)`, nunca `Math.random`), para poder saltar en la línea de tiempo.
- Nada de SVG, logotipos ni marcas de terceros.
