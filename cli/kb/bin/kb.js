#!/usr/bin/env node
import { parseArgs } from '../src/kb/args.js';

const COMMANDS = {
  add: () => import('../src/kb/commands/add.js'),
  capture: () => import('../src/kb/commands/capture.js'),
  new: () => import('../src/kb/commands/new.js'),
  graph: () => import('../src/kb/commands/graph.js'),
  vault: () => import('../src/kb/commands/vault.js'),
  aggregator: () => import('../src/kb/commands/vault.js'), // aggregator vive em vault.js
  project: () => import('../src/kb/commands/project.js'),
  group: () => import('../src/kb/commands/group.js'),
  dev: () => import('../src/kb/commands/dev/index.js'),
  source: () => import('../src/kb/commands/source.js'),
  // harness: bootstrap e guardrails do ambiente (nasceram como scripts soltos do
  // gregio-cc-harness/gregio-cc-rules; o engine é o dono agora).
  scaffold: () => import('../src/kb/commands/scaffold.js'),
  doctor: () => import('../src/kb/commands/doctor.js'),
  status: () => import('../src/kb/commands/status.js'),
  map: () => import('../src/kb/commands/map.js'),
  rules: () => import('../src/kb/commands/rules.js'),
  guard: () => import('../src/kb/commands/guard.js'),
};

const HELP = `kb — engine da base de conhecimento

Uso: kb <comando> [args]

Comandos:
  add <url> --vault <n> [--as <cat>] [--topic t] [--projects a,b] [--tags x,y] [--smart] [--no-update]
                              ingere uma URL roteada para a subpasta certa do vault
  capture "<texto>" --vault <n> [--tags ...]
                              captura rápida em 60-sources/_inbox.md
  new --vault <n> --type <t> --title "..."   cria nota a partir de template
  vault new <n> [--visibility v]             cria e registra um vault novo
  vault list                                 lista vaults/projetos/grupos
  vault register <n> --path <p> [--visibility v]
  vault unregister <n>
  vault sync [--check|--apply]               sincroniza o scaffold 00-meta dos vaults
  vault index [--vault v] [--dry-run]        regenera "## Lista" de 10-projects/_index.md e
                              "## Ativos" de 30-plans/_index.md pelo frontmatter (sem --vault: todos)
  aggregator build|refresh [--mode symlink|submodule]
                              (re)monta o vault agregador (visão única no Obsidian)
  project add <path> [--name n] [--group g] [--vault v] [--no-scan] [--subproject <subpath>...]
                              registra (re-add preserva subprojetos/grupos; --vault fixa o vault da casa)
  project list | remove <n> | scan <n> | link-claude <n>|--all
  project init-hygiene <n>    reescreve .graphifyignore/.gitignore/.gitattributes do grafo e instala os hooks
  project graph-hook <n>      instala só os hooks git do grafo (o pre-commit põe o graph.json no
                              mesmo commit do código), sem tocar nos arquivos de hygiene
  project move <n> --to-vault <v> [--from-vault v] [--dry-run] [--no-link]
                              migra a casa 10-projects/<n>/ entre vaults (id, visibility, config,
                              contratos congelados, CLAUDE.md, índices); planos ficam onde estão
  group new <n> [--title t] | add <g> <membro...> | rm <g> <membro> | list
  graph build [--group g] [--force] | merge | serve
  dev start <slug> --vault <n> --project <repo> [--title t] [--ui] [--no-contract]
                                   cria um plano (draft) com as tasks-gate do devflow
  dev check <slug> [--task Txx]    valida DAG + ready-set + drift de contrato
  dev freeze <slug>                congela os contracts do plano (.feature.md na casa do projeto)
  dev unfreeze <slug> --reason ""  descongela (exige justificativa; registra no plano)
  dev frozen [--slug s]            lista contratos congelados e o que saiu do lugar
  dev done <slug> [--promote ...]  promove durável + arquiva o plano + re-merge central
  dev run <slug> [--max N] [--dry-run]   orquestra as tasks (ver plan-structure)
  source discord|gmail ...    (fase posterior)

Harness (bootstrap e guardrails do ambiente):
  scaffold [--profiles a,b] [--dry-run] [--list]
                              prepara a estação: dirs do workspace + blocos gerenciados
                              do ~/.claude/CLAUDE.md (perfis persistidos na config)
  doctor                      relatório ✓/✗ do conjunto (exit 1 se houver ✗)
  status [dir] [--all]        trabalho não salvo nos repos (exit 1 se houver risco)
  map [dir]                   repos git de ~/code fora do kb + cobertura repo → kb → vault
                              por projeto (só sugere a correção; exit 1 se houver ✗)
  rules <repo> [--stack a,b] [--dry-run] [--prune] [--list]
                              materializa as rules do gregio-cc-rules em <repo>/.claude/rules
  guard                       hook PreToolUse (stdin JSON → stdout JSON): bloqueia
                              contrato congelado, avisa feature na main
`;

async function main() {
  const [, , cmd, ...rest] = process.argv;
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    process.stdout.write(HELP);
    return;
  }
  const loader = COMMANDS[cmd];
  if (!loader) {
    console.error(`comando desconhecido: ${cmd}\n`);
    process.stdout.write(HELP);
    process.exit(1);
  }
  const mod = await loader();
  const args = parseArgs(rest);
  // aggregator é um alias: injeta o subcomando "aggregator" + ação.
  if (cmd === 'aggregator') {
    args.positionals.unshift('aggregator');
  }
  await mod.run(args);
}

main().catch(err => {
  console.error(`erro: ${err.message}`);
  process.exit(1);
});
