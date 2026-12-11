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

  /* ---------------- Аккаунты ---------------- */

  var USERS_KEY = 'kopilka.users.v1';
  var SESSION_KEY = 'kopilka.session.v1';
  var LEGACY_KEY = 'kopilka.v1';
  var LEGACY_QUIZ_KEY = 'kopilka.quiz.v1';

  var auth = { mode: 'login', user: null };

  function normLogin(s) {
    return String(s || '').trim().toLowerCase();
  }

  function usersLoad() {
    try {
      var raw = localStorage.getItem(USERS_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function usersSave(arr) {
    try { localStorage.setItem(USERS_KEY, JSON.stringify(arr)); } catch (e) {}
  }

  function findUser(login) {
    var arr = usersLoad();
    for (var i = 0; i < arr.length; i++) if (arr[i].login === login) return arr[i];
    return null;
  }

  // Простой хеш (FNV-1a с солью). Не криптография — только чтобы пароль
  // не лежал в localStorage открытым текстом.
  function hashPass(pass, salt) {
    var str = salt + '|' + pass;
    var h1 = 0x811c9dc5, h2 = 0x1000193;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 = (h1 ^ c) >>> 0;
      h1 = (h1 * 0x01000193) >>> 0;
      h2 = ((h2 << 5) + h2 + c) >>> 0;
    }
    return h1.toString(16) + h2.toString(16);
  }

  function makeSalt() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function dataKey(login) { return 'kopilka.data.' + login; }
  function quizKeyFor(login) { return 'kopilka.quiz.' + login; }

  function renderAuthHint() {
    var isReg = auth.mode === 'register';
    $('#authTitle').textContent = isReg ? 'Новый аккаунт' : 'Вход в аккаунт';
    $('#authHint').textContent = isReg
      ? 'Придумай ник и пароль. У каждого своя копилка и свой прогресс.'
      : 'Введи ник и пароль. У каждого своя копилка.';
    $('#authSubmit').textContent = isReg ? 'Зарегистрироваться' : 'Войти';
    $('#pass2Field').hidden = !isReg;
    $('#authPass').setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
    var segs = document.querySelectorAll('[data-auth]');
    for (var i = 0; i < segs.length; i++) {
      var on = segs[i].getAttribute('data-auth') === auth.mode;
      segs[i].classList.toggle('is-active', on);
      segs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  function setAuthMode(mode) {
    auth.mode = mode;
    var errs = document.querySelectorAll('#authForm .field');
    for (var i = 0; i < errs.length; i++) errs[i].classList.remove('has-error');
    var e1 = document.querySelectorAll('#authForm .error');
    for (var j = 0; j < e1.length; j++) e1[j].textContent = '';
    renderAuthHint();
  }

  function authError(inputId, errId, msg) {
    var input = document.getElementById(inputId);
    var err = document.getElementById(errId);
    if (input && input.parentNode) input.parentNode.classList.add('has-error');
    if (err) err.textContent = msg;
  }

  function onAuthSubmit(e) {
    e.preventDefault();
    var fields = document.querySelectorAll('#authForm .field');
    for (var i = 0; i < fields.length; i++) fields[i].classList.remove('has-error');
    var errs = document.querySelectorAll('#authForm .error');
    for (var j = 0; j < errs.length; j++) errs[j].textContent = '';

    var loginRaw = $('#authLogin').value.trim();
    var login = normLogin(loginRaw);
    var pass = $('#authPass').value;
    var pass2 = $('#authPass2').value;
    var isReg = auth.mode === 'register';
    var ok = true;

    if (login.length < 2) {
      authError('authLogin', 'errLogin', 'Ник — минимум 2 символа');
      ok = false;
    } else if (!/^[a-zа-яё0-9._-]+$/i.test(login)) {
      authError('authLogin', 'errLogin', 'Только буквы, цифры, точка, дефис, подчёркивание');
      ok = false;
    }

    if (pass.length < 4) {
      authError('authPass', 'errPass', 'Пароль — минимум 4 символа');
      ok = false;
    }

    if (isReg && ok && pass !== pass2) {
      authError('authPass2', 'errPass2', 'Пароли не совпадают');
      ok = false;
    }

    if (!ok) return;

    var users = usersLoad();
    var existing = findUser(login);

    if (isReg) {
      if (existing) {
        authError('authLogin', 'errLogin', 'Такой ник уже занят');
        return;
      }
      var salt = makeSalt();
      users.push({ login: login, name: loginRaw, salt: salt, hash: hashPass(pass, salt), created: Date.now() });
      usersSave(users);

      // Перенос старых данных (до появления аккаунтов) в первый аккаунт
      if (users.length === 1) migrateLegacy(login);
      enterApp(login);
      toast('Аккаунт создан');
    } else {
      if (!existing) {
        authError('authLogin', 'errLogin', 'Такого ника нет. Зарегистрируйся.');
        return;
      }
      if (existing.hash !== hashPass(pass, existing.salt)) {
        authError('authPass', 'errPass', 'Неверный пароль');
        return;
      }
      enterApp(login);
    }
  }

  function migrateLegacy(login) {
    try {
      var raw = localStorage.getItem(LEGACY_KEY);
      if (raw && !localStorage.getItem(dataKey(login))) {
        localStorage.setItem(dataKey(login), raw);
      }
      var q = localStorage.getItem(LEGACY_QUIZ_KEY);
      if (q && !localStorage.getItem(quizKeyFor(login))) {
        localStorage.setItem(quizKeyFor(login), q);
      }
    } catch (e) {}
  }

  function showAuth() {
    auth.user = null;
    auth.mode = 'login';
    $('#appShell').hidden = true;
    $('#authScreen').style.display = '';
    $('#authPass').value = '';
    $('#authPass2').value = '';
    $('#authLogin').value = '';
    var fields = document.querySelectorAll('#authForm .field');
    for (var i = 0; i < fields.length; i++) fields[i].classList.remove('has-error');
    var errs = document.querySelectorAll('#authForm .error');
    for (var j = 0; j < errs.length; j++) errs[j].textContent = '';
    renderAuthHint();
    setTimeout(function () { $('#authLogin').focus(); }, 30);
  }

  function enterApp(login) {
    var u = findUser(login);
    if (!u) { showAuth(); return; }
    auth.user = u;
    STORAGE_KEY = dataKey(u.login);
    QUIZ_KEY = quizKeyFor(u.login);

    state.transactions = [];
    state.limits = {};
    quiz.index = 0;
    quiz.score = 0;
    quiz.answered = false;
    quiz.done = false;
    quiz.best = 0;

    try { localStorage.setItem(SESSION_KEY, u.login); } catch (e) {}

    $('#authScreen').style.display = 'none';
    $('#appShell').hidden = false;
    $('#userName').textContent = u.name;
    $('#userName').title = 'Аккаунт: ' + u.name;

    load();
    seedIfEmpty();
    loadQuiz();
    showView('budget');
    renderAll();
    renderQuiz();
  }

  function logout() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    closeModals();
    showAuth();
    toast('Вы вышли из аккаунта');
  }

  /* ---------------- Хранилище ---------------- */

  var STORAGE_KEY = LEGACY_KEY;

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

  /* ================================================================
     ТРЕНАЖЁР ФИНАНСОВОЙ ГРАМОТНОСТИ
     Восемь вопросов, разбор ответа, счёт и итог. Всё в одном файле,
     без сети. Результат хранится в localStorage.
     ================================================================ */

  var QUIZ_KEY = LEGACY_QUIZ_KEY;

  var QUIZ = [
    {
      q: 'Что такое инфляция?',
      options: [
        'Рост цен на товары и услуги',
        'Рост зарплаты',
        'Увеличение вклада в банке',
        'Падение курса валюты'
      ],
      correct: 0,
      explain: 'Инфляция — это когда те же товары стоят дороже. Если цены растут на 8% в год, 100 000 ₽ на вкладе с 6% через год купят меньше, чем сегодня.'
    },
    {
      q: 'Вклад под 10% годовых на 100 000 ₽. Сколько процентов даст вклад за год, если проценты не снимать?',
      options: ['Ровно 10%', 'Больше 10% — проценты тоже приносят проценты', 'Меньше 10%', 'Зависит от дня недели'],
      correct: 1,
      explain: 'Это сложный процент: через год 110 000 ₽, а проценты следующего года считаются уже с этой суммы. Чем дольше срок, тем сильнее эффект.'
    },
    {
      q: 'Сколько денег стоит держать в подушке безопасности?',
      options: [
        'Одну зарплату',
        'Не нужна, если есть кредитка',
        'Расходы на 3–6 месяцев жизни',
        'Ровно 1 000 000 ₽'
      ],
      correct: 2,
      explain: 'Подушка — это запас на случай потери работы или болезни. Обычно это сумма месячных расходов за 3–6 месяцев, на отдельном счёте, куда легко дотянуться.'
    },
    {
      q: 'Кредитная карта. Ты вернул долг в льготный период (до 50 дней). Что платишь?',
      options: ['Проценты за все дни', 'Ничего сверх потраченного', 'Комиссию за использование', 'Проценты за первый месяц'],
      correct: 1,
      explain: 'В льготный период проценты не начисляются, если вернуть всю сумму вовремя. Просрочил хоть день — проценты могут начислить за весь период.'
    },
    {
      q: 'Какой кредит обычно дешевле?',
      options: ['Кредитная карта', 'Потребительский кредит в банке', 'Микрозайм до зарплаты', 'Рассрочка с переплатой'],
      correct: 1,
      explain: 'Банковский кредит — самый дешёвый из перечисленных. Микрозаймы и просрочки по картам — самые дорогие: их ставка часто измеряется сотнями процентов в год.'
    },
    {
      q: 'Ты получил 10 000 ₽ сверх плана. Что разумнее сделать первым?',
      options: [
        'Отложить в подушку или на цель',
        'Потратить на подарок себе',
        'Взять ещё кредит на эту сумму',
        'Оставить на карте до конца месяца'
      ],
      correct: 0,
      explain: 'Сначала — запас и цели, потом желания. Даже 10% от каждого дохода, отложенных сразу, за год дают заметную сумму.'
    },
    {
      q: 'Правило 50/30/20 — это деление дохода на...',
      options: [
        'Налоги, штрафы, проценты',
        'Обязательное, желания и сбережения',
        'Продукты, кафе, транспорт',
        'Кредиты, ипотеку, страховку'
      ],
      correct: 1,
      explain: '50% — обязательные траты (жильё, еда, транспорт), 30% — желания, 20% — сбережения и долги. Удобная отправная точка, а не строгий закон.'
    },
    {
      q: 'На что смотреть в первую очередь при выборе вклада?',
      options: [
        'На рекламу банка',
        'На размер кэшбэка',
        'На ставку, срок и надёжность банка',
        'На количество отделений'
      ],
      correct: 2,
      explain: 'Ставка и срок — это доход, надёжность — это сохранность денег. Вклады в банках, входящих в систему страхования, защищены до 1,4 млн ₽ на банк.'
    }
  ];

  var quiz = { index: 0, score: 0, answered: false, done: false };

  function quizSave() {
    if (!auth.user) return;
    try {
      localStorage.setItem(QUIZ_KEY, JSON.stringify({
        best: quiz.best || 0,
        index: quiz.index,
        score: quiz.score,
        done: quiz.done
      }));
    } catch (e) {}
  }

  function loadQuiz() {
    quiz.best = 0;
    try {
      var raw = localStorage.getItem(QUIZ_KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && typeof data.best === 'number') quiz.best = data.best;
        if (data && typeof data.index === 'number' && data.index >= 0 && data.index < QUIZ.length) {
          quiz.index = data.index;
          quiz.score = typeof data.score === 'number' ? data.score : 0;
          quiz.done = !!data.done;
        }
      }
    } catch (e) {}
  }

  function renderQuiz() {
    var card = document.querySelector('.quiz-card');
    var result = $('#quizResult');
    var total = QUIZ.length;

    if (quiz.done) {
      card.style.display = 'none';
      result.hidden = false;
      $('#resultScore').textContent = quiz.score + ' / ' + total;
      var pct = quiz.score / total;
      var title, text;
      if (pct === 1) {
        title = 'Отлично. Всё по делу';
        text = 'Ты уверенно держишь деньги в руках. Теперь проверь, что лимиты в разделе «Бюджет» стоят реальные, а не из воздуха.';
      } else if (pct >= 0.75) {
        title = 'Хорошо. Основа есть';
        text = 'Пара тем ещё хромает — перечитай разборы к промахам. Скорее всего, дело в процентах.';
      } else if (pct >= 0.5) {
        title = 'Середина. Есть куда расти';
        text = 'Половина верных — нормальный старт. Пройди заново и посмотри, какие вопросы повторяются.';
      } else {
        title = 'Начало пути';
        text = 'Не страшно: это ровно те вещи, которых не учат в школе. Прочитай разборы, пройди ещё раз — станет заметно легче.';
      }
      $('#resultTitle').textContent = title;
      $('#resultText').textContent = text;
      return;
    }

    card.style.display = '';
    result.hidden = true;

    var item = QUIZ[quiz.index];
    $('#quizStep').textContent = 'Вопрос ' + (quiz.index + 1) + ' из ' + total;
    $('#quizBar').setAttribute('aria-valuenow', String(quiz.index));
    $('#quizBarFill').style.width = (quiz.index / total * 100) + '%';
    $('#quizQuestion').textContent = item.q;

    var list = $('#quizOptions');
    list.innerHTML = '';
    var keys = ['А', 'Б', 'В', 'Г'];

    for (var i = 0; i < item.options.length; i++) {
      (function (idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quiz-opt';
        btn.appendChild(el('span', 'opt-key', keys[idx]));
        btn.appendChild(el('span', 'opt-text', item.options[idx]));
        btn.addEventListener('click', function () { answerQuiz(idx); });
        list.appendChild(btn);
      })(i);
    }

    var explain = $('#quizExplain');
    explain.hidden = true;
    explain.classList.remove('is-bad');
    $('#quizNext').hidden = true;
    $('#quizNext').textContent = quiz.index === total - 1 ? 'Показать результат' : 'Дальше';
    quiz.answered = false;

    $('#scoreNum').textContent = String(quiz.score);
  }

  function answerQuiz(idx) {
    if (quiz.answered) return;
    quiz.answered = true;

    var item = QUIZ[quiz.index];
    var buttons = document.querySelectorAll('#quizOptions .quiz-opt');
    var ok = idx === item.correct;

    for (var i = 0; i < buttons.length; i++) {
      buttons[i].disabled = true;
      if (i === item.correct) buttons[i].classList.add('is-correct');
      else if (i === idx) buttons[i].classList.add('is-wrong');
      else buttons[i].classList.add('is-dim');
    }

    if (ok) {
      quiz.score++;
      $('#scoreNum').textContent = String(quiz.score);
    }

    var explain = $('#quizExplain');
    explain.hidden = false;
    explain.classList.toggle('is-bad', !ok);
    $('#explainTitle').textContent = ok ? 'Верно' : 'Не совсем';
    $('#explainText').textContent = item.explain;
    $('#quizNext').hidden = false;
    $('#quizNext').focus();
  }

  function nextQuiz() {
    if (!quiz.answered) return;
    if (quiz.index === QUIZ.length - 1) {
      quiz.done = true;
      if (!quiz.best || quiz.score > quiz.best) {
        quiz.best = quiz.score;
        quizSave();
      }
      renderQuiz();
      return;
    }
    quiz.index++;
    quizSave();
    renderQuiz();
  }

  function restartQuiz() {
    quiz.index = 0;
    quiz.score = 0;
    quiz.answered = false;
    quiz.done = false;
    quizSave();
    renderQuiz();
  }

  /* ---------------- Переключение разделов ---------------- */

  function showView(name) {
    var budget = $('#viewBudget');
    var trainer = $('#viewTrainer');
    var isTrainer = name === 'trainer';
    budget.style.display = isTrainer ? 'none' : '';
    trainer.style.display = isTrainer ? 'grid' : 'none';
    $('#tabBudget').classList.toggle('is-active', !isTrainer);
    $('#tabTrainer').classList.toggle('is-active', isTrainer);
    document.querySelector('.month-nav').hidden = isTrainer;
    window.scrollTo(0, 0);
  }

  function initTabs() {
    $('#tabBudget').addEventListener('click', function (e) { e.preventDefault(); showView('budget'); });
    $('#tabTrainer').addEventListener('click', function (e) { e.preventDefault(); showView('trainer'); });
    $('#quizNext').addEventListener('click', nextQuiz);
    $('#quizRestart').addEventListener('click', restartQuiz);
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
    initTabs();
    initAuth();
  }

  function initAuth() {
    var segs = document.querySelectorAll('[data-auth]');
    for (var i = 0; i < segs.length; i++) {
      segs[i].addEventListener('click', function () { setAuthMode(this.getAttribute('data-auth')); });
    }
    $('#authForm').addEventListener('submit', onAuthSubmit);
    $('#logoutBtn').addEventListener('click', logout);
    renderAuthHint();

    var session = null;
    try { session = localStorage.getItem(SESSION_KEY); } catch (e) {}
    if (session && findUser(session)) {
      enterApp(session);
    } else {
      showAuth();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
