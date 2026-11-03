import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, stringify } from './frontmatter.js';

const MD = [
  '---',
  'contracts: [] # nenhum ainda',
  'depends_on: [T01, T02] # ordem',
  'gates_globais: ["pnpm nx run-many -t typecheck,test,lint", \'echo "a, b"\']',
  'tags: [a, "b]c", d]   # ] no comentário',
  'title: "Plano: x"',
  '---',
  'corpo',
].join('\n');

test('lista inline: comentário no fim e vírgula/colchete dentro de aspas', () => {
  const { frontmatter: fm } = parse(MD);
  assert.deepEqual(fm.contracts, []);
  assert.deepEqual(fm.depends_on, ['T01', 'T02']);
  assert.deepEqual(fm.gates_globais, ['pnpm nx run-many -t typecheck,test,lint', 'echo "a, b"']);
  assert.deepEqual(fm.tags, ['a', 'b]c', 'd']);
  assert.equal(fm.title, 'Plano: x');
});

test('ida e volta (parse → stringify → parse) não corrompe listas', () => {
  const a = parse(MD).frontmatter;
  const b = parse(stringify(a, 'corpo')).frontmatter;
  assert.deepEqual(b, a);
});
