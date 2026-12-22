const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'../extension');
const core = new WebAssembly.Module(fs.readFileSync(path.join(root,'core.wasm')));
const {decide,commit,memory} = new WebAssembly.Instance(core).exports;

test('no host calls, bounded initial memory',()=>{
  assert.deepEqual(WebAssembly.Module.imports(core),[]);
  assert.ok(memory.buffer.byteLength<=131072);
});
test('all 256 input combinations',()=>{
  for(let flags=0;flags<32;flags++) for(let op=0;op<8;op++){
    const expected = flags!==31 ? 0 : op===1 || op>=4 ? 2 : 1;
    assert.equal(decide(flags,op,60000,4000),expected);
    assert.equal(commit(flags,op,3999),Number(expected===2));
  }
});
test('expired leases and duplicate claims',()=>{
  assert.equal(decide(31,1,59999,4000),3);
  assert.equal(decide(31,4,60000,3999),4);
  assert.equal(commit(31,1,4000),0);
  assert.equal(commit(31,3,0),0);
  assert.equal(commit(31,8,0),0);
});
test('storage, opt-in notifications and Twitch scope',()=>{
  const manifest = require(path.join(root,'manifest.json'));
  assert.deepEqual(manifest.permissions,['storage']);
  assert.deepEqual(manifest.optional_permissions,['notifications']);
  assert.deepEqual(manifest.host_permissions,['https://www.twitch.tv/*']);
  assert.deepEqual(manifest.content_scripts[0].matches,manifest.host_permissions);
  assert.ok(!manifest.externally_connectable && !manifest.web_accessible_resources);
});
const vm=require('node:vm');
const {points,credit}=vm.runInNewContext(fs.readFileSync(path.join(root,'shared.js'),'utf8')+'\nPointLeaf');
test('count only exact, grouped or integer balances',()=>{
  for (const raw of ['12 345','12\u00a0345','12\u202f345','12,345','12.345','12345']) assert.equal(points(raw),12345);
  assert.equal(points('0'),0);
  for(const raw of ['2K','2.4K','2,4 тыс.','3.4','--','1 23','',null,'99999999999999999']) assert.equal(points(raw),null);
});
test('duplicates, overlapping counter animations and spending',()=>{
  const first=credit(null,50,75,1000);
  assert.equal(first.gain,25);
  const second=credit(first,50,100,1200);
  assert.equal(second.gain,25);
  assert.equal(credit(second,50,100,1300),null);
  assert.equal(credit(second,75,90,1400),null);
  const spend=credit(second,100,50,1500);
  assert.equal(spend.gain,0);
  assert.equal(credit(spend,50,100,1600).gain,50);
});
test('translation pairs and localized manifests',()=>{
  const pairs=vm.runInNewContext(fs.readFileSync(path.join(root,'strings.js'),'utf8')+'\nstrings');
  for(const pair of Object.values(pairs)) assert.ok(pair.length===2 && pair.every(s=>s.trim()));
  for (const code of ['ru','en']){
    const messages=require(path.join(root,'_locales',code,'messages.json'));
    assert.ok(messages.name.message && messages.description.message);
  }
});
