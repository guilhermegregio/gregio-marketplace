import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { behaviorsDir, houseFolder } from './contracts.js';

// Vault descartável com 10-projects/ e as pastas pedidas já criadas.
function vaultWith(...folders) {
  const path = mkdtempSync(join(tmpdir(), 'kb-house-'));
  for (const f of folders) mkdirSync(join(path, '10-projects', f), { recursive: true });
  return { name: 'v', path };
}

const config = projects => ({ projects });

test('projeto com ponto e sem casa: usa o slug, como o kb new', () => {
  const vault = vaultWith();
  assert.equal(houseFolder(config([]), vault, 'vivicupcakes.com.br'), 'vivicupcakes-com-br');
});

test('projeto com ponto e casa em slug: reusa a casa existente (não cria a duplicada)', () => {
  const vault = vaultWith('vivicupcakes-com-br');
  const cfg = config([{ name: 'vivicupcakes.com.br', path: '/x' }]);
  assert.equal(houseFolder(cfg, vault, 'vivicupcakes.com.br'), 'vivicupcakes-com-br');
  assert.equal(
    behaviorsDir(vault, houseFolder(cfg, vault, 'vivicupcakes.com.br')),
    join(vault.path, '10-projects', 'vivicupcakes-com-br', 'behaviors'),
  );
});

test('casa legada com o nome cru continua valendo', () => {
  const vault = vaultWith('training-timer.app');
  assert.equal(houseFolder(config([]), vault, 'training-timer.app'), 'training-timer.app');
});

test('vaultProject do registro tem prioridade', () => {
  const cfg = config([{ name: 'foo.bar', path: '/x', vaultProject: 'casa-foo' }]);
  assert.equal(houseFolder(cfg, vaultWith(), 'foo.bar'), 'casa-foo');
  assert.equal(houseFolder(cfg, vaultWith('foo-bar', 'casa-foo'), 'foo.bar'), 'casa-foo');
});

test('projeto sem ponto não muda', () => {
  assert.equal(houseFolder(config([]), vaultWith('agentic-os'), 'agentic-os'), 'agentic-os');
  assert.equal(houseFolder(config([]), vaultWith(), 'agentic-os'), 'agentic-os');
});
