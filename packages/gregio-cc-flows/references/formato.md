# Formato de fluxo

Um fluxo é um arquivo `packages/<pacote>/flows/<nome>.md`. O cabeçalho diz os passos. O corpo explica cada um. Quem roda (Claude Code, um app) lê o mesmo arquivo.

## Exemplo mínimo

```markdown
---
nome: revisar-texto
rotulo: Revisar texto
para_que: Melhorar um texto até ficar claro
entradas:
  - nome: arquivo
    descricao: Caminho do texto
    obrigatoria: true
passos:
  - id: escrever
    rotulo: Escrever
    agentes: [meu-pacote:redator]
  - id: revisar
    rotulo: Revisar
    agentes: [meu-pacote:revisor, meu-pacote:leitor]
    depende_de: [escrever]
    repete:
      volta_para: escrever
      enquanto: algum revisor pediu mudança
      maximo: 3
  - id: aprovar
    rotulo: Aprovar
    parada: A pessoa lê o texto e aprova ou pede mudança
    depende_de: [revisar]
entrega:
  - O texto revisado
---

## escrever
O que o redator faz neste fluxo.

## revisar
O que cada revisor olha.

## aprovar
O que a pessoa vê antes de decidir.
```

## Cabeçalho

Tudo é obrigatório.

| Campo | O que é |
|---|---|
| `nome` | Igual ao nome do arquivo, sem `.md` |
| `rotulo` | Nome para mostrar |
| `para_que` | Para que serve, em uma frase |
| `entradas` | Lista. Use `[]` se não recebe nada |
| `passos` | Lista de passos |
| `entrega` | Lista do que a pessoa recebe no fim |

**Entrada:** `nome`, `descricao`, `obrigatoria` (`true` ou `false`) e `padrao`. O padrão é exigido quando a entrada não é obrigatória. `""` quer dizer vazio.

## Passo

`id` e `rotulo`, mais um, e só um, destes:

- `agentes`: lista de agentes que rodam juntos.
- `skill`: uma skill.
- `parada`: o que a pessoa decide ali. O fluxo espera.

Agente e skill são sempre `pacote:nome`, mesmo quando são do próprio pacote. O pacote é o `name` no `marketplace.json`.

**Agente que vem da entrada:** `$nome_da_entrada`, para quando só quem chama sabe quem é. O valor é um `pacote:nome`. Se vier vazio, quem chamou o fluxo faz o passo.

Campos que podem faltar:

- `depende_de`: ids que precisam terminar antes. Sem ele, o passo começa logo. Passos que não dependem um do outro podem rodar juntos.
- `pula_se`: nome de uma entrada de `true` ou `false`. Se for `true`, o passo não roda, e conta como terminado para quem depende dele.
- `repete`: `volta_para` (um passo que vem antes, ou o próprio), `enquanto` (a condição, em texto) e `maximo`.
- `fica_aberto`: `true` ou `false`, só em passo com `agentes`. Com `true`, o agente não fecha ao terminar: na volta seguinte recebe o pedido novo na mesma conversa, sem perder o que já sabe. Fecha no fim do fluxo. Serve para quem mexe em algo grande, como código, e é refeito a cada volta.

**Só parte dos agentes:** a seção do passo pode dizer quais agentes da lista rodam numa volta, por algo que os passos anteriores escreveram. Os que não rodam contam como terminados. Sem essa regra no texto, rodam todos.

**Repetição:** ao fim do passo, se a condição vale, o fluxo volta e refaz tudo de `volta_para` até ali. `maximo` é quantas vezes o passo roda ao todo, contando a primeira. Chegou no máximo, o fluxo segue com o que sobrou. Quem depende do passo só começa quando a repetição acaba.

## Corpo

Cada passo tem a sua seção `## <id>`. Ela diz o que é próprio do fluxo: o que o passo recebe e o que escreve. O jeito de trabalhar fica no agente, sem cópia. Quem roda passa ao agente as entradas e o texto da seção.

## YAML aceito

Só `campo: valor`, bloco com recuo, lista com `- ` e lista `[em, linha]`. Texto com `:` seguido de espaço vai entre aspas. Texto em várias linhas, `{ }` e âncoras falham na conferência.

## Ler e conferir

```bash
node scripts/flows.js ler <arquivo>      # JSON do fluxo
node scripts/flows.js conferir <raiz>    # todos os fluxos do marketplace
```

No código: `import { ler, conferir } from './flows.js'`.

- `ler(arquivo)` devolve o fluxo, com `tipo` e `texto` em cada passo. Se há erro, lança `FluxoInvalido`, com a lista em `problemas`. Não confere se agentes e skills existem.
- `conferir(raiz)` devolve `{ fluxos, problemas: [{ arquivo, motivo }] }` e confere também agentes e skills.

Quem roda lê o fluxo e os agentes uma vez, no começo. Assim a execução termina na versão em que começou.
