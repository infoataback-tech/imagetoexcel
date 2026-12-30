// node test.js
const assert = require('assert'), C = require('./core.js'), ExcelJS = require('./exceljs.min.js');
const R = o => C.clean({ code: '81000001', name: 'الف', total: '10', count: '2', monthly: '5', ...o }, 1);
const review = rows => C.check(rows).map(k => k.review);
assert.equal(C.num('۱۲۸٬۴۰۰٬۰۰۰'), 128400000);
assert.equal(C.digits('٠٠۸۱'), '0081');
assert.equal(C.num('—'), null);
assert.deepEqual(review([R()]), [false]);
assert.deepEqual(review([R({ total: '11' })]), [true]);
assert.deepEqual(review([R({ code: '' })]), [true]);
assert.deepEqual(review([R({ unsure: ['name'] })]), [true]);
assert.deepEqual(review([R(), R({ name: 'ب' })]), [true, true]);
assert.deepEqual(review([R(), R()]), [false, false]);
assert.equal(review([1, 2, 3, 4].map(i => R({ code: '8100001' + i })).concat(R({ code: '0081000001' })))[4], true);
// عددخوان: جدول ساختگی کج با ۹ خط عمودی و ۶ خط افقی
const O = require('./ocr.js');
{
  const w = 1700, h = 2560, g = new Uint8Array(w * h).fill(235), dot = (x, y) => { for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) g[Math.round(y + i) * w + Math.round(x + j)] = 40; };
  for (let k = 0; k < 6; k++) for (let x = 100; x < 1600; x++) dot(x, 300 + 400 * k + x * .02);
  for (let k = 0; k < 9; k++) for (let y = 300; y < 2310; y++) dot(100 + 187 * k - y * .01, y + 5);
  const t = O.table({ g, w, h });
  assert.equal(t?.hs.length, 6); assert.equal(t.vs.length, 9);
  assert.equal(O.table({ g: g.map(() => 235), w, h }), null);
}
{
  const lp = (s, p = .97) => [...s].flatMap(c => [+c, 10]).map(k => Array.from({ length: 11 }, (_, i) => Math.log(i === k ? p : (1 - p) / 10)));
  assert.equal(O.best(lp('8100'))[0][0], '8100');
  assert(Math.abs(O.score(lp('8100'), '8100') - O.best(lp('8100'))[0][1]) < .01);
  const cells = { code: lp('81000001'), count: lp('4'), monthly: lp('30000000'), total: lp('120000000') };
  assert.deepEqual(O.decide(cells), { code: '81000001', count: '4', monthly: '30000000', total: '120000000', unsure: [] });
  assert.deepEqual(O.decide({ ...cells, total: lp('150000000') }).unsure, ['total', 'count', 'monthly']);
  assert.deepEqual(O.decide({ ...cells, code: lp('810001') }).unsure, ['code']);
  // با فهرست پرسنل: کد شناخته‌شده پذیرفته و کد ناشناس علامت می‌خورد
  assert.deepEqual(O.decide(cells, c => c === '81000001', true).unsure, []);
  assert.deepEqual(O.decide(cells, () => false, true).unsure, ['code']);
}
(async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await C.workbook(ExcelJS, { font: 'Tahoma' }, [R({ code: '0081' }), R({ total: '11' })]));
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell('B4').value, '0081');
  assert.equal(ws.getCell('J5').value, 'نیاز به بازبینی');
  assert.equal(ws.getCell('D6').value.result, 21);
  const people = new ExcelJS.Workbook(), ps = people.addWorksheet('الف');
  ps.addRows([['فهرست کارکنان'], ['ردیف', 'نام', 'نام خانوادگي', 'كد پرسنلي'], [1, 'نمونه', 'یک', 81168051], [2, 'نمونه', 'دو', '۰۰۸۱۰۰۰۰۰۱'], [3, '', '', 5]]);
  assert.deepEqual(C.staff(people), [['81168051', 'نمونه یک'], ['81000001', 'نمونه دو']]);
  assert.deepEqual(C.staff(wb).map(p => p[0]), ['81', '81000001']);
  console.log('ok');
})();
