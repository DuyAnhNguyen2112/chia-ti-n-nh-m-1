/*
 * storage.js: lưu và đọc dữ liệu trong trình duyệt, xuất và nhập file JSON.
 * File này nạp ở đầu trang để biết màu giao diện đã chọn trước khi trang hiện ra.
 * Dữ liệu đọc vào từ đâu cũng được kiểm tra lại trước khi dùng.
 */
var Store = (function () {
  'use strict';

  var VERSION = 1;
  var KEY = 'chia-tien';
  var BROKEN_KEY = 'chia-tien-hong';
  var THEME_KEY = 'chia-tien-mau';
  var systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function cleanText(value, what) {
    var text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    if (!text) throw new Error('Thiếu ' + what + '.');
    return text;
  }

  /*
   * Tên việc được phép để trống. Hai tên mặc định mà bản cũ tự đặt cũng coi
   * như chưa đặt tên, để ô tên hiện chữ mờ thay vì bắt người dùng xóa đi.
   */
  function cleanTripName(value) {
    if (typeof value !== 'string') throw new Error('Thiếu tên việc.');
    var name = value.trim().replace(/\s+/g, ' ');
    return name === 'Chuyến đi' || name === 'Việc chưa đặt tên' ? '' : name;
  }

  function cleanId(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(value)) {
      throw new Error('Mã định danh không hợp lệ.');
    }
    return value;
  }

  function cleanList(value, what, cleanItem) {
    if (!Array.isArray(value)) throw new Error('Thiếu ' + what + '.');
    var items = value.map(function (item) { return cleanItem(item || {}); });
    if (new Set(items.map(function (i) { return i.id; })).size !== items.length) {
      throw new Error('Trùng mã định danh trong ' + what + '.');
    }
    return items;
  }

  /* Trả về bản sao chỉ gồm các trường đã biết, hoặc ném lỗi nếu dữ liệu sai. */
  function cleanTrip(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('Không có dữ liệu việc cần chia.');
    if (raw.version !== VERSION) throw new Error('Phiên bản dữ liệu không được hỗ trợ.');

    var members = cleanList(raw.members, 'danh sách người', function (m) {
      return { id: cleanId(m.id), name: cleanText(m.name, 'tên người') };
    });
    var expenses = cleanList(raw.expenses, 'danh sách khoản chi', function (e) {
      Calc.validateExpense(e, members);
      return {
        id: cleanId(e.id),
        title: cleanText(e.title, 'tên khoản chi'),
        amount: e.amount,
        payerId: e.payerId,
        shares: Object.assign({}, e.shares)
      };
    });
    Calc.totalSpent(expenses);

    return {
      version: VERSION,
      id: cleanId(raw.id),
      name: cleanTripName(raw.name),
      members: members,
      expenses: expenses
    };
  }

  /*
   * Đọc dữ liệu đã lưu. Trả về { trips, currentId, error }.
   * Nếu dữ liệu hỏng thì cất nguyên bản gốc sang BROKEN_KEY, không ghi đè mất.
   */
  function load() {
    var empty = { trips: [], currentId: null, error: '' };
    var text;
    try {
      text = localStorage.getItem(KEY);
    } catch (e) {
      empty.error = 'Trình duyệt không cho lưu dữ liệu. Đóng trang là mất, hãy xuất file để giữ lại.';
      return empty;
    }
    if (text === null) return empty;

    try {
      var raw = JSON.parse(text);
      return {
        trips: cleanList(raw.trips, 'danh sách việc', cleanTrip),
        currentId: raw.currentId,
        error: ''
      };
    } catch (e) {
      try { localStorage.setItem(BROKEN_KEY, text); } catch (ignored) { /* hết chỗ lưu */ }
      empty.error = 'Không đọc được dữ liệu đã lưu nên trang bắt đầu lại từ đầu. Nếu có file đã xuất, hãy nhập lại file đó.';
      return empty;
    }
  }

  /* Trả về true nếu lưu được. */
  function save(trips, currentId) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: VERSION, currentId: currentId, trips: trips }));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* Gọi lại khi một thẻ khác của trình duyệt vừa thay đổi dữ liệu. */
  function onOtherTabChange(callback) {
    window.addEventListener('storage', function (event) {
      if (event.key === KEY) callback();
    });
  }

  /* Màu giao diện đã chọn: 'auto' (theo máy), 'light' hoặc 'dark'. */
  function loadTheme() {
    try {
      var theme = localStorage.getItem(THEME_KEY);
      return theme === 'light' || theme === 'dark' ? theme : 'auto';
    } catch (e) {
      return 'auto';
    }
  }

  function saveTheme(theme) {
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* chỉ mất lựa chọn màu */ }
  }

  /* Đặt data-theme cho trang. 'auto' thì đổi theo máy ngay cả khi trang đang mở. */
  function applyTheme(theme) {
    function set(dark) { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }
    set(theme === 'auto' ? systemDark.matches : theme === 'dark');
    systemDark.onchange = theme === 'auto' ? function () { set(systemDark.matches); } : null;
  }

  /* Ví dụ: da-lat-20261224-015030.backup.json. Đuôi này đã có trong .gitignore. */
  function backupName(tripName, now) {
    var slug = tripName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    function two(n) { return String(n).padStart(2, '0'); }
    var stamp = now.getFullYear() + two(now.getMonth() + 1) + two(now.getDate()) +
      '-' + two(now.getHours()) + two(now.getMinutes()) + two(now.getSeconds());
    return (slug || 'viec') + '-' + stamp + '.backup.json';
  }

  /* Tải chuyến đi về máy thành file JSON. Trả về tên file. */
  function exportTrip(trip) {
    var url = URL.createObjectURL(new Blob([JSON.stringify(trip, null, 2)], { type: 'application/json' }));
    var link = document.createElement('a');
    link.href = url;
    link.download = backupName(trip.name, new Date());
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    return link.download;
  }

  /* Đọc file đã xuất. Trả về Promise của chuyến đi đã kiểm tra. */
  function importTrip(file) {
    return file.text().then(function (text) {
      var raw;
      try {
        raw = JSON.parse(text);
      } catch (e) {
        throw new Error('Đây không phải file JSON.');
      }
      return cleanTrip(raw);
    });
  }

  return {
    VERSION: VERSION,
    load: load,
    save: save,
    onOtherTabChange: onOtherTabChange,
    loadTheme: loadTheme,
    saveTheme: saveTheme,
    applyTheme: applyTheme,
    exportTrip: exportTrip,
    importTrip: importTrip
  };
})();
