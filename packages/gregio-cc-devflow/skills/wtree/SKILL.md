---
name: wtree
description: "Abre uma frente nova numa git worktree com um Claude próprio no herdr, sem tirar a pessoa da conversa atual: em modo fork (leva o histórico desta conversa) ou limpa (sessão sem histórico com um prompt autocontido), já com a tarefa enviada; depois acompanha o pane e remove a worktree após o merge. Use SEMPRE que a pessoa pedir 'abre uma worktree pra X', 'faz isso numa worktree', 'manda outro Claude fazer Y em paralelo', 'forka essa conversa pra branch Z', 'abre uma frente nova', 'despacha essa task', 'continua isso numa branch separada', 'spin up a worktree', 'fork this conversation into a branch', 'run this in parallel in another session', ou quando você mesmo for despachar uma task do devflow para um agente. NÃO use para só criar branch sem agente, nem para trabalho que cabe na sessão atual."
argument-hint: <branch> [fork|limpa] [tarefa]
---

## O que faz

Chama o CLI `wtree` (worktree em `~/code/worktrees/<repo>-<branch>` + workspace no herdr
com um Claude rodando nela) e entrega a tarefa a esse Claude. A pessoa continua aqui; você
acompanha o pane e fecha tudo no fim.

```bash
wtree <branch> [--base b] [--existing] [--fork | --fork-from <id>] \
      [--prompt <texto> | --prompt-file <arquivo>] [--no-focus]
# saída: linhas pane=…, workspace=…, dir=…
wtree --rm <branch>     # remove worktree, branch e workspace
```

## Argumentos

`$ARGUMENTS` = `<branch> [fork|limpa] [tarefa]`. A segunda palavra só é modo se for
exatamente `fork` ou `limpa`; senão ela já faz parte da tarefa. Sem branch, proponha um
nome curto em kebab-case a partir da tarefa. Sem tarefa, o Claude novo abre esperando
instruções (no fork o próprio `wtree` avisa isso a ele).

## Escolher o modo

- **Modo informado** — siga: `fork` → `--fork`; `limpa` → sem flag de fork.
- **Modo não informado** — decida pela pergunta: *a tarefa depende do que foi dito nesta
  conversa* (decisões, código discutido, um "faz aquilo") ? **fork**. Se cabe num prompt
  autocontido — como uma task do devflow, que já traz o próprio contexto — **limpa**: sai
  mais barato e o agente não herda ruído nem suposições desta conversa.
- **Diga sempre qual usou e por quê**, numa linha, antes de rodar. A pessoa pode discordar
  e é melhor saber antes de a sessão nascer.

`--fork` só funciona de dentro do Claude (é esta conversa que vai junto); se o `wtree`
reclamar de falta de sessão, ele sugere `--fork-from <id ou nome>`. Mudanças sem commit e
branch diferente da base **não** vão para o fork — o `wtree` avisa; repasse o aviso.

## Montar a tarefa

**Sessão limpa: o prompt é tudo o que o agente sabe.** Escreva como se fosse para alguém
que nunca viu esta conversa: objetivo, repo e branch, arquivos ou `scope` que pode tocar,
contrato/behaviors a ler (com path; congelado = não editar), o que não fazer (commit,
merge, sair do escopo), como validar e o critério de pronto. Termine pedindo um resumo
curto que comece com `RESULTADO:` — é por essa sentinela que você sabe que acabou.

**Fork:** o agente já tem o contexto; o prompt pode ser curto ("implemente a opção B que
discutimos"), mas inclua o critério de pronto e o `RESULTADO:`.

**Tarefa de mais de uma linha vai em arquivo**: escreva-a em
`~/code/.scratchpad/wtree-<branch>.md` (com a tool Write) e passe `--prompt-file`. Evita
quoting de shell e deixa o texto à vista da pessoa. `--prompt` fica para frases curtas.

## Abrir

Sempre `--no-focus`: a pessoa pediu a frente nova sem sair de onde está.

```bash
out=$(wtree feat-x --fork --prompt-file ~/code/.scratchpad/wtree-feat-x.md --no-focus)
PANE=$(sed -n 's/^pane=//p' <<<"$out"); WS=$(sed -n 's/^workspace=//p' <<<"$out")
DIR=$(sed -n 's/^dir=//p' <<<"$out")
```

Em seguida, registre quem abriu, para o AgenticOS mostrar a sessão nova abaixo desta. Não
falha nem atrapalha quando o app não existe:

```bash
"${CLAUDE_PLUGIN_ROOT}/skills/wtree/scripts/registrar-sessao.sh" "$PANE" \
  --plano <vault>/<slug>#<Txx>      # ou --card <id>, --projeto <vault>/<projeto>; sem trabalho, só o pane
```

Responda à pessoa com modo, branch, pasta e pane. Se o `wtree` sair com erro dizendo que
a tarefa **não foi enviada** (o Claude parou numa pergunta ou não abriu), a worktree
continua lá: leia o pane (`herdr pane read "$PANE" --source recent --lines 40`), resolva e
envie a tarefa à mão, ou conte à pessoa o que travou. Erro de entrada (arquivo inexistente,
tarefa vazia, `--prompt` com `--prompt-file`) não cria nada: corrija e rode de novo.

## Acompanhar

```bash
herdr agent wait "$PANE" --timeout 900000   # volta em idle | done | blocked
herdr agent get "$PANE"                      # status atual
herdr agent read "$PANE" --source recent-unwrapped --lines 60
```

- **`blocked` é uma pergunta esperando resposta**, não trabalho em andamento: leia
  (`--source visible`), responda se for decisão técnica que você pode tomar, e leve à
  pessoa se for decisão de produto ou de escopo.
- **Pronto = `RESULTADO:` na saída + agente parado + diff conferido** (`git -C "$DIR"
  status`, `git diff --name-only` dentro do escopo). O status `idle` aparece entre turnos,
  e o próprio prompt colado contém `RESULTADO:` — nenhum dos dois sozinho é prova.
- O id do pane pode mudar durante a sessão: antes de enviar texto, confirme com
  `herdr agent list`.

## Fechar

O merge é seu, serial, depois de conferir o diff — o agente da worktree não mergeia. Logo
após o merge verificado:

```bash
git -C "$DIR" status --short; git log --oneline main..<branch>   # ambos vazios
wtree --rm <branch>
rm -f ~/code/.scratchpad/wtree-<branch>.md
```

Worktree que fica aberta de propósito (trabalho fora da main, pessoa vai continuar lá):
diga o pane, o workspace e o motivo. Feche só o que você abriu.
