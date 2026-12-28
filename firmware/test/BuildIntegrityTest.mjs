import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { inventory, fingerprint, verifyBuild } from '../tools/build-integrity.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'esp32-build-integrity-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'SerialBringup'));
  await writeFile(join(root, 'SerialBringup/SerialBringup.ino'), '// fixture\n');
  await writeFile(join(root, 'build-inputs.json'), JSON.stringify({ sketchName: 'SerialBringup',
    lock: { fqbn: 'esp32:esp32:esp32', cliVersion: '1', coreVersion: '3' },
    cli: { VersionString: '1' }, platform: { installed_version: '3' } }));
  const inputs = await inventory(root);
  await mkdir(join(root, 'output'));
  await writeFile(join(root, 'output/SerialBringup.ino.bin'), Buffer.from([0, 1, 2, 255]));
  const binary = await fingerprint(root, 'output/SerialBringup.ino.bin');
  const result = { integrityVersion: 1, referenceOnly: true, sketchName: 'SerialBringup',
    fqbn: 'esp32:esp32:esp32', binary: binary.path, sha256: binary.sha256, inputs, artifacts: [binary] };
  const save = () => writeFile(join(root, 'build-result.json'), JSON.stringify(result));
  await save();
  return { root, result, save };
}
test('reference inventory verifies without current repository sources or toolchain', async (t) => {
  const { root } = await fixture(t);
  const verified = await verifyBuild(root);
  assert.equal(verified.referenceOnly, true);
  assert.equal(verified.checkedInputs, 2);
  assert.equal(verified.checkedArtifacts, 1);
  const cli = spawnSync(process.execPath, ['firmware/tools/verify-build.mjs', root], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /not hardware validation/);
});
test('modified input, binary and missing file cannot pass', async (t) => {
  for (const file of ['SerialBringup/SerialBringup.ino', 'output/SerialBringup.ino.bin']) {
    const { root } = await fixture(t);
    await writeFile(join(root, file), 'modified');
    await assert.rejects(verifyBuild(root), /Checksum mismatch/);
  }
  const { root } = await fixture(t);
  await rm(join(root, 'output/SerialBringup.ino.bin'));
  await assert.rejects(verifyBuild(root), /ENOENT/);
});
test('reject incomplete, duplicate, unsafe and non-reference manifests', async (t) => {
  const { root, result, save } = await fixture(t);
  const original = structuredClone(result);
  const mutations = [
    () => { delete result.integrityVersion; },
    () => { result.referenceOnly = false; },
    () => { result.artifacts = []; },
    () => { result.inputs.push(result.inputs[0]); },
    () => { result.inputs[0].path = '../outside'; },
    () => { result.inputs[0].path = '/absolute'; },
    () => { result.binary = 'output/other.bin'; },
    () => { result.sha256 = '0'.repeat(64); },
  ];
  for (const mutate of mutations) {
    for (const key of Object.keys(result)) delete result[key];
    Object.assign(result, structuredClone(original));
    mutate(); await save();
    await assert.rejects(verifyBuild(root));
  }
});
test('symlink inputs and inconsistent tool versions are rejected', async (t) => {
  const { root, result, save } = await fixture(t);
  const source = join(root, 'SerialBringup/SerialBringup.ino');
  const contents = await readFile(source);
  await writeFile(join(root, 'target.ino'), contents);
  await rm(source);
  await symlink('../target.ino', source);
  await assert.rejects(verifyBuild(root), /Symlink/);
  await assert.rejects(inventory(root), /Symlink/);
  await rm(source); await writeFile(source, contents);
  const metadata = JSON.parse(await readFile(join(root, 'build-inputs.json'), 'utf8'));
  metadata.cli.VersionString = 'wrong';
  await writeFile(join(root, 'build-inputs.json'), JSON.stringify(metadata));
  const index = result.inputs.findIndex((entry) => entry.path === 'build-inputs.json');
  result.inputs[index] = await fingerprint(root, 'build-inputs.json');
  await save();
  await assert.rejects(verifyBuild(root), /version metadata/);
  delete metadata.cli.VersionString; delete metadata.lock.cliVersion;
  await writeFile(join(root, 'build-inputs.json'), JSON.stringify(metadata));
  result.inputs[index] = await fingerprint(root, 'build-inputs.json');
  await save();
  await assert.rejects(verifyBuild(root), /version metadata/);
});
test('CLI rejects missing arguments and failed verification with distinct status', () => {
  assert.equal(spawnSync(process.execPath, ['firmware/tools/verify-build.mjs']).status, 2);
  assert.equal(spawnSync(process.execPath, ['firmware/tools/verify-build.mjs', '/nonexistent-build']).status, 1);
});
