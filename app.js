/* =========================================================
   小树苗 · 养娃规划  —  应用逻辑
   纯前端、单机运行，数据保存在浏览器 localStorage
   ========================================================= */
(function () {
  'use strict';

  /* ---------------- 常量 ---------------- */

  var STORE_KEY = 'kidplan.v1';

  var RATING = {
    easy: { label: '轻松', face: '😄', v: 1 },
    ok:   { label: '刚好', face: '🙂', v: 0.6 },
    hard: { label: '有点难', face: '😣', v: 0.2 },
    miss: { label: '没做成', face: '⭕', v: 0 }
  };

  var DIFF = { 1: '入门', 2: '标准', 3: '进阶' };
  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function defaultBirth() {
    var d = new Date();
    d.setMonth(d.getMonth() - 36);
    return ymd(d);
  }

  var DEFAULT_PROFILE = {
    name: '',
    birth: defaultBirth(),
    wake: '07:00',
    napStart: '13:00',
    napEnd: '15:00',
    sleep: '21:00',
    intensity: 'normal',
    notif: true,
    demo: true
  };

  /* ---------------- 工具 ---------------- */

  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) {
    var p = String(s).split('-');
    return new Date(+p[0], (+p[1]) - 1, +p[2]);
  }
  function addDays(s, n) {
    var d = parseYmd(s);
    d.setDate(d.getDate() + n);
    return ymd(d);
  }
  function todayStr() { return ymd(new Date()); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function toMin(hhmm) {
    var p = String(hhmm || '00:00').split(':');
    return (+p[0] || 0) * 60 + (+p[1] || 0);
  }
  function fromMin(m) {
    m = clamp(Math.round(m), 0, 1439);
    return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  }
  function ageMonths(birth, dateStr) {
    if (!birth) return null;
    var b = parseYmd(birth), d = parseYmd(dateStr);
    var m = (d.getFullYear() - b.getFullYear()) * 12 + (d.getMonth() - b.getMonth());
    if (d.getDate() < b.getDate()) m--;
    return Math.max(0, m);
  }
  function ageLabel(m) {
    if (m == null) return '未设置生日';
    var y = Math.floor(m / 12), mm = m % 12;
    if (y <= 0) return mm + ' 个月';
    return y + ' 岁' + (mm > 0 ? mm + ' 个月' : '');
  }
  function bandFor(m) {
    for (var i = 0; i < BANDS.length; i++) {
      if (m >= BANDS[i].min && m <= BANDS[i].max) return BANDS[i];
    }
    return m < 0 ? BANDS[0] : BANDS[BANDS.length - 1];
  }
  function actById(id) {
    for (var i = 0; i < ACTS.length; i++) if (ACTS[i].id === id) return ACTS[i];
    return null;
  }
  function dateHuman(d) {
    var dt = parseYmd(d);
    return (dt.getMonth() + 1) + '月' + dt.getDate() + '日';
  }
  function relLabel(d) {
    var t = todayStr();
    if (d === t) return '今天';
    if (d === addDays(t, 1)) return '明天';
    if (d === addDays(t, -1)) return '昨天';
    return WEEK[parseYmd(d).getDay()];
  }

  /* ---------------- 状态 ---------------- */

  var state;
  var ui = { view: 'today', date: todayStr(), edit: false, ratingUid: null, pickCat: 'english', pickDate: null };
  var saveTimer = null;

  function normalize(raw) {
    var s = { profile: {}, plans: {}, logs: {}, meta: { notified: {}, setupDone: false } };
    var k;
    for (k in DEFAULT_PROFILE) s.profile[k] = DEFAULT_PROFILE[k];
    if (raw && raw.profile) {
      for (k in DEFAULT_PROFILE) if (raw.profile[k] !== undefined && raw.profile[k] !== null) s.profile[k] = raw.profile[k];
    }
    if (raw && raw.plans && typeof raw.plans === 'object') s.plans = raw.plans;
    if (raw && raw.logs && typeof raw.logs === 'object') s.logs = raw.logs;
    if (raw && raw.meta && typeof raw.meta === 'object') {
      if (raw.meta.notified) s.meta.notified = raw.meta.notified;
      if (raw.meta.setupDone) s.meta.setupDone = true;
    }
    return s;
  }

  function loadState() {
    var raw = null;
    try {
      var txt = localStorage.getItem(STORE_KEY);
      if (txt) raw = JSON.parse(txt);
    } catch (e) { raw = null; }
    state = normalize(raw);
  }

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      toast('保存失败：浏览器存储不可用');
    }
  }

  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 400);
  }

  /* ---------------- 计划生成 ---------------- */

  function roleTime(role, p) {
    var wake = toMin(p.wake), sleep = toMin(p.sleep);
    var napS = toMin(p.napStart), napE = toMin(p.napEnd);
    var hasNap = (napE - napS >= 30) && (napS > wake + 60) && (napE < sleep - 60);
    var t;
    if (hasNap) {
      t = {
        habit: wake + 25, english: wake + 95, gross: wake + 180, fine: wake + 255,
        cognitive: napE + 25, logic: napE + 100, bonus: sleep - 195,
        play: sleep - 110, habit2: sleep - 30
      }[role];
    } else {
      t = {
        habit: wake + 25, english: wake + 105, gross: wake + 195, fine: wake + 285,
        cognitive: wake + 375, logic: wake + 450, bonus: sleep - 215,
        play: sleep - 150, habit2: sleep - 30
      }[role];
    }
    if (t == null) t = wake + 120;
    if (role !== 'habit2') t = Math.min(t, sleep - 45);
    return fromMin(t);
  }

  function analyze(dateStr) {
    var notes = [];
    var level = {};
    var seq = {};
    var c;
    for (c = 0; c < CATS.length; c++) { level[CATS[c].id] = 2; seq[CATS[c].id] = []; }

    var totalDone = 0, totalItems = 0, activeDays = 0, anyPlan = false, weakCat = false;

    for (var i = 1; i <= 6; i++) {
      var d = addDays(dateStr, -i);
      var plan = state.plans[d];
      if (!plan || !plan.items) continue;
      anyPlan = true;
      var logs = state.logs[d] || {};
      var logged = 0;
      for (var j = 0; j < plan.items.length; j++) {
        var it = plan.items[j];
        var lg = logs[it.uid];
        if (!lg) continue;
        logged++;
        var r = lg.done ? (lg.rating || 'ok') : 'miss';
        if (lg.done) totalDone++;
        if (seq[it.c] && seq[it.c].length < 6) {
          seq[it.c].push({ v: (RATING[r] || RATING.ok).v, w: 7 - i, r: r });
        }
      }
      if (logged > 0) { activeDays++; totalItems += plan.items.length; }
    }

    // 每个类别的难度等级
    for (c = 0; c < CATS.length; c++) {
      var id = CATS[c].id;
      var arr = seq[id];
      if (arr.length < 2) continue;
      var sum = 0, wsum = 0;
      for (var k = 0; k < arr.length && k < 4; k++) { sum += arr[k].v * arr[k].w; wsum += arr[k].w; }
      var score = wsum ? sum / wsum : 0.6;
      if (score >= 0.8) level[id] = 3;
      else if (score <= 0.35) level[id] = 1;

      var missCount = 0;
      for (var m = 0; m < arr.length; m++) if (arr[m].r === 'miss') missCount++;

      if (level[id] === 3) {
        notes.push(CATS[c].name + '连续几次都完成得很轻松，今天换成进阶一点的内容。');
      } else if (level[id] === 1) {
        notes.push(CATS[c].name + '最近偏吃力，今天降低难度、缩短时间，先把成就感找回来。');
      }
      if (missCount >= 2) {
        notes.push(CATS[c].name + '有 ' + missCount + ' 次没做成，换成更简单的版本，并挪到孩子状态好的时段。');
        weakCat = true;
      }
    }

    var rate = totalItems ? totalDone / totalItems : 1;
    var bonus = false, drop = false;

    if (activeDays >= 2 && rate >= 0.85 && !weakCat) {
      bonus = true;
      notes.push('最近完成度 ' + Math.round(rate * 100) + '%，状态很好，今天额外加 1 个亲子游戏。');
    } else if (activeDays >= 2 && rate <= 0.45) {
      drop = true;
      notes.push('最近只完成 ' + Math.round(rate * 100) + '%，节奏偏紧，今天减少 1 项，先稳住。');
    }

    if (!anyPlan) {
      notes.push('第一次安排：按宝宝月龄和作息生成了今天的计划，打卡后会自动调整明天。');
    }

    return { level: level, notes: notes, bonus: bonus, drop: drop, rate: rate, activeDays: activeDays };
  }

  function pickActivity(cat, months, level, dateStr, tag, used) {
    used = used || {};
    var pool = ACTS.filter(function (a) { return a.c === cat && months >= a.a && months <= a.b; });

    if (tag === 'night') {
      var night = pool.filter(function (a) { return NIGHT_IDS.indexOf(a.id) >= 0; });
      if (night.length) pool = night;
    }
    if (tag === 'morning') {
      var am = pool.filter(function (a) { return MORNING_IDS.indexOf(a.id) >= 0; });
      if (am.length) pool = am;
    }
    if (!pool.length) {
      pool = ACTS.filter(function (a) { return a.c === cat && months >= a.a - 12 && months <= a.b + 12; });
    }
    if (!pool.length) pool = ACTS.filter(function (a) { return a.c === cat; });
    if (!pool.length) return null;

    var recent = {};
    for (var k = 1; k <= 3; k++) {
      var pl = state.plans[addDays(dateStr, -k)];
      if (!pl || !pl.items) continue;
      for (var i = 0; i < pl.items.length; i++) {
        if (pl.items[i].c === cat) recent[pl.items[i].actId] = true;
      }
    }

    var fresh = pool.filter(function (a) { return !recent[a.id] && !used[a.id]; });
    var list = fresh.length ? fresh : pool.filter(function (a) { return !used[a.id]; });
    if (!list.length) return null;

    var best = null, bestScore = Infinity;
    for (var j = 0; j < list.length; j++) {
      var a = list[j];
      var s = Math.abs((a.d || 2) - level) * 10 + Math.random() * 3;
      if (s < bestScore) { bestScore = s; best = a; }
    }
    return best;
  }

  function makeUid(dateStr) {
    return dateStr.replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 8);
  }

  function generatePlan(dateStr) {
    var p = state.profile;
    var months = ageMonths(p.birth, dateStr);
    if (months == null) months = 36;
    var band = bandFor(months);
    var roles = band.roles.slice();
    var adapt = analyze(dateStr);
    var notes = adapt.notes.slice();
    var i;

    function removeRole(r) {
      for (var k = roles.length - 1; k >= 0; k--) if (roles[k] === r) roles.splice(k, 1);
    }

    // 强度
    if (p.intensity === 'light') {
      removeRole('logic');
      if (roles.length > 7) removeRole('play');
    }
    if (p.intensity === 'rich') {
      if (roles.indexOf('bonus') < 0) roles.splice(Math.max(0, roles.indexOf('play')), 0, 'bonus');
    }

    // 打卡反馈：整体减量 / 加量
    var removedOne = false;
    if (adapt.drop) {
      var removable = ['logic', 'play', 'bonus'];
      for (i = 0; i < removable.length; i++) {
        if (roles.indexOf(removable[i]) >= 0 && roles.length > 5) {
          removeRole(removable[i]);
          removedOne = true;
          break;
        }
      }
    }
    if (removedOne) {
      notes.push('已减少 1 项，总时长控制在孩子能承受的范围内。');
    }
    if (adapt.bonus && roles.indexOf('bonus') < 0) {
      roles.splice(Math.max(0, roles.indexOf('play')), 0, 'bonus');
    }

    var used = {};
    var items = [];

    for (i = 0; i < roles.length; i++) {
      var role = roles[i];
      var def = ROLES[role];
      if (!def) continue;
      var lvl = adapt.level[def.c] || 2;
      if (role === 'bonus') lvl = Math.min(3, lvl + 1);
      var a = pickActivity(def.c, months, lvl, dateStr, def.tag, used);
      if (!a) continue;
      used[a.id] = true;

      var dur = a.dur;
      if (p.intensity === 'light') dur = Math.max(3, Math.round(dur * 0.8));
      if (p.intensity === 'rich') dur = Math.max(5, Math.round(dur * 1.15));

      items.push({
        uid: makeUid(dateStr),
        actId: a.id,
        c: def.c,
        role: role,
        title: a.t,
        dur: dur,
        time: roleTime(role, p),
        diff: a.d || 2,
        h: (a.h || []).slice(),
        m: a.m || '无',
        s: a.s || '全程看护',
        e: a.e || ''
      });
    }

    items.sort(function (x, y) { return toMin(x.time) - toMin(y.time); });

    var wk = parseYmd(dateStr).getDay();
    if ((wk === 0 || wk === 6) && items.length) {
      notes.push('周末：可以把运动或游戏挪到上午，多留一点户外时间。');
    }
    if (p.intensity === 'light') notes.push('当前是「轻松」强度：项目和时长都已下调。');
    if (p.intensity === 'rich') notes.push('当前是「丰富」强度：项目更多、时长更长。');

    return {
      date: dateStr,
      items: items,
      notes: notes,
      touched: false,
      createdAt: Date.now()
    };
  }

  function ensurePlan(dateStr, refresh) {
    var plan = state.plans[dateStr];
    var future = dateStr > todayStr();
    var logs = state.logs[dateStr] || {};
    var hasLog = Object.keys(logs).length > 0;

    if (plan && plan.items && plan.items.length) {
      if (!refresh) return plan;
      if (!future || plan.touched || hasLog) return plan;
    }
    plan = generatePlan(dateStr);
    state.plans[dateStr] = plan;
    saveSoon();
    return plan;
  }

  function findItem(date, uid) {
    var plan = state.plans[date];
    if (!plan) return null;
    for (var i = 0; i < plan.items.length; i++) if (plan.items[i].uid === uid) return plan.items[i];
    return null;
  }

  function planStats(date) {
    var r = { done: 0, total: 0, mins: 0, totalMins: 0, miss: 0 };
    var p = state.plans[date];
    if (!p || !p.items) return r;
    var logs = state.logs[date] || {};
    for (var i = 0; i < p.items.length; i++) {
      var it = p.items[i];
      r.total++;
      r.totalMins += it.dur;
      var lg = logs[it.uid];
      if (lg && lg.done) { r.done++; r.mins += it.dur; }
      else if (lg && !lg.done) r.miss++;
    }
    return r;
  }

  function streakDays() {
    var n = 0, d = todayStr();
    if (planStats(d).done === 0) d = addDays(d, -1);
    for (var i = 0; i < 400; i++) {
      if (planStats(d).done > 0) { n++; d = addDays(d, -1); } else break;
    }
    return n;
  }

  function lastNDays(n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) out.push(addDays(todayStr(), -i));
    return out;
  }

  /* ---------------- 提醒 ---------------- */

  function fireNotify(it) {
    var title = '该做「' + it.title + '」啦';
    var body = CATMAP[it.c].name + ' · ' + it.dur + ' 分钟';
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        var n = new Notification(title, { body: body, tag: it.uid });
        n.onclick = function () { window.focus(); n.close(); };
      }
    } catch (e) { /* 忽略 */ }
    toast('⏰ ' + title);
  }

  function checkReminders() {
    if (!state.profile.notif) return;
    var d = todayStr();
    var plan = state.plans[d];
    if (!plan || !plan.items) return;
    var now = new Date();
    var cur = now.getHours() * 60 + now.getMinutes();
    if (!state.meta.notified[d]) state.meta.notified[d] = [];
    var store = state.meta.notified[d];
    var changed = false;

    for (var i = 0; i < plan.items.length; i++) {
      var it = plan.items[i];
      if (store.indexOf(it.uid) >= 0) continue;
      var t = toMin(it.time);
      if (cur >= t && cur <= t + 15) {
        store.push(it.uid);
        changed = true;
        var lg = (state.logs[d] || {})[it.uid];
        if (!(lg && lg.done)) fireNotify(it);
      } else if (cur > t + 15) {
        store.push(it.uid);
        changed = true;
      }
    }
    if (changed) saveSoon();
  }

  /* ---------------- 通知 & 导出 ---------------- */

  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function download(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime + ';charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1500);
    } catch (e) {
      toast('下载失败，请换用 Chrome / Edge 打开');
    }
  }

  function icsEsc(s) {
    return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  }

  function exportICS() {
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//XiaoShuMiao//KidPlan//CN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:小树苗 养娃计划'
    ];
    var stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    var base = todayStr();
    var count = 0;

    for (var i = 0; i < 7; i++) {
      var d = addDays(base, i);
      var plan = ensurePlan(d);
      for (var j = 0; j < plan.items.length; j++) {
        var it = plan.items[j];
        var ymdx = d.replace(/-/g, '');
        var st = it.time.replace(':', '');
        var et = fromMin(toMin(it.time) + it.dur).replace(':', '');
        lines.push('BEGIN:VEVENT');
        lines.push('UID:' + it.uid + '@xiaoshumiao');
        lines.push('DTSTAMP:' + stamp);
        lines.push('DTSTART:' + ymdx + 'T' + st + '00');
        lines.push('DTEND:' + ymdx + 'T' + et + '00');
        lines.push('SUMMARY:' + icsEsc(CATMAP[it.c].name + ' · ' + it.title));
        lines.push('DESCRIPTION:' + icsEsc((it.h || []).join(' / ') + '（材料：' + it.m + '）'));
        lines.push('BEGIN:VALARM');
        lines.push('TRIGGER:-PT5M');
        lines.push('ACTION:DISPLAY');
        lines.push('DESCRIPTION:' + icsEsc('该做「' + it.title + '」啦'));
        lines.push('END:VALARM');
        lines.push('END:VEVENT');
        count++;
      }
    }
    lines.push('END:VCALENDAR');

    if (!count) { toast('还没有可导出的安排'); return; }
    download('小树苗-养娃计划.ics', lines.join('\r\n'), 'text/calendar');
    toast('已导出 ' + count + ' 条日程，用手机日历打开即可定时提醒');
  }

  function exportJSON() {
    download('小树苗-备份-' + todayStr() + '.json', JSON.stringify(state, null, 2), 'application/json');
    toast('备份已导出');
  }

  function importJSON(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        if (!data || !data.profile || !data.plans) throw new Error('bad');
        state = normalize(data);
        state.meta.setupDone = true;
        saveState();
        closeSheet();
        render();
        toast('导入成功');
      } catch (e) {
        toast('文件格式不对，导入失败');
      }
    };
    reader.readAsText(file);
  }

  /* ---------------- 视图 ---------------- */

  function ring(done, total) {
    var pct = total ? done / total : 0;
    var C = 2 * Math.PI * 25;
    var off = C * (1 - pct);
    return '<svg viewBox="0 0 60 60" class="ring" aria-hidden="true">' +
      '<circle cx="30" cy="30" r="25" class="ring-bg"/>' +
      '<circle cx="30" cy="30" r="25" class="ring-fg" stroke-dasharray="' + C.toFixed(1) +
      '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 30 30)"/>' +
      '<text x="30" y="35" class="ring-txt">' + done + '/' + total + '</text>' +
      '</svg>';
  }

  function topbar() {
    return '<div class="topbar">' +
      '<div class="brand"><span class="leaf">🌱</span><b>小树苗</b><span class="brand-sub">养娃规划</span></div>' +
      '<button class="icon-btn" data-act="nav" data-view="settings" aria-label="设置">⚙️</button>' +
      '</div>';
  }

  function tabbar() {
    var items = [['today', '📅', '今日'], ['week', '🗓', '周计划'], ['stats', '📈', '成长'], ['settings', '⚙️', '设置']];
    var h = '<nav class="tabbar">';
    for (var i = 0; i < items.length; i++) {
      h += '<button class="tab' + (ui.view === items[i][0] ? ' on' : '') + '" data-act="nav" data-view="' + items[i][0] + '">' +
        '<span class="tab-ico">' + items[i][1] + '</span><span class="tab-txt">' + items[i][2] + '</span></button>';
    }
    h += '</nav>';
    return h;
  }

  function ratingRow(it, lg) {
    var cur = lg ? (lg.done ? (lg.rating || 'ok') : 'miss') : '';
    var keys = ['easy', 'ok', 'hard', 'miss'];
    var h = '<div class="rating"><div class="rating-q">今天这项感觉怎么样？</div><div class="rating-btns">';
    for (var i = 0; i < keys.length; i++) {
      var r = keys[i];
      h += '<button data-act="rate" data-r="' + r + '" class="' + (cur === r ? 'on' : '') + (r === 'miss' ? ' r-miss' : '') + '">' +
        '<span>' + RATING[r].face + '</span>' + RATING[r].label + '</button>';
    }
    h += '</div>';
    h += '<div class="note-row"><input class="note-input" type="text" maxlength="40" placeholder="记一句观察（可选）" value="' + esc((lg && lg.note) || '') + '">' +
      '<button class="note-save" data-act="note">记下</button></div>';
    if (lg) h += '<button class="undo" data-act="uncheck">撤销打卡</button>';
    h += '</div>';
    return h;
  }

  function cardHtml(it, date) {
    var cat = CATMAP[it.c] || CATMAP.play;
    var logs = state.logs[date] || {};
    var lg = logs[it.uid];
    var done = !!(lg && lg.done);
    var miss = !!(lg && !lg.done);
    var cls = 'card' + (done ? ' done' : '') + (miss ? ' miss' : '') + (ui.edit ? ' editing' : '');

    var h = '<article class="' + cls + '" data-cat="' + it.c + '" data-uid="' + it.uid + '">';
    h += '<div class="card-head">';
    h += '<span class="chip">' + cat.icon + ' ' + cat.short + '</span>';
    h += '<span class="time">' + it.time + '</span>';
    h += '<span class="dur">' + it.dur + ' 分钟</span>';
    h += '<span class="lvl lvl' + it.diff + '">' + DIFF[it.diff] + '</span>';
    h += '</div>';
    h += '<h3>' + esc(it.title) + '</h3>';
    if (it.e) h += '<div class="en-line">🗣️ ' + esc(it.e) + '</div>';
    if (it.h && it.h.length) {
      h += '<ul class="steps">';
      for (var i = 0; i < it.h.length; i++) h += '<li>' + esc(it.h[i]) + '</li>';
      h += '</ul>';
    }
    h += '<div class="tags"><span>🧺 ' + esc(it.m || '无') + '</span><span>🛡️ ' + esc(it.s || '全程看护') + '</span></div>';

    if (done) h += '<div class="result ok">✅ 完成 · ' + RATING[lg.rating || 'ok'].label + (lg.note ? ' · ' + esc(lg.note) : '') + '</div>';
    else if (miss) h += '<div class="result no">⭕ 没做成</div>';

    h += '<div class="card-foot">';
    if (ui.edit) {
      h += '<button class="mini" data-act="up" aria-label="上移">↑</button>';
      h += '<button class="mini" data-act="down" aria-label="下移">↓</button>';
      h += '<button class="mini" data-act="swap">换一个</button>';
      h += '<button class="mini" data-act="edit-item">编辑</button>';
      h += '<button class="mini danger" data-act="del">删除</button>';
    } else {
      h += '<button class="check' + (done ? ' on' : '') + '" data-act="check">' + (done ? '✓ 已打卡' : '打卡') + '</button>';
      h += '<button class="ghost" data-act="swap">换一个</button>';
    }
    h += '</div>';
    if (ui.ratingUid === it.uid) h += ratingRow(it, lg);
    h += '</article>';
    return h;
  }

  function todayView() {
    var date = ui.date;
    ensurePlan(date);
    var plan = state.plans[date];
    var st = planStats(date);
    var months = ageMonths(state.profile.birth, date);
    var band = bandFor(months == null ? 36 : months);
    var streak = streakDays();
    var isToday = date === todayStr();

    var tips = plan.notes && plan.notes.length ? plan.notes : ['按宝宝月龄和作息自动生成，打卡后会自动调整明天。'];

    var h = topbar();

    h += '<div class="datebar">';
    h += '<button class="nav-btn" data-act="prev-day" aria-label="前一天">‹</button>';
    h += '<div class="date-main"><b>' + dateHuman(date) + '</b><span>' + relLabel(date) + ' · ' + WEEK[parseYmd(date).getDay()] + '</span></div>';
    h += '<button class="nav-btn" data-act="next-day" aria-label="后一天">›</button>';
    h += '</div>';

    h += '<section class="hero">';
    h += '<div class="ring-wrap">' + ring(st.done, st.total) + '</div>';
    h += '<div class="hero-info">';
    h += '<div class="kid">' + esc(state.profile.name || '宝宝') + ' · ' + ageLabel(months) + '</div>';
    h += '<div class="hero-line">' + (st.total ? '已完成 ' + st.done + ' / ' + st.total + ' 项 · 全天约 ' + st.totalMins + ' 分钟' : '今天还没有安排') + '</div>';
    h += '<div class="hero-pills"><span class="pill">🔥 连续 ' + streak + ' 天</span><span class="pill">' + band.name + '</span></div>';
    h += '</div></section>';

    if (!state.profile.name || state.profile.demo) {
      h += '<div class="banner warn"><div class="banner-ico">👋</div><div class="banner-main"><b>先把宝宝信息补全</b><p>生日决定活动难度，作息决定提醒时间。</p></div><button data-act="setup-open">设置</button></div>';
    }

    h += '<div class="banner"><div class="banner-ico">🧠</div><div class="banner-main"><b>今天的安排依据</b><p>' + esc(tips[0]) + '</p></div>' +
      (tips.length > 1 ? '<button data-act="show-adapt">全部 ' + tips.length + '</button>' : '') + '</div>';

    if (ui.edit) {
      h += '<div class="edit-toolbar"><div><b>编辑模式</b><span>调顺序、换内容、改时间、加活动</span></div>' +
        '<button class="btn-sm" data-act="regen">重新生成</button></div>';
    } else {
      h += '<div class="list-head"><h2>今日安排</h2><button class="link" data-act="edit-toggle">编辑</button></div>';
    }

    h += '<div class="cards">';
    if (plan.items.length) {
      for (var i = 0; i < plan.items.length; i++) h += cardHtml(plan.items[i], date);
    } else {
      h += '<div class="empty">还没有安排，点右上角「编辑」添加，或重新生成。</div>';
    }
    h += '</div>';

    if (ui.edit) {
      h += '<button class="add-item" data-act="add">＋ 添加一项活动</button>';
    }

    h += '<div class="day-actions">';
    if (!isToday) h += '<button class="btn-ghost" data-act="go-today">回到今天</button>';
    if (isToday) h += '<button class="btn-primary wide" data-act="finish-day">结束今天 · 安排明天</button>';
    h += '</div>';

    h += '<div class="tip-card">💡 ' + esc(TIPS[parseYmd(date).getDate() % TIPS.length]) + '</div>';

    return h + tabbar();
  }

  function weekView() {
    var base = ui.date;
    var d0 = parseYmd(base);
    var dow = (d0.getDay() + 6) % 7; // 周一 = 0
    var start = addDays(base, -dow);
    var today = todayStr();

    var h = topbar();
    h += '<div class="page-head"><h1>本周计划</h1><p>周日历便于整体看节奏，点某一天可以查看和调整</p></div>';

    var rows = '';
    for (var i = 0; i < 7; i++) {
      var d = addDays(start, i);
      var plan = ensurePlan(d);
      var st = planStats(d);
      var dots = '';
      for (var j = 0; j < plan.items.length; j++) {
        var it = plan.items[j];
        var lg = (state.logs[d] || {})[it.uid];
        var cls = lg && lg.done ? 'on' : (lg && !lg.done ? 'no' : '');
        dots += '<i class="dot cat-' + it.c + ' ' + cls + '" title="' + esc(it.title) + '"></i>';
      }
      var isToday = d === today;
      var future = d > today;
      rows += '<div class="week-row' + (isToday ? ' today' : '') + (future ? ' future' : '') + '" data-act="open-day" data-date="' + d + '">' +
        '<div class="wd"><b>' + WEEK[parseYmd(d).getDay()] + '</b><span>' + (parseYmd(d).getMonth() + 1) + '/' + parseYmd(d).getDate() + '</span></div>' +
        '<div class="dots">' + dots + '</div>' +
        '<div class="wrate">' + (st.total ? st.done + '/' + st.total : '—') + '</div>' +
        '</div>';
    }
    h += '<div class="week-list">' + rows + '</div>';
    h += '<div class="week-legend">';
    for (var c = 0; c < CATS.length; c++) {
      h += '<span class="legend-item"><i class="dot cat-' + CATS[c].id + '"></i>' + CATS[c].short + '</span>';
    }
    h += '</div>';

    return h + tabbar();
  }

  function statsView() {
    var days = lastNDays(14);
    var totalDone = 0, totalAll = 0, activeDays = 0;
    var counts = {};
    for (var c = 0; c < CATS.length; c++) counts[CATS[c].id] = 0;
    var ratings = { easy: 0, ok: 0, hard: 0, miss: 0 };
    var notes = [];
    var buckets = { '早上': [0, 0], '中午': [0, 0], '下午': [0, 0], '晚上': [0, 0] };

    for (var i = 0; i < days.length; i++) {
      var d = days[i];
      var p = state.plans[d];
      if (!p || !p.items) continue;
      var logs = state.logs[d] || {};
      var any = false;
      for (var j = 0; j < p.items.length; j++) {
        var it = p.items[j];
        var lg = logs[it.uid];
        totalAll++;
        var hh = parseInt(String(it.time).split(':')[0], 10);
        var bn = hh < 11 ? '早上' : (hh < 15 ? '中午' : (hh < 19 ? '下午' : '晚上'));
        buckets[bn][1]++;
        if (!lg) continue;
        any = true;
        var r = lg.done ? (lg.rating || 'ok') : 'miss';
        ratings[r] = (ratings[r] || 0) + 1;
        if (lg.done) {
          totalDone++;
          if (counts[it.c] != null) counts[it.c]++;
          buckets[bn][0]++;
        }
        if (lg.note) notes.push({ d: d, title: it.title, note: lg.note });
      }
      if (any) activeDays++;
    }

    var maxCount = 1;
    for (var k in counts) if (counts[k] > maxCount) maxCount = counts[k];

    var h = topbar();
    h += '<div class="page-head"><h1>成长记录</h1><p>只看趋势，不追求每天满分</p></div>';

    h += '<div class="stat-grid">';
    h += '<div class="stat-card"><b>' + streakDays() + '</b><span>连续打卡（天）</span></div>';
    h += '<div class="stat-card"><b>' + totalDone + '</b><span>近 14 天完成项</span></div>';
    h += '<div class="stat-card"><b>' + (totalAll ? Math.round(totalDone / totalAll * 100) : 0) + '%</b><span>近 14 天完成率</span></div>';
    h += '<div class="stat-card"><b>' + activeDays + '</b><span>有记录的天数</span></div>';
    h += '</div>';

    // 14 天柱状
    h += '<div class="block-card"><h2>最近 14 天</h2><div class="bars">';
    for (var b = 0; b < days.length; b++) {
      var dd = days[b];
      var ss = planStats(dd);
      var rate = ss.total ? ss.done / ss.total : 0;
      var hgt = Math.max(4, Math.round(rate * 100));
      h += '<div class="bar-wrap" title="' + dd + ' 完成 ' + ss.done + '/' + ss.total + '">' +
        '<div class="bar' + (rate >= 0.8 ? ' good' : rate >= 0.4 ? '' : ' low') + '" style="height:' + hgt + '%"></div>' +
        '<span>' + ((b % 2 === 0 || b === days.length - 1) ? (parseYmd(dd).getMonth() + 1) + '/' + parseYmd(dd).getDate() : '') + '</span></div>';
    }
    h += '</div></div>';

    // 类别
    h += '<div class="block-card"><h2>七类活动的完成分布</h2><div class="catbars">';
    for (var c2 = 0; c2 < CATS.length; c2++) {
      var cat = CATS[c2];
      var n = counts[cat.id];
      var w = Math.round(n / maxCount * 100);
      h += '<div class="catbar"><span class="cb-name">' + cat.icon + ' ' + cat.short + '</span>' +
        '<span class="cb-track"><i class="cat-bg-' + cat.id + '" style="width:' + (n ? Math.max(6, w) : 0) + '%"></i></span>' +
        '<span class="cb-num">' + n + '</span></div>';
    }
    h += '</div></div>';

    // 反馈分布
    h += '<div class="block-card"><h2>孩子的感受分布</h2><div class="feel-row">';
    var fk = ['easy', 'ok', 'hard', 'miss'];
    for (var f = 0; f < fk.length; f++) {
      h += '<div class="feel"><b>' + ratings[fk[f]] + '</b><span>' + RATING[fk[f]].face + ' ' + RATING[fk[f]].label + '</span></div>';
    }
    h += '</div></div>';

    // 建议
    var tips = buildInsights(counts, ratings, totalDone, totalAll, buckets);
    h += '<div class="block-card"><h2>下一步建议</h2><ul class="tips">';
    for (var t = 0; t < tips.length; t++) h += '<li>' + esc(tips[t]) + '</li>';
    h += '</ul></div>';

    if (notes.length) {
      h += '<div class="block-card"><h2>最近的观察记录</h2>';
      notes.sort(function (x, y) { return x.d < y.d ? 1 : -1; });
      for (var n2 = 0; n2 < Math.min(8, notes.length); n2++) {
        h += '<div class="note-item"><b>' + dateHuman(notes[n2].d) + '</b> · ' + esc(notes[n2].title) +
          '<p>' + esc(notes[n2].note) + '</p></div>';
      }
      h += '</div>';
    }

    return h + tabbar();
  }

  function buildInsights(counts, ratings, done, all, buckets) {
    var out = [];
    var best = null, worst = null;
    for (var i = 0; i < CATS.length; i++) {
      var c = CATS[i];
      if (best === null || counts[c.id] > counts[best.id]) best = c;
      if (worst === null || counts[c.id] < counts[worst.id]) worst = c;
    }
    if (done >= 5 && best) out.push('完成最多的是「' + best.name + '」，可以把它当成每天的固定锚点。');

    var total = ratings.easy + ratings.ok + ratings.hard + ratings.miss;
    if (total >= 6) {
      if (ratings.hard + ratings.miss > total * 0.35) {
        out.push('有 ' + Math.round((ratings.hard + ratings.miss) / total * 100) + '% 的项目偏难或没做成，建议把这类活动拆小、缩短到 5 分钟内。');
      } else if (ratings.easy > total * 0.6) {
        out.push('大部分项目都偏轻松，可以在「设置」里把强度调成「丰富」，或等孩子熟练后升级难度。');
      }
    }

    if (buckets) {
      var bestB = null, worstB = null, bestR = -1, worstR = 2;
      for (var bk in buckets) {
        var t = buckets[bk][1];
        if (t < 6) continue;
        var rr = buckets[bk][0] / t;
        if (rr > bestR) { bestR = rr; bestB = bk; }
        if (rr < worstR) { worstR = rr; worstB = bk; }
      }
      if (bestB && worstB && bestB !== worstB && bestR - worstR >= 0.25) {
        out.push('「' + bestB + '」时段完成率最高（' + Math.round(bestR * 100) + '%），「' + worstB + '」偏低（' + Math.round(worstR * 100) + '%），可以把需要专注的项目挪到' + bestB + '。');
      }
    }

    if (all && done / all < 0.5) {
      out.push('完成率偏低不用着急，先把每天的项目砍到 4–5 项，稳定两周再加。');
    }
    if (worst && done >= 8 && counts[worst.id] === 0) {
      out.push('「' + worst.name + '」这段时间几乎没有记录，明天可以先安排一项最基础的。');
    }
    if (!out.length) out.push('继续保持：固定时间、固定顺序，比每天换新花样更有效。');
    else if (out.length < 2) out.push('固定时间 + 固定顺序，坚持两周再看变化，不要每天换花样。');
    return out;
  }

  function settingsView() {
    var p = state.profile;
    var m = ageMonths(p.birth, todayStr());
    var band = bandFor(m == null ? 36 : m);
    var perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    var permMap = { granted: '已开启', denied: '已拒绝（需要在浏览器设置里改）', default: '未开启', unsupported: '这个浏览器不支持' };

    var h = topbar();
    h += '<div class="page-head"><h1>设置</h1><p>改完之后，未打卡的当天计划会按新设置重排</p></div>';

    h += '<form id="settingsForm"><div class="block-card">';
    h += '<h2>宝宝信息</h2>';
    h += '<label class="field"><span>昵称</span><input id="f-name" type="text" maxlength="12" placeholder="宝宝" value="' + esc(p.name) + '"></label>';
    h += '<label class="field"><span>生日</span><input id="f-birth" type="date" value="' + esc(p.birth) + '"></label>';
    h += '<div class="hint-line">当前：' + ageLabel(m) + ' · ' + band.name + '</div>';
    h += '</div>';

    h += '<div class="block-card"><h2>作息</h2>';
    h += '<div class="row2">';
    h += '<label class="field"><span>起床</span><input id="f-wake" type="time" value="' + esc(p.wake) + '"></label>';
    h += '<label class="field"><span>入睡</span><input id="f-sleep" type="time" value="' + esc(p.sleep) + '"></label>';
    h += '</div><div class="row2">';
    h += '<label class="field"><span>午睡开始</span><input id="f-napstart" type="time" value="' + esc(p.napStart) + '"></label>';
    h += '<label class="field"><span>午睡结束</span><input id="f-napend" type="time" value="' + esc(p.napEnd) + '"></label>';
    h += '</div><div class="hint-line">不睡午觉就把开始和结束设成同一时间。</div>';
    h += '</div>';

    h += '<div class="block-card"><h2>每天的强度</h2><div class="seg">';
    var opts = [['light', '轻松', '少而短'], ['normal', '标准', '推荐'], ['rich', '丰富', '多而长']];
    for (var i = 0; i < opts.length; i++) {
      h += '<label class="seg-item"><input type="radio" name="intensity" value="' + opts[i][0] + '"' +
        (p.intensity === opts[i][0] ? ' checked' : '') + '><span><b>' + opts[i][1] + '</b><i>' + opts[i][2] + '</i></span></label>';
    }
    h += '</div></div>';

    h += '<div class="block-card"><h2>提醒</h2>';
    h += '<label class="switch-row"><span><b>到点提醒</b><i>网页开着时弹出系统通知</i></span>' +
      '<input id="f-notif" type="checkbox"' + (p.notif ? ' checked' : '') + '></label>';
    h += '<div class="hint-line">通知权限：<b>' + (permMap[perm] || perm) + '</b></div>';
    h += '<div class="btn-row"><button type="button" class="btn-ghost" data-act="req-notif">申请通知权限</button>' +
      '<button type="button" class="btn-ghost" data-act="export-ics">导出到日历（7天）</button></div>';
    h += '<div class="hint-line">网页关掉也想被提醒，就导出日历，用手机自带日历打开——不需要任何服务器。</div>';
    h += '</div>';

    h += '<div class="block-card"><h2>数据</h2>';
    h += '<div class="hint-line">数据只存在这台设备的浏览器里，换设备或清缓存前记得备份。</div>';
    h += '<div class="btn-row"><button type="button" class="btn-ghost" data-act="export-json">导出备份</button>' +
      '<button type="button" class="btn-ghost" data-act="import-json">导入备份</button></div>';
    h += '<div class="btn-row"><button type="button" class="btn-ghost danger-text" data-act="reset">清空所有数据</button></div>';
    h += '</div>';

    h += '<div class="btn-row sticky-save"><button type="submit" class="btn-primary wide">保存设置</button></div>';
    h += '</form>';

    h += '<div class="block-card"><h2>怎么用</h2><ul class="tips">' +
      '<li>每天打开「今日」，按时间从上往下做，做完点「打卡」。</li>' +
      '<li>打卡时选「轻松 / 刚好 / 有点难 / 没做成」，第二天会自动调整难度和项目数。</li>' +
      '<li>某天的安排不合适，点「编辑」就能换一个、改时间、加自己的活动。</li>' +
      '<li>提醒：网页开着时到点弹通知；想让手机日历提醒，用上面的「导出到日历」。</li>' +
      '<li>本工具只是家庭参考，不替代儿保医生和老师的专业建议。</li>' +
      '</ul></div>';

    h += '<div class="foot-note">小树苗 · 养娃规划 v1.0 · 数据保存在本机</div>';

    return h + tabbar();
  }

  function render(keepScroll) {
    var y = window.scrollY;
    var app = $('app');
    if (!app) return;
    var body;
    if (ui.view === 'week') body = weekView();
    else if (ui.view === 'stats') body = statsView();
    else if (ui.view === 'settings') body = settingsView();
    else body = todayView();
    app.innerHTML = body;
    if (keepScroll) window.scrollTo(0, y);
    else window.scrollTo(0, 0);
  }

  /* ---------------- 弹层 ---------------- */

  function openSheet(html) {
    var s = $('sheet');
    s.innerHTML = '<div class="sheet-mask"><div class="sheet">' + html + '</div></div>';
    s.hidden = false;
    document.body.classList.add('lock');
  }

  function closeSheet() {
    var s = $('sheet');
    s.hidden = true;
    s.innerHTML = '';
    document.body.classList.remove('lock');
  }

  function sheetHead(title, sub) {
    return '<div class="sheet-head"><div><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      '<button class="icon-btn" data-act="close" aria-label="关闭">✕</button></div>';
  }

  function openSetup() {
    var p = state.profile;
    var html = '<form id="setupForm">';
    html += sheetHead('先认识一下宝宝', '30 秒填完，之后的计划会按年龄和作息自动安排');
    html += '<div class="sheet-body">';
    html += '<label class="field"><span>昵称（可不填）</span><input id="s-name" type="text" maxlength="12" placeholder="宝宝" value="' + esc(p.name) + '"></label>';
    html += '<label class="field"><span>生日</span><input id="s-birth" type="date" value="' + esc(p.birth) + '"></label>';
    html += '<div class="row2"><label class="field"><span>起床</span><input id="s-wake" type="time" value="' + esc(p.wake) + '"></label>' +
      '<label class="field"><span>入睡</span><input id="s-sleep" type="time" value="' + esc(p.sleep) + '"></label></div>';
    html += '<div class="row2"><label class="field"><span>午睡开始</span><input id="s-napstart" type="time" value="' + esc(p.napStart) + '"></label>' +
      '<label class="field"><span>午睡结束</span><input id="s-napend" type="time" value="' + esc(p.napEnd) + '"></label></div>';
    html += '</div>';
    html += '<div class="sheet-actions"><button type="button" class="btn-ghost" data-act="setup-skip">先跳过</button>' +
      '<button type="submit" class="btn-primary">开始使用</button></div>';
    html += '</form>';
    openSheet(html);
  }

  function openAdapt() {
    var plan = state.plans[ui.date];
    var notes = plan && plan.notes && plan.notes.length ? plan.notes : ['按宝宝月龄和作息自动生成。'];
    var html = sheetHead('这份计划怎么来的', dateHuman(ui.date));
    html += '<div class="sheet-body"><ul class="tips">';
    for (var i = 0; i < notes.length; i++) html += '<li>' + esc(notes[i]) + '</li>';
    html += '</ul>';
    html += '<p class="hint-line">规则：连续两次「轻松」→ 升级难度；两次「没做成」→ 降级；整体完成率 ≥85% 加一项，≤45% 减一项。你随时可以在「编辑」里手动改。</p>';
    html += '</div>';
    openSheet(html);
  }

  function openPicker(date) {
    ui.pickDate = date;
    var months = ageMonths(state.profile.birth, date);
    if (months == null) months = 36;
    var html = sheetHead('添加一项活动', '按 ' + ageLabel(months) + ' 筛选，也可以从任意类别里挑');

    html += '<div class="cat-tabs">';
    for (var i = 0; i < CATS.length; i++) {
      html += '<button class="cat-tab cat-' + CATS[i].id + (ui.pickCat === CATS[i].id ? ' on' : '') + '" data-act="pick-cat" data-c="' + CATS[i].id + '">' +
        CATS[i].icon + ' ' + CATS[i].short + '</button>';
    }
    html += '</div>';

    var list = ACTS.filter(function (a) { return a.c === ui.pickCat && months >= a.a - 6 && months <= a.b + 6; });
    if (!list.length) list = ACTS.filter(function (a) { return a.c === ui.pickCat; });

    html += '<div class="pick-list">';
    for (var j = 0; j < list.length; j++) {
      var a = list[j];
      html += '<button class="pick-item" data-act="pick" data-id="' + a.id + '">' +
        '<div class="pi-top"><b>' + esc(a.t) + '</b><span>' + a.dur + '分钟</span></div>' +
        '<p>' + esc((a.h && a.h[0]) || '') + '</p>' +
        '<div class="pi-meta">' + ageLabel(a.a) + ' – ' + ageLabel(a.b) + ' · ' + DIFF[a.d || 2] + ' · 🧺 ' + esc(a.m) + '</div>' +
        '</button>';
    }
    html += '</div>';
    openSheet(html);
  }

  function openItemEditor(date, uid) {
    var it = findItem(date, uid);
    if (!it) return;
    var html = '<form id="itemForm">';
    html += sheetHead('编辑这一项', CATMAP[it.c].name);
    html += '<div class="sheet-body">';
    html += '<label class="field"><span>名称</span><input id="i-title" type="text" maxlength="40" value="' + esc(it.title) + '"></label>';
    html += '<div class="row2"><label class="field"><span>开始时间</span><input id="i-time" type="time" value="' + esc(it.time) + '"></label>' +
      '<label class="field"><span>时长（分钟）</span><input id="i-dur" type="number" min="1" max="90" value="' + it.dur + '"></label></div>';
    html += '<label class="field"><span>步骤（每行一条）</span><textarea id="i-steps" rows="4">' + esc((it.h || []).join('\n')) + '</textarea></label>';
    html += '<label class="field"><span>材料</span><input id="i-mat" type="text" maxlength="40" value="' + esc(it.m || '') + '"></label>';
    html += '<label class="field"><span>安全提示</span><input id="i-safe" type="text" maxlength="60" value="' + esc(it.s || '') + '"></label>';
    html += '<input type="hidden" id="i-uid" value="' + esc(uid) + '">';
    html += '<input type="hidden" id="i-date" value="' + esc(date) + '">';
    html += '</div>';
    html += '<div class="sheet-actions"><button type="button" class="btn-ghost" data-act="close">取消</button>' +
      '<button type="submit" class="btn-primary">保存</button></div>';
    html += '</form>';
    openSheet(html);
  }

  function openFinish() {
    var tmr = addDays(todayStr(), 1);
    var plan = ensurePlan(tmr, true);
    var st = planStats(todayStr());
    var html = sheetHead('明天已经安排好了', dateHuman(tmr) + ' · ' + WEEK[parseYmd(tmr).getDay()]);
    html += '<div class="sheet-body">';
    html += '<div class="finish-sum">今天完成 <b>' + st.done + '/' + st.total + '</b> 项</div>';
    html += '<ul class="tips">';
    for (var i = 0; i < plan.notes.length && i < 4; i++) html += '<li>' + esc(plan.notes[i]) + '</li>';
    html += '</ul>';
    html += '<div class="mini-list">';
    for (var j = 0; j < plan.items.length; j++) {
      var it = plan.items[j];
      html += '<div class="mini-row"><span class="mini-time">' + it.time + '</span><i class="dot cat-' + it.c + '"></i>' + esc(it.title) + '</div>';
    }
    html += '</div></div>';
    html += '<div class="sheet-actions"><button type="button" class="btn-ghost" data-act="close">好</button>' +
      '<button type="button" class="btn-primary" data-act="open-tomorrow">看明天</button></div>';
    openSheet(html);
  }

  /* ---------------- 操作 ---------------- */

  function setLog(date, uid, rating) {
    if (!state.logs[date]) state.logs[date] = {};
    if (rating === null) {
      delete state.logs[date][uid];
    } else {
      state.logs[date][uid] = {
        done: rating !== 'miss',
        rating: rating,
        at: Date.now()
      };
    }
    saveState();
  }

  function swapItem(date, uid) {
    var it = findItem(date, uid);
    if (!it) return;
    var months = ageMonths(state.profile.birth, date);
    if (months == null) months = 36;
    var plan = state.plans[date];
    var used = {};
    used[it.actId] = true;
    for (var i = 0; i < plan.items.length; i++) used[plan.items[i].actId] = true;
    var a = pickActivity(it.c, months, it.diff || 2, date, it.role === 'habit2' ? 'night' : '', used);
    if (!a) { toast('这一类暂时没有可替换的活动'); return; }
    it.actId = a.id;
    it.title = a.t;
    it.dur = a.dur;
    it.diff = a.d || 2;
    it.h = (a.h || []).slice();
    it.m = a.m || '无';
    it.s = a.s || '全程看护';
    it.e = a.e || '';
    plan.touched = true;
    saveState();
    render(true);
    toast('已换一个：' + a.t);
  }

  function moveItem(date, uid, dir) {
    var plan = state.plans[date];
    if (!plan) return;
    var idx = -1;
    for (var i = 0; i < plan.items.length; i++) if (plan.items[i].uid === uid) idx = i;
    if (idx < 0) return;
    var j = idx + dir;
    if (j < 0 || j >= plan.items.length) return;
    var t = plan.items[idx].time;
    plan.items[idx].time = plan.items[j].time;
    plan.items[j].time = t;
    plan.items.sort(function (x, y) { return toMin(x.time) - toMin(y.time); });
    plan.touched = true;
    saveState();
    render(true);
  }

  function addItem(date, actId) {
    var a = actById(actId);
    if (!a) return;
    var plan = state.plans[date] || ensurePlan(date);
    var lastT = 10 * 60;
    for (var i = 0; i < plan.items.length; i++) {
      if (plan.items[i].role !== 'habit2') lastT = Math.max(lastT, toMin(plan.items[i].time) + 20);
    }
    lastT = Math.min(lastT, 20 * 60);
    plan.items.push({
      uid: makeUid(date),
      actId: a.id,
      c: a.c,
      role: 'custom',
      title: a.t,
      dur: a.dur,
      time: fromMin(lastT),
      diff: a.d || 2,
      h: (a.h || []).slice(),
      m: a.m || '无',
      s: a.s || '全程看护',
      e: a.e || ''
    });
    plan.items.sort(function (x, y) { return toMin(x.time) - toMin(y.time); });
    plan.touched = true;
    saveState();
    closeSheet();
    render(true);
    toast('已添加：' + a.t);
  }

  function regenerate(date) {
    var plan = state.plans[date];
    var hasLog = state.logs[date] && Object.keys(state.logs[date]).length > 0;
    var msg = hasLog ? '重新生成会清除这一天的打卡记录，确定吗？' : '按当前设置重新生成这一天的安排？';
    if (!window.confirm(msg)) return;
    state.plans[date] = generatePlan(date);
    delete state.logs[date];
    saveState();
    render();
    toast('已重新生成');
  }

  /* ---------------- 事件 ---------------- */

  function handleAction(act, el) {
    var card = el.closest ? el.closest('[data-uid]') : null;
    var uid = card ? card.getAttribute('data-uid') : null;

    switch (act) {
      case 'nav':
        ui.view = el.getAttribute('data-view');
        ui.edit = false;
        ui.ratingUid = null;
        render();
        break;

      case 'prev-day':
        ui.date = addDays(ui.date, -1);
        ui.ratingUid = null;
        ensurePlan(ui.date);
        render();
        break;

      case 'next-day':
        ui.date = addDays(ui.date, 1);
        ui.ratingUid = null;
        ensurePlan(ui.date, true);
        render();
        break;

      case 'go-today':
        ui.date = todayStr();
        ensurePlan(ui.date);
        render();
        break;

      case 'open-day':
        ui.date = el.getAttribute('data-date');
        ui.view = 'today';
        ui.edit = false;
        ensurePlan(ui.date, true);
        render();
        break;

      case 'edit-toggle':
        ui.edit = !ui.edit;
        ui.ratingUid = null;
        render(true);
        break;

      case 'check':
        ui.ratingUid = (ui.ratingUid === uid) ? null : uid;
        render(true);
        break;

      case 'rate':
        setLog(ui.date, uid, el.getAttribute('data-r'));
        ui.ratingUid = null;
        render(true);
        toast('已记录，明天的安排会参考它');
        break;

      case 'uncheck':
        setLog(ui.date, uid, null);
        ui.ratingUid = null;
        render(true);
        break;

      case 'note':
        (function () {
          var logs = state.logs[ui.date] || {};
          var lg = logs[uid];
          if (!lg) { toast('先打个卡，再记观察'); return; }
          var inp = card ? card.querySelector('.note-input') : null;
          lg.note = inp ? inp.value.trim().slice(0, 40) : '';
          saveState();
          render(true);
          toast(lg.note ? '已记下' : '已清空这条观察');
        })();
        break;

      case 'swap':
        swapItem(ui.date, uid);
        break;

      case 'up':
        moveItem(ui.date, uid, -1);
        break;

      case 'down':
        moveItem(ui.date, uid, 1);
        break;

      case 'del':
        if (!window.confirm('删除这一项？')) break;
        (function () {
          var plan = state.plans[ui.date];
          plan.items = plan.items.filter(function (x) { return x.uid !== uid; });
          plan.touched = true;
          saveState();
          render(true);
        })();
        break;

      case 'edit-item':
        openItemEditor(ui.date, uid);
        break;

      case 'add':
        ui.pickCat = 'english';
        openPicker(ui.date);
        break;

      case 'pick-cat':
        ui.pickCat = el.getAttribute('data-c');
        openPicker(ui.pickDate || ui.date);
        break;

      case 'pick':
        addItem(ui.pickDate || ui.date, el.getAttribute('data-id'));
        break;

      case 'regen':
        regenerate(ui.date);
        break;

      case 'finish-day':
        openFinish();
        break;

      case 'open-tomorrow':
        closeSheet();
        ui.date = addDays(todayStr(), 1);
        ui.view = 'today';
        render();
        break;

      case 'show-adapt':
        openAdapt();
        break;

      case 'close':
        closeSheet();
        break;

      case 'setup-open':
        openSetup();
        break;

      case 'setup-skip':
        state.meta.setupDone = true;
        saveState();
        closeSheet();
        render();
        break;

      case 'go-settings':
        ui.view = 'settings';
        render();
        break;

      case 'req-notif':
        requestNotify();
        break;

      case 'export-ics':
        exportICS();
        break;

      case 'export-json':
        exportJSON();
        break;

      case 'import-json':
        $('importFile').click();
        break;

      case 'reset':
        if (!window.confirm('确定清空所有计划和打卡记录？此操作无法撤销。')) break;
        if (!window.confirm('再确认一次：清空后无法恢复，建议先导出备份。')) break;
        try { localStorage.removeItem(STORE_KEY); } catch (e) {}
        loadState();
        ui.date = todayStr();
        ui.view = 'today';
        saveState();
        render();
        toast('已清空');
        break;
    }
  }

  function requestNotify() {
    if (!('Notification' in window)) {
      toast('这个浏览器不支持系统通知，可以用「导出到日历」');
      return;
    }
    if (Notification.permission === 'granted') {
      toast('通知权限已开启');
      return;
    }
    Notification.requestPermission().then(function (p) {
      toast(p === 'granted' ? '已开启，网页开着时到点提醒' : '没有获得权限，可以改用日历导出');
      if (ui.view === 'settings') render(true);
    });
  }

  function readSettingsForm() {
    var p = state.profile;
    var name = ($('f-name') ? $('f-name').value : '').trim();
    var birth = $('f-birth') ? $('f-birth').value : p.birth;
    var wake = $('f-wake') ? $('f-wake').value : p.wake;
    var sleep = $('f-sleep') ? $('f-sleep').value : p.sleep;
    var napStart = $('f-napstart') ? $('f-napstart').value : p.napStart;
    var napEnd = $('f-napend') ? $('f-napend').value : p.napEnd;
    var nf = $('f-notif');
    var radios = document.getElementsByName('intensity');
    var intensity = p.intensity;
    for (var i = 0; i < radios.length; i++) if (radios[i].checked) intensity = radios[i].value;

    if (!birth) { toast('请选择生日'); return false; }
    if (parseYmd(birth) > new Date()) { toast('生日不能是将来'); return false; }
    if (toMin(wake) >= toMin(sleep)) { toast('起床时间要早于入睡时间'); return false; }

    var changed = (birth !== p.birth) || (wake !== p.wake) || (sleep !== p.sleep) ||
      (napStart !== p.napStart) || (napEnd !== p.napEnd) || (intensity !== p.intensity);

    p.name = name;
    p.birth = birth;
    p.wake = wake;
    p.sleep = sleep;
    p.napStart = napStart;
    p.napEnd = napEnd;
    p.intensity = intensity;
    p.notif = !!(nf && nf.checked);
    p.demo = false;

    state.meta.setupDone = true;
    saveState();

    if (changed) {
      var d = todayStr();
      var logs = state.logs[d] || {};
      var hasLog = Object.keys(logs).length > 0;
      if (!hasLog) {
        state.plans[d] = generatePlan(d);
        saveState();
        toast('已保存，今天的计划已重排');
      } else {
        toast('已保存，明天起按新设置安排');
      }
    } else {
      toast('已保存');
    }
    render();
    return true;
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var mask = e.target.closest ? e.target.closest('.sheet-mask') : null;
      if (mask && e.target === mask) { closeSheet(); return; }
      var el = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!el) return;
      var act = el.getAttribute('data-act');
      if (act === 'setup-skip' || act === 'close') { /* 交给 handleAction */ }
      handleAction(act, el);
    });

    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (!form || !form.id) return;
      e.preventDefault();

      if (form.id === 'settingsForm') {
        readSettingsForm();
        return;
      }

      if (form.id === 'setupForm') {
        var birth = $('s-birth').value;
        if (!birth) { toast('请选择生日'); return; }
        state.profile.name = ($('s-name').value || '').trim();
        state.profile.birth = birth;
        state.profile.wake = $('s-wake').value || '07:00';
        state.profile.sleep = $('s-sleep').value || '21:00';
        state.profile.napStart = $('s-napstart').value || '13:00';
        state.profile.napEnd = $('s-napend').value || '15:00';
        state.profile.demo = false;
        state.meta.setupDone = true;
        state.plans[todayStr()] = generatePlan(todayStr());
        saveState();
        closeSheet();
        render();
        toast('好啦，今天先从这些开始');
        return;
      }

      if (form.id === 'itemForm') {
        var date = $('i-date').value;
        var uid = $('i-uid').value;
        var it = findItem(date, uid);
        if (!it) return;
        it.title = ($('i-title').value || '').trim() || it.title;
        it.time = $('i-time').value || it.time;
        it.dur = clamp(parseInt($('i-dur').value, 10) || it.dur, 1, 90);
        it.h = ($('i-steps').value || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
        it.m = ($('i-mat').value || '').trim();
        it.s = ($('i-safe').value || '').trim();
        var plan = state.plans[date];
        plan.touched = true;
        plan.items.sort(function (x, y) { return toMin(x.time) - toMin(y.time); });
        saveState();
        closeSheet();
        render(true);
        toast('已保存');
        return;
      }
    });

    var fileInput = $('importFile');
    if (fileInput) {
      fileInput.addEventListener('change', function () {
        if (this.files && this.files[0]) importJSON(this.files[0]);
        this.value = '';
      });
    }
  }

  /* ---------------- 启动 ---------------- */

  function init() {
    loadState();
    // 只保留最近 7 天的“已提醒”记录，避免 localStorage 越攒越大
    var nk = Object.keys(state.meta.notified || {}).sort();
    while (nk.length > 7) delete state.meta.notified[nk.shift()];
    ensurePlan(todayStr());
    bind();
    render();
    if (!state.meta.setupDone) openSetup();
    setInterval(checkReminders, 20000);
    setTimeout(checkReminders, 2500);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        var t = todayStr();
        if (ui.date > t) ui.date = t;
        checkReminders();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
