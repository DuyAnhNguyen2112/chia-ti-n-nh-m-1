/*
 * ui.js: hiển thị và xử lý thao tác.
 * Mọi phép tính tiền nằm ở calc.js, mọi việc lưu và đọc nằm ở storage.js.
 * Chữ người dùng nhập luôn hiện bằng textContent, không dùng innerHTML.
 */
(function () {
  'use strict';

  var NOTE_COLORS = 6; // số màu --note-0..5 trong style.css
  var MAX_DIGITS = 12;

  var trips = [];
  var trip = null;      // chuyến đang mở, luôn là một phần tử của trips
  var editingId = null; // khoản chi đang sửa, null là đang thêm mới

  // Cách chia đang nhập dở trong ô nhập khoản chi.
  var draft = emptyDraft();

  function emptyDraft() {
    return { mode: 'equal', excluded: new Set(), custom: new Map() };
  }

  function newId() {
    var bytes = crypto.getRandomValues(new Uint8Array(8));
    return 'i' + Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  function newTrip(name) {
    return { version: Store.VERSION, id: newId(), name: name, members: [], expenses: [] };
  }

  // ----- Tiện ích -----

  function $(id) { return document.getElementById(id); }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function fill(id, nodes) {
    $(id).replaceChildren.apply($(id), nodes);
  }

  function cleanSpaces(text) {
    return text.trim().replace(/\s+/g, ' ');
  }

  function groupDigits(digits) {
    return digits.replace(/\B(?=(\d{3})+$)/g, '.');
  }

  function formatMoney(amount) {
    return groupDigits(String(amount)) + 'đ';
  }

  // Ô trống được tính là 0.
  function parseMoney(text) {
    return Number(text.replace(/\D/g, ''));
  }

  /*
   * Chèn dấu chấm hàng nghìn trong lúc gõ mà không làm con trỏ nhảy chỗ.
   * Số 0 ở đầu được giữ tới khi rời ô, để sửa 100.000 thành 200.000 không mất số.
   */
  function formatWhileTyping(input) {
    var digitsLeft = input.value.slice(0, input.selectionStart).replace(/\D/g, '').length;
    input.value = groupDigits(input.value.replace(/\D/g, '').slice(0, MAX_DIGITS));

    var caret = 0;
    while (digitsLeft > 0 && caret < input.value.length) {
      if (input.value[caret] !== '.') digitsLeft--;
      caret++;
    }
    input.setSelectionRange(caret, caret);
  }

  function trimLeadingZeros(input) {
    input.value = groupDigits(input.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''));
  }

  function moneyInput(label) {
    var wrap = el('div', 'money');
    var input = el('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', label);
    var unit = el('span', '', 'đ');
    unit.setAttribute('aria-hidden', 'true');
    wrap.append(input, unit);
    return { wrap: wrap, input: input };
  }

  function memberIndex(id) {
    return trip.members.findIndex(function (m) { return m.id === id; });
  }

  function nameOf(id) { return trip.members[memberIndex(id)].name; }

  function paint(node, id) {
    node.style.setProperty('--note', 'var(--note-' + (memberIndex(id) % NOTE_COLORS) + ')');
    return node;
  }

  function badge(id) {
    var node = paint(el('span', 'badge', Array.from(nameOf(id))[0].toLocaleUpperCase('vi')), id);
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function setError(input, errorId, message) {
    $(errorId).textContent = message;
    if (input) {
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  }

  // ----- Hộp thoại -----

  /*
   * Mở hộp thoại và chờ người dùng chọn. Trả về Promise của { action, value },
   * hoặc null nếu bấm Hủy hay phím Esc.
   *   options.actions: [{ id, label, style }]
   *   options.input:   { label, value, maxLength, check(value) trả về câu báo lỗi }
   * Nút có style 'danger' không cần nội dung trong ô nhập.
   */
  function openDialog(options) {
    var dialog = $('dialog');
    var input = $('dialog-input');
    $('dialog-title').textContent = options.title;
    $('dialog-text').textContent = options.text || '';
    $('dialog-field').hidden = !options.input;
    setError(input, 'dialog-error', '');
    if (options.input) {
      $('dialog-label').textContent = options.input.label;
      input.maxLength = options.input.maxLength;
      input.value = options.input.value;
    }

    return new Promise(function (resolve) {
      function choose(action) {
        var value = cleanSpaces(input.value);
        if (options.input && action.style !== 'danger') {
          var message = options.input.check(value);
          setError(input, 'dialog-error', message);
          if (message) {
            input.focus();
            return;
          }
        }
        resolve({ action: action.id, value: value });
        dialog.close();
      }

      var buttons = options.actions.map(function (action) {
        var button = el('button', action.style, action.label);
        button.type = 'button';
        button.addEventListener('click', function () { choose(action); });
        return button;
      });
      var cancel = el('button', 'secondary', 'Hủy');
      cancel.type = 'button';
      cancel.addEventListener('click', function () { dialog.close(); });
      fill('dialog-actions', buttons.concat(cancel));

      // Phím Enter trong ô nhập tương đương nút đầu tiên.
      $('dialog-form').onsubmit = function (event) {
        event.preventDefault();
        choose(options.actions[0]);
      };
      // Đóng mà chưa chọn gì thì coi như hủy.
      dialog.onclose = function () { resolve(null); };

      dialog.showModal();
      if (options.input) input.select();
      else cancel.focus();
    });
  }

  $('dialog-input').addEventListener('input', function () {
    setError(this, 'dialog-error', '');
  });

  // ----- Lưu và chuyển giữa các chuyến đi -----

  function save() {
    if (!Store.save(trips, trip.id)) {
      tripMessage('', 'Trình duyệt không lưu được thay đổi này. Hãy xuất file để giữ lại dữ liệu.');
    }
  }

  function tripMessage(status, error) {
    $('trip-status').textContent = status;
    $('trip-error').textContent = error || '';
  }

  function tripLabel(t) { return t.name || 'Việc chưa đặt tên'; }

  function isBlank(t) {
    return !t.name && t.members.length === 0 && t.expenses.length === 0;
  }

  function openTrip(next) {
    // Rời một việc chưa nhập gì thì bỏ luôn, khỏi để lại việc trống.
    if (trip && trip !== next && isBlank(trip)) {
      trips = trips.filter(function (t) { return t !== trip; });
    }
    trip = next;
    $('trip-name').value = trip.name;
    resetExpenseForm();
    $('expense-done').textContent = '';
    setError($('member-name'), 'member-error', '');
    renderAll();
  }

  function renderAll() {
    renderTrips();
    renderMembers();
    renderResults();
  }

  /* Các việc khác đang lưu, bấm vào tên để mở. */
  function renderTrips() {
    var others = trips.filter(function (t) { return t !== trip; });
    $('other-trips').hidden = others.length === 0;
    fill('other-trips', [el('span', 'hint', 'Mở việc khác:')].concat(others.map(function (t) {
      return linkButton(tripLabel(t), 'Mở việc ' + tripLabel(t), '', function () {
        tripMessage('');
        openTrip(t);
        save();
      });
    })));
  }

  $('trip-name').addEventListener('input', function () {
    trip.name = cleanSpaces(this.value);
    tripMessage('');
    save();
  });

  $('trip-name').addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.isComposing) $('member-name').focus();
  });

  $('trip-new').addEventListener('click', function () {
    tripMessage('');
    if (!isBlank(trip)) {
      var created = newTrip('');
      trips.push(created);
      openTrip(created);
      save();
    }
    $('trip-name').focus();
  });

  $('trip-delete').addEventListener('click', function () {
    openDialog({
      title: 'Xóa việc “' + tripLabel(trip) + '”?',
      text: 'Xóa cả ' + trip.members.length + ' người và ' + trip.expenses.length +
        ' khoản chi. Không khôi phục được, trừ khi bạn đã xuất file.',
      actions: [{ id: 'delete', label: 'Xóa việc', style: 'danger' }]
    }).then(function (answer) {
      if (!answer) return;
      var name = tripLabel(trip);
      trips = trips.filter(function (t) { return t !== trip; });
      if (trips.length === 0) trips.push(newTrip(''));
      tripMessage('Đã xóa việc “' + name + '”.');
      openTrip(trips[trips.length - 1]);
      save();
    });
  });

  $('trip-export').addEventListener('click', function () {
    tripMessage('Đã xuất file ' + Store.exportTrip(trip) + '.');
  });

  $('trip-import').addEventListener('click', function () { $('trip-file').click(); });

  $('trip-file').addEventListener('change', function () {
    var file = this.files[0];
    this.value = '';
    if (!file) return;
    tripMessage('');
    Store.importTrip(file).then(addImported, function (e) {
      tripMessage('', 'Không nhập được file này. ' + e.message);
    });
  });

  function addImported(imported) {
    var existing = trips.findIndex(function (t) { return t.id === imported.id; });
    if (existing === -1) {
      trips.push(imported);
      finishImport(imported);
      return;
    }
    openDialog({
      title: 'Việc này đã có sẵn',
      text: 'File chứa việc “' + tripLabel(imported) + '”, ' + imported.expenses.length +
        ' khoản chi. Trên trang đang có “' + tripLabel(trips[existing]) + '”, ' +
        trips[existing].expenses.length + ' khoản chi.',
      actions: [
        { id: 'copy', label: 'Thêm thành việc riêng', style: 'primary' },
        { id: 'replace', label: 'Thay bằng bản trong file', style: 'danger' }
      ]
    }).then(function (answer) {
      if (!answer) return;
      if (answer.action === 'replace') {
        trips = trips.map(function (t) { return t.id === imported.id ? imported : t; });
      } else {
        imported.id = newId();
        imported.name = tripLabel(imported) + ' (từ file)';
        trips.push(imported);
      }
      finishImport(imported);
    });
  }

  function finishImport(imported) {
    tripMessage('Đã nhập việc “' + tripLabel(imported) + '”.');
    openTrip(imported);
    save();
  }

  /* Đọc lại dữ liệu đã lưu, giữ nguyên chuyến đang mở nếu chuyến đó vẫn còn. */
  function reload(preferredId) {
    var loaded = Store.load();
    trips = loaded.trips;
    if (trips.length === 0) trips.push(newTrip(''));
    var id = preferredId || loaded.currentId;
    tripMessage('', loaded.error);
    openTrip(trips.find(function (t) { return t.id === id; }) || trips[0]);
  }

  // ----- Người đi cùng -----

  function sameName(a, b) {
    return a.normalize('NFC').toLocaleLowerCase('vi') === b.normalize('NFC').toLocaleLowerCase('vi');
  }

  /* Trả về câu báo lỗi, hoặc chuỗi rỗng nếu tên dùng được. */
  function checkMemberName(name, exceptId) {
    if (!name) return 'Nhập tên người này.';
    var taken = trip.members.some(function (m) { return m.id !== exceptId && sameName(m.name, name); });
    return taken ? 'Đã có người tên này. Thêm họ hoặc biệt danh để phân biệt.' : '';
  }

  function isInExpenses(id) {
    return trip.expenses.some(function (e) { return e.payerId === id || hasShare(e, id); });
  }

  $('member-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var input = $('member-name');
    var name = cleanSpaces(input.value);
    var message = checkMemberName(name);
    setError(input, 'member-error', message);
    input.focus();
    if (message) return;

    var member = { id: newId(), name: name };
    trip.members.push(member);
    // Đang sửa khoản cũ thì người mới không tự động bị tính vào khoản đó.
    if (editingId) draft.excluded.add(member.id);
    input.value = '';
    renderMembers();
    renderResults();
    save();
  });

  $('member-name').addEventListener('input', function () {
    setError(this, 'member-error', '');
  });

  function editMember(member) {
    var used = isInExpenses(member.id);
    openDialog({
      title: 'Sửa “' + member.name + '”',
      text: used ? 'Người này đang có trong khoản chi nên chưa xóa được. Muốn xóa thì sửa hoặc xóa các khoản đó trước.' : '',
      input: {
        label: 'Tên hoặc biệt danh',
        value: member.name,
        maxLength: 30,
        check: function (name) { return checkMemberName(name, member.id); }
      },
      actions: [{ id: 'save', label: 'Lưu tên', style: 'primary' }]
        .concat(used ? [] : { id: 'delete', label: 'Xóa người này', style: 'danger' })
    }).then(function (answer) {
      if (!answer) return;
      if (answer.action === 'delete') {
        trip.members = trip.members.filter(function (m) { return m.id !== member.id; });
        draft.excluded.delete(member.id);
        draft.custom.delete(member.id);
      } else {
        member.name = answer.value;
      }
      renderMembers();
      renderResults();
      save();
    });
  }

  function renderMembers() {
    fill('member-list', trip.members.map(function (m) {
      var li = el('li');
      var button = el('button');
      button.type = 'button';
      button.append(badge(m.id), el('span', 'name', m.name));
      button.addEventListener('click', function () { editMember(m); });
      li.append(button);
      return li;
    }));
    $('member-hint').hidden = trip.members.length === 0;

    var ready = trip.members.length >= 2;
    $('expense-locked').hidden = ready;
    $('expense-form').hidden = !ready;

    var payer = $('expense-payer');
    var chosen = payer.value;
    payer.replaceChildren(new Option('Chọn người', ''));
    trip.members.forEach(function (m) { payer.add(new Option(m.name, m.id)); });
    payer.value = trip.members.some(function (m) { return m.id === chosen; }) ? chosen : '';

    renderShares();
  }

  // ----- Thêm và sửa khoản chi -----

  function hasShare(expense, id) {
    return Object.prototype.hasOwnProperty.call(expense.shares, id);
  }

  /* Những người cùng chia một khoản, theo thứ tự danh sách của chuyến đi. */
  function sharersOf(expense) {
    return trip.members
      .map(function (m) { return m.id; })
      .filter(function (id) { return hasShare(expense, id); });
  }

  function isEqualSplit(expense) {
    var ids = sharersOf(expense);
    var equal = Calc.splitEqual(expense.amount, ids);
    return ids.every(function (id) { return equal[id] === expense.shares[id]; });
  }

  /* Đưa ô nhập về trạng thái thêm khoản mới. */
  function resetExpenseForm() {
    editingId = null;
    draft = emptyDraft();
    $('expense-form').reset();
    ['title', 'amount', 'payer'].forEach(function (name) {
      setError($('expense-' + name), name + '-error', '');
    });
    setError(null, 'split-error', '');
    $('expense-heading').textContent = 'Khoản chi mới';
    $('expense-submit').textContent = 'Thêm khoản chi';
    $('expense-cancel').hidden = true;
  }

  function startEditing(expense) {
    resetExpenseForm();
    $('expense-done').textContent = '';
    editingId = expense.id;
    $('expense-heading').textContent = 'Sửa khoản chi';
    $('expense-submit').textContent = 'Lưu thay đổi';
    $('expense-cancel').hidden = false;

    $('expense-title').value = expense.title;
    $('expense-amount').value = groupDigits(String(expense.amount));
    $('expense-payer').value = expense.payerId;
    draft.mode = isEqualSplit(expense) ? 'equal' : 'custom';
    document.querySelector('input[name="mode"][value="' + draft.mode + '"]').checked = true;
    trip.members.forEach(function (m) {
      if (!hasShare(expense, m.id)) draft.excluded.add(m.id);
      else if (draft.mode === 'custom') draft.custom.set(m.id, groupDigits(String(expense.shares[m.id])));
    });
    renderShares();
    $('expense-heading').scrollIntoView({ block: 'start' });
    $('expense-title').focus({ preventScroll: true });
  }

  $('expense-cancel').addEventListener('click', function () {
    resetExpenseForm();
    renderShares();
  });

  function deleteExpense(expense) {
    openDialog({
      title: 'Xóa khoản “' + expense.title + '”?',
      text: formatMoney(expense.amount) + ', ' + nameOf(expense.payerId) + ' trả. Xóa rồi không khôi phục được.',
      actions: [{ id: 'delete', label: 'Xóa khoản chi', style: 'danger' }]
    }).then(function (answer) {
      if (!answer) return;
      trip.expenses = trip.expenses.filter(function (e) { return e.id !== expense.id; });
      if (editingId === expense.id) {
        resetExpenseForm();
        renderShares();
      }
      renderResults();
      save();
    });
  }

  function participants() {
    return trip.members
      .map(function (m) { return m.id; })
      .filter(function (id) { return !draft.excluded.has(id); });
  }

  /* Phần của từng người theo cách chia đang chọn. */
  function draftShares(amount) {
    if (draft.mode === 'equal') return Calc.splitEqual(amount, participants());

    var shares = {};
    trip.members.forEach(function (m) {
      var part = parseMoney(draft.custom.get(m.id) || '');
      if (part > 0) shares[m.id] = part;
    });
    return shares;
  }

  /* Dựng lại danh sách người cùng chia: khi đổi cách chia, thêm người, làm mới. */
  function renderShares() {
    if (draft.mode === 'equal') {
      $('split-hint').replaceChildren(
        'Ai không cần chia thì bấm bỏ tick, không cần dùng mode ', el('strong', 'mode-name', 'Tùy chỉnh'), '.'
      );
    } else {
      $('split-hint').textContent = 'Nhập phần của từng người. Để trống nếu không tham gia.';
    }

    fill('share-list', trip.members.map(function (m) {
      var li = el('li');
      var label = el('label');
      if (draft.mode === 'equal') {
        var box = el('input');
        box.type = 'checkbox';
        box.checked = !draft.excluded.has(m.id);
        box.addEventListener('change', function () {
          if (box.checked) draft.excluded.delete(m.id);
          else draft.excluded.add(m.id);
          setError(null, 'split-error', '');
          updateSplit();
        });
        var part = el('span', 'part');
        part.dataset.memberId = m.id;
        label.append(box, badge(m.id), el('span', 'name', m.name), part);
      } else {
        var money = moneyInput('Phần của ' + m.name);
        money.input.value = draft.custom.get(m.id) || '';
        money.input.addEventListener('input', function () {
          formatWhileTyping(money.input);
          draft.custom.set(m.id, money.input.value);
          setError(null, 'split-error', '');
          updateSplit();
        });
        money.input.addEventListener('blur', function () { trimLeadingZeros(money.input); });
        label.append(badge(m.id), el('span', 'name', m.name), money.wrap);
      }
      li.append(label);
      return li;
    }));
    updateSplit();
  }

  /* Cập nhật các con số trong lúc nhập, không dựng lại ô nhập. */
  function updateSplit() {
    var amount = parseMoney($('expense-amount').value);
    var status = $('split-status');
    status.textContent = '';
    status.className = 'status';

    if (draft.mode === 'equal') {
      var shares = amount > 0 && participants().length > 0 ? draftShares(amount) : null;
      document.querySelectorAll('#share-list .part').forEach(function (node) {
        var id = node.dataset.memberId;
        var skipped = draft.excluded.has(id);
        node.classList.toggle('skipped', skipped);
        node.textContent = skipped ? 'không chia' : shares ? formatMoney(shares[id]) : '';
      });
      return;
    }

    var gap = customGap(amount);
    if (amount === 0) return;
    status.textContent = gap === 0 ? 'Đã chia đủ ' + formatMoney(amount) + '.' : gapText(gap);
    status.classList.toggle('off', gap !== 0);
  }

  function customGap(amount) {
    var shares = draftShares(amount);
    return Object.keys(shares).reduce(function (left, id) { return left - shares[id]; }, amount);
  }

  function gapText(gap) {
    return gap > 0 ? 'Còn thiếu ' + formatMoney(gap) + '.' : 'Đang thừa ' + formatMoney(-gap) + '.';
  }

  document.querySelectorAll('input[name="mode"]').forEach(function (radio) {
    radio.addEventListener('change', function () {
      draft.mode = radio.value;
      setError(null, 'split-error', '');
      renderShares();
    });
  });

  $('expense-title').addEventListener('input', function () {
    setError(this, 'title-error', '');
  });

  $('expense-form').addEventListener('input', function () {
    $('expense-done').textContent = '';
  });

  $('expense-amount').addEventListener('input', function () {
    formatWhileTyping(this);
    setError(this, 'amount-error', '');
    setError(null, 'split-error', '');
    updateSplit();
  });

  $('expense-amount').addEventListener('blur', function () { trimLeadingZeros(this); });

  $('expense-payer').addEventListener('change', function () {
    setError(this, 'payer-error', '');
  });

  $('expense-form').addEventListener('submit', function (event) {
    event.preventDefault();
    $('expense-done').textContent = '';

    var title = cleanSpaces($('expense-title').value);
    var amount = parseMoney($('expense-amount').value);
    var payerId = $('expense-payer').value;

    setError($('expense-title'), 'title-error', title ? '' : 'Nhập tên khoản chi, ví dụ: Ăn tối.');
    setError($('expense-amount'), 'amount-error', amount > 0 ? '' : 'Nhập số tiền lớn hơn 0.');
    setError($('expense-payer'), 'payer-error', payerId ? '' : 'Chọn người đã trả.');

    var splitMessage = '';
    if (draft.mode === 'equal' && participants().length === 0) {
      splitMessage = 'Chọn ít nhất một người cùng chia.';
    } else if (draft.mode === 'custom' && amount > 0 && customGap(amount) !== 0) {
      splitMessage = 'Tổng các phần phải đúng bằng ' + formatMoney(amount) + '.';
    }
    setError(null, 'split-error', splitMessage);

    var firstInvalid = this.querySelector('[aria-invalid="true"]');
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }
    if (splitMessage) {
      $('share-list').querySelector('input').focus();
      return;
    }

    var expense = { id: editingId || newId(), title: title, amount: amount, payerId: payerId, shares: draftShares(amount) };
    try {
      Calc.validateExpense(expense, trip.members);
    } catch (e) {
      setError(null, 'split-error', e.message);
      return;
    }

    var verb = editingId ? 'Đã lưu “' : 'Đã thêm “';
    if (editingId) {
      trip.expenses = trip.expenses.map(function (e) { return e.id === expense.id ? expense : e; });
    } else {
      trip.expenses.push(expense);
    }
    resetExpenseForm();
    renderShares();
    renderResults();
    save();
    $('expense-done').textContent = verb + title + '”, ' + formatMoney(amount) + '.';
    // Trên điện thoại không tự mở bàn phím, để người dùng thấy kết quả.
    if (window.matchMedia('(pointer: fine)').matches) $('expense-title').focus();
  });

  // ----- Kết quả -----

  function renderResults() {
    var balances = Calc.calcBalances(trip);
    renderTransfers(Calc.suggestTransfers(balances));
    renderBalances(balances);
    renderExpenses();
    $('copy').hidden = trip.expenses.length === 0;
    $('copy-status').textContent = '';
  }

  /* Gom các lần chuyển theo người phải chuyển: [{ fromId, total, rows }]. */
  function groupBySender(transfers) {
    var groups = new Map();
    transfers.forEach(function (t) {
      if (!groups.has(t.fromId)) groups.set(t.fromId, { fromId: t.fromId, total: 0, rows: [] });
      var group = groups.get(t.fromId);
      group.total += t.amount;
      group.rows.push(t);
    });
    return Array.from(groups.values());
  }

  function renderTransfers(transfers) {
    $('transfers-empty').textContent = transfers.length > 0 ? ''
      : trip.expenses.length > 0 ? 'Không ai nợ ai, không cần chuyển tiền.'
      : 'Chưa có khoản chi nào. Thêm khoản đầu tiên để xem kết quả ở đây.';

    fill('transfer-list', groupBySender(transfers).map(function (group) {
      var li = paint(el('li'), group.fromId);
      var head = el('div', 'head');
      head.append(badge(group.fromId), el('span', 'name', nameOf(group.fromId)), el('span', 'sum', 'cần chuyển ' + formatMoney(group.total)));
      li.append(head);
      group.rows.forEach(function (t) {
        var row = el('div', 'row');
        row.append(el('span', '', 'cho'), badge(t.toId), el('span', 'name', nameOf(t.toId)), el('strong', '', formatMoney(t.amount)));
        li.append(row);
      });
      return li;
    }));
  }

  /* Tin nhắn chữ thường để dán vào nhóm chat. */
  function resultMessage() {
    var transfers = Calc.suggestTransfers(Calc.calcBalances(trip));
    var lines = ['Tổng chi: ' + formatMoney(Calc.totalSpent(trip.expenses)), ''];
    if (trip.name) lines.unshift(trip.name);
    if (transfers.length === 0) lines.push('Không ai nợ ai, không cần chuyển tiền.');
    groupBySender(transfers).forEach(function (group) {
      group.rows.forEach(function (t) {
        lines.push(nameOf(t.fromId) + ' chuyển cho ' + nameOf(t.toId) + ': ' + formatMoney(t.amount));
      });
    });
    return lines.join('\n');
  }

  /* Cách sao chép cũ, cho trình duyệt không có hoặc chặn navigator.clipboard. */
  function copyOldWay(text) {
    var area = el('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    var done = document.execCommand('copy');
    area.remove();
    return done;
  }

  $('copy-button').addEventListener('click', function () {
    var button = this;
    var text = resultMessage();
    var modern = navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject();
    modern.then(function () { return true; }, function () { return copyOldWay(text); }).then(function (done) {
      $('copy-status').classList.toggle('off', !done);
      $('copy-status').textContent = done
        ? 'Đã sao chép. Giờ bạn dán vào nhóm chat.'
        : 'Trình duyệt chặn sao chép. Hãy bôi đen phần kết quả ở trên rồi sao chép bằng tay.';
      button.focus();
    });
  });

  /*
   * Mỗi người có hai thanh cùng tỉ lệ: đã trả và phần của mình.
   * Thanh nào dài hơn cho biết ngay người đó được nhận lại hay phải chuyển thêm.
   */
  function renderBalances(balances) {
    $('balances').hidden = trip.expenses.length === 0;
    var largest = Math.max.apply(null, balances.map(function (b) { return Math.max(b.paid, b.owed); }).concat(1));

    function barRow(label, amount, kind) {
      var row = el('div', 'bar-row');
      var track = el('span', 'track');
      var bar = el('span', kind);
      bar.style.width = amount / largest * 100 + '%';
      track.append(bar);
      row.append(el('span', '', label), track, el('span', 'amount', formatMoney(amount)));
      return row;
    }

    fill('balance-list', balances.map(function (b) {
      var verdict = b.balance > 0 ? el('span', 'verdict get', 'Nhận lại ')
        : b.balance < 0 ? el('span', 'verdict give', 'Chuyển thêm ')
        : el('span', 'verdict', 'Vừa đủ');
      if (b.balance !== 0) verdict.append(el('strong', '', formatMoney(Math.abs(b.balance))));

      var li = el('li');
      var top = el('div', 'top');
      top.append(badge(b.memberId), el('span', 'name', nameOf(b.memberId)), verdict);
      li.append(top, barRow('Đã trả', b.paid, 'paid'), barRow('Phần của mình', b.owed, 'owed'));
      return li;
    }));
  }

  function describeShares(expense) {
    var ids = sharersOf(expense);
    if (isEqualSplit(expense)) {
      return ids.length === trip.members.length
        ? 'chia đều cả nhóm'
        : 'chia đều cho ' + ids.map(nameOf).join(', ');
    }
    return 'chia ' + ids.map(function (id) { return nameOf(id) + ' ' + formatMoney(expense.shares[id]); }).join(', ');
  }

  function renderExpenses() {
    $('expenses').hidden = trip.expenses.length === 0;
    $('total').textContent = formatMoney(Calc.totalSpent(trip.expenses));

    // Khoản mới thêm nằm trên cùng.
    fill('expense-list', trip.expenses.slice().reverse().map(function (e) {
      var li = el('li');
      var top = el('div', 'top');
      top.append(el('span', 'name', e.title), el('span', 'amount', formatMoney(e.amount)));
      var links = el('div', 'links');
      links.append(
        linkButton('Sửa', 'Sửa khoản ' + e.title, '', function () { startEditing(e); }),
        linkButton('Xóa', 'Xóa khoản ' + e.title, ' danger', function () { deleteExpense(e); })
      );
      li.append(top, el('p', 'detail', nameOf(e.payerId) + ' trả, ' + describeShares(e)), links);
      return li;
    }));
  }

  function linkButton(text, label, extraClass, onClick) {
    var button = el('button', 'link' + extraClass, text);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.addEventListener('click', onClick);
    return button;
  }

  // ----- Màu giao diện -----

  document.querySelectorAll('input[name="theme"]').forEach(function (radio) {
    radio.checked = radio.value === Store.loadTheme();
    radio.addEventListener('change', function () {
      Store.saveTheme(radio.value);
      Store.applyTheme(radio.value);
    });
  });

  // ----- Khởi động -----

  Store.onOtherTabChange(function () {
    if ($('dialog').open) $('dialog').close();
    reload(trip.id);
  });
  reload();
})();
