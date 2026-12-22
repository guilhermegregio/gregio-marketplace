#!/usr/bin/env node
// Ajuda quem roda um fluxo no Claude Code: começa ou retoma a pasta de saída, abre o
// servidor e os agentes, avisa quem parou e fecha só o que abriu.
// O passo a passo está em references/executar.md. Precisa de Linux ou macOS.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { ler } from './flows.js';

const USO = `uso:
  executar.js comecar <saida> <fluxo.md> <entradas.json>
  executar.js situacao <saida>
  executar.js copia <saida> <pasta do app>
  executar.js servidor <saida> <http://127.0.0.1:porta/> <comando> [--cwd pasta]
  executar.js reiniciar <saida> <http://127.0.0.1:porta/>
  executar.js pedido <saida> --passo id --pasta pasta [--volta n] [--ler arquivo]... [--nota texto]
  executar.js agente <saida> <pacote:agente> --passo id --pasta pasta [--volta n] [--cwd pasta]
  executar.js vigiar <saida>
  executar.js fechar <saida> <nome>...
  executar.js arrumar <saida>
  executar.js sobras <pasta com as saídas>`;

const ms = (nome, padrao) => Number(process.env[nome] ?? padrao);
const comHerdr = () => process.env.HERDR_ENV === '1';
const lerJson = (arquivo) => JSON.parse(readFileSync(arquivo, 'utf8'));

// ---------- pasta de saída ----------

const arquivoDeAbertos = (saida) => join(saida, 'abertos.json');

function lerAbertos(saida) {
  const arquivo = arquivoDeAbertos(saida);
  return existsSync(arquivo) ? lerJson(arquivo) : { abas: [], agentes: [], servidores: [] };
}

// Grava e troca de nome: uma queda no meio não deixa o arquivo pela metade.
function gravar(arquivo, dados) {
  writeFileSync(`${arquivo}.novo`, `${JSON.stringify(dados, null, 2)}\n`);
  renameSync(`${arquivo}.novo`, arquivo);
}

/** Lê, muda e grava os abertos, um processo por vez: o executor pode abrir vários agentes juntos. */
function mudarAbertos(saida, mudar) {
  const trava = join(saida, 'abertos.trava');
  for (const limite = Date.now() + 60000; ;) {
    try {
      mkdirSync(trava);
      break;
    } catch (erro) {
      if (erro.code !== 'EEXIST') throw erro;
      // Quem travou e caiu não destrava. Nenhuma mudança leva um minuto.
      if (Date.now() > limite) rmSync(trava, { recursive: true, force: true });
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  try {
    const abertos = lerAbertos(saida);
    const resultado = mudar(abertos);
    gravar(arquivoDeAbertos(saida), abertos);
    return resultado;
  } finally {
    rmSync(trava, { recursive: true, force: true });
  }
}

const tirar = (saida, lista, nome) => mudarAbertos(saida, (a) => {
  a[lista] = a[lista].filter((i) => i.nome !== nome);
});

function comecar(saida, arquivoDoFluxo, arquivoDeEntradas) {
  if (existsSync(join(saida, 'execucao.json'))) {
    console.log('Esta pasta já tem uma execução. Siga dela, sem recomeçar.');
    return situacao(saida);
  }
  const fluxo = ler(arquivoDoFluxo);
  const recebidas = lerJson(arquivoDeEntradas);
  const problemas = Object.keys(recebidas)
    .filter((nome) => !fluxo.entradas.some((e) => e.nome === nome))
    .map((nome) => `a entrada "${nome}" não existe neste fluxo`);
  const entradas = {};
  for (const { nome, obrigatoria, padrao } of fluxo.entradas) {
    const valor = recebidas[nome] ?? padrao;
    if (obrigatoria && (valor === null || valor === '')) problemas.push(`falta a entrada obrigatória "${nome}"`);
    if (typeof padrao === 'boolean' && typeof valor !== 'boolean') problemas.push(`a entrada "${nome}" precisa ser true ou false`);
    entradas[nome] = valor;
  }
  if (problemas.length) throw new Error(problemas.join('\n'));
  if ('pasta_saida' in entradas) entradas.pasta_saida = saida;

  // Cópia do pacote: a execução termina na versão em que começou, mesmo se o pacote mudar.
  mkdirSync(saida, { recursive: true });
  const pacote = dirname(dirname(resolve(arquivoDoFluxo)));
  const { name } = lerJson(join(pacote, '.claude-plugin', 'plugin.json'));
  for (const pasta of ['.claude-plugin', 'agents', 'flows']) {
    if (existsSync(join(pacote, pasta))) cpSync(join(pacote, pasta), join(saida, 'definicao', name, pasta), { recursive: true });
  }
  gravar(join(saida, 'execucao.json'), { fluxo, entradas, pacote: name });
  avisarSobras(dirname(saida), saida);
  return situacao(saida);
}

/** Execuções vizinhas que não foram arrumadas. Só avisa: uma delas pode estar rodando agora. */
function avisarSobras(pasta, menos) {
  const sobras = readdirSync(pasta, { withFileTypes: true })
    .filter((d) => d.isDirectory() && join(pasta, d.name) !== menos && existsSync(arquivoDeAbertos(join(pasta, d.name))))
    .map((d) => join(pasta, d.name))
    .filter((saida) => {
      // Arquivo estragado de uma execução velha não pode impedir a nova.
      try { return existsSync(join(saida, 'copia')) || Object.values(lerAbertos(saida)).some((lista) => lista.length); } catch { return false; }
    });
  for (const saida of sobras) {
    const { agentes, servidores } = lerAbertos(saida);
    console.error(`SOBROU ${saida}: ${[...agentes, ...servidores].map((i) => i.nome).join(', ') || 'uma aba ou a cópia do app'}. Se ela não está rodando: arrumar "${saida}"`);
  }
  return sobras.length ? 1 : 0;
}

function situacao(saida) {
  const { fluxo, entradas } = lerJson(join(saida, 'execucao.json'));
  const pastas = [saida, ...readdirSync(saida, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !['definicao', 'copia'].includes(d.name)).map((d) => join(saida, d.name))];
  const achar = (prefixo) => pastas.flatMap((p) => readdirSync(p)
    .filter((f) => f.startsWith(prefixo) && f.endsWith('.md')).map((f) => join(p, f))).sort();
  const terminados = achar('fim-');
  const pedidos = achar('pedido-');
  console.log(JSON.stringify({
    saida,
    entradas,
    passos: fluxo.passos.map(({ texto, ...passo }) => ({ ...passo, pulado: passo.pula_se ? entradas[passo.pula_se] === true : false })),
    terminados,
    sem_fim: pedidos.filter((p) => !terminados.includes(join(dirname(p), basename(p).replace('pedido-', 'fim-')))),
    decisoes: achar('decisao-'),
    abertos: lerAbertos(saida),
  }, null, 2));
  return 0;
}

// ---------- herdr ----------

function herdr(...args) {
  try {
    const texto = execFileSync('herdr', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return texto.trim() ? JSON.parse(texto).result : {};
  } catch (erro) {
    let codigo = null;
    try {
      codigo = JSON.parse(erro.stderr).error.code;
    } catch { /* erro sem JSON: vale o texto */ }
    throw Object.assign(new Error(`herdr ${args.slice(0, 2).join(' ')}: ${erro.stderr || erro.message}`.trim()), { codigo });
  }
}

// null só quando o herdr diz que não existe. Outro erro sobe: não saber não é "sumiu".
function pegar(tipo, id) {
  try {
    return herdr(tipo, 'get', id)[tipo];
  } catch (erro) {
    if (/_not_found$/.test(erro.codigo ?? '')) return null;
    throw erro;
  }
}

const marca = (saida) => createHash('sha1').update(saida).digest('hex').slice(0, 5);

/** Um pane novo na aba do fluxo. A aba nasce no primeiro e volta a nascer se alguém fechou. */
function abrirPane(saida, abertos, cwd) {
  const viva = abertos.abas.find((id) => pegar('tab', id));
  if (!viva) {
    const { fluxo } = lerJson(join(saida, 'execucao.json'));
    const lugar = process.env.HERDR_WORKSPACE_ID ? ['--workspace', process.env.HERDR_WORKSPACE_ID] : [];
    const { tab, root_pane: pane } = herdr('tab', 'create', ...lugar, '--cwd', cwd, '--label', `${fluxo.rotulo} ${marca(saida)}`, '--no-focus');
    abertos.abas.push(tab.tab_id);
    return pane;
  }
  const nossos = [...abertos.agentes, ...abertos.servidores].map((a) => a.pane);
  const panes = herdr('pane', 'list').panes.filter((p) => p.tab_id === viva);
  const base = panes.find((p) => nossos.includes(p.pane_id)) ?? panes[0];
  // Divide o maior, no lado mais folgado. Uma célula de texto tem o dobro da altura.
  const { layout } = herdr('pane', 'layout', '--pane', base.pane_id);
  const [maior] = layout.panes.sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height);
  const lado = maior.rect.width > maior.rect.height * 2 ? 'right' : 'down';
  return herdr('pane', 'split', maior.pane_id, '--direction', lado, '--cwd', cwd, '--no-focus').pane;
}

/** Abre e anota antes de usar: se cair logo depois, `arrumar` ainda acha. */
function abrirAnotado(saida, lista, item, cwd) {
  const novo = mudarAbertos(saida, (abertos) => {
    const pane = abrirPane(saida, abertos, cwd);
    const anotado = { ...item, pane: pane.pane_id, terminal: pane.terminal_id };
    abertos[lista] = [...abertos[lista].filter((i) => i.nome !== item.nome), anotado];
    return anotado;
  });
  herdr('pane', 'rename', novo.pane, novo.nome);
  return novo;
}

/** Fecha se ainda é o pane que abrimos. Devolve um aviso, ou null. */
function fecharPane({ nome, pane, terminal }) {
  const atual = pegar('pane', pane);
  if (!atual) return null;
  if (atual.terminal_id !== terminal && atual.label !== nome) return `o pane ${pane} já não é o "${nome}": não fechei`;
  herdr('pane', 'close', pane);
  return null;
}

// ---------- agentes ----------

/** Escreve o pedido de um agente. O texto do passo sai da execução, sem ninguém reescrever. */
function pedido(saida, { passo, volta = '1', pasta, ler: arquivos = [], nota }) {
  const { fluxo, entradas } = lerJson(join(saida, 'execucao.json'));
  const achado = fluxo.passos.find((p) => p.id === passo);
  if (!achado) throw new Error(`o passo "${passo}" não existe neste fluxo`);
  if (!pasta) throw new Error(USO);
  pasta = resolve(pasta);
  const faltam = arquivos.filter((a) => !existsSync(a));
  if (faltam.length) throw new Error(`não existe: ${faltam.join(', ')}`);
  const preenchidas = Object.entries(entradas).filter(([, v]) => v !== '' && v !== null).map(([n, v]) => `- ${n}: ${v}`);
  const fim = join(pasta, `fim-${passo}-${volta}.md`);
  const partes = [
    `# ${achado.rotulo}, volta ${volta}`,
    `Pasta de saída: ${saida}\nSua pasta: ${pasta}`,
    `## Entradas\n\n${preenchidas.join('\n') || 'Nenhuma.'}`,
    nota && `## O que a pessoa disse\n\n${nota}`,
    `## O que fazer\n\n${achado.texto}`,
    arquivos.length && `## Arquivos para ler\n\n${arquivos.map((a) => `- ${resolve(a)}`).join('\n')}`,
    `## Ao terminar\n\nDepois de tudo pronto, escreva a sua resposta final em ${fim} e pare. Esse arquivo diz que você acabou: não o crie antes.\n\nSe faltar algo que impede o trabalho, não crie esse arquivo. Pergunte na resposta e pare.`,
  ];
  mkdirSync(pasta, { recursive: true });
  const arquivo = join(pasta, `pedido-${passo}-${volta}.md`);
  writeFileSync(arquivo, `${partes.filter(Boolean).join('\n\n')}\n`);
  console.log(`PEDIDO ${arquivo}`);
  return 0;
}

async function agente(saida, referencia, { passo, volta = '1', pasta, cwd = process.cwd() }) {
  if (!comHerdr()) throw new Error('sem herdr: use subagentes, como diz o references/executar.md');
  if (!/^[\w-]+:[\w-]+$/.test(referencia) || !passo || !pasta) throw new Error(USO);
  pasta = resolve(pasta);
  const arquivoDoPedido = join(pasta, `pedido-${passo}-${volta}.md`);
  const fim = join(pasta, `fim-${passo}-${volta}.md`);
  if (!existsSync(arquivoDoPedido)) throw new Error(`falta o pedido: ${arquivoDoPedido}`);
  if (existsSync(fim)) {
    console.log(`JÁ TERMINOU ${fim}`);
    return 0;
  }
  const repetido = lerAbertos(saida).agentes.find((a) => a.fim === fim && pegar('pane', a.pane));
  // Aberto e ainda sem o pedido: parou numa pergunta antes de começar. Agora a pessoa já respondeu.
  if (repetido?.enviado === false) return enviar(saida, repetido, arquivoDoPedido, 'ABERTO');
  if (repetido) throw new Error(`"${repetido.nome}" já está aberto para este pedido, no pane ${repetido.pane}. Se ele caiu, use "fechar" antes`);
  const { pacote, fluxo } = lerJson(join(saida, 'execucao.json'));
  const ficaAberto = Boolean(fluxo.passos.find((p) => p.id === passo)?.fica_aberto);

  // Quem fica aberto recebe a volta seguinte na mesma conversa, sem perder o que já sabe.
  const anterior = ficaAberto && lerAbertos(saida).agentes.find((a) => a.passo === passo && a.agente === referencia && pegar('agent', a.nome));
  if (anterior) {
    mudarAbertos(saida, (abertos) => {
      Object.assign(abertos.agentes.find((a) => a.nome === anterior.nome), { volta: Number(volta), fim, enviado: false });
    });
    return enviar(saida, anterior, arquivoDoPedido, 'CONTINUA');
  }

  // O herdr pede nome único, começando por letra e com até 32 caracteres.
  const curto = referencia.split(':')[1].toLowerCase();
  const chave = createHash('sha1').update(fim).digest('hex').slice(0, 6);
  const nome = `${curto.replace(/^[^a-z]+/, '').slice(0, 24) || 'agente'}-${chave}`;
  const aberto = abrirAnotado(saida, 'agentes', {
    nome, passo, volta: Number(volta), agente: referencia, fim, enviado: false, ...(ficaAberto && { fica_aberto: true }),
  }, cwd);
  try {
    herdr('agent', 'start', nome, '--kind', 'claude', '--pane', aberto.pane, '--timeout', '60000', '--',
      '--plugin-dir', join(saida, 'definicao', pacote), '--agent', referencia, '--add-dir', saida);
  } catch (erro) {
    if (erro.codigo !== 'agent_not_ready') throw erro;
    // Pasta nunca aberta pelo Claude, como uma worktree nova, pergunta se pode confiar. Quem responde é a pessoa.
    console.log(`PERGUNTOU ${nome} pane ${aberto.pane}: pede uma resposta antes de começar, como confiar na pasta. Depois que a pessoa responder no pane, rode este mesmo comando de novo`);
    return 2;
  }
  return enviar(saida, aberto, arquivoDoPedido, 'ABERTO');
}

/** Manda o pedido. Esperar "working" prova que foi enviado, e não só digitado. */
function enviar(saida, item, arquivoDoPedido, aviso) {
  // Se o start parou numa pergunta, o agente está no pane, mas sem o nome.
  if (!pegar('agent', item.nome)) herdr('agent', 'rename', item.pane, item.nome);
  herdr('agent', 'prompt', item.nome, `Leia ${arquivoDoPedido} e faça o que ele pede.`, '--wait', '--until', 'working', '--timeout', '20000');
  mudarAbertos(saida, (abertos) => {
    const anotado = abertos.agentes.find((a) => a.nome === item.nome);
    if (anotado) anotado.enviado = true;
  });
  console.log(`${aviso} ${item.nome} pane ${item.pane}`);
  return 0;
}

/** Os pedidos (pelo arquivo de fim) que já foram avisados numa vigia anterior. Rearmar o Monitor não repete o aviso. */
function jaAvisados(saida) {
  const log = join(saida, 'eventos.log');
  if (!existsSync(log)) return new Set();
  const linhas = readFileSync(log, 'utf8').split('\n');
  return new Set(linhas.map((l) => /^\S+ (?:TERMINOU \S+ |CAIU .* sem )(\S+)$/.exec(l)?.[1]).filter(Boolean));
}

/**
 * Fecha quem terminou, se ainda resta outro pane do fluxo: o último segura a aba até o passo
 * seguinte abrir os seus. Quem fica aberto entre as voltas só fecha no arrumar.
 */
function fecharSeSobraOutro(saida, nome) {
  const { agentes, servidores } = lerAbertos(saida);
  const item = agentes.find((a) => a.nome === nome);
  if (!item || item.fica_aberto || agentes.length + servidores.length < 2) return;
  try {
    const aviso = fecharPane(item);
    if (aviso) return console.log(`NÃO FECHEI ${nome}: ${aviso}`);
    tirar(saida, 'agentes', nome);
    console.log(`FECHADO ${nome}`);
  } catch (erro) {
    // Erro do herdr não quer dizer que o pane sumiu: fica anotado para o arrumar.
    console.log(`NÃO FECHEI ${nome}: ${erro.message.split('\n')[0]}`);
  }
}

/**
 * Uma linha por mudança que pede ação. Sai quando não há mais ninguém trabalhando, ou ao
 * passar do limite, antes de o Monitor vencer: aí diz quem ainda trabalha, para rearmar.
 */
async function vigiar(saida) {
  const intervalo = ms('FLUXO_INTERVALO_MS', 3000);
  const paciencia = ms('FLUXO_PACIENCIA_MS', 20000);
  const limite = Date.now() + ms('FLUXO_VIGIA_MS', 28 * 60000);
  const avisados = jaAvisados(saida);
  const vistos = new Map();
  let falhas = 0;
  for (;;) {
    const agentes = lerAbertos(saida).agentes;
    const ativos = [];
    for (const { nome, pane, fim, enviado } of agentes) {
      // Um agente que fica aberto atende um pedido por volta: o que conta é o arquivo de fim.
      const visto = vistos.get(fim) ?? { desde: Date.now(), estado: null, avisou: null, sumiu: 0, acabou: avisados.has(fim) };
      vistos.set(fim, visto);
      if (visto.acabou) continue;
      const avisar = (evento, resto) => {
        if (visto.avisou === evento) return;
        visto.avisou = evento;
        const linha = `${evento} ${nome} ${resto}`;
        console.log(linha);
        appendFileSync(join(saida, 'eventos.log'), `${new Date().toISOString()} ${linha}\n`);
      };
      if (enviado === false) {
        avisar('PERGUNTOU', `pane ${pane}, antes de começar: depois da resposta, rode "agente" de novo`);
        ativos.push(nome);
        continue;
      }
      let atual;
      try {
        atual = pegar('agent', nome);
        falhas = 0;
      } catch (erro) {
        if (++falhas === 5) console.log(`HERDR NÃO RESPONDE ${erro.message.split('\n')[0]}`);
        ativos.push(nome);
        continue;
      }
      if (!atual) {
        // Terminar e fechar o Claude é fim normal. Sem o arquivo de fim, caiu.
        if (existsSync(fim)) avisar('TERMINOU', fim);
        else if (++visto.sumiu < 2) {
          ativos.push(nome);
          continue;
        } else avisar('CAIU', `pane ${pane}, sem ${fim}`);
        visto.acabou = true;
        continue;
      }
      visto.sumiu = 0;
      const estado = atual.agent_status;
      if (estado !== visto.estado) Object.assign(visto, { estado, desde: Date.now() });
      if (estado === 'working') visto.avisou = null;
      const parado = estado === 'idle' || estado === 'done';
      if (parado && existsSync(fim)) {
        avisar('TERMINOU', fim);
        visto.acabou = true;
        fecharSeSobraOutro(saida, nome);
        continue;
      }
      ativos.push(nome);
      if (estado === 'blocked') avisar('PERGUNTOU', `pane ${pane}`);
      // Entre dois turnos o agente fica parado por instantes. Só vale parado de verdade.
      else if (estado !== 'working' && Date.now() - visto.desde >= paciencia) avisar('PAROU', `pane ${pane}, sem ${fim}`);
    }
    if (!ativos.length) {
      console.log('NINGUÉM TRABALHANDO');
      return 0;
    }
    if (Date.now() >= limite) {
      console.log(`AINDA TRABALHANDO ${ativos.join(' ')}`);
      return 0;
    }
    await esperar(intervalo);
  }
}

function fechar(saida, nomes) {
  let codigo = 0;
  for (const nome of nomes) {
    const item = lerAbertos(saida).agentes.find((a) => a.nome === nome);
    const aviso = item ? fecharPane(item) : `não abri "${nome}" nesta execução`;
    if (aviso) {
      console.error(`✗ ${aviso}`);
      codigo = 1;
    } else {
      tirar(saida, 'agentes', nome);
      console.log(`FECHADO ${nome}`);
    }
  }
  return codigo;
}

// ---------- servidor ----------

async function responde(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000), redirect: 'manual' });
    return true;
  } catch {
    return false;
  }
}

/** Quem escuta na porta: [{ local, pid }]. */
function escutando(porta) {
  try {
    if (process.platform === 'darwin') {
      const texto = execFileSync('lsof', ['-nP', `-iTCP:${porta}`, '-sTCP:LISTEN', '-Fpn'], { encoding: 'utf8' });
      let pid = null;
      return texto.split('\n').flatMap((l) => {
        if (l.startsWith('p')) pid = Number(l.slice(1));
        return l.startsWith('n') ? [{ local: l.slice(1), pid }] : [];
      });
    }
    return execFileSync('ss', ['-ltnpH', `sport = :${porta}`], { encoding: 'utf8' }).split('\n').filter(Boolean)
      .map((l) => ({ local: l.trim().split(/\s+/)[3], pid: Number(/pid=(\d+)/.exec(l)?.[1]) || null }));
  } catch {
    return [];
  }
}

// ---------- cópia do app ----------

/** Cópia parada do app, com o que ainda não foi para commit, para revisar enquanto alguém edita. Não toca no repositório. */
function copia(saida, projeto) {
  projeto = realpathSync(projeto);
  const destino = join(saida, 'copia');
  if (existsSync(destino)) throw new Error(`a cópia já existe: ${destino}`);
  const git = (args, cwd = projeto, env = {}) => execFileSync('git', args, {
    cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', ...env },
  });
  let raiz;
  try {
    raiz = git(['rev-parse', '--show-toplevel']).trim();
  } catch {
    throw new Error(`${projeto} está fora de git: não sei o que copiar. Revise o app no ar`);
  }
  const caminho = (nome) => resolve(raiz, git(['rev-parse', '--git-path', nome], raiz).trim());
  // Índice e objetos à parte: o "add" daqui não aparece no repositório de quem está trabalhando.
  const apoio = join(saida, 'copia.git');
  mkdirSync(join(apoio, 'objetos'), { recursive: true });
  const indice = join(apoio, 'indice');
  if (existsSync(caminho('index'))) cpSync(caminho('index'), indice);
  const env = { GIT_INDEX_FILE: indice, GIT_OBJECT_DIRECTORY: join(apoio, 'objetos'), GIT_ALTERNATE_OBJECT_DIRECTORIES: caminho('objects') };
  try {
    git(['add', '-A'], raiz, env);
    git(['checkout-index', '-a', `--prefix=${destino}/`], raiz, env);
    // Fora do git, o app só precisa das dependências e do .env. O .env vira atalho: não se copia segredo.
    for (const item of git(['ls-files', '-o', '-i', '--exclude-standard', '--directory', '-z'], raiz).split('\0').filter(Boolean)) {
      const nome = basename(item);
      const [de, para] = [join(raiz, item), join(destino, item)];
      if (nome !== 'node_modules' && !/^\.env(\.|$)/.test(nome)) continue;
      mkdirSync(dirname(para), { recursive: true });
      if (nome !== 'node_modules') symlinkSync(de, para);
      else copiarDependencias(de.replace(/\/$/, ''), para.replace(/\/$/, ''));
    }
  } catch (erro) {
    rmSync(destino, { recursive: true, force: true });
    throw new Error(`não consegui copiar o app: ${erro.stderr || erro.message}`);
  } finally {
    rmSync(apoio, { recursive: true, force: true });
  }
  const mudados = git(['status', '--porcelain'], raiz).split('\n').filter(Boolean);
  let commit = 'nenhum';
  try {
    commit = git(['log', '-1', '--format=%h %s'], raiz).trim();
  } catch { /* repositório sem commit */ }
  const revisado = join(saida, 'revisado.md');
  writeFileSync(revisado, `# O que foi revisado

- App: ${projeto}
- Branch: ${git(['branch', '--show-current'], raiz).trim() || 'nenhuma'}
- Commit: ${commit}
- Copiado em: ${new Date().toISOString()}
- Sem commit na hora da cópia: ${mudados.length || 'nada'}
${mudados.map((m) => `  - \`${m}\``).join('\n')}
`);
  console.log(`COPIA ${join(destino, relative(raiz, projeto))}\nREVISADO ${revisado}`);
  return 0;
}

/** Ligação direta em vez de cópia, quando o disco deixa. O cache do servidor fica de fora, para os dois não dividirem um só. */
function copiarDependencias(de, para) {
  try {
    execFileSync('cp', ['-al', de, para], { stdio: 'ignore' });
  } catch {
    rmSync(para, { recursive: true, force: true });
    execFileSync('cp', ['-a', de, para], { stdio: ['ignore', 'ignore', 'pipe'] });
  }
  for (const cache of ['.vite', '.cache', '.astro']) rmSync(join(para, cache), { recursive: true, force: true });
}

// ---------- processos ----------

// A hora em que o processo nasceu distingue o nosso de outro que herdou o número.
function nascimento(pid) {
  try {
    return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim() || null;
  } catch {
    return null;
  }
}

const vivo = ({ pid, nasceu }) => Boolean(pid && nasceu && nascimento(pid) === nasceu);

async function servidor(saida, url, comando, { cwd = process.cwd() }) {
  const alvo = new URL(url);
  if (alvo.hostname !== '127.0.0.1' || !alvo.port) throw new Error('o servidor do fluxo só abre em http://127.0.0.1:<porta>');
  if (escutando(alvo.port).length || await responde(url)) {
    throw new Error(`já tem algo na porta ${alvo.port}. Se for o app, use sem abrir outro. Se não, escolha outra porta`);
  }
  const nome = `servidor-${alvo.port}`;
  // Um servidor nosso que caiu pode ter deixado o pane aberto.
  const antigo = lerAbertos(saida).servidores.find((s) => s.nome === nome);
  if (antigo) {
    const aviso = await fecharServidor(antigo);
    if (aviso) throw new Error(aviso);
    tirar(saida, 'servidores', nome);
  }
  let item;
  if (comHerdr()) {
    item = abrirAnotado(saida, 'servidores', { nome, url, comando, cwd, processos: [] }, cwd);
    herdr('pane', 'run', item.pane, comando);
  } else {
    const registro = openSync(join(saida, `${nome}.log`), 'a');
    const filho = spawn('sh', ['-c', comando], { cwd, detached: true, stdio: ['ignore', registro, registro] });
    await new Promise((ok, falhou) => filho.once('spawn', ok).once('error', falhou));
    filho.unref();
    item = { nome, url, comando, cwd, grupo: filho.pid, processos: [{ pid: filho.pid, nasceu: nascimento(filho.pid) }] };
    mudarAbertos(saida, (a) => a.servidores.push(item));
  }

  const limite = Date.now() + ms('FLUXO_SERVIDOR_MS', 90000);
  while (!await responde(url) && Date.now() < limite) await esperar(500);
  const ouvintes = escutando(alvo.port);
  const anotado = mudarAbertos(saida, (abertos) => {
    const achado = abertos.servidores.find((s) => s.nome === nome);
    for (const { pid } of ouvintes) {
      if (pid && !achado.processos.some((p) => p.pid === pid)) achado.processos.push({ pid, nasceu: nascimento(pid) });
    }
    return achado;
  });

  let motivo = null;
  if (!await responde(url)) motivo = `${url} não respondeu`;
  else if (!ouvintes.length) motivo = `não deu para conferir em que endereço a porta ${alvo.port} abriu`;
  else if (ouvintes.some((o) => !o.local.startsWith('127.0.0.1:'))) motivo = `o servidor abriu para fora: ${ouvintes.map((o) => o.local).join(', ')}. Diga 127.0.0.1 no comando`;
  if (motivo) {
    const fimDoTexto = comHerdr()
      ? execFileSync('herdr', ['pane', 'read', anotado.pane, '--source', 'recent-unwrapped', '--lines', '20'], { encoding: 'utf8' })
      : readFileSync(join(saida, `${nome}.log`), 'utf8').slice(-2000);
    const aviso = await fecharServidor(anotado);
    if (!aviso) tirar(saida, 'servidores', nome);
    throw new Error(`${motivo}. ${aviso ?? 'Fechei o servidor'}.\n${fimDoTexto.trim()}`);
  }
  console.log(`NO AR ${url} ${anotado.pane ? `pane ${anotado.pane}` : `processo ${anotado.grupo}`}`);
  return 0;
}

/** Fecha e sobe de novo um servidor que o fluxo abriu, com o mesmo comando. Serve para dado velho em cache. */
async function reiniciar(saida, url) {
  const item = lerAbertos(saida).servidores.find((s) => s.url === url);
  if (!item?.comando) throw new Error(`${url} não foi aberto por este fluxo: não reinicio. Peça à pessoa`);
  const aviso = await fecharServidor(item);
  if (aviso) throw new Error(aviso);
  tirar(saida, 'servidores', item.nome);
  return servidor(saida, url, item.comando, { cwd: item.cwd });
}

async function fecharServidor(item) {
  const sinal = (qual) => {
    const vivos = item.processos.filter(vivo);
    // O grupo só existe sem herdr, onde o servidor nasceu num grupo só dele.
    if (item.grupo && vivos.length) {
      try {
        process.kill(-item.grupo, qual);
      } catch { /* já saiu */ }
    }
    for (const { pid } of vivos) {
      try {
        process.kill(pid, qual);
      } catch { /* já saiu */ }
    }
  };
  let aviso = null;
  if (item.pane) aviso = fecharPane(item);
  sinal('SIGTERM');
  for (let i = 0; i < 20 && item.processos.some(vivo); i++) await esperar(250);
  sinal('SIGKILL');
  await esperar(100);
  if (item.processos.some(vivo)) return `o ${item.nome} não fechou`;
  return aviso;
}

// ---------- arrumar ----------

async function arrumar(saida) {
  const abertos = lerAbertos(saida);
  const avisos = [];
  for (const [lista, fecharItem] of [['agentes', fecharPane], ['servidores', fecharServidor]]) {
    for (const item of [...abertos[lista]]) {
      let aviso;
      try {
        aviso = await fecharItem(item);
      } catch (erro) {
        aviso = erro.message;
      }
      if (aviso) avisos.push(aviso);
      else tirar(saida, lista, item.nome);
    }
  }
  // A aba some com o último pane. Se sobrou, alguém abriu um pane nela, e ele não é nosso.
  for (const id of [...abertos.abas]) {
    try {
      if (pegar('tab', id)) avisos.push(`a aba ${id} tem pane que o fluxo não abriu: deixei aberta`);
      mudarAbertos(saida, (a) => {
        a.abas = a.abas.filter((aba) => aba !== id);
      });
    } catch (erro) {
      avisos.push(erro.message);
    }
  }
  // Com o servidor ainda de pé, a cópia fica: apagar embaixo dele só esconde o problema.
  if (!lerAbertos(saida).servidores.length) rmSync(join(saida, 'copia'), { recursive: true, force: true });
  avisos.forEach((a) => console.error(`✗ ${a}`));
  if (!avisos.length) console.log('ARRUMADO: nada do fluxo ficou aberto');
  return avisos.length ? 1 : 0;
}

// ---------- linha de comando ----------

async function principal(argumentos) {
  const opcoes = {};
  const livres = [];
  for (let i = 0; i < argumentos.length; i++) {
    const opcao = /^--(passo|volta|pasta|cwd|ler|nota)$/.exec(argumentos[i]);
    if (opcao?.[1] === 'ler') (opcoes.ler ??= []).push(argumentos[++i]);
    else if (opcao) opcoes[opcao[1]] = argumentos[++i];
    else livres.push(argumentos[i]);
  }
  const [comando, pasta, ...resto] = livres;
  if (!pasta) throw new Error(USO);
  const saida = resolve(pasta);
  if (comando === 'comecar' && resto.length === 2) return comecar(saida, ...resto);
  if (comando === 'sobras' && !resto.length) {
    const codigo = avisarSobras(saida);
    if (!codigo) console.log('SEM SOBRAS');
    return codigo;
  }
  if (!existsSync(join(saida, 'execucao.json'))) throw new Error(`${saida}: não tem execução. Rode "comecar" antes`);
  if (comando === 'situacao') return situacao(saida);
  if (comando === 'copia' && resto.length === 1) return copia(saida, resto[0]);
  if (comando === 'servidor' && resto.length === 2) return servidor(saida, ...resto, opcoes);
  if (comando === 'reiniciar' && resto.length === 1) return reiniciar(saida, resto[0]);
  if (comando === 'pedido') return pedido(saida, opcoes);
  if (comando === 'agente' && resto.length === 1) return agente(saida, resto[0], opcoes);
  if (comando === 'vigiar') return vigiar(saida);
  if (comando === 'fechar' && resto.length) return fechar(saida, resto);
  if (comando === 'arrumar') return arrumar(saida);
  throw new Error(USO);
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await principal(process.argv.slice(2));
  } catch (erro) {
    console.error(`✗ ${erro.message}`);
    process.exitCode = 1;
  }
}
