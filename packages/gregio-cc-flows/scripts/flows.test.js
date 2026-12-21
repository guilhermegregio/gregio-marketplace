import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FluxoInvalido, conferir, ler } from './flows.js';

const SCRIPT = fileURLToPath(new URL('./flows.js', import.meta.url));
const PACOTE = fileURLToPath(new URL('../', import.meta.url));
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const pastas = [];
after(() => pastas.forEach((p) => rmSync(p, { recursive: true, force: true })));

const BASE = `---
nome: exemplo
rotulo: Exemplo
para_que: Testar o leitor
entradas:
  - nome: quem
    descricao: Quem faz
    obrigatoria: false
    padrao: ""
  - nome: rapido
    descricao: Pula a revisão
    obrigatoria: false
    padrao: false
passos:
  - id: fazer
    rotulo: Fazer
    agentes: [a:feitor, $quem]
    fica_aberto: true
  - id: revisar
    rotulo: Revisar
    skill: b:olhar
    depende_de: [fazer]
    pula_se: rapido
    repete:
      volta_para: fazer
      enquanto: "sobrou: algo"
      maximo: 2
  - id: aprovar
    rotulo: Aprovar
    parada: A pessoa aprova
    depende_de: [revisar]
entrega:
  - O resultado
---

## fazer
Faça.

## revisar
Revise.

## aprovar
Aprove.
`;

function escrever(raiz, caminho, texto) {
  const arquivo = join(raiz, caminho);
  mkdirSync(dirname(arquivo), { recursive: true });
  writeFileSync(arquivo, texto);
  return arquivo;
}

// Marketplace de mentira. A pasta do pacote "b" tem outro nome, de propósito.
function montar(fluxo = BASE) {
  const raiz = mkdtempSync(join(tmpdir(), 'flows-'));
  pastas.push(raiz);
  const plugins = [{ name: 'a', source: './packages/a' }, { name: 'b', source: './packages/pasta-b' }];
  escrever(raiz, '.claude-plugin/marketplace.json', JSON.stringify({ plugins }));
  escrever(raiz, 'packages/a/agents/feitor.md', 'x');
  escrever(raiz, 'packages/pasta-b/skills/olhar/SKILL.md', 'x');
  escrever(raiz, 'packages/a/flows/exemplo.md', fluxo);
  return raiz;
}

function trocar(de, para) {
  assert.equal(BASE.split(de).length, 2, `"${de}" precisa aparecer uma vez na base`);
  return BASE.replace(de, () => para);
}

test('fluxo certo passa, com agente e skill de outros pacotes', () => {
  const raiz = montar();
  assert.deepEqual(conferir(raiz), { fluxos: [join('packages', 'a', 'flows', 'exemplo.md')], problemas: [] });

  const fluxo = ler(join(raiz, 'packages/a/flows/exemplo.md'));
  assert.deepEqual(fluxo.entradas[1], { nome: 'rapido', descricao: 'Pula a revisão', obrigatoria: false, padrao: false });
  assert.deepEqual(fluxo.passos[1], {
    id: 'revisar', rotulo: 'Revisar', tipo: 'skill', agentes: [], skill: 'b:olhar', parada: null,
    depende_de: ['fazer'], pula_se: 'rapido',
    repete: { volta_para: 'fazer', enquanto: 'sobrou: algo', maximo: 2 }, fica_aberto: false, texto: 'Revise.',
  });
  assert.equal(fluxo.passos[0].fica_aberto, true);
  assert.deepEqual(fluxo.passos.map((p) => p.tipo), ['agentes', 'skill', 'parada']);
});

const FALHAS = [
  ['agente não existe', 'a:feitor', 'a:sumido', /passo "fazer": agente "a:sumido" não existe/],
  ['pacote não existe', 'a:feitor', 'z:feitor', /pacote "z" não está no marketplace/],
  ['agente sem pacote', 'a:feitor', 'feitor', /agente "feitor" precisa ser "pacote:nome"/],
  ['agente de entrada que não existe', '$quem', '$outro', /entrada "outro", que não existe/],
  ['skill não existe', 'b:olhar', 'b:sumida', /passo "revisar": skill "b:sumida" não existe/],
  ['repetição sem limite', '      maximo: 2\n', '', /passo "revisar": repetição sem limite/],
  ['limite zero', 'maximo: 2', 'maximo: 0', /repetição sem limite/],
  ['volta para passo inexistente', 'volta_para: fazer', 'volta_para: nada', /volta para "nada", que não existe/],
  ['volta para passo que vem depois', 'volta_para: fazer', 'volta_para: aprovar', /volta para "aprovar", que não vem antes/],
  ['repetição sem condição', '      enquanto: "sobrou: algo"\n', '', /obrigatório "enquanto"/],
  ['círculo', '[a:feitor, $quem]\n', '[a:feitor]\n    depende_de: [aprovar]\n', /passos em círculo: fazer > aprovar > revisar > fazer/],
  ['depende de id inexistente', 'depende_de: [revisar]', 'depende_de: [nada]', /passo "aprovar": depende de "nada", que não existe/],
  ['id repetido', 'id: aprovar', 'id: fazer', /passo "fazer": id repetido/],
  ['falta campo do fluxo', 'para_que: Testar o leitor\n', '', /obrigatório "para_que"/],
  ['falta a entrega', 'entrega:\n  - O resultado\n', '', /obrigatório "entrega"/],
  ['falta o id', '  - id: aprovar\n    rotulo', '  - rotulo', /passo 3: falta o campo obrigatório "id"/],
  ['falta o rótulo do passo', '    rotulo: Revisar\n', '', /passo "revisar": falta o campo obrigatório "rotulo"/],
  ['passo sem tipo', '    parada: A pessoa aprova\n', '', /passo "aprovar": precisa de um, e só um/],
  ['passo com dois tipos', 'parada: A pessoa aprova', 'parada: A pessoa aprova\n    skill: b:olhar', /passo "aprovar": precisa de um, e só um/],
  ['entrada sem padrão', '    padrao: ""\n', '', /entrada "quem": não é obrigatória e não diz o "padrao"/],
  ['pula_se sem entrada de sim ou não', 'pula_se: rapido', 'pula_se: quem', /"pula_se" precisa/],
  ['fica_aberto que não é sim ou não', 'fica_aberto: true', 'fica_aberto: sempre', /"fica_aberto" precisa ser true ou false/],
  ['fica_aberto sem agentes', 'skill: b:olhar\n', 'skill: b:olhar\n    fica_aberto: true\n', /passo "revisar": "fica_aberto" precisa/],
  ['passo sem explicação', '## aprovar', '## outro', /passo "aprovar": falta a explicação/],
  ['campo desconhecido', 'depende_de: [revisar]', 'dependede: [revisar]', /campo desconhecido "dependede"/],
  ['nome diferente do arquivo', 'nome: exemplo', 'nome: outro', /diferente do nome do arquivo/],
  ['YAML fora do aceito', 'para_que: Testar o leitor', 'para_que: |', /linha 4: valor não aceito/],
  ['dois pontos sem aspas', 'para_que: Testar o leitor', 'para_que: Testar: tudo', /linha 4: texto com ":" precisa de aspas/],
  ['recuo errado', '    rotulo: Fazer', '      rotulo: Fazer', /linha 16: recuo errado/],
  ['sem cabeçalho', '---\nnome', 'nome', /falta o cabeçalho/],
];

for (const [titulo, de, para, motivo] of FALHAS) {
  test(`falha: ${titulo}`, () => {
    const { problemas } = conferir(montar(trocar(de, para)));
    assert.ok(problemas.some((p) => motivo.test(p.motivo)), JSON.stringify(problemas));
    assert.ok(problemas.every((p) => p.arquivo === join('packages', 'a', 'flows', 'exemplo.md')));
  });
}

test('falha: pacote do fluxo fora do marketplace', () => {
  const raiz = montar();
  escrever(raiz, 'packages/c/flows/exemplo.md', BASE);
  assert.match(conferir(raiz).problemas[0].motivo, /pacote "c" não está no marketplace/);
});

test('ler junta todos os motivos num erro só', () => {
  const raiz = montar(trocar('    rotulo: Revisar\n', '').replace('id: aprovar', 'id: fazer'));
  assert.throws(() => ler(join(raiz, 'packages/a/flows/exemplo.md')), (erro) => {
    assert.ok(erro instanceof FluxoInvalido);
    assert.equal(erro.problemas.length, 2);
    return true;
  });
});

test('aceita comentário, aspas, lista vazia e fim de linha do Windows', () => {
  const texto = trocar('rotulo: Exemplo', "rotulo: 'D''água' # nota")
    .replace('depende_de: [fazer]', 'depende_de: ["fazer"] # nota')
    .replace('agentes: [a:feitor, $quem]', 'agentes:\n    - a:feitor\n    - $quem\n    depende_de: []')
    .replaceAll('\n', '\r\n');
  const fluxo = ler(join(montar(texto), 'packages/a/flows/exemplo.md'));
  assert.equal(fluxo.rotulo, "D'água");
  assert.deepEqual(fluxo.passos[0].agentes, ['a:feitor', '$quem']);
  assert.deepEqual(fluxo.passos[1].depende_de, ['fazer']);
});

test('linha de comando: verde, vermelho e raiz errada', () => {
  assert.match(execFileSync('node', [SCRIPT, 'conferir', montar()], { encoding: 'utf8' }), /exemplo\.md/);
  const ruim = spawnSync('node', [SCRIPT, 'conferir', montar(trocar('a:feitor', 'a:sumido'))], { encoding: 'utf8' });
  assert.equal(ruim.status, 1);
  assert.match(ruim.stderr, /exemplo\.md: passo "fazer": agente "a:sumido"/);
  const vazia = spawnSync('node', [SCRIPT, 'conferir', tmpdir()], { encoding: 'utf8' });
  assert.equal(vazia.status, 1);
  assert.match(vazia.stderr, /marketplace\.json: não existe/);
});

test('o marketplace real passa, com o revisar-ux', () => {
  const { fluxos, problemas } = conferir(RAIZ);
  assert.deepEqual(problemas, []);
  assert.ok(fluxos.some((f) => f.endsWith('revisar-ux.md')));
});

test('o exemplo do formato.md é válido', () => {
  const exemplo = /```markdown\n([\s\S]*?)\n```/.exec(readFileSync(join(PACOTE, 'references/formato.md'), 'utf8'))[1];
  const raiz = montar();
  assert.equal(ler(escrever(raiz, 'revisar-texto.md', exemplo)).passos.length, 3);
});

test('revisores: regras comuns iguais, até 80 linhas e sem Edit', () => {
  const textos = ['tarefas', 'navegacao', 'design', 'celular', 'consolidador']
    .map((n) => readFileSync(join(PACOTE, `agents/ux-${n}.md`), 'utf8'));
  const comuns = textos.slice(0, 4).map((t) => t.slice(t.indexOf('## Regras comuns')));
  assert.ok(comuns[0].length > 500);
  assert.equal(new Set(comuns).size, 1);
  for (const texto of textos) {
    assert.ok(texto.trimEnd().split('\n').length <= 80);
    assert.match(texto, /^tools: Read, Write, Bash$/m);
  }
});
