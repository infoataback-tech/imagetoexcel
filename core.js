// منطق بدون رابط کاربری: پاک‌سازی رقم‌ها، کنترل ردیف‌ها و ساخت اکسل
const Core = (() => {
  const latin = s => String(s ?? '').replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632);
  const digits = s => latin(s).replace(/\D/g, '');
  const num = s => { const d = digits(s); return d ? Number(d) : null; };
  const fa = n => Number(n).toLocaleString('fa-IR');
  const nameKey = s => String(s ?? '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c]/g, '');
  const LABEL = { code: 'کد پرسنلی', name: 'نام', total: 'مبلغ کل', count: 'تعداد اقساط', monthly: 'قسط ماهانه', date: 'تاریخ خرید', job: 'وضعیت شغلی' };
  const FIELDS = Object.keys(LABEL);

  // پاسخ خواندن تصویر ورودی نامطمئن است؛ فقط فیلدهای شناخته‌شده برداشته می‌شود
  function clean(raw, page) {
    const t = v => String(v ?? '').trim().slice(0, 120);
    return {
      page, ok: false, code: digits(raw?.code), name: t(raw?.name), total: num(raw?.total), count: num(raw?.count),
      monthly: num(raw?.monthly), date: t(raw?.date), job: t(raw?.job),
      unsure: (Array.isArray(raw?.unsure) ? raw.unsure : []).filter(f => FIELDS.includes(f)),
    };
  }

  // برای هر ردیف: issues = نیاز به بازبینی، note = فقط اطلاع
  function check(rows) {
    const byCode = {}, lens = {};
    for (const r of rows) if (r.code) { (byCode[r.code] ??= []).push(r); lens[r.code.length] = (lens[r.code.length] || 0) + 1; }
    const usual = Number(Object.entries(lens).sort((a, b) => b[1] - a[1])[0]?.[0]);
    return rows.map(r => {
      const issues = [], bad = new Set(r.unsure);
      const flag = (text, ...f) => { issues.push(text); f.forEach(x => bad.add(x)); };
      const need = ['code', 'name', 'total', 'count', 'monthly'].filter(f => !r[f]);
      if (need.length) flag('خالی: ' + need.map(f => LABEL[f]).join('، '), ...need);
      if (r.total && r.count && r.monthly && r.count * r.monthly !== r.total)
        flag(`${fa(r.count)} قسط × ${fa(r.monthly)} = ${fa(r.count * r.monthly)}، ولی مبلغ کل ${fa(r.total)} است`, 'total', 'count', 'monthly');
      if (r.code && rows.length >= 5 && r.code.length !== usual) flag(`کد ${fa(r.code.length)} رقمی است، بیشتر کدها ${fa(usual)} رقمی‌اند`, 'code');
      const twins = r.code ? byCode[r.code].filter(x => x !== r) : [];
      if (twins.some(x => nameKey(x.name) !== nameKey(r.name))) flag('همین کد برای نام دیگری هم آمده است', 'code');
      if (r.unsure.length) issues.push('خوانش نامطمئن: ' + r.unsure.map(f => LABEL[f]).join('، '));
      const note = twins.length && !issues.length ? 'این شخص بیش از یک خرید دارد' : '';
      return { issues, note, bad, review: issues.length > 0 && !r.ok };
    });
  }

  // صفر اول کد در اکسل گم می‌شود، پس بدون آن مقایسه می‌شود
  const codeKey = s => digits(s).replace(/^0+/, '');
  // اکسل پرسنل: ستون‌های کد و نام از روی سرستون پیدا می‌شوند؛ خروجی [[کد، نام]]
  function staff(wb) {
    for (const ws of wb.worksheets) for (let h = 1; h <= Math.min(20, ws.rowCount); h++) {
      const col = {};
      ws.getRow(h).eachCell((c, i) => {
        const t = nameKey(c.text);
        if (/^(کد|شماره)(پرسنلی|پرسنل|کارمندی|کارمند|کارگزینی|مستخدم)?$/.test(t)) col.code = /^(کد|شماره)$/.test(t) ? col.code ?? i : i;
        else if (/^نامونامخانوادگی$|^نامخانوادگیونام$/.test(t)) col.full = i;
        else if (t === 'نام') col.first = i;
        else if (/^(نامخانوادگی|فامیل|فامیلی)$/.test(t)) col.last = i;
      });
      const by = col.full ? [col.full] : [col.first, col.last].filter(Boolean);
      if (!col.code || !by.length) continue;
      const m = new Map();
      for (let r = h + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r), code = codeKey(row.getCell(col.code).text), name = by.map(i => row.getCell(i).text.trim()).filter(Boolean).join(' ').slice(0, 120);
        if (code && name) m.set(code, name);
      }
      if (m.size) return [...m];
    }
    return [];
  }

  async function workbook(ExcelJS, meta, rows) {
    const font = meta.font || 'B Nazanin', res = check(rows);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('لیست خرید اقساطی', {
      views: [{ rightToLeft: true, showGridLines: false, state: 'frozen', ySplit: 3 }],
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: '3:3', margins: { left: .4, right: .4, top: .5, bottom: .6, header: .2, footer: .3 } },
      headerFooter: { oddFooter: '&C&P / &N' },
    });
    const F = (o = {}) => ({ name: font, size: 13, color: { argb: 'FF10131A' }, ...o });
    const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
    const edge = { style: 'thin', color: { argb: 'FFC9D1DC' } }, border = { top: edge, bottom: edge, left: edge, right: edge };
    const MONEY = '[$-3000429]#,##0', INT = '[$-3000429]0';
    const heads = ['ردیف', 'کد پرسنلی', 'نام و نام خانوادگی', 'مبلغ کل خرید', 'تعداد اقساط', 'مبلغ قسط ماهانه', 'تاریخ خرید', 'وضعیت شغلی', 'صفحه', 'نتیجه کنترل', 'توضیح'];
    [8, 16, 28, 20, 13, 20, 14, 15, 9, 20, 58].forEach((w, i) => ws.getColumn(i + 1).width = w);
    const band = (n, text, size, h) => {
      ws.mergeCells(n, 1, n, heads.length);
      const c = ws.getCell(n, 1);
      c.value = text; c.font = F({ size, bold: true, color: { argb: 'FFFFFFFF' } }); c.fill = fill('FF0B4F8A');
      c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' }; ws.getRow(n).height = h;
    };
    band(1, meta.title || 'لیست خرید اقساطی', 18, 36);
    band(2, [meta.org && 'سازمان / اداره: ' + meta.org, meta.year && 'سال ' + meta.year, meta.month && 'ماه ' + meta.month].filter(Boolean).join('   |   '), 13, 26);
    const hr = ws.getRow(3); hr.height = 30;
    heads.forEach((h, i) => { const c = hr.getCell(i + 1); c.value = h; c.font = F({ bold: true }); c.fill = fill('FFD9E6F2'); c.border = border; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' }; });
    rows.forEach((r, i) => {
      const k = res[i], row = ws.getRow(i + 4);
      const state = k.review ? 'نیاز به بازبینی' : 'تأیید';
      const why = k.issues.length ? (k.review ? '' : 'بازبینی شد. ') + k.issues.join('؛ ') : k.note;
      row.values = [i + 1, r.code, r.name, r.total, r.count, r.monthly, r.date, r.job, r.page || null, state, why];
      row.height = Math.max(25, Math.ceil(why.length / 58) * 23);
      for (let c = 1; c <= heads.length; c++) {
        const cell = row.getCell(c);
        const hot = k.review && FIELDS.some((f, j) => k.bad.has(f) && j + 2 === c);
        cell.font = F(c === 10 ? { bold: true, color: { argb: k.review ? 'FFB30F1D' : 'FF1E6B3A' } } : hot ? { bold: true, color: { argb: 'FFB30F1D' } } : {});
        cell.border = border;
        cell.fill = fill(k.review ? (hot ? 'FFFFD9A0' : 'FFFFF3DC') : i % 2 ? 'FFF5F8FB' : 'FFFFFFFF');
        cell.alignment = { horizontal: c === 3 || c === 11 ? 'right' : 'center', vertical: 'middle', wrapText: c === 11, readingOrder: 'rtl' };
      }
      row.getCell(2).numFmt = '@';
      row.getCell(4).numFmt = row.getCell(6).numFmt = MONEY;
      for (const c of [1, 5, 9]) row.getCell(c).numFmt = INT;
    });
    const last = rows.length + 3, tr = ws.getRow(last + 1); tr.height = 30;
    ws.mergeCells(last + 1, 1, last + 1, 3);
    tr.getCell(1).value = 'جمع';
    const sum = f => rows.reduce((a, r) => a + (r[f] || 0), 0);
    for (const [c, f] of [[4, 'total'], [6, 'monthly']]) { const L = ws.getColumn(c).letter; tr.getCell(c).value = { formula: `SUBTOTAL(109,${L}4:${L}${last})`, result: sum(f) }; tr.getCell(c).numFmt = MONEY; }
    for (let c = 1; c <= heads.length; c++) { const x = tr.getCell(c); x.font = F({ bold: true, color: { argb: 'FFFFFFFF' } }); x.fill = fill('FF0B4F8A'); x.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' }; }
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: last, column: heads.length } };
    return wb.xlsx.writeBuffer();
  }
  return { latin, digits, codeKey, staff, num, fa, nameKey, FIELDS, LABEL, clean, check, workbook };
})();
if (typeof module !== 'undefined') module.exports = Core;
