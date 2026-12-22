import { existsSync, readFileSync } from 'node:fs';
import { chmod, lstat, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { ENGINE_ROOT } from './paths.js';

// Materializa nos repos a hygiene canônica definida em templates/repo-hygiene/ (T02):
// grafo = SÓ CÓDIGO. Tudo idempotente (rodar 2x não duplica).
const HYGIENE_DIR = join(ENGINE_ROOT, 'templates', 'repo-hygiene');

// Detecta o stack simples pelo manifesto na raiz (ordem importa: flutter antes de
// node porque um repo flutter também pode ter package.json em ferramentas).
export function detectStack(repoRoot) {
  if (existsSync(join(repoRoot, 'pubspec.yaml'))) return 'flutter';
  if (existsSync(join(repoRoot, 'package.json'))) return 'node';
  if (existsSync(join(repoRoot, 'flake.nix')) || existsSync(join(repoRoot, 'default.nix'))) {
    return 'nix';
  }
  return null;
}

// Escreve .graphifyignore (base + snippet do stack), graphify-out/.gitignore (allowlist)
// e mescla .gitattributes (sem duplicar). Retorna { stack }.
// `monorepoRoot: true` → allowlist reduzida (`* !.gitignore`, sem `!graph.json`): o merge
// da RAIZ do monorepo NÃO é versionado (grande + o hook flat o clobraria). Ver
// graphify-out.monorepo-root.gitignore e o learning "monorepo root merge gitignored".
export async function applyHygiene(repoRoot, { stack, monorepoRoot = false } = {}) {
  const resolved = stack ?? detectStack(repoRoot);

  // 1. .graphifyignore = base + snippet do stack (se houver)
  let content = readFileSync(join(HYGIENE_DIR, 'graphifyignore.base'), 'utf8').replace(/\n*$/, '\n');
  if (resolved) {
    const snippet = join(HYGIENE_DIR, `graphifyignore.${resolved}`);
    if (existsSync(snippet)) content += '\n' + readFileSync(snippet, 'utf8').replace(/\n*$/, '\n');
  }
  await writeFile(join(repoRoot, '.graphifyignore'), content);

  // 2. graphify-out/.gitignore (allowlist invertida; raiz de monorepo = reduzida)
  await mkdir(join(repoRoot, 'graphify-out'), { recursive: true });
  const gitignoreTpl = monorepoRoot ? 'graphify-out.monorepo-root.gitignore' : 'graphify-out.gitignore';
  await writeFile(
    join(repoRoot, 'graphify-out', '.gitignore'),
    readFileSync(join(HYGIENE_DIR, gitignoreTpl), 'utf8'),
  );

  // 3. .gitattributes (mescla regras sem duplicar)
  await mergeGitattributes(repoRoot, readFileSync(join(HYGIENE_DIR, 'gitattributes'), 'utf8'));

  return { stack: resolved };
}

const GA_COMMENT = '# graphify (kb project init-hygiene)';

// Self-healing: remove QUALQUER linha gerenciada pelo graphify (inclusive stale — driver
// morto `graphify-union`, `manifest.json` que não é mais versionado, duplicata do
// `hook install`) + o comentário, preserva as linhas do usuário, e reescreve o bloco
// canônico do template. Idempotente: rodar 2x com o mesmo template não muda nada.
async function mergeGitattributes(repoRoot, template) {
  const dst = join(repoRoot, '.gitattributes');
  const existing = existsSync(dst) ? readFileSync(dst, 'utf8') : '';

  const isManaged = line => {
    const t = line.trim();
    return t === GA_COMMENT || (t.startsWith('graphify-out/') && /merge=graphify/.test(t));
  };
  const userLines = existing.split('\n').filter(l => !isManaged(l));
  while (userLines.length && userLines[userLines.length - 1].trim() === '') userLines.pop();

  const managed = template.split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));

  let out = userLines.join('\n');
  if (out) out += '\n\n';
  out += GA_COMMENT + '\n' + managed.join('\n') + '\n';
  await writeFile(dst, out);
}

// Instala o hook post-commit/checkout do graphify (AST fresco + merge-driver union).
// Tolerante a falha: não trava o fluxo se o graphify não estiver no PATH.
export function installHook(repoRoot) {
  return new Promise(resolve => {
    let proc;
    try {
      proc = spawn('graphify', ['hook', 'install'], { cwd: repoRoot, stdio: 'ignore' });
    } catch {
      return resolve({ ok: false });
    }
    proc.on('error', () => resolve({ ok: false }));
    proc.on('close', code => resolve({ ok: code === 0 }));
  });
}

// `graphify hook install` também acrescenta a linha do merge driver no .gitattributes.
// Quem quer SÓ os hooks (kb project graph-hook) chama por aqui, que devolve o arquivo ao
// que era.
export async function installHookOnly(repoRoot) {
  const top = git(repoRoot, ['rev-parse', '--show-toplevel']);
  if (!top) return { ok: false };
  const attrs = join(top, '.gitattributes');
  const before = existsSync(attrs) ? readFileSync(attrs) : null;
  const result = await installHook(repoRoot);
  const after = existsSync(attrs) ? readFileSync(attrs) : null;
  if (before === null && after !== null) await rm(attrs);
  else if (before !== null && (after === null || !before.equals(after))) await writeFile(attrs, before);
  return result;
}

function git(cwd, args) {
  try {
    return execFileSync('git', ['-C', cwd, ...args], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

// --- pre-commit: grafo no mesmo commit do código ---------------------------------------

// O template é um hook completo com dois blocos gerenciados. O que o usuário já tinha fica
// ENTRE eles, num subshell: assim um `exit 0` ou `exec` no fim do hook dele não torna o
// nosso bloco inalcançável, e a falha dele continua barrando o commit.
const USER_BLOCK = ['# kb-graph-hook-user-start', '# kb-graph-hook-user-end'];
const GRAPH_BLOCK = ['# kb-graph-hook-start', '# kb-graph-hook-end'];
const SHELLS = new Set(['sh', 'bash', 'dash', 'ash', 'ksh', 'zsh']);

// Separa um bloco (linhas inteiras, marcadores inclusos) do resto. `block: null` quando
// não há marcador; lança se só um deles existe ou se há repetição, porque aí não dá para
// saber o que é nosso.
function cutBlock(text, [start, end]) {
  const lines = text.split('\n');
  const at = marker => lines.flatMap((l, i) => (l.trim() === marker ? [i] : []));
  const [s, e] = [at(start), at(end)];
  if (!s.length && !e.length) return { block: null, rest: text };
  if (s.length !== 1 || e.length !== 1 || e[0] < s[0]) {
    throw new Error(`marcadores "${start}" / "${end}" incompletos ou repetidos`);
  }
  return {
    block: lines.slice(s[0], e[0] + 1).join('\n') + '\n',
    rest: [...lines.slice(0, s[0]), ...lines.slice(e[0] + 1)].join('\n'),
  };
}

function isShell(text) {
  if (text.includes('\0')) return false;
  if (!text.startsWith('#!')) return true; // sem shebang o git roda com sh (caso do husky)
  const words = text.slice(2).split('\n', 1)[0].trim().split(/\s+/);
  const interp = basename(words[0]) === 'env'
    ? words.slice(1).find(w => !w.startsWith('-') && !w.includes('='))
    : words[0];
  return SHELLS.has(basename(interp ?? ''));
}

/**
 * Conteúdo novo do pre-commit a partir do atual (`null` = não existe). Pura e idempotente.
 * Lança quando o hook atual não pode ser combinado com segurança.
 */
export function composePreCommit(existing, template) {
  if (existing === null || existing.trim() === '') return template;
  if (!isShell(existing)) throw new Error('o pre-commit existente não é shell');

  const userBlock = cutBlock(template, USER_BLOCK).block;
  const graphBlock = cutBlock(template, GRAPH_BLOCK).block;
  const user = cutBlock(cutBlock(existing, USER_BLOCK).rest, GRAPH_BLOCK).rest;

  const cut = user.startsWith('#!') ? user.indexOf('\n') + 1 || user.length : 0;
  const line = s => (s === '' || s.endsWith('\n') ? s : s + '\n');
  return line(user.slice(0, cut)) + userBlock + line(user.slice(cut)) + graphBlock;
}

/**
 * Instala o bloco no pre-commit do diretório de hooks real (core.hooksPath e worktree
 * inclusos). Nunca lança: devolve { ok, path, changed, reason }.
 */
export async function installPreCommit(repoRoot) {
  const raw = git(repoRoot, ['rev-parse', '--git-path', 'hooks']);
  if (!raw) return { ok: false, reason: 'não é um repo git' };
  let dir = resolve(repoRoot, raw);
  // Husky 9: core.hooksPath é .husky/_ (gerado, sobrescrito a cada install); o hook
  // editável mora no pai e roda via `sh -e`. Mesma regra do `graphify hook install`.
  const husky = basename(dir) === '_';
  if (husky) dir = dirname(dir);
  const path = join(dir, 'pre-commit');

  try {
    const stat = await lstat(path).catch(err => {
      if (err.code === 'ENOENT') return null;
      throw err;
    });
    // Symlink costuma apontar para um script versionado: escrever nele mudaria outro arquivo.
    if (stat && !stat.isFile()) throw new Error('o pre-commit existente não é um arquivo comum (symlink?)');
    const existing = stat ? readFileSync(path, 'utf8') : null;
    // Sem +x o git ignora o hook; ligar aqui ativaria um hook que o usuário desligou.
    if (stat && !husky && existing.trim() !== '' && !(stat.mode & 0o111)) {
      throw new Error('o pre-commit existente não é executável (o git o ignora)');
    }
    const next = composePreCommit(existing, readFileSync(join(HYGIENE_DIR, 'pre-commit'), 'utf8'));
    const changed = next !== existing;
    if (changed) {
      await mkdir(dir, { recursive: true });
      await writeFile(path, next);
      if (!existing?.trim()) await chmod(path, 0o755);
    }
    return { ok: true, path, changed };
  } catch (err) {
    return { ok: false, path, reason: err.message };
  }
}
