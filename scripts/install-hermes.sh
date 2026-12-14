#!/usr/bin/env bash
# Conecta Astrix Studio con Hermes Agent:
#  1) copia la skill astrix-motion a ~/.hermes/skills
#  2) registra el servidor MCP "astrix" en ~/.hermes/config.yaml (si no existe ya)
# Hermes debe estar instalado (https://github.com/NousResearch/hermes-agent) y usar Claude:  hermes model  → anthropic
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HERMES_HOME="${HERMES_HOME:-$HOME/.hermes}"
NODE_BIN="$(command -v node)"
mkdir -p "$HERMES_HOME/skills"
rm -rf "$HERMES_HOME/skills/astrix-motion"
cp -R "$ROOT/integrations/hermes/skills/astrix-motion" "$HERMES_HOME/skills/astrix-motion"
echo "✓ Skill instalada en $HERMES_HOME/skills/astrix-motion"

CFG="$HERMES_HOME/config.yaml"
touch "$CFG"
if grep -qE '^\s+astrix:\s*$' "$CFG"; then
  echo "• El servidor MCP 'astrix' ya está en $CFG (no se modifica)"
else
  cp "$CFG" "$CFG.bak.$(date +%s)"
  if grep -qE '^mcp_servers:' "$CFG"; then
    # inserta justo debajo de la clave existente
    awk -v node="$NODE_BIN" -v mcp="$ROOT/server/mcp.mjs" '{print} /^mcp_servers:/ && !done {print "  astrix:\n    command: \"" node "\"\n    args: [\"" mcp "\"]\n    timeout: 60"; done=1}' "$CFG" > "$CFG.tmp"
    mv "$CFG.tmp" "$CFG"
  else
    printf '\nmcp_servers:\n  astrix:\n    command: "%s"\n    args: ["%s"]\n    timeout: 60\n' "$NODE_BIN" "$ROOT/server/mcp.mjs" >> "$CFG"
  fi
  echo "✓ MCP 'astrix' añadido a $CFG (copia de seguridad junto al archivo)"
fi
echo
echo "Listo. En Hermes: /reload mcp  (o reinicia) y pide: «crea una intro animada para mi canal con partículas doradas»."
echo "Las animaciones quedan en ${ASTRIX_MOTION_DIR:-$HOME/.astrix/motion} y en el editor: Generar IA → Plan → HTML → Cargar de Hermes."
