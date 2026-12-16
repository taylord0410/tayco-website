import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOF_TYPES, roofImage } from '../lib/roofing-catalog';
import { referenceForSource, resolveReferenceImages } from '../lib/reference-images';

function* roofViews() {
  for (const { id, name } of ROOF_TYPES) {
    for (const example of [1, 2, 3] as const) {
      for (const phase of ['prep', 'install', 'finish'] as const) {
        for (const night of [false, true]) {
          const file = `${id}-${example}-${phase}${night ? '-night' : ''}.jpg`;
          yield { name, example, phase, night, file, src: roofImage(id, example, phase, night) };
        }
      }
    }
  }
}

test('Roofing has 14 distinct material choices', () => {
  const ids = Array.from({ length: 14 }, (_, i) => String(i + 1).padStart(2, '0'));
  assert.deepEqual(ROOF_TYPES.map(type => type.id).sort(), ids);
  const names = ROOF_TYPES.map(type => type.name.trim().toLowerCase());
  assert.ok(names.every(Boolean));
  assert.equal(new Set(names).size, 14);
});

test('every roof has three stages in both lights, each with its own web JPEG', () => {
  const folder = path.join(__dirname, '..', 'public', 'curated', 'roofing');
  const files: string[] = [];
  const hashes = new Map<string, string>();
  for (const { file, src } of roofViews()) {
    assert.equal(src, `/curated/roofing/${file}`);
    const data = readFileSync(path.join(folder, file));
    assert.equal(data.readUInt16BE(0), 0xffd8, file);
    assert.equal(data.readUInt16BE(data.length - 2), 0xffd9, file);
    assert.ok(data.length <= 450_000, `${file}: ${data.length} bytes`);
    const digest = createHash('sha256').update(data).digest('hex');
    assert.ok(!hashes.has(digest), `${file} duplicates ${hashes.get(digest)}`);
    hashes.set(digest, file);
    files.push(file);
  }
  assert.equal(hashes.size, 252);
  assert.deepEqual(readdirSync(folder).sort(), files.sort());
});

test('each roofing view round-trips through its stable project reference ID', () => {
  const stages = { prep: 'Preparation', install: 'Installation', finish: 'Finish' };
  const ids = new Set<string>();
  for (const { name, example, phase, night, src } of roofViews()) {
    const id = 'REF-' + createHash('sha256').update(src).digest('hex').slice(0, 12).toUpperCase();
    const title = `Roofing · ${name} · Example ${example} · ${stages[phase]} · ${night ? 'Night' : 'Day'}`;
    assert.deepEqual(referenceForSource(src), { id, src, title });
    assert.deepEqual(resolveReferenceImages([id]), [{ id, src, title }]);
    ids.add(id);
  }
  assert.equal(ids.size, 252);
});
