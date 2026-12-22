'use strict';
const PointLeaf = (() => {
  const denied = new Set(('directory videos downloads settings wallet jobs subscriptions ' +
    'drops inventory search login signup products turbo store friends following ' +
    'popout p moderator team teams messages broadcast dashboard payments prime ' +
    'creatorcamp safety legal user report clips embed activate bits accounts').split(' '));
  function channel(value) {
    let url;
    try { url = new URL(value); } catch { return ''; }
    if (url.origin !== 'https://www.twitch.tv') return '';
    const name = /^\/([a-z0-9_]{1,25})\/?$/i.exec(url.pathname)?.[1].toLowerCase();
    return name && !denied.has(name) ? name : '';
  }
  const options = (config, name, manual) =>
    (config.auto === true ? 1 : 0) | (config.paused?.includes(name) ? 2 : 0) | (manual ? 4 : 0);
  const age = (now, stamp) => stamp == null ? 0xffffffff : Math.max(0, Math.min(0xffffffff, now - stamp));
  const bonusMs = 15 * 60 * 1000;
  function elapsed(clock, now) {
    const live = clock.since == null ? 0 : Math.max(0, now - clock.since);
    return Math.min(bonusMs, clock.watched + live);
  }
  function playback(clock, running, now) {
    if ((clock.since != null) === running) return clock;
    return {...clock, watched:elapsed(clock, now), since:running ? now : null};
  }
  function countdown(ms) {
    const seconds = Math.ceil(Math.max(0, bonusMs - ms) / 1000);
    return [Math.floor(seconds / 60), seconds % 60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  function points(text) {
    if (typeof text!=='string') return null;
    const raw=text.trim().replace(/[\u00a0\u202f]/g,' ');
    if (!/^(?:\d+|\d{1,3}([ ,.'’])\d{3}(?:\1\d{3})*)$/.test(raw)) return null;
    const value=Number(raw.replace(/\D/g,''));
    return Number.isSafeInteger(value) ? value : null;
  }
  // Each tab observes consecutive exact balances. Merge concurrent reports of
  // the same gain, even when one widget animates through intermediate values.
  function credit(last,before,after,now) {
    if (![before,after].every(v=>Number.isSafeInteger(v) && v>=0)) return null;
    const recent=last && age(now,last.at)<30000;
    if (recent && last.value===after) return null;
    if (recent && after<before && last.value!==before && last.value>before) return null;
    if (recent && after>before && last.value>after) return null;
    const base=recent ? Math.max(before,last.value) : before;
    return {value:after,at:now,gain:Math.max(0,after-base)};
  }
  return {channel, options, age, bonusMs, elapsed, playback, countdown, points, credit};
})();
