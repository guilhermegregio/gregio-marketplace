# Rodar um fluxo no Claude Code

Serve a qualquer fluxo. Quem chama traz o caminho do pacote, o arquivo do fluxo e as entradas. O formato está em `formato.md`, nesta pasta.

Nos comandos, `$PACOTE` é o caminho do pacote e `$SAIDA` é a pasta de saída. A tool Bash não guarda variável entre chamadas, então escreva os caminhos por extenso.

## 1. Começar

Escreva as entradas em JSON, num arquivo dentro de `$SAIDA`, e rode:

```bash
node "$PACOTE/scripts/executar.js" comecar "$SAIDA" "<fluxo.md>" "$SAIDA/entradas.json"
```

Ele confere o fluxo e as entradas, preenche os padrões, guarda uma cópia da definição em `$SAIDA/definicao/` e mostra a situação. Se falhar, corrija ou diga à pessoa. Não siga com fluxo inválido.

O texto de cada passo está em `fluxo.passos[].texto`, no `$SAIDA/execucao.json`. Leia dali, e não do pacote: assim a execução termina na versão em que começou.

**Continuar de onde parou** é o mesmo comando, com a mesma pasta, ou `situacao "$SAIDA"`:

- `terminados`: arquivos `fim-<passo>-<volta>.md`. Esse agente já acabou. Não rode de novo.
- `sem_fim`: pedidos que começaram e não acabaram. Se o agente ainda está aberto (`abertos.agentes`), volte a vigiar. Se não está, `fechar` e abra de novo com o mesmo pedido.
- `decisoes`: o que a pessoa já respondeu nas paradas.

## 2. Servidor

Se uma entrada pede um endereço, veja se ele responde. Se responde, use, e não abra outro. Ele não é seu: não feche no fim.

Se o app está parado:

```bash
node "$PACOTE/scripts/executar.js" servidor "$SAIDA" "http://127.0.0.1:<porta>/" "<comando>" --cwd "<projeto>"
```

**App que alguém está editando agora.** A tela mudaria enquanto os agentes olham. Faça uma cópia parada, com o que ainda não foi para commit, e suba o servidor dela numa porta livre:

```bash
node "$PACOTE/scripts/executar.js" copia "$SAIDA" "<pasta do app>"
```

Ele responde `COPIA <pasta>`, que é o `--cwd` do servidor, e `REVISADO <arquivo>`, com o commit e o que estava sem commit: passe esse arquivo em `--ler`. O repositório de quem trabalha não é tocado. O `arrumar` apaga a cópia. Fora de git não há cópia: use o app no ar e avise a pessoa. Se o app não sobe da cópia, diga por quê e pergunte se vale revisar o app no ar.

Use uma porta livre e diga `127.0.0.1` no comando do app (`--host 127.0.0.1`, `-H 127.0.0.1`). Muitos servidores abrem para a rede toda se ninguém diz, e o script fecha e avisa quando isso acontece. Com herdr, o servidor ganha um pane. Sem herdr, roda solto, com o log em `$SAIDA`.

Servidor de desenvolvimento pode guardar dado velho depois de uma correção. Se um agente avisa disso, reinicie antes do próximo passo, com o mesmo comando de antes:

```bash
node "$PACOTE/scripts/executar.js" reiniciar "$SAIDA" "http://127.0.0.1:<porta>/"
```

Ele só reinicia o que o fluxo abriu. Se o servidor é da pessoa, peça a ela.

## 3. Seguir os passos

Repita até acabar: pegue os passos que ainda não terminaram e cujos `depende_de` já terminaram. Todos esses podem rodar juntos.

- **`pulado: true`:** não rode. Conta como terminado.
- **`agentes`:** abra todos do passo ao mesmo tempo (seção 4). O passo termina quando todos terminam. Se o texto do passo diz que só parte deles roda nesta volta, abra só esses: os outros contam como terminados. Na dúvida, abra.
- **`fica_aberto: true`:** o agente não fecha ao terminar. Na volta seguinte, o mesmo agente recebe o pedido novo (seções 5 e 6). Ele fecha só no `arrumar`.
- **`$entrada`** no lugar do agente: use o valor da entrada. Se está vazio, faça você o passo, pelo texto dele, e escreva `$SAIDA/fim-<passo>-<volta>.md` com um resumo.
- **`skill`:** chame a skill com a tool Skill e escreva o `fim-` do passo.
- **`parada`:** mostre à pessoa o que o texto do passo pede e espere a resposta dela. Não decida por ela. Guarde a resposta em `$SAIDA/decisao-<passo>-<volta>.md`.

**Voltas.** A primeira é a volta 1. Quando termina um passo com `repete`, leia os `fim-` dele e veja se a condição de `enquanto` vale. Se vale e a volta é menor que `maximo`, some 1 e refaça de `volta_para` até ele. Se chegou ao `maximo`, siga com o que sobrou e diga isso na entrega. Quem depende desse passo só começa quando a repetição acaba.

**Fim antecipado.** Se um passo diz que o fluxo termina ali, não abra os seguintes. Vá para a seção 7 e conte o motivo.

Antes de abrir o próximo passo, confira que os arquivos prometidos no texto do passo existem e não estão vazios. O `fim-` diz que o agente parou de trabalhar. A prova é o arquivo.

## 4. O pedido de cada agente

É igual com herdr e com subagentes, por isso o resultado também é. Cada agente tem a sua pasta: a que o texto do passo diz, ou `$SAIDA/<agente>/` quando há mais de um no passo. Se é um só e o texto não diz, a pasta é `$SAIDA`.

O script escreve o pedido em `<pasta>/pedido-<passo>-<volta>.md`, com as entradas, o texto do passo sem mudar e o aviso do arquivo de fim:

```bash
node "$PACOTE/scripts/executar.js" pedido "$SAIDA" --passo <id> --volta <n> --pasta "<pasta>" --ler "<arquivo>" --ler "<arquivo>" --nota "<o que a pessoa disse e as entradas não cobrem>"
```

`--ler` são os arquivos que o passo precisa, escritos pelos passos anteriores. `--nota` é para fala da pessoa, como "os dados são de teste". Os dois podem faltar.

Quando o fluxo diz que os agentes não leem um ao outro, não ponha em `--ler` nem em `--nota` o caminho ou o resultado dos outros. Também não ponha o que você acha.

## 5. Com herdr (`HERDR_ENV=1`)

Rode uma vez por agente do passo:

```bash
node "$PACOTE/scripts/executar.js" agente "$SAIDA" "<pacote:agente>" --passo <id> --volta <n> --pasta "<pasta>" --cwd "<projeto>"
```

`--cwd` é a pasta de trabalho do agente: a que o texto do passo diz, ou a do projeto em que você está. O script abre uma aba para o fluxo, sem tirar o foco da pessoa, e um pane por agente. Usa `herdr agent start` com nome único e `herdr agent prompt`, e só volta quando o agente começou a trabalhar. Se falhar, leia o pane antes de tentar de novo.

Se ele responde `PERGUNTOU` (código 2), o Claude parou numa pergunta antes de começar, como confiar numa pasta nunca aberta, o que é comum em worktree nova. A resposta é da pessoa: diga a ela o pane e a pergunta. Depois que ela responder, rode o mesmo `agente` de novo: ele manda o pedido ao agente que já está aberto.

Num passo com `fica_aberto`, o mesmo comando, na volta seguinte, manda o pedido novo ao agente que já está aberto e responde `CONTINUA <nome>`. Se ele caiu, abre outro.

Com todos abertos, vigie com a **tool Monitor**, com `timeout_ms` de 1800000:

```bash
node "$PACOTE/scripts/executar.js" vigiar "$SAIDA"
```

Não use `run_in_background` no Bash: a pessoa não vê esse processo. O `vigiar` sai sozinho aos 28 minutos, antes de o Monitor vencer, com `AINDA TRABALHANDO`: arme de novo. Ele não repete o que já avisou, porque lê o `eventos.log`.

Quem termina é fechado na hora, menos o último aberto do fluxo, que segura a aba até o passo seguinte abrir os seus. Agente parado esperando os outros só ocupa memória.

| Aviso | O que fazer |
|---|---|
| `TERMINOU <nome> <arquivo>` | Leia o arquivo. Se vier `FECHADO <nome>` logo depois, ele já saiu da tela |
| `NÃO FECHEI <nome>: <motivo>` | Ficou aberto. O `arrumar` tenta de novo no fim |
| `AINDA TRABALHANDO <nomes>` | O tempo da vigia acabou. Arme o Monitor de novo |
| `PERGUNTOU <nome>` | Há uma pergunta ou permissão na tela. Veja abaixo |
| `PAROU <nome>` | Parou sem o arquivo de fim. Leia o pane: ou perguntou em texto, ou esqueceu o arquivo |
| `CAIU <nome>` | O agente saiu. Leia o pane se ele ainda existe, `fechar` e abra de novo, uma vez. Caiu outra vez: diga à pessoa |
| `HERDR NÃO RESPONDE` | Não abra nem feche nada até ele voltar |
| `NINGUÉM TRABALHANDO` | O Monitor acabou. Confira os arquivos e siga |

**Agente que pergunta.** Leia com `herdr agent read <nome> --source recent-unwrapped --lines 60`. Se o herdr recusar, porque o agente não está parado, use `--source visible`. Se o contrato, o roteiro ou as entradas respondem, responda e diga de onde tirou: `herdr agent prompt <nome> "<resposta>"`. Se não respondem, leve a pergunta à pessoa. Pedido de permissão vai sempre para ela: não aprove no lugar dela. Os outros agentes seguem enquanto isso.

Quando o passo termina, abra os agentes do seguinte e depois feche o que ainda estiver aberto do anterior, menos quem tem `fica_aberto`, nessa ordem, para a aba não sumir:

```bash
node "$PACOTE/scripts/executar.js" fechar "$SAIDA" <nome> <nome>
```

## 6. Sem herdr

Use a tool Agent, com o `pacote:agente` em `subagent_type`. Mande todos os do passo na mesma mensagem, para rodarem juntos. O texto é só: `Leia <pedido> e faça o que ele pede.`

Se esse tipo de agente não aparece na sessão, use `general-purpose` com: `Leia <$SAIDA/definicao/pacote/agents/agente.md> e siga como seu jeito de trabalhar. Depois leia <pedido> e faça o que ele pede.`

Num passo com `fica_aberto`, mande a volta seguinte ao mesmo subagente com SendMessage: `Leia <pedido da volta> e faça o que ele pede.` Sem herdr, a pasta de trabalho é a da sessão: passe a do texto do passo no pedido, com `--nota`.

O subagente avisa sozinho quando termina. Se voltou sem o arquivo `fim-`, leia a resposta: ou é pergunta, e vale a regra da seção 5, ou ele esqueceu, e você pede o arquivo com SendMessage.

## 7. Arrumar

Rode sempre, e antes de responder à pessoa: no fim, quando o fluxo para antes, quando algo falha e quando ela cancela. Só siga para a entrega com `ARRUMADO` na tela.

Não guarde agente parado para um passo que vem depois. O passo seguinte abre os seus, e o que o anterior viu está nos arquivos.

```bash
node "$PACOTE/scripts/executar.js" arrumar "$SAIDA"
```

Ele fecha os agentes, os panes, a aba e o servidor anotados em `$SAIDA/abertos.json`, e só eles, e apaga a cópia do app, se houver. A anotação é feita na hora de abrir, então funciona também depois de uma queda, em outra sessão. O que já não é do fluxo ele deixa aberto e avisa. Repasse o aviso à pessoa. Não feche por conta própria.

Se `comecar` avisar `SOBROU`, uma execução anterior ficou com algo aberto. Veja se ela ainda está rodando. Se não está, arrume. Para procurar a qualquer hora: `executar.js sobras "<pasta com as saídas>"`.

Se há um Monitor armado, pare com TaskStop. A pasta de saída fica.

Só espere sem arrumar numa `parada` ou numa pergunta à pessoa, porque o fluxo ainda está vivo.
