// Real extension popup with local fixtures and synthetic account data only.
const {chromium}=require('playwright-core');
const {PNG}=require('pngjs');
const {GIFEncoder,quantize,applyPalette}=require('gifenc');
const path=require('node:path');
const fs=require('node:fs');
const dir=path.resolve(__dirname,'../extension');
const out=path.resolve(__dirname,'../docs');
fs.mkdirSync(out,{recursive:true});
const mock=`<style>body{background:#101419}</style><main><video muted autoplay></video></main>
<div class="community-points-summary"><span data-test-selector="balance-string">8,420</span></div>
<script>
const c=document.createElement('canvas'),ctx=c.getContext('2d');
document.querySelector('video').srcObject=c.captureStream(5);
setInterval(()=>ctx.fillRect(0,0,50,50),200);
</script>`;
(async()=>{
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    viewport:{width:382,height:600},timezoneId:'UTC',
    args:['--disable-background-networking','--disable-extensions-except='+dir,'--load-extension='+dir]});
  try {
    await ctx.route('**/*',r=>r.request().url().startsWith('chrome-extension://')?r.continue():
      r.request().url().startsWith('https://www.twitch.tv/')?r.fulfill({contentType:'text/html',body:mock}):r.abort());
    const sw=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
    const names=['mintgrove','pixelriver','nightowl','orbitcast'];
    const p=ctx.pages()[0];
    await p.goto('https://www.twitch.tv/mintgrove');
    await p.waitForFunction(()=>document.querySelector('video').currentTime>0);
    await sw.evaluate(async names=>{
      const history=names.slice(1).map((name,i)=>({name,automatic:i%2===0,at:Date.now()-(21+i*18)*60000}));
      const earned=Object.fromEntries(names.map((n,i)=>['channel:'+n,[1750,1250,830,410][i]]));
      await chrome.storage.local.set({lang:'en',saved:names,history,earned});
    },names);
    const popup=await ctx.newPage();
    popup.setDefaultTimeout(6000);
    await popup.goto(new URL('popup.html',sw.url()).href);
    const wait=ms=>popup.waitForTimeout(ms);
    const gif=GIFEncoder();
    async function frame(delay,filename) {
      await wait(320);
      if (filename) await popup.locator('body').screenshot({path:path.join(out,filename+'.png')});
      if (!delay) return;
      const {width,height,data}=PNG.sync.read(await popup.screenshot());
      const palette=quantize(data,256);
      gif.writeFrame(applyPalette(data,palette),width,height,{palette,delay,repeat:0});
    }
    await popup.waitForFunction(()=>document.querySelector('#playing').textContent==='1');
    await frame(1250);
    await p.evaluate(()=>{
      const btn=document.createElement('button');
      btn.className='claimable-bonus';
      btn.textContent='Bonus';
      btn.onclick=()=>{btn.remove();document.querySelector('[data-test-selector]').textContent='8,470';};
      document.querySelector('.community-points-summary').append(btn);
    });
    await popup.locator('.claim').waitFor();
    await frame(1500,'bonus-en');
    await popup.locator('.claim').click();
    await popup.getByText('+1,800',{exact:true}).waitFor();
    await frame(1350);
    await popup.locator('#history').click();
    await popup.locator('.record').first().waitFor();
    await frame(2050,'history-en');
    await popup.locator('#points').click();
    await frame(2100,'points-en');
    await popup.locator('#ru').click();
    await popup.getByText('Баллы',{exact:true}).waitFor();
    await frame(1350,'points-ru');
    await popup.locator('#history').click();
    await frame(1350,'history-ru');
    await popup.locator('#live').click();
    await popup.locator('#auto').click();
    await popup.locator('#enable').click();
    await popup.getByText(/В памяти/).waitFor();
    await sw.evaluate(async()=>{
      const at=Date.now()-387000;
      await chrome.storage.session.set({'timer:mintgrove':{at,since:at,watched:0}});
    });
    await frame(1700,'watch-ru');
    await popup.locator('#en').click();
    await frame(1750,'watch-en');
    gif.finish();
    fs.writeFileSync(path.join(out,'demo.gif'),gif.bytes());
  } finally {await ctx.close();}
})().catch(err=>{console.error(err);process.exitCode=1});
