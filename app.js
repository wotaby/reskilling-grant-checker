/* BL-037 教育訓練給付金 × リスキリング補助 横断比較チェッカー (参考目安・client-side only) */
(function (root) {
  'use strict';
  var DEADLINE_RESKILLING = '2027-03-31';
  function num(v) { var n = Number(v); return (isFinite(n) && n > 0) ? Math.floor(n) : 0; }
  function addDays(iso, d) {
    var t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + d);
    return t.toISOString().slice(0, 10);
  }
  function calUrl(title, iso) {
    var d = iso.replace(/-/g, '');
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) +
      '&dates=' + d + '/' + addDays(iso, 1).replace(/-/g, '');
  }
  function evaluateAllRoutes(input) {
    input = input || {};
    var warnings = [], alerts = [], notes = [];
    var tuitionRaw = Number(input.tuition);
    var tuition = num(input.tuition);
    if (!isFinite(tuitionRaw) || tuitionRaw <= 0) warnings.push('受講料が0円/負数/非数値のため0円として扱いました。');
    var years = [1, 2, 3].indexOf(Number(input.years)) >= 0 ? Number(input.years) : 1;
    var st = input.employmentStatus, ins = Number(input.insuredYears) || 0;
    var reuse = input.pastUsage === 'used_over_3y';
    var usedRecently = input.pastUsage === 'used_within_3y';
    var gCJ = !!input.goalCertAndJob, gW = !!input.goalWageUp5, gC = !!input.goalCareerChange;
    var today = input.today || new Date().toISOString().slice(0, 10);
    var enabled = input.enabledRoutesOverride || null;

    var base = (st === 'employed' || st === 'unemployed_within_1y') && !usedRecently;
    var routes = {};
    function out(name, reason) { return { name: name, eligible: false, reason: reason, grant: 0, net: tuition, estimate: true }; }
    function why() {
      if (st === 'no_insurance') return '雇用保険なし';
      if (st === 'unemployed_over_1y') return '離職1年超(非在職)';
      if (usedRecently) return '3年以内に給付金を利用(再受給3年制限)';
      return '雇用状態が対象外';
    }
    // 一般
    if (!base) routes.general = out('一般教育訓練給付金', why());
    else if (ins < (reuse ? 3 : 1)) routes.general = out('一般教育訓練給付金', '加入期間不足');
    else {
      var r = Math.floor(tuition * 0.2), g = r <= 4000 ? 0 : Math.min(r, 100000);
      routes.general = { name: '一般教育訓練給付金', eligible: true, grant: g, net: tuition - g, estimate: true, belowMinThreshold: r <= 4000 };
      if (r <= 4000) warnings.push('一般: 算出額が4,000円以下のため不支給(0円)の可能性があります。');
    }
    // 特定一般
    if (!base) routes.specific = out('特定一般教育訓練給付金', why());
    else if (ins < (reuse ? 3 : 1)) routes.specific = out('特定一般教育訓練給付金', '加入期間不足');
    else {
      var r2 = gCJ ? Math.floor(tuition * 0.5) : Math.floor(tuition * 0.4);
      var cap2 = gCJ ? 250000 : 200000;
      var g2 = r2 <= 4000 ? 0 : Math.min(r2, cap2);
      routes.specific = { name: '特定一般教育訓練給付金', eligible: true, grant: g2, net: tuition - g2, estimate: true };
      if (r2 <= 4000) warnings.push('特定一般: 算出額が4,000円以下のため不支給(0円)の可能性があります。');
    }
    // 専門実践 (spec 2.3-B-3: 4,000円以下不支給は基本50%部分に適用、70%/80%は上限のみ)
    if (!base) routes.professional = out('専門実践教育訓練給付金', why());
    else if (ins < (reuse ? 3 : 2)) routes.professional = out('専門実践教育訓練給付金', reuse ? '加入期間不足(再利用は3年以上)' : '加入期間不足(初回は2年以上)');
    else {
      var baseRaw = Math.floor(tuition * 0.5);
      var baseGrant = baseRaw <= 4000 ? 0 : Math.min(baseRaw, 400000 * years);
      var step2Cap = 560000 * years, step3Cap = 640000 * years;
      var step2Raw = Math.floor(tuition * 0.7), step3Raw = Math.floor(tuition * 0.8);
      var step2Grant = gCJ ? Math.min(step2Raw, step2Cap) : baseGrant;
      var g3 = (gCJ && gW) ? Math.min(step3Raw, step3Cap) : step2Grant;
      var capHit = (gCJ && gW) ? step3Raw > step3Cap : (gCJ ? step2Raw > step2Cap : baseRaw > 400000 * years);
      g3 = Math.min(g3, 1920000);
      routes.professional = { name: '専門実践教育訓練給付金', eligible: true, grant: g3, net: tuition - g3, estimate: true };
      if (capHit) {
        var capShown = (gCJ && gW) ? step3Cap : (gCJ ? step2Cap : 400000 * years);
        notes.push('専門実践: ' + years + '年の上限(' + capShown.toLocaleString('ja-JP') + '円)を適用しました。');
      }
      if (g3 >= 1920000) notes.push('専門実践: 10年上限192万円のキャップを適用しました。');
      if (tuition > 0 && tuition <= 8000) warnings.push('専門実践: 少額のため4,000円以下不支給リスクがあります。');
      else if (g3 > 0 && g3 < 4000 * years * 2) warnings.push('専門実践: 6か月ごとの分割時に1期あたり4,000円以下となり不支給となるリスクに注意。');
      if (st === 'unemployed_within_1y' && input.under45Day && !reuse)
        routes.professional.badge = '教育訓練支援給付金の対象候補(基本手当日額の60%・参考目安・2027-03-31以前開始限定)';
    }
    // リスキリング
    var ro = (st === 'employed' && gC);
    if (!ro) routes.reskilling = out('リスキリングを通じたキャリアアップ支援', st !== 'employed' ? '登録時在職必須(在職でない)' : '転職意向なし');
    else {
      var override = num(input.taxExcludedOverride);
      if (override && override > tuition) warnings.push('税別手動上書きが受講料(税込)を超えています。そのまま計算を続けます。');
      var tx = override || Math.floor(tuition * 10 / 11);
      var s1 = Math.min(Math.floor(tx * 0.5), 400000);
      var s2 = gC ? Math.min(Math.floor(tx * 0.2), 160000) : 0;
      var tot = Math.min(s1 + s2, 560000);
      routes.reskilling = { name: 'リスキリングを通じたキャリアアップ支援', eligible: true, grant: tot, net: tuition - tot, estimate: true,
        upfrontCash: input.reskillingPayment === 'upfront_discount' ? tuition - s1 : tuition };
    }
    // 手動フィルタ
    if (enabled) Object.keys(routes).forEach(function (k) {
      if (enabled[k] === false && routes[k].eligible) routes[k] = out(routes[k].name, '手動で除外');
    });
    // 最安
    var best = null;
    Object.keys(routes).forEach(function (k) {
      if (routes[k].eligible && (best === null || routes[k].net < routes[best].net)) best = k;
    });
    if (best) routes[best].cheapest = true;

    alerts.push('教育訓練給付金とリスキリング補助金は同一講座での併用不可です。');
    var startDate = input.startDate, endDate = input.endDate;
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      var dl = addDays(startDate, -14);
      ['specific', 'professional'].forEach(function (k) {
        if (routes[k].eligible) {
          routes[k].preApplyDeadline = dl;
          routes[k].calendarUrl = calUrl(routes[k].name + ' 事前申請期限', dl);
          if (dl < today) { routes[k].deadlineExceeded = true; alerts.push(routes[k].name + ': 事前申請期限(' + dl + ')を過ぎています。ハローワークへ至急相談してください。'); }
        }
      });
    }
    if (routes.reskilling.eligible && endDate && endDate > DEADLINE_RESKILLING)
      alerts.push('リスキリング: 修了日(' + endDate + ')が原則期限' + DEADLINE_RESKILLING + 'を超過。2026-10-26公表の1年延長対象事業者か要確認。');
    if (st === 'no_insurance') notes.push('雇用保険なし: 全制度対象外。代替案: 学割・大学の資格取得報奨金・自治体の支援制度を確認してください。');
    if (st === 'unemployed_over_1y') notes.push('離職1年超: 適用対象期間延長特例(最大20年)の注記。該当する場合は管轄ハローワークへ。');
    return { tuition: tuition, routes: routes, cheapest: best, warnings: warnings, alerts: alerts, notes: notes,
      disclaimer: '本ツールの結果はすべて参考目安です。最終判断は厚生労働省・ハローワーク等の公式情報で確認してください。' };
  }
  root.evaluateAllRoutes = evaluateAllRoutes;
  if (typeof module !== 'undefined') module.exports = { evaluateAllRoutes: evaluateAllRoutes };

  if (typeof document === 'undefined') return;
  var KEY = 'bl037_reskilling_checker_v1';
  var $ = function (id) { return document.getElementById(id); };
  function read() {
    return {
      employmentStatus: $('employmentStatus').value, insuredYears: $('insuredYears').value, pastUsage: $('pastUsage').value,
      tuition: $('tuition').value, years: $('years').value, startDate: $('startDate').value, endDate: $('endDate').value,
      goalCertAndJob: $('goalCertAndJob').checked, goalWageUp5: $('goalWageUp5').checked, goalCareerChange: $('goalCareerChange').checked,
      under45Day: $('under45Day').checked, taxExcludedOverride: $('taxExcludedOverride').value, reskillingPayment: $('reskillingPayment').value,
      enabledRoutesOverride: { general: $('f_general').checked, specific: $('f_specific').checked, professional: $('f_professional').checked, reskilling: $('f_reskilling').checked }
    };
  }
  function yen(n) { return n.toLocaleString('ja-JP') + '円'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function render() {
    var inp = read();
    try { localStorage.setItem(KEY, JSON.stringify(inp)); } catch (e) {}
    $('insuredYears').disabled = inp.employmentStatus === 'no_insurance';
    var res = evaluateAllRoutes(inp), h = '';
    Object.keys(res.routes).forEach(function (k) {
      var r = res.routes[k];
      h += '<div class="card ' + (r.eligible ? 'ok' : 'ng') + (r.cheapest ? ' best' : '') + '"><h3>' + esc(r.name) +
        ' <span class="badge">' + (r.eligible ? '可' : '対象外') + '</span>' + (r.cheapest ? ' <span class="badge best">最安</span>' : '') +
        ' <span class="badge est">参考目安</span></h3>';
      h += r.eligible ? '<p>還元額: ' + yen(r.grant) + ' / 実質自己負担: ' + yen(r.net) + '</p>' : '<p>' + esc(r.reason) + '(還元0円・実質' + yen(r.net) + ')</p>';
      if (r.preApplyDeadline) h += '<p class="' + (r.deadlineExceeded ? 'red' : '') + '">事前申請期限: ' + r.preApplyDeadline + ' <a href="' + r.calendarUrl + '" target="_blank" rel="noopener">Googleカレンダーに登録</a></p>';
      if (r.badge) h += '<p class="badge">' + esc(r.badge) + '</p>';
      h += '</div>';
    });
    res.alerts.forEach(function (a) { h += '<div class="alert">' + esc(a) + '</div>'; });
    res.warnings.concat(res.notes).forEach(function (a) { h += '<div class="warn">' + esc(a) + '</div>'; });
    h += '<p class="disc">' + esc(res.disclaimer) + '</p>';
    $('result').innerHTML = h;
  }
  document.addEventListener('DOMContentLoaded', function () {
    try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) Object.keys(s).forEach(function (k) {
      var el = $(k); if (!el) return; if (el.type === 'checkbox') el.checked = !!s[k]; else if (typeof s[k] !== 'object') el.value = s[k]; }); } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll('.preset'), function (b) {
      b.addEventListener('click', function () { $('tuition').value = b.getAttribute('data-v'); render(); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('input,select'), function (el) { el.addEventListener('input', render); el.addEventListener('change', render); });
    render();
  });
})(typeof window !== 'undefined' ? window : globalThis);
