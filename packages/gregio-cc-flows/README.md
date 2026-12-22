# gregio-cc-flows

Fluxos de trabalho com vários agentes. Cada fluxo é um arquivo Markdown: o cabeçalho diz os passos e o corpo explica cada um. A definição fica aqui, uma vez só, e quem roda lê o mesmo arquivo.

## Fluxos

### `revisar-ux`

Quatro revisores que não fizeram as telas usam um app ou protótipo que já está no ar, ao mesmo tempo e sem ler um ao outro:

| Agente | Olha |
|---|---|
| `ux-tarefas` | Se as pessoas conseguem fazer o que precisam, sem ajuda |
| `ux-navegacao` | Voltar, caminho no topo, menu, becos sem saída e links diretos |
| `ux-design` | Hierarquia, consistência, texto e estados |
| `ux-celular` | Celular, teclado, leitor de tela, contraste e robustez |

O `ux-consolidador` prepara o roteiro e a lista de telas, junta os achados numa lista por gravidade e escreve a entrega.

O `ux-editor` corrige no código do app. Ele é sempre novo: não fez as telas nem revisou, então corrige sem defender o que existe. Trabalha onde o app já está, se é uma worktree, uma branch de feature ou uma pasta sem git. Se o app está na branch principal de um repositório do kb, a skill cria uma worktree com `wtree` e sobe um servidor só para ela. Ele fica aberto entre as voltas, e os revisores das áreas que mudaram conferem, até duas vezes. Nada vai para commit.

São dois modos:

- **Completo:** revisa, corrige com o editor e confere. Para app em que ninguém está trabalhando.
- **Só relatório** (`so_revisar`): os quatro olham, os achados viram uma lista e acaba. Bem mais rápido. Quem já trabalha no app corrige a partir do `achados.md`. Se ele está editando agora, os revisores olham uma cópia parada. Depois da correção, dá para pedir a conferência só do que mudou.

Só `endereco` é obrigatório. As outras entradas estão em [flows/revisar-ux.md](flows/revisar-ux.md).

## Como rodar

Instale o pacote no Claude Code e peça com as suas palavras, ou use o comando:

```text
revisa a UX disso, só olha, não mexe
/gregio-cc-flows:revisar-ux http://localhost:3000 só o report
```

A skill entende o pedido, preenche as entradas e roda o fluxo na sessão:

- **Com herdr**, abre uma aba para o fluxo e um pane por agente. Você vê cada um trabalhar, e a sessão é avisada quando alguém termina, pergunta ou cai.
- **Sem herdr**, usa subagentes. Os arquivos e o resultado são os mesmos.
- **App parado**: sobe o servidor, só em `127.0.0.1`.
- **No fim**, fecha os panes, a aba e o servidor que abriu, e só eles.

Tudo fica na pasta de saída: roteiro, relatórios, prints, `achados.md`, `correcoes.md` e `entrega.md`. Se a execução parar no meio, peça para continuar com a mesma pasta. O que já terminou não roda de novo.

Precisa de Linux ou macOS e do Playwright instalado na máquina.

## Criar um fluxo

Leia [references/formato.md](references/formato.md), escreva `flows/<nome>.md` no seu pacote e confira:

```bash
node packages/gregio-cc-flows/scripts/flows.js conferir .
```

Precisa de Node 20 ou mais novo. Não instala nada.
