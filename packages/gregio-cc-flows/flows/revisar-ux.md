---
nome: revisar-ux
rotulo: Revisar UX
para_que: Achar o que atrapalha quem usa um app ou protótipo, corrigir e conferir antes de a pessoa olhar
entradas:
  - nome: endereco
    descricao: Onde o app ou protótipo já está no ar
    obrigatoria: true
  - nome: pessoas
    descricao: Quem usa o app, com o que cada uma sabe e pode fazer. Vazio, sai do contrato ou do que o app mostra
    obrigatoria: false
    padrao: ""
  - nome: tarefas
    descricao: O que essas pessoas precisam conseguir fazer. Vazio, sai do contrato ou do que o app mostra
    obrigatoria: false
    padrao: ""
  - nome: contrato
    descricao: O que foi combinado com o dono do app, em arquivo ou texto
    obrigatoria: false
    padrao: ""
  - nome: referencia
    descricao: Protótipo ou versão já aprovada, para comparar
    obrigatoria: false
    padrao: ""
  - nome: pasta_saida
    descricao: Onde ficam roteiro, relatórios e prints. Vazio, quem roda o fluxo cria uma pasta nova fora do repositório
    obrigatoria: false
    padrao: ""
  - nome: projeto
    descricao: Pasta do código do app, onde o editor corrige. Quem chama já entrega a pasta certa, numa worktree quando for preciso. Com so_revisar, serve só para o relatório dizer onde corrigir, e pode ficar vazio
    obrigatoria: false
    padrao: ""
  - nome: so_revisar
    descricao: Só relatório. Os achados viram uma lista para quem já trabalha no app corrigir, e o fluxo acaba ali
    obrigatoria: false
    padrao: false
passos:
  - id: preparar
    rotulo: Preparar a revisão
    agentes: [gregio-cc-flows:ux-consolidador]
  - id: revisar
    rotulo: Quatro olhares ao mesmo tempo
    agentes: [gregio-cc-flows:ux-tarefas, gregio-cc-flows:ux-navegacao, gregio-cc-flows:ux-design, gregio-cc-flows:ux-celular]
    depende_de: [preparar]
  - id: juntar
    rotulo: Juntar os achados
    agentes: [gregio-cc-flows:ux-consolidador]
    depende_de: [revisar]
  - id: corrigir
    rotulo: Corrigir
    agentes: [gregio-cc-flows:ux-editor]
    depende_de: [juntar]
    pula_se: so_revisar
    fica_aberto: true
  - id: conferir
    rotulo: Conferir o que mudou
    agentes: [gregio-cc-flows:ux-tarefas, gregio-cc-flows:ux-navegacao, gregio-cc-flows:ux-design, gregio-cc-flows:ux-celular]
    depende_de: [corrigir]
    pula_se: so_revisar
    repete:
      volta_para: corrigir
      enquanto: "algum revisor terminou com SOBROU: sim"
      maximo: 2
  - id: entregar
    rotulo: Entregar
    agentes: [gregio-cc-flows:ux-consolidador]
    depende_de: [juntar, conferir]
    pula_se: so_revisar
entrega:
  - Só relatório, o achados.md, pronto para quem vai corrigir. No completo, também o que vem abaixo
  - As telas corrigidas
  - O que mudou
  - O que sobrou, por gravidade
  - O que ninguém conseguiu avaliar
---

# Revisar UX

Quatro revisores que não fizeram as telas usam o app sem ler um ao outro. Os achados viram uma lista só, um editor que não fez as telas nem revisou corrige no código, e os revisores conferem o que mudou.

Com `so_revisar`, o fluxo para em `juntar`: não abre editor nem altera nada, e o `achados.md` é a entrega. É para quando já há um agente trabalhando no app, que conhece o código e corrige a partir do relatório.

Todo arquivo fica na pasta de saída:

| Arquivo | Quem escreve |
|---|---|
| `roteiro.md`, `telas.json` | preparar |
| `tarefas/`, `navegacao/`, `design/`, `celular/` | cada revisor, na sua |
| `achados.md` | juntar |
| `correcoes.md`, `editor/` | corrigir |
| `entrega.md` | entregar |

## preparar

Escreva `roteiro.md` com o que vale para os quatro: endereço, pessoas, tarefas, contrato, referência, e como abrir o navegador nesta máquina. Diga de onde saiu cada coisa que não veio na entrada. Escreva também `telas.json`, a lista de telas e de onde se chega em cada uma, para ninguém mapear o app do zero. Se o app tem uma página ou um arquivo de cenários, a lista parte dele, e os links só completam. Confira que o endereço responde. Se não responder, o fluxo termina aqui e diz por quê.

## revisar

Cada revisor recebe o `roteiro.md`, o `telas.json` e a sua pasta, e escreve `relatorio.md` nela. Os quatro rodam juntos, cada um por cerca de 25 minutos. A pasta de trabalho de cada um é a sua, para uma busca não trazer o que o outro escreveu, e nenhum recebe o caminho da pasta do outro. Quem fez as telas não entra aqui.

## juntar

Leia os quatro relatórios e escreva `achados.md`: uma lista só, sem repetição, por gravidade. No topo, diga o que foi revisado e como usar o arquivo: quem corrige pode ser um agente que não viu a revisão. Se recebeu `revisado.md`, o que foi revisado sai dele.

## corrigir

O editor abre com a pasta de trabalho em `projeto`, e a pasta dele é `editor/`. Ele recebe `roteiro.md`, `achados.md` e as decisões já tomadas, e corrige na ordem do `achados.md`, da trava ao detalhe, sem tocar no que está em "Não mexer". Usa o servidor do roteiro, sem subir outro nem reiniciar, e refaz o passo de cada item para ver que mudou.

Em `correcoes.md`, na pasta de saída, diga a pasta e a branch do código, por número o que mudou e em que tela, e o que não fez e por quê. Na segunda volta, o mesmo editor recebe as conferências, corrige só o que elas dizem que sobrou ou quebrou, e acrescenta ao arquivo.

## conferir

Rodam só os revisores com algum item mudado nesta volta: a origem de cada item está no `achados.md`, como (tarefas 1, design 3), e os números mudados no `correcoes.md`. Na dúvida, o revisor roda. Na segunda volta, rodam só os que terminaram a primeira com `SOBROU: sim` ou que têm item mudado de novo.

Se o editor avisou que o servidor mostra dado velho, quem coordena o reinicia antes, se foi o fluxo que abriu.

Cada um trabalha na sua pasta, recebe `achados.md` e `correcoes.md`, e refaz só os passos do que mudou na sua área. Escreve `conferencia-1.md` ou `conferencia-2.md` na sua pasta e termina com `SOBROU: sim` ou `SOBROU: não`.

Quem decide se há outra volta são as conferências, não o editor. O passo roda no máximo duas vezes. O que ainda sobrar vai para a entrega, sem terceira volta.

## entregar

Escreva `entrega.md`, curto, para a pessoa: o que mudou, o que sobrou e o que ninguém conseguiu avaliar, com o endereço para ver e onde o código mudou: a pasta e a branch.
