/*
 * calc.js: phần tính tiền. Chỉ tính toán, không đụng tới giao diện hay lưu trữ.
 *
 * Mọi số tiền là số nguyên đồng. Khi dữ liệu sai, các hàm ném ra Error có
 * message tiếng Việt để giao diện hiện thẳng cho người dùng.
 */
var Calc = (function () {
  'use strict';

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function assertAmount(amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error('Số tiền phải là số nguyên lớn hơn 0.');
    }
  }

  function assertParticipants(memberIds) {
    if (!Array.isArray(memberIds) || memberIds.length === 0) {
      throw new Error('Chọn ít nhất một người cùng chia.');
    }
    if (new Set(memberIds).size !== memberIds.length) {
      throw new Error('Danh sách người cùng chia bị trùng.');
    }
  }

  /*
   * Chia đều. Phần dư được cộng 1đ cho từng người từ đầu danh sách.
   * Truyền memberIds theo thứ tự của trip.members để kết quả luôn ổn định.
   * Trả về { memberId: soTien }.
   */
  function splitEqual(amount, memberIds) {
    assertAmount(amount);
    assertParticipants(memberIds);

    var remainder = amount % memberIds.length;
    var base = (amount - remainder) / memberIds.length;
    var shares = {};
    memberIds.forEach(function (id, index) {
      shares[id] = base + (index < remainder ? 1 : 0);
    });
    return shares;
  }

  /*
   * Kiểm tra cách chia tùy chỉnh: mỗi phần là số nguyên không âm
   * và tổng các phần đúng bằng amount.
   */
  function validateShares(amount, shares) {
    assertAmount(amount);
    var ids = Object.keys(shares || {});
    assertParticipants(ids);

    var sum = 0;
    ids.forEach(function (id) {
      if (!Number.isSafeInteger(shares[id]) || shares[id] < 0) {
        throw new Error('Phần của mỗi người phải là số nguyên, không được âm.');
      }
      sum += shares[id];
    });
    if (sum !== amount) {
      throw new Error('Tổng các phần là ' + sum + 'đ, không khớp số tiền ' + amount + 'đ.');
    }
  }

  /* Kiểm tra một khoản chi so với danh sách thành viên của chuyến đi. */
  function validateExpense(expense, members) {
    var known = new Set(members.map(function (m) { return m.id; }));
    validateShares(expense.amount, expense.shares);
    if (!known.has(expense.payerId)) {
      throw new Error('Người trả không có trong danh sách người.');
    }
    Object.keys(expense.shares).forEach(function (id) {
      if (!known.has(id)) {
        throw new Error('Có người cùng chia không nằm trong danh sách người.');
      }
    });
  }

  /* Tổng chi của cả chuyến. */
  function totalSpent(expenses) {
    var total = expenses.reduce(function (sum, e) { return sum + e.amount; }, 0);
    if (!Number.isSafeInteger(total)) {
      throw new Error('Tổng chi quá lớn, không tính chính xác được.');
    }
    return total;
  }

  /*
   * Số dư từng người, theo thứ tự trip.members:
   *   [{ memberId, paid, owed, balance }]   với balance = paid - owed
   * balance dương là được nhận lại, âm là còn phải trả. Tổng luôn bằng 0.
   */
  function calcBalances(trip) {
    trip.expenses.forEach(function (e) { validateExpense(e, trip.members); });
    totalSpent(trip.expenses);

    return trip.members.map(function (m) {
      var paid = 0;
      var owed = 0;
      trip.expenses.forEach(function (e) {
        if (e.payerId === m.id) paid += e.amount;
        if (has(e.shares, m.id)) owed += e.shares[m.id];
      });
      return { memberId: m.id, paid: paid, owed: owed, balance: paid - owed };
    });
  }

  /*
   * Gợi ý chuyển khoản từ kết quả của calcBalances: ghép người nợ nhiều nhất
   * với người được nhận nhiều nhất rồi lặp lại. Bằng nhau thì ưu tiên người
   * đứng trước trong danh sách.
   *
   * Mỗi lần chuyển có ít nhất một người hết nợ hoặc nhận đủ, nên có tối đa
   * n-1 lần chuyển. Cách này KHÔNG đảm bảo số lần chuyển là ít nhất.
   *
   * Trả về [{ fromId, toId, amount }].
   */
  function suggestTransfers(balances) {
    var sum = balances.reduce(function (s, b) { return s + b.balance; }, 0);
    if (sum !== 0) {
      throw new Error('Tổng số dư cả nhóm phải bằng 0.');
    }

    var left = balances.map(function (b) {
      return { id: b.memberId, balance: b.balance };
    });
    var transfers = [];

    while (true) {
      var debtor = left[0];
      var creditor = left[0];
      left.forEach(function (p) {
        if (p.balance < debtor.balance) debtor = p;
        if (p.balance > creditor.balance) creditor = p;
      });
      if (!debtor || debtor.balance === 0) return transfers;

      var amount = Math.min(-debtor.balance, creditor.balance);
      debtor.balance += amount;
      creditor.balance -= amount;
      transfers.push({ fromId: debtor.id, toId: creditor.id, amount: amount });
    }
  }

  return {
    splitEqual: splitEqual,
    validateShares: validateShares,
    validateExpense: validateExpense,
    totalSpent: totalSpent,
    calcBalances: calcBalances,
    suggestTransfers: suggestTransfers
  };
})();
