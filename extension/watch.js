'use strict';
(() => {
  const {channel, options} = PointLeaf;
  const PANEL = '.community-points-summary,[data-test-selector="community-points-summary"],[data-a-target="community-points-summary"]';
  const BONUS = '.claimable-bonus,.claimable-bonus__icon,[data-test-selector="claimable-bonus"],[data-a-target="claimable-bonus"]';
  const BALANCE = '[data-test-selector="balance-string"],[data-a-target="balance-string"]';
  const EXCLUDE = '[data-a-target="community-points-summary"],[data-test-selector="community-points-summary"]';
  let panel, timer, initialized = false, busy = false, queued = false, lastStatus, route = '';
  let config = {auto:false, paused:[], alerts:false};
  let priorBalance=null, sampled=null, balanceTimer;
  let wasPlaying=false, alertTimer;
  let attempted = null;
  let blockedUntil = 0;
  let retryTimer;
  let settling = false;
  let feedback = '';
  let revision = 0;
  let pending, confirmation;
  const observer = new MutationObserver(queueScan);
  const send = obj => chrome.runtime.sendMessage(obj);

  function getPanel() {
    const match = document.querySelector(PANEL);
    if (!match) return null;
    return match.closest('.chat-input__buttons-container') || match.closest('.community-points-summary') || match;
  }

  function findButton(root) {
    const found = new Set();
    for (const mark of root.querySelectorAll(BONUS)) {
      const buttons = mark.closest('button') ? [mark.closest('button')] : mark.querySelectorAll('button');
      if (buttons.length !== 1) return null;
      const btn = buttons[0];
      if (!root.contains(btn) || btn.matches(EXCLUDE) || btn.querySelector(BALANCE) ||
          btn.closest('[role="dialog"],[role="menu"],[data-a-target="chat-line-message"]') ||
          btn.type === 'submit' && btn.form) return null;
      found.add(btn);
    }
    return found.size === 1 ? found.values().next().value : null;
  }

  // Hidden players may drop the video track or stop painting it. Check media
  // time, including an audio-only track, without changing visibility or playback.
  const PLAYER='[data-a-target="video-player"],.video-player,.video-player__container';
  const PREVIEW='[data-a-target="preview-card-image-link"],[data-a-target="video-preview"]';
  const samples=new WeakMap();
  const staleMs=6500;
  function advancing(media) {
    const now=performance.now();
    const time=media.currentTime;
    let sample=samples.get(media);
    if (!sample || time<sample.time) {
      sample={time,progress:null};
      samples.set(media,sample);
    } else if (time>sample.time) {
      sample.time=time;
      sample.progress=now;
    }
    return sample.progress!==null && now-sample.progress<staleMs;
  }
  // No DOM scans per frame. Recheck the panel only when playback starts or recovers.
  document.addEventListener('timeupdate',event=>{
    const media=event.target;
    const sample=samples.get(media);
    if (!sample || media.paused || media.seeking) return;
    const wasStale=sample.progress===null || performance.now()-sample.progress>=staleMs;
    if (advancing(media) && wasStale) queueScan();
  },true);

  // Empty reason means at least one stream in the main player is advancing.
  function playbackReason() {
    const players=document.querySelectorAll(':is('+PLAYER+') :is(video,audio)');
    const mediaList=players.length ? players : document.querySelectorAll('main video,[role="main"] video');
    let reason='';
    for (const media of mediaList) {
      if (media.closest(PREVIEW)) continue;
      if (!document.hidden && media instanceof HTMLVideoElement &&
          (media.closest('[hidden]') || !media.checkVisibility({checkVisibilityCSS:true}))) continue;
      if (media.error) { reason||='playerError'; continue; }
      if (media.ended) { reason||='ended'; continue; }
      if (media.paused || media.playbackRate<=0) {
        reason||=document.hidden ? 'pausedBg' : 'paused';
        continue;
      }
      if (media.seeking || media.readyState<2) { reason='buffering'; continue; }
      if (advancing(media)) return '';
      reason=samples.get(media).progress===null ? 'checking' : 'stalled';
    }
    return reason || 'missing';
  }

  function observe() {
    const name = channel(location.href);
    const root = !settling && name && panel?.isConnected ? panel : null;
    const btn = root ? findButton(root) : null;
    const reason=name ? playbackReason() : 'closed';
    let flags = (reason ? 0 : 1) | (root ? 2 : 0);
    if (btn) {
      flags |= 4;
      if (!btn.matches(':disabled') && !btn.closest('[aria-disabled="true"],[inert]')) flags |= 8;
      if (!btn.closest('[hidden],[aria-hidden="true"]') && btn.checkVisibility({
          checkOpacity:true, checkVisibilityCSS:true}) && btn.offsetWidth > 0 && btn.offsetHeight > 0) flags |= 16;
    }
    return {name,btn,flags,reason};
  }

  function readBalance() {
    const el=panel?.isConnected && panel.querySelector(BALANCE);
    if (!el) return '';
    const exact=[el.title,el.getAttribute('aria-label')].find(v=>PointLeaf.points(v)!==null);
    return exact || el.textContent.trim().slice(0,20);
  }
  function monitorBalance(name,balance) {
    if (!name || name!==route || settling) return;
    const next=PointLeaf.points(balance);
    if (next===sampled) return;
    sampled=next;
    clearTimeout(balanceTimer);
    if (next===null || priorBalance===null) { priorBalance=next; return; }
    // Let animated counters settle before committing a change.
    balanceTimer=setTimeout(()=>{
      if (name!==channel(location.href) || settling || next!==PointLeaf.points(readBalance())) return;
      const before=priorBalance;
      priorBalance=next;
      if (before!==next) send({op:'balance',name,before,after:next}).catch(()=>{});
    },750);
  }
  function monitorStop(name,playing) {
    if (playing || !document.hidden || !config.alerts || !name || settling) {
      clearTimeout(alertTimer);
      alertTimer=null;
      wasPlaying=playing;
    } else if (wasPlaying && !alertTimer) {
      alertTimer=setTimeout(()=>{
        alertTimer=null;
        if (!config.alerts || !document.hidden || settling || name!==channel(location.href) ||
            !playbackReason()) return;
        wasPlaying=false;
        send({op:'stopped',name}).catch(()=>{});
      },20000);
    }
  }
  function report() {
    const {name,flags,btn,reason} = observe();
    const balance = readBalance();
    return {name, balance, flags, reason, background:document.hidden,
      ready:flags===31 && btn!==attempted && Date.now()>=blockedUntil, busy, feedback};
  }

  // A click alone may fail. Wait for the chest to disappear in the same points widget.
  function watchClaim(name,btn,automatic=false) {
    clearTimeout(confirmation);
    confirmation=null;
    pending={name,btn,root:panel,at:Date.now(),automatic};
  }
  function manualClick(event) {
    if (!event.isTrusted || !panel?.contains(event.target)) return;
    const {name,btn,flags}=observe();
    if ((flags&30)===30 && btn.contains(event.target)) watchClaim(name,btn);
  }

  function checkClaim(name) {
    if (!pending) return;
    const {root,btn,at,automatic}=pending;
    if (name!==pending.name || root!==panel || !root.isConnected || settling || Date.now()-at>12000) {
      clearTimeout(confirmation);
      confirmation=null;
      pending=null;
      return;
    }
    if (root.contains(btn) || confirmation) return;
    confirmation=setTimeout(()=>{
      confirmation=null;
      pending=null;
      if (root!==panel || !root.isConnected || settling || name!==channel(location.href) ||
          root.contains(btn) || findButton(root) || Date.now()-at>15000) return;
      send({op:'bonus',name,at,automatic,playing:!playbackReason()}).catch(()=>{});
    },350);
  }

  async function collect(manual, requested) {
    const original = observe();
    const {name,btn,flags} = original;
    if (!initialized || busy || !name || name !== requested || flags !== 31 ||
        btn===attempted || Date.now()<blockedUntil) return false;
    const rev = revision;
    const stillValid = () => {
      const next = observe();
      return rev===revision && next.name===name && btn===next.btn && next.flags===31 &&
        (manual || options(config,name,false)===1);
    };
    busy=true;
    try {
      const result = await send({op:'reserve',name,flags,manual});
      if (!result?.id) {
        if (route!==name) return false;
        const duplicate = result?.decision===3 || result?.decision===4;
        feedback = duplicate ? 'cooldown' : 'unavailable';
        const delay = duplicate ? result.retryMs : 30000;
        blockedUntil=Date.now()+delay;
        clearTimeout(retryTimer);
        retryTimer=setTimeout(()=>{ blockedUntil=0; feedback=''; queueScan(); },delay+10);
        return false;
      }
      if (!stillValid()) return false;
      const permit = await send({op:'commit',name,flags,id:result.id});
      if (!permit?.ok || !stillValid()) return false;
      attempted = btn;
      watchClaim(name,btn,!manual);
      btn.click();
      feedback = 'clicked';
      await send({op:'clicked',name,id:result.id});
      return true;
    } catch {
      feedback = 'reload';
      return false;
    } finally {
      busy=false;
      publish();
    }
  }

  function publish() {
    const {name,ready,flags,reason,background,feedback,balance,busy} = report();
    monitorBalance(name,balance);
    monitorStop(name,Boolean(flags&1));
    // Refresh an open popup on playback and chat changes even when no bonus exists.
    const status=JSON.stringify([name,ready,flags,reason,background,feedback,balance,busy]);
    if (lastStatus===status || (!name && !lastStatus)) return;
    lastStatus=status;
    send({op:'status',name,ready,playing:Boolean(flags&1)}).catch(()=>{ lastStatus=undefined; });
  }

  function scan() {
    queued=false;
    if (!initialized || !chrome.runtime?.id) return;
    const {name,btn,flags}=observe();
    checkClaim(name);
    if (!btn && !busy) { attempted=null; feedback=''; }
    if (btn && !feedback && Date.now()<blockedUntil) feedback='cooldown';
    if (flags===31 && options(config,name,false)===1 && !busy && btn!==attempted) {
      void collect(false,name);
    }
    publish();
  }

  function queueScan() {
    if (!queued) { queued=true; queueMicrotask(scan); }
  }

  // Observe just the points widget. No scrolling chat observer or video frame polling.
  function probe(delay=800) {
    clearTimeout(timer);
    if (settling || !chrome.runtime?.id) { observer.disconnect(); return; }
    const name=channel(location.href);
    if (route!==name) {
      clearTimeout(alertTimer); alertTimer=null; wasPlaying=false;
      clearTimeout(balanceTimer); priorBalance=sampled=null;
      revision++; route=name; attempted=null; feedback='';
      clearTimeout(retryTimer); blockedUntil=0;
    }
    const current = name ? getPanel() : null;
    if (current!==panel) {
      observer.disconnect();
      panel?.removeEventListener('click',manualClick,true);
      panel=current;
      panel?.addEventListener('click',manualClick,true);
      if (panel) observer.observe(panel,{subtree:true,childList:true,characterData:true,attributes:true,
        attributeFilter:['disabled','aria-disabled','hidden','aria-hidden','class','style','title','aria-label']});
    }
    queueScan();
    const starting=panel && playbackReason() && delay<6400;
    if (name) timer=setTimeout(()=>probe(Math.min(delay*2,16000)),panel && !starting ? 20000 : delay);
  }

  chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
    if (sender.id!==chrome.runtime.id || sender.url!==chrome.runtime.getURL('popup.html')) return;
    if (msg.op==='inspect') { probe(); respond(report()); }
    if (msg.op==='claim') {
      collect(true,msg.name).then(ok=>respond({ok, ...report()}));
      return true;
    }
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area!=='local') return;
    if (!changes.auto && !changes.paused && !changes.alerts) return;
    if (changes.alerts) config.alerts=changes.alerts.newValue===true;
    for (const key of ['auto','paused']) {
      if (changes[key]) { config[key]=changes[key].newValue; revision++; }
    }
    queueScan();
  });
  for (const event of ['playing','pause','ended','loadeddata','emptied','waiting','error','seeking','seeked','ratechange']) {
    document.addEventListener(event,e=>{
      const media=e.target;
      if (!(media instanceof HTMLMediaElement)) return;
      if (event!=='playing') samples.delete(media);
      probe();
    },true);
  }
  document.addEventListener('visibilitychange',()=>probe());
  document.addEventListener('resume',()=>{ lastStatus=undefined; probe(); });
  let transition;
  window.navigation?.addEventListener('currententrychange',()=>{
    lastStatus=undefined;
    if (!settling && route===channel(location.href)) return probe();
    revision++;
    settling=true;
    observer.disconnect();
    panel?.removeEventListener('click',manualClick,true);
    panel=null;
    clearTimeout(timer);
    clearTimeout(transition);
    transition=setTimeout(()=>{ settling=false; probe(); },1200);
  });
  window.addEventListener('pageshow',()=>{ lastStatus=undefined; probe(); });
  chrome.storage.local.get(config).then(value=>{ config=value; initialized=true; probe(); });
})();
