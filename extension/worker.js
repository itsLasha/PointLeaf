'use strict';
importScripts('shared.js');

// WASM is private to this extension. The only fetch is a packaged local file.
let moduleReady;
async function engine() {
  moduleReady ??= WebAssembly.instantiateStreaming(fetch(chrome.runtime.getURL('core.wasm')), {})
    .then(result => result.instance.exports);
  return moduleReady;
}

const {channel, options, age} = PointLeaf;
const session = chrome.storage.session;
const local = chrome.storage.local;
const settings = () => local.get({auto:false, paused:[], keep:true});

// Change only the discard policy. Never bring the tab to the front or change page visibility.
// Remember ownership so a pre-existing exemption isn't removed on pause or navigation.
let policyQueue = Promise.resolve();
function reconcile(tabId) {
  policyQueue=policyQueue.then(async()=>{
    const key='protected:'+tabId;
    const [prefs,record,tab]=await Promise.all([
      settings(), session.get(key), chrome.tabs.get(tabId).catch(()=>null)
    ]);
    const name=channel(tab?.url);
    const protect=name && !tab.discarded && prefs.keep && options(prefs,name,false)===1;
    if (!protect) {
      if (!record[key]) return;
      if (tab?.autoDiscardable===false) await chrome.tabs.update(tabId,{autoDiscardable:true});
      await session.remove(key);
    } else if (tab.autoDiscardable===true) {
      const updated=await chrome.tabs.update(tabId,{autoDiscardable:false});
      if (updated?.autoDiscardable===false) await session.set({[key]:true});
    }
  }).catch(()=>{}); // A tab may disappear between get() and update().
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area!=='local' || !(changes.auto || changes.keep || changes.paused)) return;
  chrome.tabs.query({url:'https://www.twitch.tv/*'}).then(tabs=>{
    for (const tab of tabs) reconcile(tab.id);
  });
});
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
  if (change.discarded || change.frozen || change.status==='loading' || change.url) {
    const keep = change.discarded || change.frozen || change.status==='loading' ? '' : channel(tab.url);
    enqueue(()=>stopWatching(id,keep,!tab.active && (change.discarded || change.frozen)));
  }
  if (change.url || change.status==='complete') {
    if (channel(tab.url) || tab.autoDiscardable===false) reconcile(id);
  }
});
chrome.tabs.onRemoved.addListener(id=>{
  session.remove('protected:'+id);
  enqueue(()=>stopWatching(id,''));
});

// Serialize claims and playback transitions across tabs, including worker wake-ups.
let tail = Promise.resolve();
function enqueue(task) {
  const job = tail.then(task);
  tail = job.then(() => {}, () => {});
  return job;
}

// Store only open, playing Twitch tabs. Multiple copies count as one viewing interval.
async function stopWatching(id,keep,suspended=false) {
  const {viewers={}}=await session.get('viewers');
  const name=viewers[id];
  if (name && name!==keep) {
    await track(viewers,id,'');
    if (suspended) await notifyStopped(name,viewers);
  }
}

async function notifyStopped(name,viewers) {
  if (Object.values(viewers).includes(name)) return;
  const {alerts,lang}=await local.get({alerts:false,lang:chrome.i18n.getUILanguage().slice(0,2)});
  if (!alerts || !await chrome.permissions.contains({permissions:['notifications']})) return;
  const key='alert:'+name;
  if (age(Date.now(),(await session.get(key))[key])<60000) return;
  await chrome.notifications.create(key,{
    type:'basic', iconUrl:chrome.runtime.getURL('leaf128.png'), title:'PointLeaf · '+name,
    message:lang==='ru' ? 'Трансляция в фоне остановилась. Проверьте вкладку Twitch.' :
      'Background playback stopped. Check the Twitch tab.'
  });
  await session.set({[key]:Date.now()});
}
chrome.permissions.onRemoved.addListener(({permissions})=>{
  if (permissions?.includes('notifications')) local.set({alerts:false});
});

async function recordBalance({name,before,after}) {
  const key='balance:'+name;
  const change=PointLeaf.credit((await session.get(key))[key],before,after,Date.now());
  if (!change) return;
  await session.set({[key]:change});
  if (!change.gain) return;
  const {earned}=await local.get({earned:{}});
  const id='channel:'+name;
  earned[id]=(earned[id] || 0)+change.gain;
  await local.set({earned});
}
async function recordBonus({name,at,automatic}) {
  const {history}=await local.get({history:[]});
  if (history.some(item=>item.name===name && Math.abs(at-item.at)<10000)) return;
  history.push({name,at,automatic:automatic===true});
  history.sort((a,b)=>b.at-a.at);
  await local.set({history:history.slice(0,200)});
}
async function reset() {
  await local.set({auto:false,paused:[],saved:[],keep:true,alerts:false,history:[],earned:{}});
  const keys=Object.keys(await session.get(null)).filter(k=>/^(event|timer|balance|alert):/.test(k));
  await session.remove(keys);
  return {ok:true};
}
async function track(viewers,id,playing,claim) {
  const previous=viewers[id];
  if (!claim && (previous || '')===playing) return;
  if (playing) viewers[id]=playing;
  else delete viewers[id];
  const active=new Set(Object.values(viewers));
  const updates={viewers};
  const now=Date.now();
  for (const name of new Set([previous,playing,claim?.name])) {
    if (!name) continue;
    const key='timer:'+name;
    const clock=(await session.get(key))[key];
    if (claim?.name===name && (!clock || claim.at>clock.at)) {
      updates[key]={at:claim.at,watched:0,since:active.has(name) ? claim.at : null};
    } else if (clock) {
      const next=PointLeaf.playback(clock,active.has(name),now);
      if (next!==clock) updates[key]=next;
    }
  }
  await session.set(updates);
}
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (sender.id===chrome.runtime.id && sender.url===chrome.runtime.getURL('popup.html') && msg?.op==='reset') {
    enqueue(reset).then(respond,()=>respond({error:true}));
    return true;
  }
  // sender.url may still be the initial document URL after Twitch's SPA navigation.
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab ||
      !sender.url?.startsWith('https://www.twitch.tv/') ||
      msg?.name !== channel(sender.tab.url) || (!msg.name && msg.op!=='status') ||
      !['status','reserve','commit','clicked','bonus','balance','stopped'].includes(msg.op)) return;
  const job = enqueue(() => handle(msg, sender));
  job.then(respond, () => respond({error:true}));
  return true;
});

async function handle(msg, sender) {
  const {name, op} = msg;
  const tabId = sender.tab.id;
  if (op==='balance') {
    await recordBalance(msg);
    return {ok:true};
  }
  if (op==='stopped') {
    const tab=await chrome.tabs.get(tabId);
    if (!tab.active && channel(tab.url)===name) await notifyStopped(name,(await session.get({viewers:{}})).viewers);
    return {ok:true};
  }
  if (op === 'status' || op === 'bonus') {
    const {viewers={}}=await session.get('viewers');
    if (op==='bonus' && (!Number.isSafeInteger(msg.at) || msg.at>Date.now() || Date.now()-msg.at>15000)) return {ok:false};
    await track(viewers,tabId,msg.playing ? name : '',op==='bonus' ? msg : null);
    if (op==='bonus') {
      await recordBonus(msg);
      return {ok:true};
    }
  }
  if (op === 'status') {
    reconcile(tabId);
    await chrome.action.setBadgeBackgroundColor({tabId, color:'#7DF2B4'});
    await chrome.action.setBadgeText({tabId, text:name && msg.ready ? '+' : ''});
    return {ok:true};
  }
  const wasm = await engine();
  const key = 'event:' + name;
  const state = (await session.get(key))[key] || {count:0};
  const config = await settings();
  const now = Date.now();
  const lease = state.lease;
  if (op === 'reserve') {
    const manual = msg.manual === true;
    const decision = wasm.decide(msg.flags, options(config,name,manual),
      age(now,state.last), age(now,lease?.time));
    if (decision !== 2) return {decision,retryMs:decision===4 ? 4100 : 60000};
    state.lease = {id:crypto.randomUUID(), time:now, document:sender.documentId, manual};
    await session.set({[key]:state});
    return {decision, id:state.lease.id};
  }
  if (!lease || lease.id !== msg.id || lease.document !== sender.documentId) return {ok:false};
  if (op === 'commit') {
    if (lease.committed || !wasm.commit(msg.flags, options(config,name,lease.manual), age(now,lease.time))) {
      return {ok:false};
    }
    state.last = now; // Block duplicates even if a tab closes before acknowledging.
    lease.committed = true;
  } else {
    if (!lease.committed) return {ok:false};
    state.count += 1;
    state.lastClick = now;
    delete state.lease;
  }
  await session.set({[key]:state});
  return {ok:true};
}
