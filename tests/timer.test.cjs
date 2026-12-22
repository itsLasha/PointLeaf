const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'../extension/shared.js'),'utf8');
const {countdown,elapsed,playback}=vm.runInNewContext(code+'\nPointLeaf');

test('countdown uses elapsed milliseconds, does not restart on expiry',()=>{
  const clock={watched:0,since:10000};
  const left=ms=>countdown(elapsed(clock,10000+ms));
  assert.equal(left(-20),'15:00');
  assert.equal(left(999),'15:00');
  assert.equal(left(1000),'14:59');
  assert.equal(left(899999),'00:01');
  assert.equal(left(900000),'00:00');
  assert.equal(left(1400000),'00:00');
});
test('pause, duplicate playback reports and resume preserve remaining time',()=>{
  const clock={watched:0,since:0};
  assert.equal(playback(clock,true,1000),clock);
  const paused=playback(clock,false,60000);
  assert.equal(countdown(elapsed(paused,8000000)),'14:00');
  assert.equal(playback(paused,false,8000000),paused);
  const resumed=playback(paused,true,8000000);
  assert.equal(countdown(elapsed(resumed,8012000)),'13:48');
});
