import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

const domain = 'chx-workshop.wenai.tech';
const owner = path.join(os.homedir(), 'Library/Application Support/ClashNetworkRecovery');
const base = path.join(os.homedir(), 'Library/Application Support/io.github.clash-verge-rev.clash-verge-rev');
const files = [path.join(base, 'profiles/Script.js'), path.join(owner, 'transform.js')];
const runtime = path.join(base, 'clash-verge.yaml');
const service = `gui/${process.getuid()}/local.clash-network-recovery`;
const plist = path.join(os.homedir(), 'Library/LaunchAgents/local.clash-network-recovery.plist');
const backup = process.argv[2];
if (!backup || !path.isAbsolute(backup)) throw new Error('Pass a new absolute private backup directory');
fs.mkdirSync(backup, { mode: 0o700 });
const { core, withRecoveryLock } = await import(pathToFileURL(path.join(owner, 'core.mjs')));
const { discover, bindingsOf } = await import(pathToFileURL(path.join(owner, 'interfaces.mjs')));
const read = file => {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const info = fs.fstatSync(fd);
    if (!info.isFile() || info.uid !== process.getuid()) throw new Error('Unexpected configuration owner/type');
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
};
const parse = bytes => JSON.parse(execFileSync('/usr/bin/ruby', ['-W0', '-ryaml', '-rjson', '-e',
  'puts YAML.load(STDIN.read).to_json'], { input: bytes, maxBuffer: 4000000 }));
function replace(file, expected, contents) {
  if (!read(file).equals(expected)) throw new Error('Configuration changed concurrently; refusing overwrite');
  const temporary = file + `.chx-workshop.${process.pid}.tmp`;
  fs.writeFileSync(temporary, contents, { flag: 'wx', mode: 0o600 });
  fs.renameSync(temporary, file);
}
function addHost(bytes) {
  const source = bytes.toString('utf8');
  const pattern = /const managementHosts = (\[[^\n]*\]);/g;
  const matches = [...source.matchAll(pattern)];
  if (matches.length !== 1) throw new Error('Expected one canonical management host list');
  const hosts = JSON.parse(matches[0][1]);
  if (hosts.includes(domain)) return bytes;
  return Buffer.from(source.replace(pattern, `const managementHosts = ${JSON.stringify([...hosts, domain])};`));
}
const selectors = async () => Object.fromEntries(Object.entries((await core('GET', '/proxies')).proxies)
  .filter(([, proxy]) => proxy.type === 'Selector').map(([name, proxy]) => [name, proxy.now]));
async function restoreSelections(saved) {
  const current = (await core('GET', '/proxies')).proxies;
  for (const [name, selected] of Object.entries(saved)) {
    if (!current[name]?.all?.includes(selected)) throw new Error('A saved selector is unavailable');
    if (current[name].now !== selected) await core('PUT', `/proxies/${encodeURIComponent(name)}`, { name: selected });
  }
  assert.deepEqual(await selectors(), saved);
}
execFileSync('/bin/launchctl', ['print', service], { stdio: 'ignore' });
execFileSync('/bin/launchctl', ['bootout', service]);
try {
  await withRecoveryLock(async () => {
    const originals = files.map(read), next = originals.map(addHost), oldRuntime = read(runtime);
    const oldConfig = parse(oldRuntime), topology = await discover(), saved = await selectors();
    const sandbox = { module: { exports: {} } };
    vm.runInNewContext(next[1].toString('utf8'), sandbox);
    const prepared = JSON.parse(JSON.stringify(sandbox.module.exports.applyDualNetwork(
      structuredClone(oldConfig), bindingsOf(topology))));
    const withoutHost = structuredClone(prepared);
    const payload = withoutHost['rule-providers']['dual-network-system'].payload;
    withoutHost['rule-providers']['dual-network-system'].payload = payload.filter(rule => rule !== `DOMAIN,${domain}`);
    const previous = structuredClone(oldConfig);
    previous['rule-providers']['dual-network-system'].payload = previous['rule-providers']['dual-network-system'].payload
      .filter(rule => rule !== `DOMAIN,${domain}`);
    if (!isDeepStrictEqual(withoutHost, previous)) throw new Error('Unexpected network changes beyond the exact domain');
    [...originals, oldRuntime].forEach((bytes, index) => fs.writeFileSync(
      path.join(backup, ['Script.js.before', 'transform.js.before', 'runtime.yaml.before'][index]), bytes,
      { flag: 'wx', mode: 0o600 }));
    let runtimeAfter;
    const changed = [];
    try {
      files.forEach((file, index) => { replace(file, originals[index], next[index]); changed.push(index); });
      // Import after installing transform.js so the existing owner reloads the new canonical list.
      const { ensureConfiguration } = await import(pathToFileURL(path.join(owner, 'configuration.mjs')));
      await ensureConfiguration(topology);
      runtimeAfter = read(runtime);
      if (!isDeepStrictEqual(parse(runtimeAfter), prepared)) throw new Error('Runtime differs from the scoped preview');
      await restoreSelections(saved);
      const rules = await core('GET', '/rules');
      assert.ok(rules.rules.some(rule => rule.type === 'RuleSet' && rule.payload === 'dual-network-system' && rule.proxy === 'DIRECT'));
      console.log(JSON.stringify({ ok: true, domain, onlyExactDomainAdded: true, selectorsPreserved: Object.keys(saved).length }));
    } catch (error) {
      for (const index of changed.reverse()) replace(files[index], next[index], originals[index]);
      if (runtimeAfter) replace(runtime, runtimeAfter, oldRuntime);
      await core('PUT', '/configs?force=true', { path: runtime });
      await restoreSelections(saved);
      throw error;
    }
  });
} finally {
  execFileSync('/bin/launchctl', ['bootstrap', `gui/${process.getuid()}`, plist]);
}
