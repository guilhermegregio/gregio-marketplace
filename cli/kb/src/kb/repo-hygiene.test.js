import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { composePreCommit, installPreCommit } from './repo-hygiene.js';
import { ENGINE_ROOT } from './paths.js';

const GRAPH = 'graphify-out/graph.json';
const TEMPLATE = readFileSync(join(ENGINE_ROOT, 'templates/repo-hygiene/pre-commit'), 'utf8');

// graphify de mentira: o grafo é o checksum dos .js do diretório de trabalho, então muda
// só quando o código muda. Conta as chamadas em $FAKE_CALLS.
const FAKE = `#!/bin/sh
echo "$PYTHONHASHSEED $GRAPHIFY_FORCE $*" >> "$FAKE_CALLS"
case "$FAKE_MODE" in
  fail) printf '{"meta' > ${GRAPH}; echo quebrou >&2; exit 3 ;;
  half) printf '{"meta' > ${GRAPH}; exit 0 ;;
  slow) printf '{"meta' > ${GRAPH}; sleep 30 & echo $! > "$FAKE_CALLS.child"; wait ;;
esac
printf '{"g":"%s"}\\n' "$(cat ./*.js 2>/dev/null | cksum)" > ${GRAPH}
`;

function which(cmd) {
  return process.env.PATH.split(delimiter).map(d => join(d, cmd)).find(existsSync);
}

function setup(t, { hook = null, tracked = true, install = true } = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'kb-graph-hook-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const repo = join(base, 'repo');
  const bin = join(base, 'bin');
  mkdirSync(join(repo, 'graphify-out'), { recursive: true });
  mkdirSync(bin);
  writeFileSync(join(bin, 'graphify'), FAKE, { mode: 0o755 });

  const env = {
    ...process.env, HOME: base, PATH: `${bin}${delimiter}${process.env.PATH}`,
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', FAKE_CALLS: join(base, 'calls'),
  };
  for (const k of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GRAPHIFY_SKIP_HOOK', 'KB_GRAPH_HOOK_TIMEOUT']) delete env[k];

  const ctx = {
    base, repo, bin, env,
    git: (...args) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(),
    commit: (args, extra = {}, cwd = repo) =>
      spawnSync('git', ['commit', '-qm', 'x', ...args], { cwd, env: { ...env, ...extra }, encoding: 'utf8' }),
    write: (f, c) => writeFileSync(join(repo, f), c),
    calls: () => (existsSync(env.FAKE_CALLS) ? readFileSync(env.FAKE_CALLS, 'utf8').trim().split('\n') : []),
    status: (cwd = repo) => execFileSync('git', ['status', '--porcelain'], { cwd, env, encoding: 'utf8' }),
    inHead: (cwd = repo) => execFileSync('git', ['show', '--name-only', '--format=', 'HEAD'], { cwd, env, encoding: 'utf8' }).trim().split('\n').sort(),
    hookPath: join(repo, '.git/hooks/pre-commit'),
  };

  ctx.git('init', '-q', '-b', 'main');
  ctx.git('config', 'user.email', 't@example.com');
  ctx.git('config', 'user.name', 't');
  ctx.write('a.js', 'a\n');
  ctx.write('b.js', 'b\n');
  ctx.write('README.md', 'oi\n');
  ctx.write('graphify-out/.gitignore', tracked ? '*\n!.gitignore\n!graph.json\n' : '*\n!.gitignore\n');
  execFileSync(join(bin, 'graphify'), ['update', '.'], { cwd: repo, env });
  ctx.git('add', '.');
  ctx.git('commit', '-qm', 'base');
  rmSync(env.FAKE_CALLS);
  if (hook !== null) {
    mkdirSync(dirname(ctx.hookPath), { recursive: true });
    writeFileSync(ctx.hookPath, hook, { mode: 0o755 });
  }
  ctx.ready = install
    ? installPreCommit(repo).then(r => assert.equal(r.ok, true, r.reason))
    : Promise.resolve();
  return ctx;
}

const headGraph = c => c.git('show', `HEAD:${GRAPH}`);
const diskGraph = c => readFileSync(join(c.repo, GRAPH), 'utf8').trim();

// O commit passou, com o código E o grafo novos, e nada sobrou.
function assertGraphCommitted(c, r, files) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.deepEqual(c.inHead(), [...files, GRAPH].sort());
  assert.equal(headGraph(c), diskGraph(c));
  assert.equal(c.status(), '');
  assert.deepEqual(readdirSync(join(c.repo, '.git')).filter(f => /kb-graph-hook\.\d/.test(f)), []);
}

// O commit passou, uma linha de aviso, grafo intacto no disco e fora do commit.
function assertFailedSafe(c, r, before, message) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
  assert.match(r.stderr, message);
  assert.deepEqual(c.inHead(), ['a.js']);
  assert.equal(diskGraph(c), before);
  assert.equal(c.status(), '');
}

test('commit normal: grafo entra no mesmo commit, determinístico e com force', async t => {
  const c = setup(t); await c.ready;
  c.write('a.js', 'novo\n');
  c.git('add', 'a.js');
  assertGraphCommitted(c, c.commit([]), ['a.js']);
  assert.deepEqual(c.calls(), ['0 1 update .']);
});

test('git commit -a', async t => {
  const c = setup(t); await c.ready;
  c.write('a.js', 'novo\n');
  assertGraphCommitted(c, c.commit(['-a']), ['a.js']);
});

test('git commit <arquivo>: índice temporário e índice real ficam com o grafo novo', async t => {
  const c = setup(t); await c.ready;
  c.write('a.js', 'novo\n');
  assertGraphCommitted(c, c.commit(['a.js']), ['a.js']);
});

test('git commit <arquivo> preserva o que estava staged e fora do commit', async t => {
  const c = setup(t); await c.ready;
  c.write('a.js', 'novo\n');
  c.write('b.js', 'outro\n');
  c.git('add', 'b.js');
  const r = c.commit(['a.js']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(c.inHead(), ['a.js', GRAPH]);
  assert.equal(c.status(), 'M  b.js\n');
});

test('git commit <arquivo> que aborta depois do hook não mexe no índice real', async t => {
  const c = setup(t); await c.ready;
  writeFileSync(join(c.repo, '.git/hooks/commit-msg'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  c.write('a.js', 'novo\n');
  assert.notEqual(c.commit(['a.js']).status, 0);
  assert.equal(c.git('diff', '--cached', '--name-only'), '');
  assert.equal(existsSync(join(c.repo, '.git/index.lock')), false);
});

test('commit só de texto não chama o graphify', async t => {
  const c = setup(t); await c.ready;
  c.write('README.md', 'texto\n');
  assert.equal(c.commit(['-a']).status, 0);
  assert.deepEqual(c.calls(), []);
  assert.equal(c.status(), '');
});

test('código fora do índice do graphify (.graphifyignore) não paga o rebuild', async t => {
  const c = setup(t); await c.ready;
  c.write('.graphifyignore', 'dist/\n*.lock.json\n');
  mkdirSync(join(c.repo, 'dist'));
  c.write('dist/x.js', 'x\n');
  c.write('dep.lock.json', '{}\n');
  c.git('add', '.');
  assert.equal(c.commit([]).status, 0);
  assert.deepEqual(c.calls(), []);
  c.write('a.js', 'novo\n');
  c.write('dist/x.js', 'y\n');
  assertGraphCommitted(c, c.commit(['-a']), ['a.js', 'dist/x.js']);
});

test('script sem extensão conta como código só quando tem shebang; nome com acento e espaço', async t => {
  const c = setup(t); await c.ready;
  c.write('LICENSE', 'MIT\n');
  c.git('add', '.');
  c.commit([]);
  assert.deepEqual(c.calls(), []);
  c.write('meu script', '#!/bin/sh\necho oi\n');
  c.git('add', '.');
  c.commit([]);
  assert.equal(c.calls().length, 1);
  c.write('ação nova.js', 'x\n');
  c.git('add', '.');
  c.commit([]);
  assert.equal(c.calls().length, 2);
  assert.equal(c.status(), '');
});

test('código apagado: o grafo encolhe no mesmo commit', async t => {
  const c = setup(t); await c.ready;
  c.git('rm', '-q', 'b.js');
  assertGraphCommitted(c, c.commit([]), ['b.js']);
});

test('graph.json não versionado (raiz de monorepo): não faz nada', async t => {
  const c = setup(t, { tracked: false }); await c.ready;
  c.write('a.js', 'novo\n');
  const r = c.commit(['-a']);
  assert.equal(r.status, 0);
  assert.equal(r.stderr, '');
  assert.deepEqual(c.calls(), []);
  assert.deepEqual(c.inHead(), ['a.js']);
});

test('só graphify-out/ staged, GRAPHIFY_SKIP_HOOK, merge, cherry-pick e rebase: não faz nada', async t => {
  const c = setup(t); await c.ready;
  c.write(GRAPH, '{"g":"manual"}\n');
  assert.equal(c.commit(['-a']).status, 0);
  c.write('a.js', '1\n');
  assert.equal(c.commit(['-a'], { GRAPHIFY_SKIP_HOOK: '1' }).status, 0);

  const head = c.git('rev-parse', 'HEAD');
  for (const state of ['MERGE_HEAD', 'CHERRY_PICK_HEAD']) {
    writeFileSync(join(c.repo, '.git', state), head + '\n');
    c.write('a.js', state);
    c.git('add', 'a.js');
    const r = c.commit([]);
    assert.equal(r.status, 0, r.stderr);
  }
  mkdirSync(join(c.repo, '.git/rebase-merge'));
  c.write('a.js', 'rebase\n');
  c.git('add', 'a.js');
  c.commit([]);
  assert.deepEqual(c.calls(), []);
});

test('graphify ausente: avisa e o commit segue', async t => {
  const c = setup(t); await c.ready;
  const only = join(c.base, 'sem-graphify');
  mkdirSync(only);
  for (const cmd of ['git', 'sh', 'awk', 'ps', 'sleep', 'cp', 'cmp', 'rm', 'tail', 'cat']) {
    const real = which(cmd);
    if (real) symlinkSync(real, join(only, cmd));
  }
  const before = diskGraph(c);
  c.write('a.js', 'novo\n');
  assertFailedSafe(c, c.commit(['-a'], { PATH: only }), before, /não está no PATH/);
});

test('graphify com erro ou com saída pela metade: restaura o grafo', async t => {
  for (const [mode, message] of [['fail', /falhou \(código 3/], ['half', /incompleto/]]) {
    const c = setup(t); await c.ready;
    const before = diskGraph(c);
    c.write('a.js', 'novo\n');
    assertFailedSafe(c, c.commit(['-a'], { FAKE_MODE: mode }), before, message);
  }
});

test('graphify lento: corta no limite, mata os filhos e restaura o grafo', async t => {
  const c = setup(t); await c.ready;
  const before = diskGraph(c);
  c.write('a.js', 'novo\n');
  const start = Date.now();
  const r = c.commit(['-a'], { FAKE_MODE: 'slow', KB_GRAPH_HOOK_TIMEOUT: '1' });
  assert.ok(Date.now() - start < 10_000);
  assertFailedSafe(c, r, before, /passou de 1s/);
  const child = Number(readFileSync(`${c.env.FAKE_CALLS}.child`, 'utf8'));
  assert.throws(() => process.kill(child, 0), { code: 'ESRCH' });
});

test('pre-commit do usuário: falha barra, sucesso segue, exit 0 e exec não escondem o grafo', async t => {
  const cases = [
    ['#!/bin/sh\necho user >> "$HOME/user"\nexit 7\n', false],
    ['#!/bin/sh\necho user >> "$HOME/user"\nfalse', false],
    ['#!/bin/sh -e\nfalse\necho user >> "$HOME/user"\n', false],
    ['#!/bin/sh\nexec false\n', false],
    ['#!/usr/bin/env bash\nset -euo pipefail\necho user >> "$HOME/user"\n', true],
    ['#!/bin/sh\necho user >> "$HOME/user"\nexit 0\n', true],
    ['#!/bin/sh\necho user >> "$HOME/user"\nexec true', true],
    ['echo user >> "$HOME/user"\n', true],
    ['#!/bin/sh\n# só comentário\n', true],
  ];
  for (const [hook, passes] of cases) {
    const c = setup(t, { hook }); await c.ready;
    c.write('a.js', 'novo\n');
    c.git('add', 'a.js');
    const r = c.commit([]);
    if (passes) assertGraphCommitted(c, r, ['a.js']);
    else {
      assert.notEqual(r.status, 0, hook);
      assert.deepEqual(c.calls(), [], hook);
      assert.equal(c.status(), 'M  a.js\n');
    }
  }
});

test('grafo é feito depois do pre-commit do usuário (formatador que muda o staged)', async t => {
  const c = setup(t, { hook: '#!/bin/sh\necho formatado > a.js\ngit add a.js\nexit 0\n' }); await c.ready;
  c.write('a.js', 'novo\n');
  c.git('add', 'a.js');
  assertGraphCommitted(c, c.commit([]), ['a.js']);
});

test('commit dentro de uma git worktree', async t => {
  const c = setup(t);
  const wt = join(c.base, 'wt');
  c.git('worktree', 'add', '-q', wt);
  const r1 = await installPreCommit(wt);
  assert.equal(r1.path, c.hookPath);
  for (const args of [['-a'], ['a.js']]) {
    writeFileSync(join(wt, 'a.js'), args.join());
    const r = c.commit(args, {}, wt);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(c.inHead(wt), ['a.js', GRAPH]);
    assert.equal(c.status(wt), '');
  }
  assert.equal(c.status(), '');
});

test('instalar de novo não muda nada; versão antiga do bloco é trocada sem tocar no resto', async t => {
  const hook = '#!/bin/bash\n\necho oi\nexit 0';
  const c = setup(t, { hook }); await c.ready;
  const once = readFileSync(c.hookPath, 'utf8');
  assert.ok(once.includes('\n\necho oi\nexit 0\n'));
  assert.equal((await installPreCommit(c.repo)).changed, false);
  assert.equal(readFileSync(c.hookPath, 'utf8'), once);

  const old = once.replace('set +eu', 'set +eu # versão velha');
  assert.equal(composePreCommit(old, TEMPLATE), once);
  assert.equal(composePreCommit(composePreCommit(null, TEMPLATE), TEMPLATE), TEMPLATE);
});

test('não mexe em hook que não é shell, symlink, sem +x ou com marcador quebrado', async t => {
  const cases = [
    ['#!/usr/bin/env python3\nprint(1)\n', /não é shell/],
    ['#!/usr/bin/env -S node --no-warnings\n', /não é shell/],
    ['#!/bin/sh\n# kb-graph-hook-start\necho\n', /incompletos/],
  ];
  for (const [hook, reason] of cases) {
    const c = setup(t, { hook, install: false });
    const r = await installPreCommit(c.repo);
    assert.equal(r.ok, false);
    assert.match(r.reason, reason);
    assert.equal(readFileSync(c.hookPath, 'utf8'), hook);
  }
  const c = setup(t, { hook: '#!/bin/sh\n', install: false });
  chmodSync(c.hookPath, 0o644);
  assert.match((await installPreCommit(c.repo)).reason, /não é executável/);
  rmSync(c.hookPath);
  symlinkSync('../../a.js', c.hookPath);
  assert.match((await installPreCommit(c.repo)).reason, /symlink/);
  assert.equal(readFileSync(join(c.repo, 'a.js'), 'utf8'), 'a\n');
  assert.equal((await installPreCommit(c.base)).ok, false);
});

test('core.hooksPath e husky 9 (.husky/_)', async t => {
  const c = setup(t, { install: false });
  c.git('config', 'core.hooksPath', '.githooks');
  assert.equal((await installPreCommit(c.repo)).path, join(c.repo, '.githooks/pre-commit'));
  assert.ok(statSync(join(c.repo, '.githooks/pre-commit')).mode & 0o100);

  c.git('config', 'core.hooksPath', '.husky/_');
  mkdirSync(join(c.repo, '.husky/_'), { recursive: true });
  c.write('.husky/_/pre-commit', '#!/bin/sh\nsh -e .husky/pre-commit "$@"\n');
  chmodSync(join(c.repo, '.husky/_/pre-commit'), 0o755);
  c.write('.husky/pre-commit', 'false\ntrue\n');
  assert.equal((await installPreCommit(c.repo)).path, join(c.repo, '.husky/pre-commit'));
  c.write('a.js', 'novo\n');
  assert.notEqual(c.commit(['a.js']).status, 0);
  c.write('.husky/pre-commit', 'true\n');
  await installPreCommit(c.repo);
  assert.equal(c.commit(['a.js']).status, 0);
  assert.deepEqual(c.inHead(), ['a.js', GRAPH]);
});

test('kb project graph-hook instala só os hooks', async t => {
  const c = setup(t, { install: false });
  // `graphify hook install` acrescenta a linha do merge driver no .gitattributes.
  writeFileSync(join(c.bin, 'graphify'), '#!/bin/sh\necho linha >> .gitattributes\n', { mode: 0o755 });
  mkdirSync(join(c.base, 'cfg'));
  writeFileSync(join(c.base, 'cfg/config.json'), JSON.stringify({ vaults: [], projects: [{ name: 'p', path: c.repo }], groups: [] }));
  const run = () => spawnSync(process.execPath, [join(ENGINE_ROOT, 'bin/kb.js'), 'project', 'graph-hook', 'p'], {
    env: { ...c.env, KB_CONFIG: join(c.base, 'cfg/config.json'), XDG_CONFIG_HOME: join(c.base, 'xdg') }, encoding: 'utf8',
  });
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\(escrito\)/);
  assert.match(run().stdout, /\(inalterado\)/);
  assert.equal(c.status(), '');

  c.write('.gitattributes', 'meu\n');
  assert.equal(run().status, 0);
  assert.equal(readFileSync(join(c.repo, '.gitattributes'), 'utf8'), 'meu\n');
});
