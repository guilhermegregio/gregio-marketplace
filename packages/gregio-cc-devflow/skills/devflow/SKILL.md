---
name: devflow
description: "Conduz um ciclo de desenvolvimento ponta-a-ponta num repo de código, mantendo o grafo local (graphify-out/) e a base de conhecimento (vault + grafo central) em dia. Use SEMPRE que o usuário disser 'vamos desenvolver/implementar/construir X', 'começa a feature/fix Y', 'planeja e implementa Z neste repo', 'monta o plano disso', 'agora finaliza e promove', 'sincroniza o grafo do projeto', ou descrever uma tarefa de código que precisa de plano + execução + validação. Fluxo v2 com contratos: SPEC → PROTÓTIPO (gate humano) → BEHAVIORS Gherkin (gate humano + freeze) → CÓDIGO → REVIEW → FINISH, via o CLI 'kb dev' (start/check/freeze/run/done). NÃO use para perguntas puras de consulta (use a skill kb) nem para tarefas sem código."
argument-hint: [start <slug> | check <slug> | run <slug> | done <slug>]
---

## O que é

O ciclo de engenharia que **consome** a skill `kb` (conhecimento) nas pontas. Regra de
fronteira: **repo = código + runtime** (`CLAUDE.md`, `references/` de skills,
`graphify-out/` só-código); **vault = conhecimento** (arquitetura, PRD, spec, lições,
ADR, logs) **e contrato**: os behaviors Gherkin moram na casa do projeto no vault,
`<vault>/10-projects/<projeto>/behaviors/<escopo>.feature.md` (um por app em monorepo) —
path único, sem cópia por worktree. Toda escrita de conhecimento passa por comandos
`kb`/`kb dev` — nunca crie `.md` de design nem contrato `.feature.md` solto no repo.

Comandos (binário global `kb`; engine em `~/code/gregio-marketplace/cli/kb`):

```bash
kb dev start <slug> --vault <n> --project <repo> [--ui] [--no-contract]  # plano (draft) + tasks-gate
kb new --vault <n> --type contract --project <repo> --title "..." [--plan <slug>]  # contrato .feature.md na casa
kb dev check <slug> [--task Txx]                               # DAG/ready-set; gates; drift de contrato
kb dev freeze <slug>                                           # 🧊 congela os behaviors aprovados
kb dev unfreeze <slug> --reason "..."                          # descongela (decisão de produto)
kb dev frozen [--slug s]                                       # o que está congelado / fora do lugar
kb dev run <slug> [--max N] [--dry-run]                        # ondas (deps + escopo disjunto)
kb dev done <slug> [--promote learning,adr,c4]                 # promove durável + arquiva + re-merge central
```

## O fluxo (v2) — contratos antes do código

```
spec (vault) → protótipo (ds-agent) → ⛔ GATE layout
  → behaviors .feature.md no vault (Gherkin) → ⛔ GATE contrato → 🧊 kb dev freeze
  → código (wtree) → review (cenários passam?) → kb dev done
```

**Por que nesta ordem.** Layout ruim descoberto no app custa 10x o protótipo. E
comportamento escrito DEPOIS do código descreve o que foi feito, não o que era para ser
feito — deixa de ser contrato.

**O gate de layout abre por `/cenarios`.** A página lista cada tela e cada estado do
protótipo (vazio, erro, sem acesso, por pessoa), e é por ela que o usuário aprova e que a
revisão de UX começa. Estado fora da lista chega ao gate sem ninguém ter visto. O formato
está na rule `astro-ds` (`kb rules <repo>` instala).

**O freeze é o que dá dente ao contrato.** Com os behaviors congelados, um cenário
falhando significa **o código está errado** — a saída fácil (editar o cenário) fica
bloqueada pelo hook `kb guard`. Se o comportamento realmente precisa mudar, isso é
decisão de produto: peça ao usuário e registre com
`kb dev unfreeze <slug> --reason "..."` (o motivo vai para o `_plan.md`), ajuste e
recongele.

`kb dev start --ui` scaffolda a task-gate **TP** (protótipo); **TB** (behaviors) vem
por padrão e o start garante `<vault>/10-projects/<projeto>/behaviors/`. As tasks de
código dependem delas via `depends_on`. No `_plan.md`, `contracts:` lista entradas
relativas a `10-projects/` do vault do plano (`<projeto>/behaviors/<escopo>.feature.md`,
ou sem extensão: o `kb` tenta `.feature.md` e depois o `.feature` puro, que é legado e sai
com aviso); contrato que só existe no repo ainda resolve, mas é legado e o `kb` avisa.

**Formato do contrato.** Crie com `kb new --type contract --project <p> --title <t>
[--plan <slug>]` — nasce em `<vault>/10-projects/<p>/behaviors/<slug-do-título>.feature.md`
com frontmatter (`type: contract`, `plan`, `projects`, `groups`, `visibility`), título
`# Contrato — <título>` e uma seção `## Funcionalidade: X` por funcionalidade, com os
cenários num bloco ` ```gherkin `. Não roda em cucumber: é lido por humano e agente e
indexado pelo grafo como qualquer `.md`.

## Estágios (repo vs vault)

| Estágio | Ação | Repo | Vault |
|---|---|---|---|
| **DRAFT** | `kb capture` / `kb dev start` (semente) | — | `_plan.md` (draft) |
| **PROTÓTIPO** ⛔ | telas navegáveis; iterar por screenshot até o usuário aprovar; **`/cenarios` em dia antes do gate** | protótipo (ds-agent) | — |
| **BEHAVIORS** ⛔🧊 | `kb new --type contract` + cenários Gherkin; usuário aprova; `kb dev freeze` | — | `<vault>/10-projects/<projeto>/behaviors/*.feature.md` + `contracts:` no plano |
| **SINCRONIZAR** | `kb graph build --group <g>` + grafo local do repo | `graphify-out/` (só código) | — |
| **PLANEJAR** | consultar grafo (MCP), escrever `_plan.md` + `tasks/*` com **gates** e `scope` | (lê) | plano + tasks |
| **EXECUTAR** | worktree isolado (`wtree --herdr`); agente implementa; loga | código + runtime | `execution/<data>.md` |
| **VALIDAR** | `kb dev check --task` roda os gates; loop até verde | (roda testes) | checkboxes / status review |
| **PROMOVER** | `kb dev done`: durável → vault, **arquiva** plano, re-merge central | merge + `graphify-out/` | lições/ADR/spec + `_archive/` |

## Gate de handoff (montar ≠ executar)

Quem **monta** o plano (`kb dev start` + edita tasks) **para** e marca o `_plan.md`
`status: ready-for-review`. O humano revisa cortes/escopos/DAG e troca para `approved`.
Só então `kb dev run` (ou execução manual task a task). Detalhe em
`vault-pessoal/10-projects/agentic-os/plan-structure.md`.

## Despacho distribuído (execução das tasks)

O orquestrador NÃO implementa a task no próprio contexto — **despacha** para o agente
claude que o `wtree` abre no worktree já com a tarefa, e recebe só um resumo. A task vai
em sessão **limpa** (o prompt é autocontido); o passo a passo de modo, prompt e saída está
na skill `wtree` deste plugin:

```bash
# prompt autocontido + 'termine com RESULTADO:' em ~/code/.scratchpad/wtree-<branch>.md
out=$(wtree <branch> --prompt-file ~/code/.scratchpad/wtree-<branch>.md --no-focus)
PANE=$(sed -n 's/^pane=//p' <<<"$out")    # erro "tarefa não enviada"? ler o pane e reenviar
"${CLAUDE_PLUGIN_ROOT}/skills/wtree/scripts/registrar-sessao.sh" "$PANE" --plano <vault>/<slug>#<Txx>  # quem abriu quem
herdr agent wait "$PANE" --timeout 900000   # SEM --until: volta em idle | done | BLOCKED
herdr agent get "$PANE"                     # blocked? → ler a pergunta e responder
herdr agent read "$PANE" --source recent-unwrapped --lines 60   # buscar RESULTADO:
```

**`blocked` é evento, não "ainda trabalhando".** O agente pode parar numa pergunta
(escopo, aprovação). `--until idle` não vê isso e o orquestrador fica cego até o
timeout, com o humano tendo de responder no pane. Com várias tasks em paralelo, vigie
todas num laço sobre `herdr agent list` e volte assim que **qualquer** uma sair de
`working`; trate `blocked` primeiro (`agent read --source visible`, decidir ou
perguntar ao usuário se for decisão de produto, responder).

Regras: prompt autocontido (o agente não abre o _plan.md); sentinela `RESULTADO:`
obrigatória; **nunca esperar `--status done`** (vira `idle` quando alguém foca o
pane); o orquestrador reverifica o diff na coleta (o humano pode ter instruído o
agente diretamente) e faz o merge — SEMPRE serial, agente de task nunca mergeia.
**Fechar faz parte da task.** Depois do merge, e antes de dizer que terminou:

```bash
git -C <worktree> status --short; git log --oneline main..<branch>   # os dois vazios
wtree --rm <branch>            # tira worktree, branch e workspace do herdr
herdr agent list               # nenhum agente seu parado
ss -ltnp                       # nenhuma porta sua aberta: dev server, preview, watch
```

Vale também para agente de revisão, pane e servidor que você abriu: acabou o passo, feche.
Não guarde agente parado "para depois"; um novo lê os arquivos do anterior. Feche só o que
você abriu: os outros são do usuário. Branch com trabalho fora da main fica, e você avisa.

Protocolo completo e tabela de falhas: `vault-pessoal/10-projects/agentic-os/dispatch-distribuido.md`.

## Tasks atômicas + paralelismo

Cada task em `tasks/Txx-*.md` é **atômica**: um agente faz execute→validate→iterate→
review→finalize com **só o arquivo da task** (contexto embutido; contratos de interface,
nunca "leia Txx"; estrutura global via grafo/MCP). `scope` (escopo de escrita) é a chave
de exclusão mútua: `kb dev run` despacha em **ondas** tasks com deps satisfeitas e escopo
**disjunto**, cada uma num `wtree --herdr` (worktree + workspace). Processos longos
(dev server, test-watch) em **panes separados**, nunca background. Merge de volta é
**serial e local** (botão de merge do GitHub ignora merge-driver).

## Honestidade

- **Nunca edite um contrato congelado para fazer o código passar.** É a regra que mais
  importa aqui: o hook bloqueia, mas a intenção é sua. Cenário quebrando = investigar o
  código.
- **Feature vai em worktree** (`wtree <branch>`), nunca na main do repo. `kb dev run`
  avisa quando o repo alvo está na main.
- Conhecimento durável só via `kb`/`kb dev` (não escreva doc de design no repo).
- Não confie só no status inferido do agente — use o sentinela explícito de done/blocked.
- Verifique `git diff --name-only ⊆ scope` antes do merge (anti scope-leak).
