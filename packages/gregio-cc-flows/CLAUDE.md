# gregio-cc-flows: manutenção

Formato de fluxo, leitor, conferência e o fluxo `revisar-ux`. O README cobre o uso. Leia também o `CLAUDE.md` da raiz.

## Onde está a verdade

| Assunto | Arquivo |
|---|---|
| Formato | `references/formato.md` |
| Leitor e conferência | `scripts/flows.js` |
| Passos da revisão | `flows/revisar-ux.md` |
| Jeito de trabalhar de cada um | `agents/ux-*.md` |

Mudou o formato: mude o `formato.md`, o `flows.js` e os testes juntos. Apps de fora importam o `flows.js`, então campo novo é decisão do dono, não ajuste.

## O que não pode regredir

- **O leitor não sabe quem roda.** Sem dependência, sem caminho fixo, sem nada do Claude Code. A raiz vem de quem chama.
- **Falhar em vez de adivinhar.** Campo desconhecido, YAML fora do aceito e referência sem pacote falham com arquivo e motivo. Um `depende_de` com erro de digitação, se ignorado, faria o passo rodar antes da hora.
- **Agentes genéricos.** Nome de app, pessoa, porta ou caminho chega como entrada.
- **O fluxo não copia o agente.** Na seção do passo vai só o que recebe e o que escreve.
- **Quem fez as telas não revisa, e os revisores não se leem.** Dois achados iguais só valem como sinal se ninguém combinou.
- **Navegador próprio por revisor.** O MCP do Playwright é único por máquina e trava com três.
- **Revisor sem `Edit`.** Ele tem `Write` e `Bash` para scripts, prints e relatório. O limite de só escrever na própria pasta é instrução, não trava técnica.

As seções a partir de "Regras comuns" são iguais nos três revisores. Cada agente precisa funcionar sozinho, então o texto se repete, e um teste garante que não muda em um só.

## Testes

```bash
node --test packages/gregio-cc-flows/scripts/
node packages/gregio-cc-flows/scripts/flows.js conferir .
```

`scripts/index.js` existe só para o primeiro comando: do Node 22 em diante, `--test` com uma pasta tenta carregar a pasta como módulo.
