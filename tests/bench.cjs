// Windows, offline fixture. The control and treatment run in fresh Chromium profiles.
const {chromium}=require('playwright-core');
const {execFileSync}=require('node:child_process');
const os=require('node:os');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const assert=require('node:assert/strict');
const dir=path.resolve(__dirname,'../extension');
const url='https://www.twitch.tv/forest';
const pageHTML=`<main><video muted autoplay></video></main>
<div class="community-points-summary"><span data-test-selector="balance-string">120</span></div>
<script>
const c=document.createElement('canvas'),ctx=c.getContext('2d');
c.width=320;c.height=180;
document.querySelector('video').srcObject=c.captureStream(5);
let frame=0;
setInterval(()=>{ctx.fillStyle=++frame%2?'teal':'navy';ctx.fillRect(0,0,320,180)},200);
</script>`;
function privateMiB(ids){
  if(!ids.every(Number.isSafeInteger)) throw Error('Invalid PID');
  const code='(Get-Process -Id '+ids.join(',')+' -ErrorAction Stop | Measure-Object -Property PrivateMemorySize64 -Sum).Sum';
  return Number(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',code],
    {windowsHide:true,encoding:'utf8'}).trim())/1048576;
}
async function run(enabled){
  const args=['--disable-background-networking','--autoplay-policy=no-user-gesture-required'];
  if(enabled)args.push('--disable-extensions-except='+dir,'--load-extension='+dir);
  const ctx=await chromium.launchPersistentContext('',{headless:true,channel:'chromium',args});
  try {
    await ctx.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html',body:pageHTML}):r.abort());
    if(enabled){
      const sw=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
      await sw.evaluate(()=>chrome.storage.local.set({auto:true}));
    }
    const p=ctx.pages()[0];
    await p.goto(url);
    await p.waitForFunction(()=>document.querySelector('video').currentTime>1);
    if(enabled){
      await p.evaluate(()=>{
        const btn=document.createElement('button');
        btn.textContent='Bonus';btn.className='claimable-bonus';
        btn.onclick=()=>btn.remove();
        document.querySelector('.community-points-summary').append(btn);
      });
      await p.waitForSelector('.claimable-bonus',{state:'detached',timeout:5000});
    }
    await sleep(2500);
    const browserSession=await ctx.browser().newBrowserCDPSession();
    const sample=async()=>{
      const {processInfo}=await browserSession.send('SystemInfo.getProcessInfo');
      return {time:performance.now(),cpu:new Map(processInfo.map(x=>[x.id,x.cpuTime]))};
    };
    const start=await sample();
    const memory=[privateMiB([...start.cpu.keys()])];
    await sleep(7500);
    memory.push(privateMiB([...(await sample()).cpu.keys()]));
    await sleep(7500);
    const end=await sample();
    memory.push(privateMiB([...end.cpu.keys()]));
    const cpu=[...end.cpu].reduce((sum,[id,seconds])=>sum+seconds-(start.cpu.get(id)||0),0);
    assert.ok(cpu>=0 && memory.every(v=>v>0));
    const ms=end.time-start.time;
    return {version:ctx.browser().version(),enabled,seconds:ms/1000,oneCorePercent:100000*cpu/ms,
      privateMiB:memory.reduce((a,b)=>a+b)/memory.length};
  } finally {await ctx.close();}
}
(async()=>{
  if(process.platform!=='win32')throw Error('This benchmark uses Windows private bytes');
  console.log(os.release(),os.cpus().length,'logical processors');
  for(const mode of [false,true,true,false,false,true])console.log(JSON.stringify(await run(mode)));
})().catch(err=>{console.error(err);process.exitCode=1});
