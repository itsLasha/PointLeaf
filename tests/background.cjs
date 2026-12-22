// Unlike Playwright's regular page tests, this test needs Chromium's native
// background visibility and throttling. All stream pages are local fixtures.
const puppeteer=require('puppeteer-core');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
const dir=path.resolve(__dirname,'../extension');
const mock='<!doctype html><main class="video-player"><video muted autoplay></video></main>'+
  '<div class="community-points-summary"><button data-a-target="community-points-summary">60</button></div>'+
  '<script>window.hits=0;const v=document.querySelector("video"),c=document.createElement("canvas");'+
  'v.srcObject=c.captureStream(5);const ctx=c.getContext("2d");'+
  'setInterval(()=>{ctx.fillStyle="teal";ctx.fillRect(0,0,100,100)},200);</script>';
(async()=>{
  const browser=await puppeteer.launch({
    executablePath:chromium.executablePath(),headless:true,pipe:true,enableExtensions:[dir],
    ignoreDefaultArgs:['--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding',
      '--disable-background-timer-throttling'],
    args:['--disable-background-networking','--autoplay-policy=no-user-gesture-required']
  });
  try {
    const target=await browser.waitForTarget(t=>t.type()==='service_worker' && t.url().endsWith('/worker.js'),{timeout:8000});
    const sw=await target.worker();
    const p=await browser.newPage();
    p.setDefaultTimeout(7000);
    await p.setRequestInterception(true);
    p.on('request',r=>r.url()==='https://www.twitch.tv/forest' ?
      r.respond({status:200,contentType:'text/html',body:mock}) : r.abort());
    await p.goto('https://www.twitch.tv/forest');
    await p.waitForFunction(()=>document.querySelector('video').currentTime>0);
    const tabId=await sw.evaluate(async()=>{
      const [tab]=await chrome.tabs.query({url:'https://www.twitch.tv/forest'});
      // Stub only OS delivery. Never prompt or display a real notification.
      globalThis.notices=[];
      chrome.permissions.contains=async()=>true;
      Object.defineProperty(chrome,'notifications',{value:{create:async(id,info)=>notices.push([id,info])}});
      await chrome.storage.local.set({auto:true,lang:'ru',alerts:true});
      return tab.id;
    });
    const policy=async expected=>{
      for(let i=0;i<50;i++){
        const tab=await sw.evaluate(id=>chrome.tabs.get(id),tabId);
        if(tab.autoDiscardable===expected) return tab;
        await new Promise(r=>setTimeout(r,80));
      }
      assert.fail('Unexpected autoDiscardable, expected '+expected);
    };
    await policy(false);
    const other=await browser.newPage();
    await other.bringToFront();
    await p.waitForFunction(()=>document.hidden && !document.hasFocus(),{polling:100});
    assert.equal((await policy(false)).active,false);
    // Simulate a player that stops painting the video layer, while its clock still advances.
    const before=await p.evaluate(()=>{
      v.style.display='none';
      return v.currentTime;
    });
    await p.waitForFunction(t=>v.currentTime>t && !v.checkVisibility(),{polling:100},before);
    const panel=async()=>{
      const popup=await browser.newPage();
      popup.setDefaultTimeout(6500);
      await popup.goto(new URL('popup.html',target.url()).href);
      return popup;
    };
    const expectStatus=async(popup,playing,label)=>{
      try {
        await popup.waitForFunction((count,label)=>
          document.querySelector('#playing')?.textContent===count &&
          document.querySelector('.channel span')?.textContent.includes(label),{},String(playing),label);
      } catch {
        assert.fail('Expected '+label+', got '+await popup.evaluate(()=>document.querySelector('.channel span')?.textContent));
      }
    };
    const initial=await panel();
    await expectStatus(initial,1,'Идёт просмотр в фоне');
    await initial.close();
    await other.bringToFront();
    console.log('PASS hidden player with advancing media clock is counted by the popup');
    await p.evaluate(()=>{
      const bonus=document.createElement('button');
      bonus.className='claimable-bonus';
      bonus.textContent='Bonus';
      bonus.onclick=()=>{
        window.hits++;
        window.inBackground=document.hidden && !document.hasFocus();
        bonus.remove();
      };
      document.querySelector('.community-points-summary').append(bonus);
    });
    await p.waitForFunction(()=>window.hits===1,{polling:100});
    assert.equal(await p.evaluate(()=>window.inBackground),true);
    assert.equal(await other.evaluate(()=>document.hasFocus()),true);
    assert.equal((await policy(false)).active,false);
    console.log('PASS background bonus with popup closed, hidden tab protected, focus unchanged');
    const clock=()=>sw.evaluate(async()=> (await chrome.storage.session.get('timer:forest'))['timer:forest']);
    for(let i=0;i<40 && !(await clock());i++)await new Promise(r=>setTimeout(r,100));
    assert.ok((await clock())?.since);
    assert.equal(await sw.evaluate(async()=> (await chrome.storage.local.get('history')).history[0].automatic),true);
    const popup=await panel();
    await expectStatus(popup,1,'Идёт просмотр в фоне');
    await p.evaluate(()=>{
      v.pause();
      const preview=document.createElement('div');
      preview.dataset.aTarget='video-preview';
      const extra=document.createElement('video');
      extra.muted=true;
      extra.srcObject=v.srcObject;
      preview.append(extra);
      document.querySelector('main').append(preview);
      return extra.play();
    });
    await expectStatus(popup,0,'Плеер на паузе в фоне');
    await popup.waitForFunction(()=>document.querySelector('.bonus-clock span')?.textContent==='Отсчёт на паузе');
    assert.equal(await sw.evaluate(()=>notices.length),0);
    for(let i=0;i<52 && !await sw.evaluate(()=>notices.length);i++)await new Promise(r=>setTimeout(r,500));
    const noticesSent=await sw.evaluate(()=>notices);
    assert.equal(noticesSent.length,1);
    assert.equal(noticesSent[0][0],'alert:forest');
    assert.match(noticesSent[0][1].message,/остановилась/);
    console.log('PASS one localized alert for sustained hidden pause, OS delivery mocked');
    assert.equal((await clock()).since,null);
    console.log('PASS real pause stops timer even with autoplaying preview');
    await p.evaluate(()=>v.play());
    await expectStatus(popup,1,'Идёт просмотр в фоне');
    assert.ok((await clock()).since);
    // Simulate an audio-only stream with a muted, silent source inside the player.
    await p.evaluate(async()=>{
      v.pause();
      const audio=document.createElement('audio');
      audio.muted=true;
      const ac=window.testContext=new AudioContext();
      const output=ac.createMediaStreamDestination();
      const source=ac.createConstantSource();
      source.offset.value=0;
      source.connect(output);
      source.start();
      audio.srcObject=output.stream;
      document.querySelector('main').append(audio);
      await ac.resume();
      await audio.play();
    });
    await p.waitForFunction(()=>document.querySelector('audio').currentTime>0.4,{polling:100});
    await expectStatus(popup,1,'Идёт просмотр в фоне');
    assert.ok((await clock()).since);
    await p.evaluate(()=>document.querySelector('audio').pause());
    await expectStatus(popup,0,'Плеер на паузе в фоне');
    await p.evaluate(()=>v.play());
    await expectStatus(popup,1,'Идёт просмотр в фоне');
    await popup.close();
    console.log('PASS audio-only background stream, pause and resume');
    await p.goto('about:blank');
    await policy(true);
    for(let i=0;i<30 && (await clock()).since;i++)await new Promise(r=>setTimeout(r,100));
    assert.equal((await clock()).since,null);
    assert.ok((await clock()).watched>0);
    console.log('PASS background timer starts after collection, pauses on leaving the channel');
    console.log('PASS discard setting restored on navigation away');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
