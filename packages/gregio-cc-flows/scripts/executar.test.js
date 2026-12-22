import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./executar.js', import.meta.url));
const FLUXO = fileURLToPath(new URL('../flows/revisar-ux.md', import.meta.url));
const pastas = [];
after(() => pastas.forEach((p) => rmSync(p, { recursive: true, force: true })));

// Um herdr de mentira. O estado fica num JSON que o teste lê e muda.
const FALSO = `#!/usr/bin/env node
const fs = require('node:fs');
const arquivo = process.env.HERDR_FALSO;
const e = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
const [a, b, ...r] = process.argv.slice(2);
const opcao = (n) => r[r.indexOf(n) + 1];
const sair = (result) => { fs.writeFileSync(arquivo, JSON.stringify(e)); console.log(JSON.stringify({ result })); process.exit(0); };
const falhar = (code) => { console.error(JSON.stringify({ error: { code } })); process.exit(1); };
const novo = (tab_id) => { const n = ++e.n; const p = { pane_id: 'w1:p' + n, terminal_id: 't' + n, tab_id }; e.panes.push(p); return p; };
e.chamadas.push([a, b, ...r]);
if (e.fora) falhar('server_unavailable');
const pane = e.panes.find((p) => p.pane_id === r[0]);
const agente = e.panes.find((p) => p.agente === r[0]);
if (a === 'tab' && b === 'create') { const tab_id = 'w1:t' + ++e.n; sair({ tab: { tab_id }, root_pane: novo(tab_id) }); }
if (a === 'tab' && b === 'get') e.panes.some((p) => p.tab_id === r[0]) ? sair({ tab: { tab_id: r[0] } }) : falhar('tab_not_found');
if (a === 'pane' && b === 'list') sair({ panes: e.panes });
if (a === 'pane' && b === 'layout') { const t = e.panes.find((p) => p.pane_id === opcao('--pane')).tab_id; sair({ layout: { panes: e.panes.filter((p) => p.tab_id === t).map((p) => ({ pane_id: p.pane_id, rect: { width: 100, height: 30 } })) } }); }
if (a === 'agent' && b === 'start') { const p = e.panes.find((x) => x.pane_id === opcao('--pane')); if (e.pergunta) { p.semNome = true; fs.writeFileSync(arquivo, JSON.stringify(e)); falhar('agent_not_ready'); } p.agente = r[0]; p.status = 'idle'; sair({}); }
if (a === 'agent' && b === 'rename') { const p = e.panes.find((x) => x.pane_id === r[0] && x.semNome); if (!p) falhar('agent_not_found'); p.agente = r[1]; p.status = 'idle'; delete p.semNome; sair({}); }
if (a === 'agent' && !agente) falhar('agent_not_found');
if (a === 'agent' && b === 'get') sair({ agent: { agent_status: agente.status } });
if (a === 'agent' && b === 'prompt') { agente.status = 'working'; sair({}); }
if (!pane) falhar('pane_not_found');
if (b === 'split') sair({ pane: novo(pane.tab_id) });
if (b === 'get') sair({ pane });
if (b === 'rename') { pane.label = r[1]; sair({}); }
if (b === 'close') { e.panes = e.panes.filter((p) => p !== pane); sair({}); }
sair({});
`;

function montar(entradas = { endereco: 'http://127.0.0.1:1/', so_revisar: true }) {
  const raiz = mkdtempSync(join(tmpdir(), 'executar-'));
  pastas.push(raiz);
  const saida = join(raiz, 'saida');
  const estado = join(raiz, 'herdr.json');
  mkdirSync(join(raiz, 'bin'));
  mkdirSync(saida);
  writeFileSync(join(raiz, 'bin', 'herdr'), FALSO);
  chmodSync(join(raiz, 'bin', 'herdr'), 0o755);
  // Um pane de outra pessoa, que nunca pode ser tocado.
  writeFileSync(estado, JSON.stringify({ n: 0, chamadas: [], panes: [{ pane_id: 'w9:p1', terminal_id: 'alheio', tab_id: 'w9:t1' }] }));
  writeFileSync(join(saida, 'entradas.json'), JSON.stringify(entradas));
  const env = {
    ...process.env, PATH: `${join(raiz, 'bin')}:${process.env.PATH}`, HERDR_FALSO: estado, HERDR_ENV: '1',
    HERDR_WORKSPACE_ID: 'w1', FLUXO_INTERVALO_MS: '30', FLUXO_PACIENCIA_MS: '100', FLUXO_SERVIDOR_MS: '4000',
  };
  const t = {
    saida,
    env,
    rodar: (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env }),
    comecar: () => t.rodar('comecar', saida, FLUXO, join(saida, 'entradas.json')),
    herdr: () => JSON.parse(readFileSync(estado, 'utf8')),
    mudar: (f) => { const e = t.herdr(); f(e); writeFileSync(estado, JSON.stringify(e)); },
    abertos: () => JSON.parse(readFileSync(join(saida, 'abertos.json'), 'utf8')),
    pedir: (pasta, passo = 'revisar') => {
      mkdirSync(join(saida, pasta), { recursive: true });
      writeFileSync(join(saida, pasta, `pedido-${passo}-1.md`), 'x');
      return ['agente', saida, `gregio-cc-flows:ux-${pasta}`, '--passo', passo, '--pasta', join(saida, pasta)];
    },
  };
  return t;
}

const passou = (r) => assert.equal(r.status, 0, r.stderr);

test('comecar preenche os padrões, copia a definição e não recomeça', () => {
  const t = montar();
  const r = t.comecar();
  passou(r);
  const s = JSON.parse(r.stdout);
  assert.equal(s.entradas.projeto, '');
  assert.equal(s.entradas.pasta_saida, t.saida);
  assert.deepEqual(s.passos.filter((p) => p.pulado).map((p) => p.id), ['corrigir', 'conferir', 'entregar']);
  assert.ok(existsSync(join(t.saida, 'definicao/gregio-cc-flows/agents/ux-tarefas.md')));

  writeFileSync(join(t.saida, 'entradas.json'), '{}');
  t.pedir('tarefas');
  t.pedir('design');
  writeFileSync(join(t.saida, 'design/fim-revisar-1.md'), 'x');
  const de_novo = t.comecar();
  passou(de_novo);
  const situacao = JSON.parse(de_novo.stdout.slice(de_novo.stdout.indexOf('{')));
  assert.deepEqual(situacao.terminados, [join(t.saida, 'design/fim-revisar-1.md')]);
  assert.deepEqual(situacao.sem_fim, [join(t.saida, 'tarefas/pedido-revisar-1.md')]);
});

test('comecar recusa entrada que falta, desconhecida ou de tipo errado', () => {
  const r = montar({ so_revisar: 'sim', cor: 'azul' }).comecar();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /obrigatória "endereco"/);
  assert.match(r.stderr, /"cor" não existe/);
  assert.match(r.stderr, /"so_revisar" precisa ser true ou false/);
});

test('pedido leva o texto do passo, as entradas preenchidas e o arquivo de fim', () => {
  const t = montar();
  t.comecar();
  const pasta = join(t.saida, 'tarefas');
  const args = ['pedido', t.saida, '--passo', 'revisar', '--pasta', pasta];
  passou(t.rodar(...args, '--ler', join(t.saida, 'entradas.json'), '--nota', 'dados de teste'));
  const texto = readFileSync(join(pasta, 'pedido-revisar-1.md'), 'utf8');
  for (const parte of ['so_revisar: true', 'dados de teste', 'Os quatro rodam juntos', join(pasta, 'fim-revisar-1.md'), 'entradas.json']) {
    assert.ok(texto.includes(parte), parte);
  }
  assert.ok(!texto.includes('projeto'), 'entrada vazia não entra');
  assert.match(t.rodar(...args, '--ler', join(t.saida, 'nada.md')).stderr, /não existe/);
  assert.match(t.rodar('pedido', t.saida, '--passo', 'xis', '--pasta', pasta).stderr, /"xis" não existe/);
});

test('uma aba, um pane por agente, mesmo abrindo juntos', async () => {
  const t = montar();
  t.comecar();
  const abrir = ['tarefas', 'design', 'celular'].map((p) => t.pedir(p));
  await Promise.all(abrir.map((args) => new Promise((ok, falhou) => {
    spawn(process.execPath, [SCRIPT, ...args], { env: t.env, stdio: 'ignore' }).on('exit', (c) => (c ? falhou(new Error(`saiu ${c}`)) : ok()));
  }))).catch(() => { /* o herdr de mentira não aguenta escrita junta; o que importa é o que foi anotado */ });
  const { abas, agentes } = t.abertos();
  assert.equal(abas.length, 1);
  assert.equal(agentes.length, 3);
  assert.equal(new Set(agentes.map((a) => a.nome)).size, 3);
  assert.ok(agentes.every((a) => /^[a-z][a-z0-9_-]{0,31}$/.test(a.nome)));
});

test('agente não abre duas vezes, nem depois de terminar', () => {
  const t = montar();
  t.comecar();
  const args = t.pedir('tarefas');
  passou(t.rodar(...args));
  assert.match(t.rodar(...args).stderr, /já está aberto/);
  writeFileSync(join(t.saida, 'tarefas/fim-revisar-1.md'), 'x');
  assert.match(t.rodar(...args).stdout, /JÁ TERMINOU/);
});

test('vigiar avisa quem terminou, perguntou, parou e caiu', async () => {
  const t = montar();
  t.comecar();
  for (const p of ['tarefas', 'design', 'celular']) passou(t.rodar(...t.pedir(p)));
  passou(t.rodar(...t.pedir('extra', 'juntar')));
  const [a, b, c, d] = t.abertos().agentes.map((x) => x.nome);
  writeFileSync(join(t.saida, 'tarefas/fim-revisar-1.md'), 'x');
  t.mudar((e) => {
    const de = (nome) => e.panes.find((p) => p.agente === nome);
    de(a).status = 'done';
    de(b).status = 'blocked';
    de(c).status = 'idle';
    delete de(d).agente;
  });
  const filho = spawn(process.execPath, [SCRIPT, 'vigiar', t.saida], { env: t.env });
  let texto = '';
  filho.stdout.on('data', (x) => { texto += x; });
  const ate = async (certo) => {
    for (let i = 0; i < 200 && !certo.test(texto); i++) await new Promise((ok) => { setTimeout(ok, 50); });
    assert.match(texto, certo);
  };
  await ate(new RegExp(`TERMINOU ${a}`));
  await ate(new RegExp(`PERGUNTOU ${b}`));
  await ate(new RegExp(`PAROU ${c}`));
  await ate(new RegExp(`CAIU ${d}`));
  assert.equal(texto.split('PERGUNTOU').length, 2, 'avisa uma vez só');
  await ate(new RegExp(`FECHADO ${a}`));
  assert.ok(!t.abertos().agentes.some((x) => x.nome === a), 'quem terminou sai dos abertos');
  assert.ok(!t.herdr().panes.some((p) => p.agente === a), 'e o pane dele fecha');
  writeFileSync(join(t.saida, 'design/fim-revisar-1.md'), 'x');
  writeFileSync(join(t.saida, 'celular/fim-revisar-1.md'), 'x');
  t.mudar((e) => e.panes.forEach((p) => { if (p.agente) p.status = 'idle'; }));
  assert.equal(await new Promise((ok) => { filho.on('exit', ok); }), 0);
  assert.match(texto, /NINGUÉM TRABALHANDO/);
});

test('vigiar rearmado não repete quem terminou, sai no limite e não fecha o último', async () => {
  const t = montar();
  t.comecar();
  for (const p of ['tarefas', 'design']) passou(t.rodar(...t.pedir(p)));
  const [a, b] = t.abertos().agentes.map((x) => x.nome);
  // Uma vigia anterior já avisou o fim de "a", mas ele ainda está aberto.
  writeFileSync(join(t.saida, 'tarefas/fim-revisar-1.md'), 'x');
  writeFileSync(join(t.saida, 'eventos.log'), `2026-01-01T00:00:00.000Z TERMINOU ${a} ${join(t.saida, 'tarefas/fim-revisar-1.md')}\n`);
  t.mudar((e) => { e.panes.find((p) => p.agente === a).status = 'idle'; });
  const vigiar = () => spawnSync(process.execPath, [SCRIPT, 'vigiar', t.saida], {
    encoding: 'utf8', env: { ...t.env, FLUXO_VIGIA_MS: '300' },
  });
  const r = vigiar();
  passou(r);
  assert.ok(!r.stdout.includes(`TERMINOU ${a}`), r.stdout);
  assert.match(r.stdout, new RegExp(`^AINDA TRABALHANDO ${b}$`, 'm'));

  // "b" termina sozinho: é o último aberto, então fica para segurar a aba.
  writeFileSync(join(t.saida, 'design/fim-revisar-1.md'), 'x');
  t.mudar((e) => { e.panes.find((p) => p.agente === b).status = 'idle'; });
  t.rodar('fechar', t.saida, a);
  const r2 = vigiar();
  passou(r2);
  assert.match(r2.stdout, new RegExp(`TERMINOU ${b}`));
  assert.match(r2.stdout, /NINGUÉM TRABALHANDO/);
  assert.ok(!r2.stdout.includes('FECHADO'), r2.stdout);
  assert.equal(t.abertos().agentes.length, 1);
});

test('editor fica aberto entre as voltas e recebe o pedido seguinte na mesma conversa', () => {
  const t = montar({ endereco: 'http://127.0.0.1:1/', so_revisar: false });
  t.comecar();
  passou(t.rodar(...t.pedir('tarefas')));
  mkdirSync(join(t.saida, 'editor'));
  writeFileSync(join(t.saida, 'editor/pedido-corrigir-1.md'), 'x');
  const abrir = ['agente', t.saida, 'gregio-cc-flows:ux-editor', '--passo', 'corrigir', '--pasta', join(t.saida, 'editor')];
  passou(t.rodar(...abrir));
  const editor = t.abertos().agentes.find((a) => a.passo === 'corrigir');
  assert.equal(editor.fica_aberto, true);

  // Termina a volta 1 com outro agente ainda aberto: mesmo assim não fecha.
  writeFileSync(join(t.saida, 'editor/fim-corrigir-1.md'), 'x');
  t.mudar((e) => { e.panes.find((p) => p.agente === editor.nome).status = 'idle'; });
  const r = spawnSync(process.execPath, [SCRIPT, 'vigiar', t.saida], { encoding: 'utf8', env: { ...t.env, FLUXO_VIGIA_MS: '300' } });
  assert.match(r.stdout, new RegExp(`TERMINOU ${editor.nome}`));
  assert.ok(!r.stdout.includes(`FECHADO ${editor.nome}`), r.stdout);

  // Volta 2: o mesmo agente, no mesmo pane, com o pedido novo.
  const panes = t.herdr().panes.length;
  writeFileSync(join(t.saida, 'editor/pedido-corrigir-2.md'), 'x');
  const continua = t.rodar(...abrir, '--volta', '2');
  passou(continua);
  assert.match(continua.stdout, new RegExp(`CONTINUA ${editor.nome}`));
  assert.equal(t.herdr().panes.length, panes);
  const depois = t.abertos().agentes.find((a) => a.nome === editor.nome);
  assert.equal(depois.volta, 2);
  assert.equal(depois.fim, join(t.saida, 'editor/fim-corrigir-2.md'));
  assert.ok(t.herdr().chamadas.some((c) => c[1] === 'prompt' && c[2] === editor.nome && c[3].includes('pedido-corrigir-2.md')));

  // O fim da volta 1 já foi avisado; o da volta 2 é novo.
  writeFileSync(join(t.saida, 'editor/fim-corrigir-2.md'), 'x');
  t.mudar((e) => { e.panes.find((p) => p.agente === editor.nome).status = 'idle'; });
  const r2 = spawnSync(process.execPath, [SCRIPT, 'vigiar', t.saida], { encoding: 'utf8', env: { ...t.env, FLUXO_VIGIA_MS: '300' } });
  assert.match(r2.stdout, /fim-corrigir-2\.md/);
  assert.ok(!r2.stdout.includes('fim-corrigir-1.md'), r2.stdout);
});

test('agente que pergunta antes de começar espera a pessoa e recebe o pedido depois', () => {
  const t = montar();
  t.comecar();
  t.mudar((e) => { e.pergunta = true; });
  const args = t.pedir('tarefas');
  const r = t.rodar(...args);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout, /PERGUNTOU .* rode este mesmo comando de novo/);
  const [item] = t.abertos().agentes;
  assert.equal(item.enviado, false);

  const vigia = spawnSync(process.execPath, [SCRIPT, 'vigiar', t.saida], { encoding: 'utf8', env: { ...t.env, FLUXO_VIGIA_MS: '200' } });
  assert.match(vigia.stdout, new RegExp(`PERGUNTOU ${item.nome} .*antes de começar`));
  assert.ok(!vigia.stdout.includes('CAIU'), vigia.stdout);

  // A pessoa respondeu no pane: o mesmo comando dá o nome e manda o pedido.
  t.mudar((e) => { e.pergunta = false; });
  const de_novo = t.rodar(...args);
  passou(de_novo);
  assert.match(de_novo.stdout, new RegExp(`ABERTO ${item.nome}`));
  assert.equal(t.abertos().agentes[0].enviado, true);
  assert.equal(t.herdr().panes.find((p) => p.pane_id === item.pane).status, 'working');
});

test('arrumar fecha o que abriu e deixa o que é dos outros', () => {
  const t = montar();
  t.comecar();
  passou(t.rodar(...t.pedir('tarefas')));
  passou(t.rodar(...t.pedir('design')));
  const [um, dois] = t.abertos().agentes;
  t.mudar((e) => {
    // A pessoa abriu um pane na aba do fluxo, e um dos ids passou a ser de outro terminal.
    e.panes.push({ pane_id: 'w1:p99', terminal_id: 'pessoa', tab_id: e.panes[1].tab_id });
    Object.assign(e.panes.find((p) => p.pane_id === dois.pane), { terminal_id: 'outro', label: 'outro' });
  });
  const r = t.rodar('arrumar', t.saida);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /já não é o/);
  assert.match(r.stderr, /tem pane que o fluxo não abriu/);
  assert.deepEqual(t.herdr().panes.map((p) => p.pane_id).sort(), ['w1:p99', dois.pane, 'w9:p1'].sort());
  assert.ok(!t.herdr().panes.some((p) => p.pane_id === um.pane));
});

test('execução esquecida é avisada na seguinte, e some depois de arrumada', () => {
  const t = montar();
  t.comecar();
  passou(t.rodar(...t.pedir('tarefas')));
  const nome = t.abertos().agentes[0].nome;
  const pasta = join(t.saida, '..');
  const outra = join(pasta, 'outra');
  mkdirSync(join(pasta, 'estragada'));
  writeFileSync(join(pasta, 'estragada', 'abertos.json'), '{');
  const r = t.rodar('comecar', outra, FLUXO, join(t.saida, 'entradas.json'));
  passou(r);
  assert.match(r.stderr, /^SOBROU .*saida: /);
  assert.ok(r.stderr.includes(nome));
  assert.equal(t.rodar('sobras', pasta).status, 1);
  passou(t.rodar('arrumar', t.saida));
  assert.match(t.rodar('sobras', pasta).stdout, /SEM SOBRAS/);
});

test('arrumar sem resposta do herdr guarda a anotação e fecha na vez seguinte', () => {
  const t = montar();
  t.comecar();
  passou(t.rodar(...t.pedir('tarefas')));
  t.mudar((e) => { e.fora = true; });
  assert.equal(t.rodar('arrumar', t.saida).status, 1);
  assert.equal(t.abertos().agentes.length, 1);
  assert.equal(t.abertos().abas.length, 1);
  t.mudar((e) => { e.fora = false; });
  passou(t.rodar('arrumar', t.saida));
  assert.deepEqual(t.herdr().panes.map((p) => p.pane_id), ['w9:p1']);
  assert.deepEqual(t.abertos(), { abas: [], agentes: [], servidores: [] });
});

async function portaLivre() {
  const s = createServer();
  await new Promise((ok) => { s.listen(0, '127.0.0.1', ok); });
  const { port } = s.address();
  await new Promise((ok) => { s.close(ok); });
  return port;
}
const comandoDoServidor = (porta, host) => `"${process.execPath}" -e "require('http').createServer((q,r)=>r.end('oi')).listen(${porta},'${host}')"`;
const noAr = (url) => fetch(url).then(() => true, () => false);

test('copia traz o que não foi para commit, não toca no repositório e some no arrumar', () => {
  const t = montar();
  t.comecar();
  const app = mkdtempSync(join(tmpdir(), 'app-'));
  pastas.push(app);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: app, encoding: 'utf8' });
  const por = (nome, texto) => { mkdirSync(dirname(join(app, nome)), { recursive: true }); writeFileSync(join(app, nome), texto); };
  git('init', '-q');
  por('.gitignore', 'node_modules\n.env\ndist\n');
  por('web/tela.html', 'antiga');
  por('web/velha.html', 'x');
  git('add', '-A');
  git('commit', '-qm', 'primeiro');
  por('web/tela.html', 'pela metade');
  por('web/nova.html', 'nova');
  rmSync(join(app, 'web/velha.html'));
  por('.env', 'NOME=1');
  por('dist/lixo', 'x');
  por('web/node_modules/dep/index.js', 'dep');
  por('web/node_modules/.vite/cache', 'x');
  const antes = [git('status', '--porcelain'), git('count-objects'), readFileSync(join(app, '.git/index')).toString('hex')];

  const r = t.rodar('copia', t.saida, join(app, 'web'));
  passou(r);
  const web = /^COPIA (.+)$/m.exec(r.stdout)[1];
  assert.equal(readFileSync(join(web, 'tela.html'), 'utf8'), 'pela metade');
  assert.ok(existsSync(join(web, 'nova.html')));
  assert.ok(!existsSync(join(web, 'velha.html')));
  assert.ok(existsSync(join(web, 'node_modules/dep/index.js')));
  assert.ok(!existsSync(join(web, 'node_modules/.vite')));
  assert.ok(lstatSync(join(web, '../.env')).isSymbolicLink());
  assert.ok(!existsSync(join(web, '../dist')));
  assert.match(readFileSync(join(t.saida, 'revisado.md'), 'utf8'), /primeiro[\s\S]*nova\.html/);
  assert.deepEqual([git('status', '--porcelain'), git('count-objects'), readFileSync(join(app, '.git/index')).toString('hex')], antes);
  assert.match(t.rodar('copia', t.saida, app).stderr, /já existe/);

  passou(t.rodar('arrumar', t.saida));
  assert.ok(!existsSync(join(t.saida, 'copia')));
  assert.equal(readFileSync(join(app, 'web/node_modules/dep/index.js'), 'utf8'), 'dep');
  assert.ok(existsSync(join(app, 'web/node_modules/.vite/cache')));
  assert.ok(existsSync(join(app, '.env')));
});

test('servidor sem herdr abre só em 127.0.0.1 e fecha no fim', async () => {
  const t = montar();
  t.env.HERDR_ENV = '0';
  t.comecar();
  const porta = await portaLivre();
  const url = `http://127.0.0.1:${porta}/`;
  passou(t.rodar('servidor', t.saida, url, comandoDoServidor(porta, '127.0.0.1')));
  assert.equal(await noAr(url), true);
  assert.match(t.rodar('servidor', t.saida, url, 'true').stderr, /já tem algo na porta/);
  passou(t.rodar('arrumar', t.saida));
  assert.equal(await noAr(url), false);
});

test('reiniciar troca só o servidor que o fluxo abriu', async () => {
  const t = montar();
  t.env.HERDR_ENV = '0';
  t.comecar();
  const porta = await portaLivre();
  const url = `http://127.0.0.1:${porta}/`;
  assert.match(t.rodar('reiniciar', t.saida, url).stderr, /não foi aberto por este fluxo/);
  passou(t.rodar('servidor', t.saida, url, comandoDoServidor(porta, '127.0.0.1')));
  const [antes] = t.abertos().servidores;
  passou(t.rodar('reiniciar', t.saida, url));
  assert.equal(await noAr(url), true);
  const depois = t.abertos().servidores;
  assert.equal(depois.length, 1);
  assert.notEqual(depois[0].grupo, antes.grupo);
  passou(t.rodar('arrumar', t.saida));
  assert.equal(await noAr(url), false);
});

test('servidor aberto para a rede é fechado na hora', async () => {
  const t = montar();
  t.env.HERDR_ENV = '0';
  t.comecar();
  const porta = await portaLivre();
  const url = `http://127.0.0.1:${porta}/`;
  const r = t.rodar('servidor', t.saida, url, comandoDoServidor(porta, '0.0.0.0'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /abriu para fora/);
  assert.equal(await noAr(url), false);
  assert.deepEqual(t.abertos().servidores, []);
  assert.match(t.rodar('servidor', t.saida, `http://0.0.0.0:${porta}/`, 'true').stderr, /só abre em/);
});
