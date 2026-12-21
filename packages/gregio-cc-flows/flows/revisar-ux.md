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
  - nome: quem_corrige
    descricao: Agente que fez as telas. Vazio, corrige quem chamou o fluxo
    obrigatoria: false
    padrao: ""
  - nome: so_revisar
    descricao: Revisar sem corrigir nada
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
    agentes: [$quem_corrige]
    depende_de: [juntar]
    pula_se: so_revisar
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
entrega:
  - As telas corrigidas, menos quando for só revisar
  - O que mudou
  - O que sobrou, por gravidade
  - O que ninguém conseguiu avaliar
---

# Revisar UX

Quatro revisores que não fizeram as telas usam o app sem ler um ao outro. Os achados viram uma lista só, quem fez as telas corrige, e os revisores conferem o que mudou.

Todo arquivo fica na pasta de saída:

| Arquivo | Quem escreve |
|---|---|
| `roteiro.md` | preparar |
| `tarefas/`, `navegacao/`, `design/`, `celular/` | cada revisor, na sua |
| `achados.md` | juntar |
| `correcoes.md` | corrigir |
| `entrega.md` | entregar |

## preparar

Escreva `roteiro.md` com o que vale para os quatro: endereço, pessoas, tarefas, contrato, referência, e como abrir o navegador nesta máquina. Diga de onde saiu cada coisa que não veio na entrada. Confira que o endereço responde. Se não responder, o fluxo termina aqui e diz por quê.

## revisar

Cada revisor recebe o `roteiro.md` e a sua pasta, e escreve `relatorio.md` nela. Os quatro rodam juntos. Nenhum recebe o caminho da pasta do outro. Quem fez as telas não entra aqui.

## juntar

Leia os quatro relatórios e escreva `achados.md`: uma lista só, sem repetição, por gravidade.

## corrigir

Quem fez as telas corrige na ordem do `achados.md`, da trava ao detalhe, sem tocar no que está em "Não mexer". Depois refaz o passo de cada item para ver que mudou.

Em `correcoes.md`, diga por número o que mudou, em que tela, e o que não fez e por quê. Na segunda volta, corrija só o que os revisores disseram que sobrou ou quebrou, e acrescente ao arquivo.

## conferir

Cada revisor recebe `achados.md` e `correcoes.md`, e refaz só os passos do que mudou na sua área. Escreve `conferencia-1.md` ou `conferencia-2.md` na sua pasta e termina com `SOBROU: sim` ou `SOBROU: não`.

O passo roda no máximo duas vezes. O que ainda sobrar vai para a entrega, sem terceira volta.

## entregar

Escreva `entrega.md`, curto, para a pessoa: o que mudou, o que sobrou e o que ninguém conseguiu avaliar, com o endereço para ver. Se foi só revisão, diga que nada foi alterado e traga os achados por gravidade.
