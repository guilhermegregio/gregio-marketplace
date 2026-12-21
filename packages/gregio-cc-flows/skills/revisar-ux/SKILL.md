---
name: revisar-ux
description: "Revisa a experiência de uso (UX) de um app, site, tela ou protótipo que roda no navegador: quatro revisores independentes usam o app ao mesmo tempo (tarefas sem ajuda, navegação, design e texto, celular e acessibilidade), os achados com print viram uma lista por gravidade, um editor corrige no código e os revisores conferem. Use SEMPRE que a pessoa quiser saber se as telas estão boas de usar, mesmo sem dizer UX: 'revisa a UX disso', 'vê se está confuso antes de eu olhar', 'alguém vai se perder aqui?', 'testa como se fosse um usuário', 'está bom no celular?', 'só revisa, não mexe em nada', 'usability review', 'UX review', 'is this confusing?', 'review the prototype before I look'. NÃO use para revisar código, diff ou PR (code-review), para auditar um app de design system gerado pelo ds-build (ds-review), para achar a causa de um erro já conhecido, nem para criar ou redesenhar telas."
argument-hint: "[endereço] [só revisar] [o que olhar]"
---

# Revisar UX

Pedido:

<pedido>
$ARGUMENTS
</pedido>

Pacote: `${CLAUDE_PLUGIN_ROOT}`

Você organiza. Quem olha as telas são os revisores do fluxo. Não revise por conta própria nem adiante suspeitas a eles: o valor está em quatro olhares que não combinaram.

## 1. Preencher as entradas

As entradas e o que cada uma quer dizer estão no cabeçalho de `${CLAUDE_PLUGIN_ROOT}/flows/revisar-ux.md`. Tire tudo o que der do pedido, da conversa e do projeto:

- **endereco:** do pedido, da conversa ou do que já está no ar. Se o app está parado, ache no projeto o comando que o sobe. O executor diz como abrir.
- **pessoas**, **tarefas**, **contrato** e **referencia:** do pedido e do que foi combinado (contrato, spec, protótipo aprovado). O que não achar fica vazio. Não invente: o fluxo tira do que o app mostra e avisa.
- **so_revisar:** `true` quando a pessoa pede só para olhar: "só revisa", "não mexe", "me diz o que achou", "just review". Também quando o app não é dela, ou o código não está nesta máquina. Nos outros casos, `false`: o fluxo corrige.
- **projeto:** a pasta do código do app, onde o editor do fluxo corrige. Ache pelo comando que sobe o app no ar, ou pelo projeto da conversa. Com `so_revisar`, fica vazio. Decida onde ele trabalha:
  - **numa worktree** (`git rev-parse --git-dir` diferente de `--git-common-dir`), **numa branch que não é a principal** ou **fora de git:** ali mesmo. O app no ar já mostra as mudanças.
  - **na branch principal de um repositório do kb** (`kb project list`): crie `wtree ux-<app>-<AAAAMMDD>` e use a pasta do app dentro da worktree. O app no ar é da principal, então o fluxo sobe um servidor da worktree: ponha em `endereco` uma porta livre e, depois do `comecar`, suba com `servidor` (seção 2 do executor). Revisores, editor e conferência usam esse, e o de antes fica como está.
  - **na principal, fora do kb:** pergunte se pode corrigir ali.
- **pasta_saida:** se ela não disser, uma pasta nova onde as instruções dela mandam pôr temporários. Sem instrução, `~/.cache/gregio-cc-flows/`. Nome: `revisar-ux-<app>-<AAAAMMDD-HHMM>`. Nunca dentro do repositório.

Pergunte só o que não dá para deduzir e muda o resultado. Quase sempre é uma coisa só: qual app, quando há mais de um. Junte tudo numa pergunta.

Se ela pede para continuar uma revisão que parou, use a pasta de saída daquela, sem preencher de novo.

## 2. Rodar

Leia `${CLAUDE_PLUGIN_ROOT}/references/executar.md` inteiro e siga, com:

- pacote: `${CLAUDE_PLUGIN_ROOT}`
- fluxo: `${CLAUDE_PLUGIN_ROOT}/flows/revisar-ux.md`
- as entradas acima

Antes de abrir os revisores, diga à pessoa em até três linhas: o que vai ser revisado, se vai corrigir ou só revisar e onde (pasta e branch), e a pasta de saída.

## 3. Entregar

Rode `arrumar` antes de responder. Sem `ARRUMADO` na tela, a revisão não acabou: agente parado no herdr atrapalha quem trabalha ali. Depois leia `entrega.md` e responda com:

- que nada do fluxo ficou aberto, ou o que ficou e por quê;
- a contagem por gravidade e os piores achados;
- o que mudou e onde (pasta e branch), ou que nada foi alterado. Nada vai para commit: se o fluxo criou uma worktree, ela fica para a pessoa juntar, e o `wtree --rm` é dela;
- o que ninguém conseguiu avaliar;
- o que só ela decide;
- o caminho de `entrega.md` e de `achados.md`.

Se o fluxo parou antes do fim, diga em que passo e por quê. Não apresente revisão pela metade como pronta.
