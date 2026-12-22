---
block: git-worktree
profiles: [all]
order: 40
version: 4
---

# EXECUÇÃO COM GIT

**Feature em repo registrado no kb vai em worktree — nunca na main.** Regra dura, não
preferência: antes de começar a implementar, `wtree <branch-da-task>`. O comando cria a
worktree e abre no herdr um workspace com um único pane rodando um Claude Code nela;
`--prompt-file <arquivo>` (ou `--prompt`) já entrega a tarefa a esse Claude e `--no-focus`
mantém você onde está — veja `wtree --help`. Para despachar de dentro da conversa, use a
skill `wtree`: modo **limpa** (sessão sem histórico, prompt autocontido — o padrão para
task do devflow) ou **fork** (`--fork`, leva o histórico quando a tarefa depende dele). Trabalhar
direto na main é aceitável só para hotfix, doc e ajuste pontual — e nesses casos, diga
que está na main.

Um hook (o subcomando `kb guard`) avisa quando você escreve na main de um repo com plano
ativo, e **bloqueia** edição de contrato congelado (`.feature.md` na casa do projeto no vault, sob
`kb dev freeze`) — nesse caso o certo é corrigir o código, ou pedir autorização e rodar
`kb dev unfreeze <plano> --reason "..."`.

Só crie branches se for solicitado.
