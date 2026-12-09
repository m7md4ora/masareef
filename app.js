/* مصاريفي — سجل الدخل والمصاريف. البيانات محفوظة على الجهاز نفسه (localStorage). */
(function () {
  'use strict';

  var LS_KEY = 'masareef.v1';
  var MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

  var CATS = {
    out: [
      { id: 'food',      name: 'أكل',       emoji: '🍽️' },
      { id: 'transport', name: 'مواصلات',   emoji: '🚌' },
      { id: 'cafe',      name: 'كافيه',     emoji: '☕' },
      { id: 'supplies',  name: 'مستلزمات',  emoji: '🧺' },
      { id: 'net',       name: 'نت',        emoji: '🌐' },
      { id: 'mobile',    name: 'موبايل',    emoji: '📱' },
      { id: 'study',     name: 'دراسة',     emoji: '📚' },
      { id: 'family',    name: 'أهل',       emoji: '🏠' },
      { id: 'other',     name: 'تاني',      emoji: '•••' }
    ],
    in: [
      { id: 'salary',    name: 'مرتب',      emoji: '💼' },
      { id: 'shift',     name: 'شيفت',      emoji: '⏱️' },
      { id: 'freelance', name: 'شغل حر',    emoji: '💻' },
      { id: 'other',     name: 'تاني',      emoji: '•••' }
    ]
  };

  var state = {
    settings: { hourlyRate: 40 },
    tx: []
  };
  var ui = {
    period: 'today',
    histFilter: 'all',
    repMonth: monthKey(todayISO()),
    sheetType: 'out',
    sheetCat: 'food',
    editingId: null
  };

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function monthKey(iso) { return iso.slice(0, 7); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function toLatinDigits(s) {
    return String(s).replace(/[\u0660-\u0669]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x0660); })
                    .replace(/[\u06F0-\u06F9]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x06F0); });
  }
  function parseNum(v) {
    var s = toLatinDigits(v).replace(/[^\d.,-]/g, '').replace(/,/g, '.');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function money(n) {
    var v = Math.round((n + Number.EPSILON) * 100) / 100;
    return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

  function catOf(type, id) {
    var list = CATS[type] || CATS.out;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return { id: id, name: 'تاني', emoji: '•••' };
  }

  function weekStart(iso) {
    var d = new Date(iso + 'T00:00:00');
    var back = (d.getDay() + 1) % 7; /* Saturday = start */
    d.setDate(d.getDate() - back);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function inPeriod(iso, period) {
    var t = todayISO();
    if (period === 'all') return true;
    if (period === 'today') return iso === t;
    if (period === 'month') return monthKey(iso) === monthKey(t);
    if (period === 'week') { var s = weekStart(t); return iso >= s && iso <= t; }
    return true;
  }

  function periodLabel(p) {
    return p === 'today' ? 'النهاردة' : p === 'week' ? 'الأسبوع ده' : p === 'month' ? 'الشهر ده' : 'من الأول';
  }

  function dayLabel(iso) {
    var t = todayISO();
    if (iso === t) return 'النهاردة';
    var d = new Date(iso + 'T00:00:00'); var y = new Date(); y.setDate(y.getDate() - 1);
    if (iso === y.getFullYear() + '-' + pad(y.getMonth() + 1) + '-' + pad(y.getDate())) return 'أمس';
    return d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  function totals(list) {
    var inc = 0, out = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i].type === 'in') inc += Number(list[i].amount) || 0;
      else out += Number(list[i].amount) || 0;
    }
    return { inc: round2(inc), out: round2(out), net: round2(inc - out) };
  }

  /* ---------- storage ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && Array.isArray(data.tx)) {
        state.tx = data.tx.filter(function (t) { return t && t.date && isFinite(Number(t.amount)); });
        if (data.settings && isFinite(Number(data.settings.hourlyRate))) {
          state.settings.hourlyRate = Number(data.settings.hourlyRate);
        }
      }
    } catch (e) { /* ignore corrupt */ }
  }
  function save() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, settings: state.settings, tx: state.tx }));
    } catch (e) {
      toast('مش قادر أحفظ على الجهاز — ممكن المساحة مليانة');
    }
  }

  /* ---------- toast ---------- */
  var toastTimer;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1900);
  }

  /* ---------- render: home ---------- */
  function renderHome() {
    var list = state.tx.filter(function (t) { return inPeriod(t.date, ui.period); });
    var t = totals(list);

    $('balLabel').textContent = 'فاضل معاك ' + periodLabel(ui.period);
    var amtEl = $('balAmount');
    amtEl.innerHTML = '<bdi dir="ltr">' + money(t.net) + '</bdi> <span>ج.م</span>';
    amtEl.classList.toggle('neg', t.net < 0);
    $('sumIn').textContent = money(t.inc);
    $('sumOut').textContent = money(t.out);

    var chips = $('quickChips');
    chips.innerHTML = '';
    CATS.out.slice(0, 8).forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'chip';
      b.innerHTML = '<span>' + c.emoji + '</span>' + c.name;
      b.addEventListener('click', function () { openSheet('out', c.id, null); });
      chips.appendChild(b);
    });

    /* breakdown */
    var byCat = {};
    list.forEach(function (x) {
      if (x.type !== 'out') return;
      byCat[x.cat] = (byCat[x.cat] || 0) + Number(x.amount);
    });
    var rows = Object.keys(byCat).map(function (k) { return { cat: k, val: byCat[k] }; })
      .sort(function (a, b) { return b.val - a.val; });
    var box = $('homeBreakdown');
    if (!rows.length) {
      box.innerHTML = '<p class="empty" style="box-shadow:none;border:0">لسه مفيش مصاريف في الفترة دي</p>';
    } else {
      var max = rows[0].val;
      box.innerHTML = rows.slice(0, 5).map(function (r) {
        var c = catOf('out', r.cat);
        var pct = t.out > 0 ? Math.round((r.val / t.out) * 100) : 0;
        return '<div class="bar-row"><div class="nm"><span>' + c.emoji + '</span>' + c.name + '</div>' +
          '<div class="bar-wrap"><div class="bar-fill" style="width:' + Math.max(4, Math.round(r.val / max * 100)) + '%"></div></div>' +
          '<div class="amt">' + money(r.val) + '</div><div class="pct">' + pct + '%</div></div>';
      }).join('');
    }

    /* recent */
    var recent = state.tx.slice().sort(byNewest).slice(0, 6);
    var rl = $('recentList');
    rl.innerHTML = '';
    if (!recent.length) {
      rl.innerHTML = '<div class="empty">ابدأ بأول حركة: دوس على فئة فوق أو على زرار +</div>';
    } else {
      recent.forEach(function (x) { rl.appendChild(txRow(x)); });
    }
  }

  function byNewest(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  }

  function txRow(x) {
    var c = catOf(x.type, x.cat);
    var el = document.createElement('div');
    el.className = 'tx';
    var sub = [];
    if (x.hours) sub.push(x.hours + ' ساعة × ' + money(x.rate) + ' ج.م');
    if (x.note) sub.push(x.note);
    if (!sub.length) sub.push(dayLabel(x.date));
    el.innerHTML = '<div class="ico">' + c.emoji + '</div>' +
      '<div class="mid"><strong>' + c.name + '</strong><small>' + sub.join(' · ') + '</small></div>' +
      '<div class="val ' + x.type + '"><bdi dir="ltr">' + (x.type === 'in' ? '+' : '−') + money(x.amount) + '</bdi></div>';
    el.addEventListener('click', function () { openSheet(x.type, x.cat, x); });
    return el;
  }

  /* ---------- render: history ---------- */
  function renderHistory() {
    var list = state.tx.filter(function (t) {
      return ui.histFilter === 'all' || t.type === ui.histFilter;
    }).sort(byNewest);

    var wrap = $('histList');
    wrap.innerHTML = '';
    if (!list.length) {
      wrap.innerHTML = '<div class="empty">مفيش حركات لسه</div>';
      return;
    }
    var groups = {};
    list.forEach(function (x) { (groups[x.date] = groups[x.date] || []).push(x); });
    Object.keys(groups).sort().reverse().forEach(function (day) {
      var g = document.createElement('div');
      g.className = 'daygroup';
      var t = totals(groups[day]);
      var head = document.createElement('header');
      head.innerHTML = '<b>' + dayLabel(day) + '</b><span>' +
        (t.inc ? '<bdi dir="ltr">+' + money(t.inc) + '</bdi>' : '') + (t.inc && t.out ? ' · ' : '') +
        (t.out ? '<bdi dir="ltr">−' + money(t.out) + '</bdi>' : '') + '</span>';
      g.appendChild(head);
      var box = document.createElement('div');
      box.className = 'list';
      groups[day].forEach(function (x) { box.appendChild(txRow(x)); });
      g.appendChild(box);
      wrap.appendChild(g);
    });
  }

  /* ---------- render: reports ---------- */
  function renderReports() {
    var mk = ui.repMonth;
    var y = Number(mk.slice(0, 4)), m = Number(mk.slice(5, 7)) - 1;
    $('monthTitle').textContent = MONTHS[m] + ' ' + y;

    var list = state.tx.filter(function (t) { return monthKey(t.date) === mk; });
    var t = totals(list);
    $('repIn').textContent = money(t.inc);
    $('repOut').textContent = money(t.out);
    $('repNet').textContent = money(t.net);

    var byCat = {};
    list.forEach(function (x) {
      if (x.type !== 'out') return;
      byCat[x.cat] = (byCat[x.cat] || 0) + Number(x.amount);
    });
    var rows = Object.keys(byCat).map(function (k) { return { cat: k, val: byCat[k] }; })
      .sort(function (a, b) { return b.val - a.val; });
    var box = $('repCats');
    if (!rows.length) {
      box.innerHTML = '<p class="empty" style="box-shadow:none;border:0">مفيش مصاريف في الشهر ده</p>';
    } else {
      var max = rows[0].val;
      box.innerHTML = rows.map(function (r) {
        var c = catOf('out', r.cat);
        var pct = t.out > 0 ? Math.round((r.val / t.out) * 100) : 0;
        return '<div class="bar-row"><div class="nm"><span>' + c.emoji + '</span>' + c.name + '</div>' +
          '<div class="bar-wrap"><div class="bar-fill" style="width:' + Math.max(4, Math.round(r.val / max * 100)) + '%"></div></div>' +
          '<div class="amt">' + money(r.val) + '</div><div class="pct">' + pct + '%</div></div>';
      }).join('') +
      '<p class="muted" style="margin-top:10px">متوسط المصروف في اليوم: ' +
        money(round2(t.out / daysInMonth(y, m))) + ' ج.م</p>';
    }

    /* trend: 6 months ending at selected */
    var trend = $('repTrend');
    var cells = [];
    for (var i = 5; i >= 0; i--) {
      var d = new Date(y, m - i, 1);
      var key = d.getFullYear() + '-' + pad(d.getMonth() + 1);
      var sum = 0;
      state.tx.forEach(function (x) { if (x.type === 'out' && monthKey(x.date) === key) sum += Number(x.amount); });
      cells.push({ label: MONTHS[d.getMonth()].slice(0, 4), val: sum });
    }
    var top = Math.max.apply(null, cells.map(function (c) { return c.val; })) || 1;
    trend.innerHTML = cells.map(function (c) {
      var h = Math.max(4, Math.round(c.val / top * 92));
      return '<div class="col"><b>' + (c.val ? money(Math.round(c.val)) : '') + '</b>' +
        '<div class="bar" style="height:' + h + 'px;' + (c.val ? '' : 'opacity:.25;') + '"></div>' +
        '<span>' + c.label + '</span></div>';
    }).join('');
  }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }

  /* ---------- render: settings ---------- */
  function renderSettings() {
    $('hourlyRate').value = state.settings.hourlyRate;
    $('dataCount').textContent = state.tx.length + ' حركة مسجلة';
  }

  /* ---------- sheet ---------- */
  function openSheet(type, cat, existing) {
    ui.sheetType = type;
    ui.sheetCat = cat || (type === 'in' ? 'salary' : 'food');
    ui.editingId = existing ? existing.id : null;

    $('sheet').classList.add('show');
    $('sheet').setAttribute('aria-hidden', 'false');
    $('backdrop').classList.add('show');

    document.querySelectorAll('.type-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.type === type);
    });
    renderSheetCats();

    $('amountInput').value = existing ? String(existing.amount) : '';
    $('noteInput').value = existing && existing.note ? existing.note : '';
    $('dateInput').value = existing ? existing.date : todayISO();
    $('hoursInput').value = existing && existing.hours ? String(existing.hours) : '';
    $('rateInput').value = existing && existing.rate ? String(existing.rate) : String(state.settings.hourlyRate);
    $('deleteTx').hidden = !existing;
    updateShiftBox();
    if (!existing) setTimeout(function () { $('amountInput').focus(); }, 260);
  }

  function closeSheet() {
    $('sheet').classList.remove('show');
    $('sheet').setAttribute('aria-hidden', 'true');
    $('backdrop').classList.remove('show');
    ui.editingId = null;
  }

  function renderSheetCats() {
    var box = $('sheetCats');
    box.className = 'cats' + (ui.sheetType === 'in' ? ' four' : '');
    box.innerHTML = '';
    CATS[ui.sheetType].forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'cat' + (c.id === ui.sheetCat ? ' active' : '');
      b.innerHTML = '<span>' + c.emoji + '</span>' + c.name;
      b.addEventListener('click', function () {
        ui.sheetCat = c.id;
        renderSheetCats();
        updateShiftBox();
      });
      box.appendChild(b);
    });
  }

  function updateShiftBox() {
    var isShift = ui.sheetType === 'in' && ui.sheetCat === 'shift';
    $('shiftBox').hidden = !isShift;
    if (isShift) recalcShift();
  }

  function recalcShift() {
    var h = parseNum($('hoursInput').value);
    var r = parseNum($('rateInput').value);
    if (h > 0 && r > 0) {
      var total = round2(h * r);
      $('amountInput').value = String(total);
      $('shiftNote').innerHTML = '<bdi dir="ltr">' + h + ' × ' + money(r) + ' = ' + money(total) + '</bdi> ج.م';
    } else {
      $('shiftNote').textContent = 'اكتب الساعات وسعر الساعة والمبلغ بيتحسب لوحده';
    }
  }

  function saveTx() {
    var amount = parseNum($('amountInput').value);
    if (!(amount > 0)) { toast('اكتب المبلغ الأول'); $('amountInput').focus(); return; }

    var date = $('dateInput').value || todayISO();
    var note = $('noteInput').value.trim();
    var isShift = ui.sheetType === 'in' && ui.sheetCat === 'shift';
    var hours = isShift ? parseNum($('hoursInput').value) : 0;
    var rate = isShift ? parseNum($('rateInput').value) : 0;

    if (ui.editingId) {
      var cur = null;
      state.tx.forEach(function (x) { if (x.id === ui.editingId) cur = x; });
      if (cur) {
        cur.type = ui.sheetType; cur.cat = ui.sheetCat; cur.amount = round2(amount);
        cur.note = note; cur.date = date;
        if (isShift) { cur.hours = hours; cur.rate = rate; } else { delete cur.hours; delete cur.rate; }
      }
      toast('اتعدلت');
    } else {
      var item = { id: uid(), type: ui.sheetType, cat: ui.sheetCat, amount: round2(amount),
                   note: note, date: date, createdAt: Date.now() };
      if (isShift) { item.hours = hours; item.rate = rate; }
      state.tx.push(item);
      toast(ui.sheetType === 'in' ? 'اتسجل الدخل' : 'اتسجل المصروف');
    }
    save();
    closeSheet();
    renderAll();
  }

  function deleteTx() {
    if (!ui.editingId) return;
    if (!confirm('تمسح الحركة دي؟')) return;
    state.tx = state.tx.filter(function (x) { return x.id !== ui.editingId; });
    save(); closeSheet(); renderAll(); toast('اتمسحت');
  }

  /* ---------- export / import ---------- */
  function download(name, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 800);
  }

  function exportJson() {
    var payload = { app: 'masareef', version: 1, exportedAt: new Date().toISOString(),
                    settings: state.settings, tx: state.tx.slice().sort(byNewest) };
    download('masareef-' + todayISO() + '.json', JSON.stringify(payload, null, 2), 'application/json');
    toast('اتنزلت النسخة الاحتياطية');
  }

  function exportCsv() {
    var rows = [['التاريخ', 'النوع', 'الفئة', 'المبلغ', 'الساعات', 'سعر الساعة', 'ملاحظة']];
    state.tx.slice().sort(byNewest).forEach(function (x) {
      var c = catOf(x.type, x.cat);
      rows.push([x.date, x.type === 'in' ? 'دخل' : 'مصروف', c.name, x.amount,
                 x.hours || '', x.rate || '', (x.note || '').replace(/"/g, '""')]);
    });
    var csv = '\ufeff' + rows.map(function (r) {
      return r.map(function (v) { return '"' + String(v) + '"'; }).join(',');
    }).join('\r\n');
    download('masareef-' + todayISO() + '.csv', csv, 'text/csv;charset=utf-8');
    toast('اتنزل ملف الإكسل');
  }

  function importJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        var list = Array.isArray(data) ? data : data.tx;
        if (!Array.isArray(list)) throw new Error('bad');
        list = list.filter(function (t) { return t && t.date && isFinite(Number(t.amount)); })
                   .map(function (t) {
                     return { id: t.id || uid(), type: t.type === 'in' ? 'in' : 'out',
                              cat: t.cat || 'other', amount: round2(Number(t.amount)),
                              note: t.note || '', date: t.date,
                              hours: t.hours, rate: t.rate, createdAt: t.createdAt || Date.now() };
                   });
        if (!list.length) { toast('الملف فاضي'); return; }
        if (!confirm('هيتم استبدال كل الحركات الحالية بـ ' + list.length + ' حركة من الملف. تمام؟')) return;
        state.tx = list;
        if (data.settings && isFinite(Number(data.settings.hourlyRate))) {
          state.settings.hourlyRate = Number(data.settings.hourlyRate);
        }
        save(); renderAll(); toast('اترجعت البيانات');
      } catch (e) { toast('الملف مش مقروء'); }
    };
    reader.readAsText(file);
  }

  /* ---------- nav ---------- */
  function go(view) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('active'); });
    var el = $('view-' + view);
    if (el) el.classList.add('active');
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.view === view);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (view === 'home') renderHome();
    if (view === 'history') renderHistory();
    if (view === 'reports') renderReports();
    if (view === 'settings') renderSettings();
  }

  function renderAll() {
    renderHome(); renderHistory(); renderReports(); renderSettings();
  }

  /* ---------- wire up ---------- */
  function init() {
    load();

    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () { go(t.dataset.view); });
    });
    document.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { go(b.dataset.go); });
    });

    document.querySelectorAll('.seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.seg-btn').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        ui.period = b.dataset.period;
        renderHome();
      });
    });

    $('addOut').addEventListener('click', function () { openSheet('out', 'food', null); });
    $('addIn').addEventListener('click', function () { openSheet('in', 'salary', null); });
    $('sheetClose').addEventListener('click', closeSheet);
    $('backdrop').addEventListener('click', closeSheet);
    $('saveTx').addEventListener('click', saveTx);
    $('deleteTx').addEventListener('click', deleteTx);

    document.querySelectorAll('.type-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.sheetType = b.dataset.type;
        ui.sheetCat = ui.sheetType === 'in' ? 'salary' : 'food';
        document.querySelectorAll('.type-btn').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        renderSheetCats();
        updateShiftBox();
      });
    });

    ['hoursInput', 'rateInput'].forEach(function (id) {
      $(id).addEventListener('input', recalcShift);
    });
    $('amountInput').addEventListener('input', function (e) {
      e.target.value = toLatinDigits(e.target.value).replace(/[^\d.,]/g, '');
    });

    $('histFilter').addEventListener('change', function (e) {
      ui.histFilter = e.target.value; renderHistory();
    });

    $('prevMonth').addEventListener('click', function () { shiftMonth(-1); });
    $('nextMonth').addEventListener('click', function () { shiftMonth(1); });

    $('hourlyRate').addEventListener('change', function (e) {
      var v = parseNum(e.target.value);
      state.settings.hourlyRate = v > 0 ? v : 40;
      e.target.value = state.settings.hourlyRate;
      save(); toast('اتحفظ');
    });

    $('exportJson').addEventListener('click', exportJson);
    $('exportCsv').addEventListener('click', exportCsv);
    $('importBtn').addEventListener('click', function () { $('importFile').click(); });
    $('importFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) importJson(e.target.files[0]);
      e.target.value = '';
    });
    $('clearBtn').addEventListener('click', function () {
      if (!state.tx.length) { toast('مفيش بيانات أصلاً'); return; }
      if (!confirm('هيتم مسح كل الحركات (' + state.tx.length + ') من الجهاز. خد نسخة احتياطية الأول لو محتاجها. متأكد؟')) return;
      state.tx = []; save(); renderAll(); toast('اتمسحت كل البيانات');
    });

    /* install prompt */
    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); deferred = e;
      var card = document.querySelector('.hint-card');
      if (!card || document.getElementById('installBtn')) return;
      var btn = document.createElement('button');
      btn.className = 'btn primary'; btn.id = 'installBtn'; btn.textContent = 'ثبّت الأبلكيشن دلوقتي';
      btn.style.marginTop = '6px';
      btn.addEventListener('click', function () {
        deferred.prompt();
        deferred.userChoice.then(function () { btn.remove(); });
      });
      card.appendChild(btn);
    });

    renderAll();
    go('home');

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  }

  function shiftMonth(delta) {
    var y = Number(ui.repMonth.slice(0, 4)), m = Number(ui.repMonth.slice(5, 7)) - 1 + delta;
    var d = new Date(y, m, 1);
    ui.repMonth = d.getFullYear() + '-' + pad(d.getMonth() + 1);
    renderReports();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
