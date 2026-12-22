---
rule: astro-ds
stacks: [astro]
version: 2
---

# Astro — protótipos e design system

## O protótipo espelha as rotas de produção

Caminhos relativos idênticos aos do app real (só o prefixo muda). O handoff vira
tradução direta; divergir aqui custa retrabalho na implementação.

## Tokens do DS, nunca cor literal

`var(--zone-base)`, `var(--brand-primary)`. Se o token não existe no CSS que a página
carrega, ele resolve para nada e o elemento fica **sem cor** — silenciosamente. Ao
reusar um componente do DS num contexto novo, confirme que o arquivo de tokens está
carregado (ou redeclare os estilos no CSS do protótipo).

## Zero dependência externa

Sem CDN, sem fonte remota, sem script de terceiro. Protótipo tem que abrir offline e
build determinístico.

## Mock com forma de produção

O dado do protótipo tem o mesmo shape do payload real (mesmos nomes de campo). Assim o
componente migra sem reescrita e o mock vira fixture de teste.

## Interação sem framework

`data-*` + um script pequeno resolve toggle, tab e sheet. Protótipo não é lugar de
importar runtime de UI.

## Todo protótipo tem uma página de cenários

`/cenarios`, na raiz do protótipo (com mais de um protótipo no app, um por raiz:
`/prototype/app/v1/cenarios`). Ela lista as telas **e os estados**: vazio, cheio,
carregando, sem conexão, com erro, sem acesso, e cada `?estado=...` que existe. Sem ela,
quem aprova não acha metade dos estados, e a revisão de UX gasta tempo andando por cards
iguais e perde justamente os estados que importam.

- A lista fica num arquivo de dados, `src/data/cenarios.json` (ou o equivalente daquele
  protótipo): `[{ "grupo", "nome", "url", "pessoa" }]`. A página só a mostra, e um agente
  lê o arquivo direto.
- `nome` diz o que a pessoa vai ver ("Falhou depois de entrar no ar"), não a rota.
- `pessoa` é quem vê aquele cenário, quando o protótipo muda conforme a pessoa. O link já
  abre como ela.
- **Tela ou estado novo entra na lista na mesma mudança.** Estado que só o código conhece
  não existe para quem revisa.
- `/design-system` fica só com as peças: cores, tipografia, componentes.

Protótipo antigo que já tem um índice de telas e estados continua com ele: migra quando
alguém for mexer nessa página.
