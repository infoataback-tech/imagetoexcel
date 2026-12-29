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
(async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await C.workbook(ExcelJS, { font: 'Tahoma' }, [R({ code: '0081' }), R({ total: '11' })]));
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell('B4').value, '0081');
  assert.equal(ws.getCell('J5').value, 'نیاز به بازبینی');
  assert.equal(ws.getCell('D6').value.result, 21);
  console.log('ok');
})();
