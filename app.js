/* ============================================================
   Копилка — планировщик бюджета и учёт расходов.
   Чистый JS, без зависимостей. Данные — localStorage.
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- Категории ---------------- */

  var EXPENSE_CATS = [
    { id: 'food',    name: 'Продукты',    icon: '🛒', color: '#3ddc97' },
    { id: 'cafe',    name: 'Кафе и доставка', icon: '☕', color: '#ffb454' },
    { id: 'transport', name: 'Транспорт', icon: '🚌', color: '#5aa9ff' },
    { id: 'housing', name: 'Жильё и ЖКХ', icon: '🏠', color: '#b78bff' },
    { id: 'health',  name: 'Здоровье',    icon: '💊', color: '#ff7a9c' },
    { id: 'fun',     name: 'Развлечения', icon: '🎬', color: '#ffd166' },
    { id: 'shopping',name: 'Покупки',     icon: '🛍️', color: '#4dd0e1' },
    { id: 'other',   name: 'Прочее',      icon: '📦', color: '#8b9aad' }
  ];

  var INCOME_CATS = [
    { id: 'salary',    name: 'Зарплата',   icon: '💼', color: '#3ddc97' },
    { id: 'freelance', name: 'Фриланс',    icon: '💻', color: '#5aa9ff' },
    { id: 'gift',      name: 'Подарки',    icon: '🎁', color: '#ff7a9c' },
    { id: 'other_in',  name: 'Прочий доход', icon: '➕', color: '#8b9aad' }
  ];

  var ALL_CATS = EXPENSE_CATS.concat(INCOME_CATS);

  function catById(id) {
    for (var i = 0; i < ALL_CATS.length; i++) if (ALL_CATS[i].id === id) return ALL_CATS[i];
    return { id: id, name: 'Без категории', icon: '•', color: '#8b9aad' };
  }

  /* ---------------- Хранилище ---------------- */

  var STORAGE_KEY = 'kopilka.v1';

  var state = {
    transactions: [],   // {id, type:'expense'|'income', amount, category, date:'YYYY-MM-DD', note}
    limits: {},         // {categoryId: number} — лимит на месяц
    view: { year: 0, month: 0 }  // month: 0..11
  };

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && Array.isArray(data.transactions)) state.transactions = data.transactions;
      if (data && data.limits && typeof data.limits === 'object') state.limits = data.limits;
    } catch (e) {
      console.warn('Не удалось прочитать сохранённые данные', e);
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        transactions: state.transactions,
        limits: state.limits
      }));
    } catch (e) {
      toast('Не удалось сохранить данные в браузере');
    }
  }

  /* ---------------- Утилиты ---------------- */

  var MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
                'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function money(n) {
    var v = Math.round(n * 100) / 100;
    var parts = v.toFixed(2).split('.');
    var intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
    var frac = parts[1] === '00' ? '' : ',' + parts[1];
    return intPart + frac + '\u00A0₽';
  }

  function moneyShort(n) {
    return money(n).replace(',00', '');
  }

  function parseAmount(str) {
    if (typeof str !== 'string') return NaN;
    var clean = str.replace(/\s|\u00A0/g, '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(clean)) return NaN;
    return parseFloat(clean);
  }

  function formatDate(iso) {
    var p = iso.split('-');
    if (p.length !== 3) return iso;
    return p[2] + '.' + p[1] + '.' + p[0];
  }

  function monthKey(y, m) { return y + '-' + pad(m + 1); }

  function inViewMonth(iso) {
    return iso.slice(0, 7) === monthKey(state.view.year, state.view.month);
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function $(sel) { return document.querySelector(sel); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  /* ---------------- Toast ---------------- */

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ---------------- Заполнение селектов ---------------- */

  function fillCategorySelect(select, type, keepValue) {
    var prev = keepValue ? select.value : null;
    select.innerHTML = '';
    var list = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
    for (var i = 0; i < list.length; i++) {
      var o = document.createElement('option');
      o.value = list[i].id;
      o.textContent = list[i].icon + '  ' + list[i].name;
      select.appendChild(o);
    }
    if (prev) {
      for (var j = 0; j < select.options.length; j++) {
        if (select.options[j].value === prev) { select.value = prev; break; }
      }
    }
  }

  function fillFilterCategories() {
    var sel = $('#filterCategory');
    var prev = sel.value || 'all';
    sel.innerHTML = '<option value="all">Все категории</option>';
    for (var i = 0; i < ALL_CATS.length; i++) {
      var o = document.createElement('option');
      o.value = ALL_CATS[i].id;
      o.textContent = ALL_CATS[i].name;
      sel.appendChild(o);
    }
    sel.value = prev;
    if (sel.value !== prev) sel.value = 'all';
  }

  /* ---------------- Расчёты ---------------- */

  function monthStats() {
    var income = 0, expense = 0, byCat = {};
    for (var i = 0; i < state.transactions.length; i++) {
      var t = state.transactions[i];
      if (!inViewMonth(t.date)) continue;
      if (t.type === 'income') {
        income += t.amount;
      } else {
        expense += t.amount;
        byCat[t.category] = (byCat[t.category] || 0) + t.amount;
      }
    }
    return { income: income, expense: expense, byCat: byCat };
  }

  function totalLimits() {
    var sum = 0;
    for (var k in state.limits) {
      if (Object.prototype.hasOwnProperty.call(state.limits, k) && state.limits[k] > 0) sum += state.limits[k];
    }
    return sum;
  }

  /* ---------------- Рендер: сводка ---------------- */

  function renderSummary() {
    var s = monthStats();
    var balance = s.income - s.expense;

    $('#statIncome').textContent = money(s.income);
    $('#statExpense').textContent = money(s.expense);

    var balEl = $('#statBalance');
    balEl.textContent = (balance < 0 ? '−' : '') + money(Math.abs(balance));
    balEl.classList.toggle('negative', balance < 0);

    var limitSum = totalLimits();
    var usedEl = $('#statBudgetUsed');
    var fill = $('#budgetBarFill');
    var bar = $('#budgetBar');
    var hint = $('#statBudgetHint');

    if (limitSum <= 0) {
      usedEl.textContent = '—';
      fill.style.width = '0%';
      fill.className = 'bar-fill';
      bar.setAttribute('aria-valuenow', '0');
      hint.textContent = 'Лимиты по категориям не заданы';
    } else {
      var pct = Math.round((s.expense / limitSum) * 100);
      usedEl.textContent = pct + '%';
      fill.style.width = Math.min(pct, 100) + '%';
      fill.className = 'bar-fill' + (pct > 100 ? ' is-over' : pct >= 80 ? ' is-warn' : '');
      bar.setAttribute('aria-valuenow', String(Math.min(pct, 100)));
      var left = limitSum - s.expense;
      hint.textContent = left >= 0
        ? 'Осталось ' + money(left) + ' из ' + money(limitSum)
        : 'Перерасход на ' + money(-left);
    }

    $('#monthLabel').textContent = MONTHS[state.view.month] + ' ' + state.view.year;
    $('#chartMonth').textContent = MONTHS[state.view.month] + ' ' + state.view.year;
  }

  /* ---------------- Рендер: диаграмма ---------------- */

  var SVGNS = 'http://www.w3.org/2000/svg';

  function renderChart() {
    var s = monthStats();
    var g = $('#donutSegments');
    g.innerHTML = '';
    $('#donutTotal').textContent = moneyShort(s.expense);

    var entries = [];
    for (var id in s.byCat) {
      if (Object.prototype.hasOwnProperty.call(s.byCat, id)) entries.push({ id: id, sum: s.byCat[id] });
    }
    entries.sort(function (a, b) { return b.sum - a.sum; });

    var legend = $('#legend');
    legend.innerHTML = '';

    if (entries.length === 0) {
      legend.innerHTML = '<li class="empty">Пока нет расходов за этот месяц</li>';
      return;
    }

    var total = s.expense;
    var R = 72, C = 2 * Math.PI * R, offset = 0;

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var cat = catById(e.id);
      var frac = e.sum / total;
      var len = frac * C;

      var circle = document.createElementNS(SVGNS, 'circle');
      circle.setAttribute('cx', '100');
      circle.setAttribute('cy', '100');
      circle.setAttribute('r', String(R));
      circle.setAttribute('fill', 'none');
      circle.setAttribute('stroke', cat.color);
      circle.setAttribute('stroke-width', '26');
      circle.setAttribute('stroke-dasharray', len + ' ' + (C - len));
      circle.setAttribute('stroke-dashoffset', String(-offset));
      circle.setAttribute('stroke-linecap', entries.length === 1 ? 'butt' : 'butt');
      var title = document.createElementNS(SVGNS, 'title');
      title.textContent = cat.name + ': ' + money(e.sum) + ' (' + Math.round(frac * 100) + '%)';
      circle.appendChild(title);
      g.appendChild(circle);
      offset += len;

      var li = el('li');
      var dot = el('span', 'dot');
      dot.style.background = cat.color;
      li.appendChild(dot);
      li.appendChild(el('span', 'legend-name', cat.name));
      li.appendChild(el('span', 'legend-sum', moneyShort(e.sum)));
      li.appendChild(el('span', 'legend-pct', Math.round(frac * 100) + '%'));
      legend.appendChild(li);
    }
  }

  /* ---------------- Рендер: лимиты ---------------- */

  function renderLimits() {
    var s = monthStats();
    var list = $('#limitList');
    list.innerHTML = '';

    var rows = [];
    for (var i = 0; i < EXPENSE_CATS.length; i++) {
      var c = EXPENSE_CATS[i];
      if (state.limits[c.id] > 0) rows.push(c);
    }

    $('#limitsEmpty').style.display = rows.length ? 'none' : 'block';

    for (var j = 0; j < rows.length; j++) {
      var cat = rows[j];
      var limit = state.limits[cat.id];
      var spent = s.byCat[cat.id] || 0;
      var pct = Math.min(Math.round((spent / limit) * 100), 100);
      var over = spent > limit;

      var row = el('div', 'limit-row');

      var top = el('div', 'limit-top');
      top.appendChild(el('span', 'limit-name', cat.icon + ' ' + cat.name));
      var nums = el('span', 'limit-nums' + (over ? ' over' : ''),
        moneyShort(spent) + ' из ' + moneyShort(limit));
      top.appendChild(nums);
      row.appendChild(top);

      var bar = el('div', 'bar');
      var fill = el('span', 'bar-fill' + (over ? ' is-over' : pct >= 80 ? ' is-warn' : ''));
      fill.style.width = pct + '%';
      bar.appendChild(fill);
      row.appendChild(bar);

      list.appendChild(row);
    }
  }

  /* ---------------- Рендер: операции ---------------- */

  function renderTransactions() {
    var list = $('#txList');
    var empty = $('#emptyState');
    list.innerHTML = '';

    var fCat = $('#filterCategory').value;
    var fType = $('#filterType').value;

    var items = state.transactions.filter(function (t) {
      if (!inViewMonth(t.date)) return false;
      if (fCat !== 'all' && t.category !== fCat) return false;
      if (fType !== 'all' && t.type !== fType) return false;
      return true;
    });

    items.sort(function (a, b) {
      if (a.date === b.date) return b.id > a.id ? 1 : -1;
      return a.date < b.date ? 1 : -1;
    });

    var anyInMonth = false;
    for (var q = 0; q < state.transactions.length; q++) {
      if (inViewMonth(state.transactions[q].date)) { anyInMonth = true; break; }
    }

    if (items.length === 0) {
      empty.style.display = 'block';
      var title = empty.querySelector('.empty-title');
      var sub = empty.querySelector('.muted');
      if (!anyInMonth) {
        title.textContent = 'Здесь пока пусто';
        sub.textContent = 'Добавь первую операцию слева — и увидишь свои деньги в цифрах.';
      } else {
        title.textContent = 'Ничего не найдено';
        sub.textContent = 'По выбранным фильтрам операций нет. Попробуй сбросить фильтр.';
      }
      return;
    }
    empty.style.display = 'none';

    for (var i = 0; i < items.length; i++) {
      (function (t) {
        var cat = catById(t.category);
        var li = el('li', 'tx-item');

        var icon = el('span', 'tx-icon', cat.icon);
        li.appendChild(icon);

        var main = el('div', 'tx-main');
        main.appendChild(el('div', 'tx-cat', cat.name));
        var meta = t.note ? formatDate(t.date) + ' · ' + t.note : formatDate(t.date);
        main.appendChild(el('div', 'tx-meta', meta));
        li.appendChild(main);

        li.appendChild(el('span', 'tx-date muted small', formatDate(t.date)));

        var amt = el('span', 'tx-amount ' + t.type,
          (t.type === 'income' ? '+' : '−') + moneyShort(t.amount));
        li.appendChild(amt);

        var del = el('button', 'tx-del', '×');
        del.type = 'button';
        del.title = 'Удалить операцию';
        del.setAttribute('aria-label', 'Удалить операцию ' + cat.name + ' на ' + moneyShort(t.amount));
        del.addEventListener('click', function () {
          state.transactions = state.transactions.filter(function (x) { return x.id !== t.id; });
          save();
          renderAll();
          toast('Операция удалена');
        });
        li.appendChild(del);

        list.appendChild(li);
      })(items[i]);
    }
  }

  /* ---------------- Общий рендер ---------------- */

  function renderAll() {
    renderSummary();
    renderChart();
    renderLimits();
    renderTransactions();
  }

  /* ---------------- Форма ---------------- */

  function setType(type) {
    $('#txType').value = type;
    var segs = document.querySelectorAll('.seg');
    for (var i = 0; i < segs.length; i++) {
      var active = segs[i].getAttribute('data-type') === type;
      segs[i].classList.toggle('is-active', active);
      segs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    fillCategorySelect($('#txCategory'), type, false);
    $('#submitBtn').textContent = type === 'income' ? 'Добавить доход' : 'Добавить расход';
    clearErrors();
  }

  function clearErrors() {
    var fields = document.querySelectorAll('.field');
    for (var i = 0; i < fields.length; i++) fields[i].classList.remove('has-error');
    var errs = document.querySelectorAll('.error');
    for (var j = 0; j < errs.length; j++) errs[j].textContent = '';
  }

  function showError(inputId, errId, msg) {
    var input = document.getElementById(inputId);
    var err = document.getElementById(errId);
    if (input && input.parentNode) input.parentNode.classList.add('has-error');
    if (err) err.textContent = msg;
  }

  function validate() {
    clearErrors();
    var ok = true;

    var amountRaw = $('#txAmount').value;
    var amount = parseAmount(amountRaw);
    if (!amountRaw.trim()) {
      showError('txAmount', 'errAmount', 'Укажи сумму');
      ok = false;
    } else if (isNaN(amount)) {
      showError('txAmount', 'errAmount', 'Только цифры, например 1250 или 1250,50');
      ok = false;
    } else if (amount <= 0) {
      showError('txAmount', 'errAmount', 'Сумма должна быть больше нуля');
      ok = false;
    } else if (amount > 100000000) {
      showError('txAmount', 'errAmount', 'Слишком большая сумма');
      ok = false;
    }

    var cat = $('#txCategory').value;
    if (!cat) {
      showError('txCategory', 'errCategory', 'Выбери категорию');
      ok = false;
    }

    var date = $('#txDate').value;
    if (!date) {
      showError('txDate', 'errDate', 'Укажи дату');
      ok = false;
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      showError('txDate', 'errDate', 'Неверный формат даты');
      ok = false;
    }

    return ok ? { amount: amount, category: cat, date: date } : null;
  }

  function onAddTransaction(e) {
    e.preventDefault();
    var data = validate();
    if (!data) return;

    var type = $('#txType').value;
    var note = $('#txNote').value.trim();

    state.transactions.push({
      id: uid(),
      type: type,
      amount: Math.round(data.amount * 100) / 100,
      category: data.category,
      date: data.date,
      note: note
    });
    save();

    // Переключаемся на месяц добавленной операции, чтобы она была видна
    var p = data.date.split('-');
    state.view.year = parseInt(p[0], 10);
    state.view.month = parseInt(p[1], 10) - 1;

    $('#txAmount').value = '';
    $('#txNote').value = '';
    clearErrors();

    renderAll();
    toast(type === 'income' ? 'Доход добавлен' : 'Расход добавлен');
    $('#txAmount').focus();
  }

  /* ---------------- Лимиты: модалка ---------------- */

  function openLimits() {
    var box = $('#limitInputs');
    box.innerHTML = '';
    for (var i = 0; i < EXPENSE_CATS.length; i++) {
      var c = EXPENSE_CATS[i];
      var row = el('label', 'limit-input-row');
      row.appendChild(el('span', '', c.icon + ' ' + c.name));
      var inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '0';
      inp.step = '100';
      inp.placeholder = '0';
      inp.setAttribute('data-cat', c.id);
      inp.value = state.limits[c.id] > 0 ? String(state.limits[c.id]) : '';
      row.appendChild(inp);
      box.appendChild(row);
    }
    $('#limitsModal').hidden = false;
  }

  function saveLimits(e) {
    e.preventDefault();
    var inputs = document.querySelectorAll('#limitInputs input');
    var next = {};
    for (var i = 0; i < inputs.length; i++) {
      var v = parseFloat(inputs[i].value);
      if (!isNaN(v) && v > 0) next[inputs[i].getAttribute('data-cat')] = Math.round(v * 100) / 100;
    }
    state.limits = next;
    save();
    closeModals();
    renderAll();
    toast('Лимиты сохранены');
  }

  /* ---------------- Модалки ---------------- */

  function closeModals() {
    var mods = document.querySelectorAll('.modal');
    for (var i = 0; i < mods.length; i++) mods[i].hidden = true;
  }

  /* ---------------- Месяцы ---------------- */

  function shiftMonth(delta) {
    var m = state.view.month + delta;
    var y = state.view.year;
    if (m < 0) { m = 11; y--; }
    if (m > 11) { m = 0; y++; }
    state.view.month = m;
    state.view.year = y;
    renderAll();
  }

  /* ---------------- Демо-данные при первом запуске ---------------- */

  function seedIfEmpty() {
    if (state.transactions.length > 0) return;
    var raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return; // пользователь уже что-то сохранял (даже если пусто) — не навязываемся

    var now = new Date();
    var y = now.getFullYear();
    var m = now.getMonth();
    var mk = monthKey(y, m);

    function d(day) { return mk + '-' + pad(day); }

    var demo = [
      { type: 'income',  amount: 85000, category: 'salary',    date: d(5),  note: 'Зарплата за прошлый месяц' },
      { type: 'income',  amount: 12000, category: 'freelance', date: d(12), note: 'Правки на лендинге' },
      { type: 'expense', amount: 32000, category: 'housing',   date: d(6),  note: 'Аренда и ЖКХ' },
      { type: 'expense', amount: 8450,  category: 'food',      date: d(7),  note: '' },
      { type: 'expense', amount: 2100,  category: 'food',      date: d(14), note: 'Пятёрочка' },
      { type: 'expense', amount: 3600,  category: 'cafe',      date: d(9),  note: 'Обеды' },
      { type: 'expense', amount: 2200,  category: 'transport', date: d(10), note: 'Метро и такси' },
      { type: 'expense', amount: 4300,  category: 'fun',       date: d(15), note: 'Кино и бар' },
      { type: 'expense', amount: 5900,  category: 'shopping',  date: d(17), note: 'Кроссовки' }
    ];

    for (var i = 0; i < demo.length; i++) {
      demo[i].id = uid() + i;
      state.transactions.push(demo[i]);
    }

    state.limits = { food: 15000, cafe: 6000, transport: 4000, fun: 5000, shopping: 8000 };
    save();
  }

  /* ---------------- Инициализация ---------------- */

  function init() {
    var now = new Date();
    state.view.year = now.getFullYear();
    state.view.month = now.getMonth();

    load();
    seedIfEmpty();

    $('#txDate').value = todayISO();
    setType('expense');
    fillFilterCategories();

    $('#txForm').addEventListener('submit', onAddTransaction);

    var segs = document.querySelectorAll('.seg');
    for (var i = 0; i < segs.length; i++) {
      segs[i].addEventListener('click', function () { setType(this.getAttribute('data-type')); });
    }

    $('#prevMonth').addEventListener('click', function () { shiftMonth(-1); });
    $('#nextMonth').addEventListener('click', function () { shiftMonth(1); });
    $('#todayBtn').addEventListener('click', function () {
      var d = new Date();
      state.view.year = d.getFullYear();
      state.view.month = d.getMonth();
      renderAll();
    });

    $('#filterCategory').addEventListener('change', renderTransactions);
    $('#filterType').addEventListener('change', renderTransactions);

    $('#editLimitsBtn').addEventListener('click', openLimits);
    $('#limitsForm').addEventListener('submit', saveLimits);

    var closers = document.querySelectorAll('[data-close]');
    for (var k = 0; k < closers.length; k++) {
      closers[k].addEventListener('click', closeModals);
    }

    $('#resetBtn').addEventListener('click', function () {
      $('#confirmModal').hidden = false;
    });
    $('#confirmReset').addEventListener('click', function () {
      state.transactions = [];
      state.limits = {};
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
      closeModals();
      renderAll();
      toast('Все данные удалены');
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeModals();
    });

    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
