import { lstat, readdir, readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, resolve } from 'node:path';

async function regularFile(root, name) {
  if (typeof name !== 'string' || !name || name.includes('\\') ||
      name.split('/').some((part) => !part || part === '.' || part === '..') || name.startsWith('/'))
    throw new Error('Invalid build-relative file path');
  let path = root;
  for (const part of name.split('/')) {
    path = join(path, part);
    const info = await lstat(path);
    if (info.isSymbolicLink()) throw new Error(`Symlink not allowed: ${name}`);
  }
  const info = await lstat(path);
  if (!info.isFile()) throw new Error(`Not a regular file: ${name}`);
  return { path, size: info.size };
}
export async function fingerprint(root, name) {
  const { path, size } = await regularFile(root, name);
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return { path: name, size, sha256: hash.digest('hex') };
}
// Capture the fresh staging directory before compiler outputs are created.
export async function inventory(root) {
  const files = [];
  async function visit(directory) {
    for (const item of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(directory, item.name);
      if (item.isSymbolicLink()) throw new Error('Symlinks are not supported in build staging');
      if (item.isDirectory()) await visit(path);
      else files.push(await fingerprint(root, relative(root, path).split('\\').join('/')));
    }
  }
  await visit(root);
  return files;
}
export async function verifyBuild(directory) {
  const root = resolve(directory);
  await regularFile(root, 'build-result.json');
  const result = JSON.parse(await readFile(join(root, 'build-result.json'), 'utf8'));
  if (result.integrityVersion !== 1) throw new Error('Missing supported integrity manifest; rebuild with the current build tool');
  if (result.referenceOnly !== true || typeof result.fqbn !== 'string' || !result.fqbn ||
      !/^[A-Za-z][A-Za-z0-9]*$/.test(result.sketchName ?? '')) throw new Error('Invalid reference build metadata');
  if (!Array.isArray(result.inputs) || result.inputs.length < 2 ||
      !Array.isArray(result.artifacts) || result.artifacts.length < 1) throw new Error('Incomplete build inventory');
  const seen = new Set();
  for (const entry of [...result.inputs, ...result.artifacts]) {
    if (!entry || !Number.isSafeInteger(entry.size) || entry.size < 0 ||
        !/^[a-f0-9]{64}$/.test(entry.sha256) || seen.has(entry.path)) throw new Error('Invalid or duplicate inventory entry');
    seen.add(entry.path);
    const actual = await fingerprint(root, entry.path);
    if (actual.size !== entry.size || actual.sha256 !== entry.sha256) throw new Error(`Checksum mismatch: ${entry.path}`);
  }
  const expectedBinary = `output/${result.sketchName}.ino.bin`;
  const binary = result.artifacts.find((entry) => entry.path === expectedBinary);
  if (!binary || result.binary !== expectedBinary || result.sha256 !== binary.sha256 ||
      !result.inputs.some((entry) => entry.path === 'build-inputs.json') ||
      !result.inputs.some((entry) => entry.path === `${result.sketchName}/${result.sketchName}.ino`))
    throw new Error('Required sketch, input manifest or primary binary is missing/inconsistent');
  const metadata = JSON.parse(await readFile(join(root, 'build-inputs.json'), 'utf8'));
  if (typeof metadata.lock?.cliVersion !== 'string' || !metadata.lock.cliVersion ||
      typeof metadata.lock?.coreVersion !== 'string' || !metadata.lock.coreVersion ||
      metadata.sketchName !== result.sketchName || metadata.lock?.fqbn !== result.fqbn ||
      metadata.cli?.VersionString !== metadata.lock?.cliVersion ||
      metadata.platform?.installed_version !== metadata.lock?.coreVersion)
    throw new Error('Build version metadata is inconsistent');
  return { referenceOnly: true, sketchName: result.sketchName, fqbn: result.fqbn,
    checkedInputs: result.inputs.length, checkedArtifacts: result.artifacts.length,
    binary: result.binary, sha256: binary.sha256 };
}
