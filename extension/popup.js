'use strict';
const $ = id => document.getElementById(id);
const local = chrome.storage.local;
let view='live';
let lang;
const t=key=>strings[key]?.[lang==='ru'?0:1] || '';
const number=value=>value.toLocaleString(lang);
function translate(prefs) {
  lang=prefs.lang==='ru'?'ru':'en';
  document.documentElement.lang=lang;
  for (const code of ['ru','en']) $(code).setAttribute('aria-pressed',String(lang===code));
  for (const id of ['live','saved','history','points','enable']) $(id).textContent=t(id);
  for (const id of ['auto','keep']) $(id).previousElementSibling.textContent=t(id);
  for (const id of ['playing','ready','clicks']) $(id).previousElementSibling.firstChild.textContent=t(id)+' ';
  $('clicks').parentNode.title=t('clickHelp');
  $('alerts').setAttribute('aria-pressed',String(prefs.alerts));
  $('alerts').title=t(prefs.alerts?'alertsOn':'alertsOff');
  $('refresh').title=t('refresh');
  for(const id of ['refresh','alerts']) $(id).setAttribute('aria-label',$(id).title);
  $('name').placeholder=t('placeholder');
  $('name').setAttribute('aria-label',t('channel'));
  const labels={'#protection p':'keepHelp','#warning p':'warning','#back':'cancel','#add button':'add',
    'footer span':'device','#clear':'reset','#confirm p':'confirm','#erase':'erase','#cancelReset':'cancel'};
  for(const [selector,key] of Object.entries(labels)) document.querySelector(selector).textContent=t(key);
  const template=$('entry').content;
  template.querySelector('.claim').textContent=t('claim');
  template.querySelector('.star').title=t('pin');
  template.querySelector('.bonus-clock').title=t('estimate');
  template.querySelector('progress').setAttribute('aria-label',t('progress'));
}
let generation = 0;
let refreshTimer;
const settings = () => local.get({auto:false,paused:[],saved:[],keep:true,alerts:false,
  lang:chrome.i18n.getUILanguage().slice(0,2),earned:{},...(view==='history'?{history:[]}:{})});
const message = (tab, op, name) => chrome.tabs.sendMessage(tab.id, {op,name}, {frameId:0});
const note = text => { $('notice').textContent=text; };
const openChannel = name => chrome.tabs.create({url:'https://www.twitch.tv/'+name});

function setView(next) {
  view=next;
  for(const id of ['live','saved','history','points']) $(id).setAttribute('aria-pressed',String(id===view));
  $('add').hidden=view!=='saved';
  $('list').scrollTop=0;
  note('');
  render();
}
async function toggleItem(key,name) {
  const list = (await settings())[key];
  await local.set({[key]:list.includes(name) ? list.filter(x=>x!==name) : [...list,name]});
  await render();
}
// Only the open popup ticks. No background polling or once-per-second storage writes.
let ticks=[], tickTimer;
function updateClocks() {
  ticks=ticks.filter(tick=>tick());
  if (!ticks.length) clearInterval(tickTimer);
}
function showClock(box,clock) {
  box.hidden=false;
  const label=box.querySelector('span');
  if (!clock) {
    label.textContent=t('first');
    return;
  }
  const time=box.querySelector('strong');
  const bar=box.querySelector('progress');
  bar.max=PointLeaf.bonusMs;
  bar.hidden=false;
  box.classList.toggle('paused',clock.since==null);
  function tick() {
    bar.value=PointLeaf.elapsed(clock,Date.now());
    const due=bar.value>=bar.max;
    label.textContent=due ? t('due') : clock.since==null ? t('pausedClock') : t('until');
    time.textContent=due ? '' : '≈ '+PointLeaf.countdown(bar.value);
    return !due && clock.since!=null;
  }
  if (tick()) ticks.push(tick);
}
function card(name,tab,state,prefs,stats,clock) {
  const node = $('entry').content.firstElementChild.cloneNode(true);
  const q = selector=>node.querySelector(selector);
  const pinned=prefs.saved.includes(name);
  const paused=prefs.paused.includes(name);
  const star=q('.star');
  star.setAttribute('aria-pressed',String(pinned));
  star.title=pinned?t('unpin'):t('pin');
  star.setAttribute('aria-label',star.title);
  star.onclick=()=>toggleItem('saved',name);
  q('strong').textContent=name;
  const status=!tab ? t('openLink') : tab.discarded ? t('discarded') :
    tab.frozen ? t('frozen') : !state ? t('refreshPage') :
    !(state.flags&1) ? t(state.reason) || t('stopped') : !(state.flags&2) ? t('chat') :
    t(state.feedback) || (state.ready ? t('available') : state.background ? t('background') : t('watching'));
  const guarded=prefs.auto && prefs.keep && !paused && tab?.autoDiscardable===false;
  const detail=status+(guarded && (state?.flags&1) && !state.ready && !state.feedback ? t('guarded') : '');
  q('.channel span').textContent=detail;
  q('.channel span').title=detail;
  q('.channel').title=tab?t('go'):t('open');
  q('.channel').onclick=async()=>{
    if (!tab) return openChannel(name);
    await chrome.tabs.update(tab.id,{active:true});
    await chrome.windows.update(tab.windowId,{focused:true});
  };
  q('.balance').textContent=state?.balance || '';
  q('.balance').title=t('balance');
  if (state?.ready) {
    node.classList.add('ready');
    const button=q('.claim');
    button.hidden=false;
    button.disabled=state.busy;
    button.onclick=async()=>{
      button.disabled=true;
      try {
        const result=await message(tab,'claim',name);
        note(result?.ok ? t('sent') :
          t(result?.feedback) || t('gone'));
      } catch { note(t('refreshTab')); }
      await render();
    };
  }
  if (tab && !state?.ready && (clock || state?.flags&2)) showClock(q('.bonus-clock'),clock);
  q('.meta span').textContent=t('session')+(stats?.count || 0);
  const gain=prefs.earned['channel:'+name];
  q('.gain').textContent=gain?'+'+number(gain):'';
  q('.gain').title=t('earned');
  const pause=q('.pause');
  pause.hidden=!prefs.auto;
  pause.textContent=paused?t('resume'):t('pause');
  pause.onclick=()=>toggleItem('paused',name);
  return node;
}

function empty() {
  const favorites=view==='saved';
  const box=document.createElement('div');
  box.className='empty';
  const title=document.createElement('strong');
  title.textContent=favorites?t('emptySaved'):t('emptyLive');
  const desc=document.createElement('p');
  desc.textContent=favorites?t('addHelp'):t('openHelp');
  const button=document.createElement('button');
  button.textContent=favorites?t('enter'):t('twitch');
  button.onclick=()=>favorites?$('name').focus():chrome.tabs.create({url:'https://www.twitch.tv/directory'});
  box.append(title,desc,button);
  return box;
}

function archive(prefs) {
  const history=view==='history';
  const rows=history ? prefs.history : Object.entries(prefs.earned)
    .map(([key,gain])=>({name:key.slice(8),gain})).sort((a,b)=>b.gain-a.gain);
  $('hint').textContent=t(history?'historyHint':'pointHint');
  const date=new Intl.DateTimeFormat(lang,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const nodes=rows.map(({name,gain,at,automatic},index)=>{
    const row=document.createElement('article');
    row.className='record';
    const symbol=document.createElement('div');
    symbol.className='symbol';
    if (history) symbol.append($('entry').content.querySelector('.bonus-clock svg').cloneNode(true));
    else symbol.textContent=index+1;
    const info=document.createElement('div');
    info.className='info';
    const title=document.createElement('strong');
    title.textContent=name;
    const detail=document.createElement(history?'small':'div');
    const value=document.createElement('span');
    if (history) {
      detail.textContent=date.format(at);
      value.className='tag';
      value.textContent=t(automatic?'automatic':'manual');
    } else {
      detail.className='track';
      const fill=document.createElement('div');
      fill.style.width=100*gain/rows[0].gain+'%';
      detail.append(fill);
      value.className='score';
      value.textContent='+'+number(gain);
    }
    info.append(title,detail);
    row.append(symbol,info,value);
    return row;
  });
  if (!nodes.length) {
    const el=document.createElement('div');
    el.className='empty';
    el.textContent=t(history?'emptyHistory':'emptyPoints');
    nodes.push(el);
  }
  $('list').replaceChildren(...nodes);
}

async function render() {
  const id=++generation;
  const [prefs,stats,tabs]=await Promise.all([settings(),chrome.storage.session.get(null),
    chrome.tabs.query({url:'https://www.twitch.tv/*'})]);
  const entries=await Promise.all(tabs.map(async tab=>{
    const name=PointLeaf.channel(tab.url);
    if (!name) return null;
    const state=tab.discarded || tab.frozen ? null : await message(tab,'inspect',name).catch(()=>null);
    return {name,tab,state:state?.name===name ? state : null};
  }));
  if (id!==generation) return;
  translate(prefs);
  const rank=s=>s?.ready ? 3 : s?.flags&1 ? 2 : s ? 1 : 0;
  const open=new Map();
  for (const entry of entries.filter(Boolean).sort((a,b)=>rank(b.state)-rank(a.state))) {
    if (!open.has(entry.name)) open.set(entry.name,entry);
  }
  const all=[...open.values()];
  $('auto').checked=prefs.auto;
  $('protection').hidden=!prefs.auto;
  $('keep').checked=prefs.keep;
  $('detail').textContent=prefs.auto?t('active'):t('inactive');
  $('playing').textContent=all.filter(x=>x.state?.flags&1).length;
  $('ready').textContent=all.filter(x=>x.state?.ready).length;
  $('clicks').textContent=Object.entries(stats).reduce((sum,[key,c])=>sum+(key.startsWith('event:') ? c.count || 0 : 0),0);
  const names=view==='saved' ? prefs.saved : [...open.keys()];
  ticks=[];
  clearInterval(tickTimer);
  const log=view==='points' || view==='history';
  document.body.classList.toggle('archive',log);
  document.querySelector('.control').hidden=log;
  $('hint').hidden=!log;
  if (log) return archive(prefs);
  const nodes=names.map(name=>card(name,open.get(name)?.tab,open.get(name)?.state,prefs,stats['event:'+name],stats['timer:'+name]));
  if (ticks.length) tickTimer=setInterval(updateClocks,1000);
  $('list').replaceChildren(...(nodes.length?nodes:[empty()]));
}

for (const code of ['ru','en']) $(code).onclick=async()=>{
  await local.set({lang:code});
  note('');
  await render();
};
$('alerts').onclick=async()=>{
  const enable=$('alerts').getAttribute('aria-pressed')!=='true';
  const access={permissions:['notifications']};
  try {
    if (enable && !await chrome.permissions.request(access)) return note(t('denied'));
    await local.set({alerts:enable});
    if (!enable) await chrome.permissions.remove(access);
    note(t(enable?'alertsEnabled':'alertsDisabled'));
    await render();
  } catch { note(t('denied')); }
};
$('keep').onchange=async()=>{
  await local.set({keep:$('keep').checked});
  await render();
};
$('auto').onchange=async()=>{
  note('');
  if ($('auto').checked) {
    $('auto').checked=false;
    $('warning').hidden=false;
  } else {
    await local.set({auto:false});
    $('warning').hidden=true;
    await render();
  }
};
$('enable').onclick=async()=>{
  $('warning').hidden=true;
  await local.set({auto:true});
  await render();
};
$('back').onclick=()=>{ $('warning').hidden=true; };
$('clear').onclick=()=>{ $('confirm').hidden=false; window.scrollTo(0,document.body.scrollHeight); };
$('cancelReset').onclick=()=>{ $('confirm').hidden=true; };
$('erase').onclick=async()=>{
  const result=await chrome.runtime.sendMessage({op:'reset'}).catch(()=>null);
  if (!result?.ok) return note(t('failed'));
  await chrome.permissions.remove({permissions:['notifications']}).catch(()=>{});
  $('confirm').hidden=$('warning').hidden=true;
  note(t('cleared'));
  await render();
};
$('refresh').onclick=()=>{ note(''); render(); };
for(const id of ['live','saved','history','points']) $(id).onclick=()=>setView(id);
$('add').onsubmit=async e=>{
  e.preventDefault();
  const raw=$('name').value.trim().replace(/^@/,'');
  const name=PointLeaf.channel(/^https:\/\//i.test(raw)?raw:'https://www.twitch.tv/'+raw);
  if(!name) return note(t('invalid'));
  const {saved}=await settings();
  if(!saved.includes(name)) await local.set({saved:[...saved,name]});
  $('name').value='';
  note('');
  await render();
};
function schedule() {
  clearTimeout(refreshTimer);
  refreshTimer=setTimeout(render,120);
}
chrome.runtime.onMessage.addListener(msg=>{ if(msg.op==='status') schedule(); });
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==='local' && (changes.alerts || (view==='history' && changes.history) || changes.earned || changes.lang)) schedule();
  if (area==='session' && Object.entries(changes).some(([key,c])=>key.startsWith('timer:') || c.newValue?.count!==c.oldValue?.count)) schedule();
});
chrome.tabs.onRemoved.addListener(schedule);
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
  if (PointLeaf.channel(tab.url) && ('autoDiscardable' in change || 'discarded' in change || 'frozen' in change)) schedule();
});
render();
