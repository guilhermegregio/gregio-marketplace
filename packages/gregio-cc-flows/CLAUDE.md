# gregio-cc-flows: manutenção

Formato de fluxo, leitor, conferência, executor no Claude Code e o fluxo `revisar-ux`. O README cobre o uso. Leia também o `CLAUDE.md` da raiz.

## Onde está a verdade

| Assunto | Arquivo |
|---|---|
| Formato | `references/formato.md` |
| Leitor e conferência | `scripts/flows.js` |
| Como rodar no Claude Code | `references/executar.md` |
| Abrir, vigiar, retomar e fechar | `scripts/executar.js` |
| Entender o pedido de revisão | `skills/revisar-ux/SKILL.md` |
| Passos da revisão | `flows/revisar-ux.md` |
| Jeito de trabalhar de cada um | `agents/ux-*.md` |

Mudou o formato: mude o `formato.md`, o `flows.js` e os testes juntos. Apps de fora importam o `flows.js`, então campo novo é decisão do dono, não ajuste.

## O que não pode regredir

- **O leitor não sabe quem roda.** Sem dependência, sem caminho fixo, sem nada do Claude Code. A raiz vem de quem chama.
- **Falhar em vez de adivinhar.** Campo desconhecido, YAML fora do aceito e referência sem pacote falham com arquivo e motivo. Um `depende_de` com erro de digitação, se ignorado, faria o passo rodar antes da hora.
- **O executor serve a qualquer fluxo.** Nada de UX em `executar.md` nem em `executar.js`. Fluxo novo ganha uma skill fina que preenche as entradas e aponta para ele.
- **Anotar ao abrir.** Pane, aba e servidor entram em `abertos.json` assim que existem. É o que permite arrumar depois de uma queda.
- **Fechar só o que é nosso.** Antes de fechar, o script confere o terminal ou o nome do pane, e a hora em que o processo nasceu. Na dúvida, deixa aberto e avisa. Erro do herdr não quer dizer que o pane sumiu.
- **O fim é um arquivo.** O agente parado só conta como terminado com o `fim-<passo>-<volta>.md`. O estado do herdr passa por `idle` entre dois turnos.
- **O mesmo pedido nos dois modos.** Com herdr ou subagentes, o agente lê o mesmo `pedido-<passo>-<volta>.md`.
- **Permissão é da pessoa.** Quem roda o fluxo não aprova no lugar dela.
- **Agentes genéricos.** Nome de app, pessoa, porta ou caminho chega como entrada.
- **O fluxo não copia o agente.** Na seção do passo vai só o que recebe e o que escreve.
- **Quem fez as telas não revisa, e os revisores não se leem.** Dois achados iguais só valem como sinal se ninguém combinou.
- **Navegador próprio por revisor.** O MCP do Playwright é único por máquina e trava com vários.
- **Quem edita não vê a revisão mexer no seu trabalho.** A `copia` usa índice e objetos à parte, liga o `.env` por atalho e some no `arrumar`. Nada de `stash`, `worktree` ou `add` no repositório de quem trabalha.
- **No completo, o editor é sempre novo.** Quem corrige não fez as telas nem revisou: sem viés para defender o que existe. Ele fica aberto entre as voltas (`fica_aberto`) para não perder o que sabe do código, mas não julga a própria correção: quem decide outra volta são as conferências.
- **A lista de telas é amostra, não inventário.** No AgenticOS, o preparar seguiu todos os links, gastou 17 minutos em 147 endereços repetidos e perdeu os estados que a página de cenários já trazia. Cenários prontos primeiro, depois um exemplo por tipo.
- **Cada revisor na sua pasta.** Com a pasta de trabalho na saída inteira, uma busca trouxe o relatório do vizinho.
- **Um servidor só.** Revisores, editor e conferência olham o mesmo endereço. Worktree nova ganha um servidor pelo `executar.js servidor`, anotado, e nenhum agente sobe nem reinicia servidor por conta própria. Dado velho em cache: quem coordena usa `executar.js reiniciar`.
- **Vigiar pelo arquivo de fim, não pelo nome.** Um agente que fica aberto atende um pedido por volta. O `eventos.log` impede que rearmar repita aviso.
- **Revisor sem `Edit`.** Ele tem `Write` e `Bash` para scripts, prints e relatório. O limite de só escrever na própria pasta é instrução, não trava técnica.

As seções a partir de "Regras comuns" são iguais nos quatro revisores. Cada agente precisa funcionar sozinho, então o texto se repete, e um teste garante que não muda em um só.

## Testes

```bash
node --test packages/gregio-cc-flows/scripts/
node packages/gregio-cc-flows/scripts/flows.js conferir .
```

`scripts/index.js` existe só para o primeiro comando: do Node 22 em diante, `--test` com uma pasta tenta carregar a pasta como módulo. Arquivo de teste novo precisa entrar nele.

Os testes usam um herdr de mentira. Mudou `executar.js` ou `executar.md`: rode também de verdade, com `claude --plugin-dir packages/gregio-cc-flows`, uma vez com herdr e uma com `env -u HERDR_ENV`, contra uma página com defeitos plantados.

`evals/evals.json` traz os pedidos que devem e os que não devem disparar a skill. Mexeu na `description`: confira os dois lados, porque `ds-review` e `code-review` são vizinhos.
