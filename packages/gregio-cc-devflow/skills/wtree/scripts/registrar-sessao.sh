#!/usr/bin/env bash
# Conta ao AgenticOS, se ele existir nesta máquina, qual sessão abriu a sessão de um pane.
# Uso: registrar-sessao.sh <pane> [--plano vault/plano#T01] [--card <id>] [--projeto vault/projeto]
# Nunca falha: sem o app, sem o herdr ou sem o id, avisa e sai com 0.
pane="${1:-}"; shift || true
app="${AGENTIC_OS_DIR:-$HOME/code/agentic-os-v2}"
[[ -n "$pane" && -f "$app/server/opened-cli.ts" ]] || exit 0
id=""
for _ in 1 2 3 4 5; do # o herdr leva um instante para saber o id da sessão nova
  id=$(herdr agent get "$pane" 2>/dev/null | jq -r '.result.agent.agent_session.value // empty' 2>/dev/null)
  [[ -n "$id" ]] && break; sleep 1
done
[[ -n "$id" ]] || { echo "Sessão do pane $pane não registrada: o herdr não informou o id." >&2; exit 0; }
node "$app/server/opened-cli.ts" abriu --sessao "$id" --ferramenta wtree "$@" || true
exit 0
