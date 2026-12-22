---
name: revisar-ux
description: "Revisa a experiência de uso (UX) de um app, site, tela ou protótipo que roda no navegador: quatro revisores independentes usam o app ao mesmo tempo (tarefas sem ajuda, navegação, design e texto, celular e acessibilidade), os achados com print viram uma lista por gravidade, um editor corrige no código e os revisores conferem. Também faz só o relatório, sem edição, para quem já está trabalhando no app corrigir. Use SEMPRE que a pessoa quiser saber se as telas estão boas de usar, mesmo sem dizer UX: 'revisa a UX disso', 'vê se está confuso antes de eu olhar', 'alguém vai se perder aqui?', 'testa como se fosse um usuário', 'está bom no celular?', 'só revisa, não mexe em nada', 'só o report', 'manda uns revisores olharem enquanto eu codo', 'review only', 'confere o que corrigi da revisão', 'usability review', 'UX review', 'is this confusing?', 'review the prototype before I look'. NÃO use para revisar código, diff ou PR (code-review), para auditar um app de design system gerado pelo ds-build (ds-review), para achar a causa de um erro já conhecido, nem para criar ou redesenhar telas."
argument-hint: "[endereço] [só o report] [o que olhar]"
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
- **so_revisar:** escolhe entre os dois modos. `true` é só relatório: ninguém corrige, e o `achados.md` é a entrega. `false` é o completo, com editor novo e conferência. O pedido manda; sem ele, na ordem:
  1. "só revisa", "não mexe", "só o report", "review only", ou app que não é da pessoa ou sem código nesta máquina: `true`.
  2. "revisa e corrige", ou parecido: `false`.
  3. Você mesmo fez ou está mexendo nestas telas nesta conversa: `true`. Você já conhece o código, e um editor novo refaria esse caminho. Corrija depois do relatório.
  4. Há outro agente aberto na pasta do app (`herdr agent list`, pelo `cwd`, no mesmo repositório ou worktree, fora você): sugira só relatório, diga quem é e se está trabalhando, e espere a resposta.
  5. Nada disso: `false`.
- **App sendo editado agora,** por você ou por outro agente, no só relatório: os revisores olham uma cópia parada (`copia`, seção 2 do executor), e o `endereco` é o de uma porta livre para ela. Se ninguém vai editar até o fim, use o app no ar.
- **projeto:** a pasta do código do app, onde o editor do fluxo corrige. Ache pelo comando que sobe o app no ar, ou pelo projeto da conversa. Com `so_revisar`, só diz onde está o código, e pule o que segue. No completo, decida onde ele trabalha:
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

Antes de abrir os revisores, diga à pessoa em até três linhas: o que vai ser revisado, se é o completo ou só relatório, onde (pasta e branch), e a pasta de saída.

## 3. Entregar

Rode `arrumar` antes de responder. Sem `ARRUMADO` na tela, a revisão não acabou: agente parado no herdr atrapalha quem trabalha ali. 

**Só relatório:** leia `achados.md` e responda curto: nada foi alterado, a contagem, os piores achados, o que só a pessoa decide e o caminho do arquivo. Não mande nada a outro agente: quem repassa é a pessoa. Se quem vai corrigir é você, siga direto para a correção, na ordem do arquivo, e escreva `correcoes.md` no fim.

**Completo:** leia `entrega.md` e responda com:

- que nada do fluxo ficou aberto, ou o que ficou e por quê;
- a contagem por gravidade e os piores achados;
- o que mudou e onde (pasta e branch), ou que nada foi alterado. Nada vai para commit: se o fluxo criou uma worktree, ela fica para a pessoa juntar, e o `wtree --rm` é dela;
- o que ninguém conseguiu avaliar;
- o que só ela decide;
- o caminho de `entrega.md` e de `achados.md`.

Se o fluxo parou antes do fim, diga em que passo e por quê. Não apresente revisão pela metade como pronta.

## 4. Conferir depois de um relatório

Só quando a pessoa pede, com a pasta daquela revisão. Rode o passo `conferir`, volta 1 (ou a seguinte, se já houve uma), pelas seções 4 e 5 do executor, mesmo que ele apareça como pulado:

- abra só os revisores de origem dos itens mudados, segundo `achados.md` e `correcoes.md`. Sem `correcoes.md`, peça a quem corrigiu, ou monte pelo diff desde o commit revisado e diga isso;
- o app é o que tem a correção. Se o endereço do roteiro era o da cópia, diga o novo em `--nota`.

Não abra editor nem faça outra volta: conte o que ficou resolvido e o que sobrou. Rode `arrumar` antes de responder.
