# gregio-cc-flows

Fluxos de trabalho com vários agentes. Cada fluxo é um arquivo Markdown: o cabeçalho diz os passos e o corpo explica cada um. A definição fica aqui, uma vez só, e quem roda lê o mesmo arquivo.

## Fluxos

### `revisar-ux`

Três revisores que não fizeram as telas usam um app ou protótipo que já está no ar, ao mesmo tempo e sem ler um ao outro:

| Agente | Olha |
|---|---|
| `ux-tarefas` | Se as pessoas conseguem fazer o que precisam, sem ajuda |
| `ux-design` | Hierarquia, consistência, texto e estados |
| `ux-celular` | Celular, teclado, leitor de tela, contraste e robustez |

O `ux-consolidador` prepara o roteiro, junta os achados numa lista por gravidade e escreve a entrega. Quem fez as telas corrige, e os revisores conferem o que mudou, até duas vezes. Com `so_revisar`, nada é alterado.

Só `endereco` é obrigatório. As outras entradas estão em [flows/revisar-ux.md](flows/revisar-ux.md).

## Como rodar

Esta versão traz a definição, os agentes e o leitor. A skill que roda o fluxo no Claude Code ainda não existe.

## Criar um fluxo

Leia [references/formato.md](references/formato.md), escreva `flows/<nome>.md` no seu pacote e confira:

```bash
node packages/gregio-cc-flows/scripts/flows.js conferir .
```

Precisa de Node 20 ou mais novo. Não instala nada.
