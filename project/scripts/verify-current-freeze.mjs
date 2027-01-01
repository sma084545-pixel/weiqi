/**
 * Verify the 0.15.1 release with its own byte-locked verifier, then report the
 * separate checks on today's sources. Nothing in the project is overwritten.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const archive = 'scripts/freeze-b/0.15.1';
const manifestPath = 'handoff/CONTENT_FREEZE.json';
const verifierPath = 'scripts/verify-content-freeze.mjs';
const read = name => readFileSync(join(root,name));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const original = read(manifestPath);
// The 474-entry manifest excludes its own digest. Pin the copy from both official archives.
assert.equal(hash(original),'94ae85ce048b83ff73d8b2ef080665175e5f285904dd89bb7be5ca906d865324','Changed Freeze B manifest');
const manifest = JSON.parse(original);
assert.equal(manifest.files.length,474);
const pins = read(archive+'/current-sha256.json');
assert.equal(hash(pins),'06f310c50c37135aac61c27bf8f575c3f26fcdd2c936e8d73aac7ebb0797d091','Unreviewed changes to the current release lock');
const evolved = new Map(Object.entries(JSON.parse(pins)));
assert.equal(evolved.size,21);
const built = existsSync(join(root,'dist-engine'));
const live = new Set();
const snapshot = mkdtempSync(join(tmpdir(),'go-club-freeze-'));
function put(name,bytes) {
  const file=join(snapshot,name);
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,bytes,{flag:'wx'});
}

try {
  put(manifestPath,original);
  for(const item of manifest.files) {
    const name=item.path;
    const generated=name.startsWith('dist-engine/');
    const changed=evolved.has(name);
    // Neither a mismatched file nor a missing file selects a different source.
    // A source-only checkout omits the entire generated package. A partial build fails.
    let current;
    if(!generated||built) {
      current=read(name);
      assert.equal(hash(current),changed?evolved.get(name):item.sha256,'Changed live file: '+name);
      live.add(name);
    }
    let locked=current;
    if(changed||generated) {
      assert(!/^(content|materials|schemas)\//.test(name),'Formal files require a direct check: '+name);
      const archivedName=name.replace(/^dist-engine\//,'engine/');
      locked=gunzipSync(read(archive+'/original/'+archivedName+'.gz'),{maxOutputLength:item.bytes});
    }
    assert.equal(locked.length,item.bytes,'Frozen size mismatch: '+name);
    assert.equal(hash(locked),item.sha256,'Frozen hash mismatch: '+name);
    put(name,locked);
  }

  // Do not let a filtered snapshot conceal additional formal files in the checkout.
  for(const dir of ['content/puzzles','content/endgames']){
    const names=base=>readdirSync(join(base,dir)).filter(name=>name.endsWith('.json')).sort();
    assert.deepEqual(names(root),names(snapshot),'Unexpected formal entries: '+dir);
  }
  assert.equal(live.size,built?474:455);
  assert(live.has(verifierPath));
  execFileSync(process.execPath,[join(snapshot,verifierPath)],{cwd:snapshot,stdio:'inherit'});
  console.log('PASS current checkout: '+live.size+' direct hashes, including all formal files. '+
    'Historical mirror: 14 evolved source files and 19 generated files. '+
    (built?'Current engine build checked.':'Source-only checkout. Run build:engine and verify:freeze to check current build outputs.'));
}finally{
  rmSync(snapshot,{recursive:true,force:true});
}
