import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

test('all 18 installed Swishy chat-input files remain byte-identical to the vendor lock', async () => {
  const root = new URL('../src/', import.meta.url);
  const lock = JSON.parse(await readFile(new URL('swishy.lock.json', root), 'utf8'));
  const item = lock.items['uix-ai-chat-input'];
  assert.equal(item.files.length, 18);
  for (const path of item.files) {
    const bytes = await readFile(new URL(path, root));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), lock.files[path], path);
  }
});

test('React and React DOM meet Swishy React 19 requirements without adding Remotion', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(Number(pkg.dependencies.react.replace(/\D*(\d+).*/, '$1')) >= 19);
  assert.ok(Number(pkg.dependencies['react-dom'].replace(/\D*(\d+).*/, '$1')) >= 19);
  assert.ok(!Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).some(name => /remotion/i.test(name)));
});
