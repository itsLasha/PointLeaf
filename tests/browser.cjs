// Integration test: fresh headless Chromium profile. No Twitch traffic or account.
const {chromium}=require('playwright-core');
const path=require('node:path');
const assert=require('node:assert/strict');
const dir=path.resolve(__dirname,'../extension');
const mock='<!doctype html><main><video muted autoplay></video></main>'+
  '<div class="community-points-summary"><button data-a-target="community-points-summary" onclick="wrong++">'+
  '<span data-test-selector="balance-string">18 250</span></button><div id="chest"></div></div>'+
  '<div id="chat"></div><script>window.wrong=window.hits=0;'+
  'const video=document.querySelector("video"), canvas=document.createElement("canvas");'+
  'video.srcObject=canvas.captureStream(8); const ctx=canvas.getContext("2d");'+
  'setInterval(()=>{ctx.fillStyle="blue";ctx.fillRect(0,0,24,24)},100);</script>';
const button='<button type="button" onclick="hits++;this.remove()"><i class="claimable-bonus__icon">+</i></button>';
const hits=p=>p.evaluate(()=>window.hits);
async function insert(p,html=button) {
  await p.locator('#chest').evaluate((el,html)=>el.innerHTML=html,html);
}
(async()=>{
  const ctx=await chromium.launchPersistentContext('',{
    headless:true,channel:'chromium',args:['--disable-extensions-except='+dir,'--load-extension='+dir,
      '--disable-background-networking','--autoplay-policy=no-user-gesture-required']
  });
  const errors=[];
  try {
    await ctx.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.protocol==='chrome-extension:')return r.continue();
      if(url.hostname==='www.twitch.tv' && r.request().resourceType()==='document')
        return r.fulfill({contentType:'text/html',body:mock});
      return r.abort();
    });
    const sw=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker',{timeout:10000});
    const ext='chrome-extension://'+new URL(sw.url()).host;
    await sw.evaluate(()=>chrome.storage.local.set({lang:'ru'}));
    ctx.on('weberror',err=>errors.push(err.error().message));
    async function stream(name){
      const p=await ctx.newPage();
      p.setDefaultTimeout(5000);
      await p.goto('https://www.twitch.tv/'+name);
      await p.waitForFunction(()=>document.querySelector('video').currentTime>0);
      return p;
    }
    const popup=await ctx.newPage();
    popup.setDefaultTimeout(4500);
    const ui=async()=>popup.goto(ext+'/popup.html');
    const click=s=>popup.locator(s).click();
    const wait=async(s,t)=>{
      await popup.bringToFront();
      await popup.waitForFunction(([s,t])=>document.querySelector(s)?.textContent===t,[s,t],{polling:70,timeout:5500});
    };
    const settle=()=>new Promise(resolve=>setTimeout(resolve,550));
    const clock=name=>sw.evaluate(async name=>{
      const key='timer:'+name;
      return (await chrome.storage.session.get(key))[key];
    },name);
    async function protectedTab(name,want) {
      for (let i=0;i<40;i++) {
        const value=await sw.evaluate(async login=>{
          const [tab]=await chrome.tabs.query({url:'https://www.twitch.tv/'+login});
          return tab ? !tab.autoDiscardable : null;
        },name);
        if (value===want) return;
        await new Promise(r=>setTimeout(r,80));
      }
      assert.fail('Unexpected protection state for '+name+' expected '+want);
    }
    try {
      const one=await stream('forest');
      await ui(); await wait('#playing','1');
      assert.equal(await popup.isChecked('#auto'),false);
      await wait('#ready','0');
      await wait('.bonus-clock span','Ждём первый бонус');
      assert.equal(await clock('forest'),undefined);
      // No chest is present. A change of playback alone must refresh the popup.
      await settle();
      await one.locator('video').evaluate(v=>v.pause());
      await wait('#playing','0');
      await one.evaluate(async()=>{
        const player=document.querySelector('main');
        player.className='video-player';
        const stream=player.querySelector('video');
        const stale=document.createElement('video');
        stale.hidden=true;
        player.prepend(stale);
        await stream.play();
      });
      await wait('#playing','1');
      console.log('PASS playback updates without a chest, hidden first video');
      await insert(one,button+button); await settle();
      await click('#refresh'); await settle(); await wait('#ready','0');
      await insert(one);
      await wait('#ready','1');
      await click('.star');
      await click('#saved');
      await popup.locator('#name').fill('starlight');
      await click('#add button');
      await popup.locator('article').nth(1).waitFor();
      await click('#live');
      assert.equal(await hits(one),0);
      await click('.claim'); await wait('#clicks','1');
      assert.equal(await hits(one),1);
      console.log('PASS manual, favorites, balance and ambiguous button');
      await wait('.bonus-clock span','До бонуса');
      const first=await clock('forest');
      assert.ok(first.since && first.at===first.since);
      await popup.waitForFunction(()=>document.querySelector('.bonus-clock progress').value>=1000);
      await one.evaluate(()=>document.querySelector('video:not([hidden])').pause());
      await wait('.bonus-clock span','Отсчёт на паузе');
      const paused=await popup.locator('.bonus-clock strong').textContent();
      await popup.waitForTimeout(1200);
      assert.equal(await popup.locator('.bonus-clock strong').textContent(),paused);
      await one.evaluate(()=>document.querySelector('video:not([hidden])').play());
      await wait('.bonus-clock span','До бонуса');
      await insert(one,button.replace('hits++;this.remove()','return false'));
      await one.locator('#chest button').click();
      await settle();
      assert.equal((await clock('forest')).at,first.at);
      await insert(one,button.replace('hits++;',''));
      await one.locator('#chest button').click();
      await settle();
      assert.ok((await clock('forest')).at>first.at);
      await ui(); await wait('.bonus-clock span','До бонуса');
      await wait('#clicks','1');
      console.log('PASS confirmed claim, timer pause, unsuccessful click and direct manual collection');
      await click('#history');
      await popup.locator('.record').first().waitFor();
      assert.equal(await popup.locator('.record strong').first().textContent(),'forest');
      await click('#en');
      await wait('#history','History');
      await wait('.record .tag','Manual');
      assert.doesNotMatch(await popup.locator('body').innerText(),/[А-Яа-я]/);
      await click('#points');
      await wait('.empty','No gains observed yet');
      await one.evaluate(()=>document.querySelector('[data-test-selector="balance-string"]').firstChild.data='18,300');
      await wait('.score','+50');
      await one.evaluate(()=>document.querySelector('[data-test-selector="balance-string"]').textContent='18.3K');
      await settle();
      await one.evaluate(()=>document.querySelector('[data-test-selector="balance-string"]').textContent='19,000');
      await popup.waitForTimeout(1000);
      await ui(); await wait('#history','History');
      await click('#points'); await wait('.score','+50');
      await click('#ru'); await wait('#history','История');
      await click('#live');
      console.log('PASS history, balance gains, language switch and persistence');
      await click('#auto'); await click('#enable');
      await popup.waitForFunction(()=>document.querySelector('#auto').checked);
      await protectedTab('forest',true);
      await popup.getByText(/Идёт просмотр( в фоне)? · В памяти/).waitFor();
      if(process.env.POINTLEAF_TIMER_PREVIEW) await popup.locator('body').screenshot({path:process.env.POINTLEAF_TIMER_PREVIEW});
      // Advance the stored playback interval in this disposable test profile.
      await sw.evaluate(async()=>{
        const start=Date.now()-898500;
        await chrome.storage.session.set({'timer:forest':{at:start,watched:0,since:start}});
      });
      await wait('.bonus-clock span','Ждём появления бонуса');
      assert.equal(await popup.locator('.bonus-clock strong').textContent(),'');
      assert.equal(await hits(one),1);
      await wait('#ready','0');
      await wait('#clicks','1');
      console.log('PASS timer expiry waits for a real button');
      await click('#keep');
      await protectedTab('forest',false);
      await click('#keep');
      await protectedTab('forest',true);
      console.log('PASS discard policy enabled and reversible');
      await insert(one); await settle();
      assert.equal(await hits(one),1);
      const two=await stream('starlight');
      const twin=await stream('starlight');
      await Promise.all([insert(two),insert(twin)]);
      await wait('#clicks','2'); await settle();
      assert.equal((await hits(two))+(await hits(twin)),1);
      const shared=await clock('starlight');
      assert.ok(shared.since);
      await two.evaluate(()=>document.querySelector('video').pause());
      await settle();
      assert.equal((await clock('starlight')).since,shared.since);
      await Promise.all([two,twin].map(p=>p.evaluate(()=>{
        document.querySelector('[data-test-selector="balance-string"]').textContent='18 350';
      })));
      await popup.waitForTimeout(1400);
      const earned=await sw.evaluate(async()=> (await chrome.storage.local.get('earned')).earned);
      assert.deepEqual(earned,{'channel:forest':50,'channel:starlight':100});
      console.log('PASS abbreviated balances skipped, duplicate tabs credited once per channel');
      console.log('PASS cooldown and deduplication across tabs');
      const three=await stream('cosmos');
      await popup.bringToFront();
      await click('#refresh'); await wait('#playing','3');
      await popup.locator('article').filter({hasText:'cosmos'}).locator('.pause').click();
      await popup.locator('article').filter({hasText:'cosmos'}).getByText('Возобновить').waitFor();
      await protectedTab('cosmos',false);
      await insert(three);
      await settle();
      assert.equal(await hits(three),0);
      await popup.locator('article').filter({hasText:'cosmos'}).locator('.pause').click();
      await wait('#clicks','3');
      await protectedTab('cosmos',true);
      assert.equal(await hits(three),1);
      console.log('PASS pause and resume');
      const four=await stream('meadow');
      await four.locator('video').evaluate(v=>v.pause());
      await insert(four);
      await settle(); assert.equal(await hits(four),0);
      await insert(four,button.replace('<button','<button disabled'));
      await four.locator('video').evaluate(v=>v.play());
      await settle(); assert.equal(await hits(four),0);
      await four.locator('#chest button').evaluate(b=>b.disabled=false);
      await wait('#clicks','4');
      assert.equal(await hits(four),1);
      console.log('PASS actual playback and disabled control');
      const spa=await stream('directory');
      await protectedTab('directory',false);
      await spa.evaluate(()=>history.pushState(null,'','/orchard'));
      await popup.waitForTimeout(1350);
      await protectedTab('orchard',true);
      await insert(spa);
      await wait('#clicks','5');
      assert.equal(await hits(spa),1);
      await spa.evaluate(()=>history.pushState(null,'','/directory'));
      await protectedTab('directory',false);
      await spa.close();
      console.log('PASS same-document navigation');
      for(const p of [one,two,twin,three,four])assert.equal(await p.evaluate(()=>window.wrong),0);
      await click('#auto'); await settle();
      await protectedTab('forest',false);
      const five=await stream('northwind');
      await insert(five);
      await popup.bringToFront();
      await click('#refresh'); await wait('#playing','5');
      await settle(); assert.equal(await hits(five),0);
      const moduleStats=await sw.evaluate(async()=>{
        const instance=await engine();
        const start=performance.now();
        let accepted=0;
        for(let i=0;i<100000;i++) accepted+=instance.decide(31,i&7,65000,5000)===2;
        return {wasmMemory:instance.memory.buffer.byteLength, ms100k:performance.now()-start,accepted};
      });
      assert.equal(moduleStats.accepted,62500);
      console.log('Rust/WASM',moduleStats);
      if(process.env.POINTLEAF_PREVIEW)await popup.locator('body').screenshot({path:process.env.POINTLEAF_PREVIEW});
      await insert(five,'');
      await click('#auto'); await click('#enable');
      await protectedTab('forest',true);
      await click('#clear');await click('#cancelReset');
      assert.equal(await popup.isChecked('#auto'),true);
      await click('#clear');await click('#erase');await wait('#clicks','0');
      assert.equal(await clock('forest'),undefined);
      await protectedTab('forest',false);
      assert.deepEqual(await sw.evaluate(()=>chrome.storage.local.get(['earned','history'])),{history:[],earned:{}});
      await click('#saved');await popup.locator('.empty').waitFor();
      console.log('PASS disable and reset');
      await popup.close();
      const cdp=await ctx.newCDPSession(five);
      await cdp.send('Performance.enable');
      await five.evaluate(()=>{document.querySelector('video').pause();});
      await settle();
      // 10,000 unrelated chat nodes. The isolated watcher should ignore all of them.
      const read=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
      const before=await read();
      await five.evaluate(()=>{
        const el=document.querySelector('#chat');
        for(let i=0;i<10000;i++)el.append(document.createElement('span'));
        el.replaceChildren();
      });
      await settle();
      const after=await read();
      console.log('Synthetic chat burst, page-wide ScriptDuration ms:',Math.round((after.ScriptDuration-before.ScriptDuration)*1000));
      assert.equal(await hits(five),0);
      assert.deepEqual(errors,[]);
    }catch(e){
      console.log('Popup:',await popup.locator('body').innerText({timeout:1200}).catch(()=>null),'errors:',errors);
      throw e;
    }
  } finally {await ctx.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
