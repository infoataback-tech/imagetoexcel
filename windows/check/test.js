// dotnet build windows/check && node windows/check/test.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'list-')), file = path.join(dir, 'a.db');
const start = () => {
  const p = spawn('dotnet', [path.join(__dirname, 'bin/Debug/net10.0/check.dll'), file], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = require('readline').createInterface({ input: p.stdout })[Symbol.asyncIterator]();
  return { ask: async q => { p.stdin.write(JSON.stringify(q) + '\n'); return JSON.parse((await lines.next()).value); }, end: () => new Promise(r => { p.on('exit', r); p.stdin.end(); }) };
};
(async () => {
  let s = start();
  const data = { meta: { title: 'لیست «آذر»' }, rows: [{ code: '0081', name: "علی' --" }], nextPage: 2 }, id = 1798581552706;
  await s.ask({ op: 'put', id, saved: '1', data: { ...data, rows: [] } });
  await s.ask({ op: 'put', id, saved: '2', data });
  await s.ask({ op: 'putPage', id, n: 1, name: 'a.jpg', b64: '/9j/AAA=' });
  assert((await s.ask({ op: 'putPage', id: 5, n: 1, name: 'x', b64: '' })).error); // لیست ناشناس
  await s.ask({ op: 'putStaff', staff: [['9', 'قدیمی']] });
  await s.ask({ op: 'putStaff', staff: [['81', "علی' --"], ['82', 'ب']] });
  assert((await s.ask({ op: 'putStaff', staff: [['83', 'ج'], ['84', null]] })).error); // فهرست خراب، قبلی را پاک نمی‌کند
  await s.end(); s = start(); // باز کردن دوباره برنامه
  assert.deepEqual((await s.ask({ op: 'all' })).result, [{ ...data, id, saved: '2' }]);
  assert.deepEqual((await s.ask({ op: 'pages', id })).result, [{ n: 1, name: 'a.jpg' }]);
  assert.equal((await s.ask({ op: 'page', id, n: 1 })).result, '/9j/AAA=');
  assert.deepEqual((await s.ask({ op: 'staff' })).result, [['81', "علی' --"], ['82', 'ب']]);
  await s.ask({ op: 'del', id });
  assert.deepEqual((await s.ask({ op: 'pages', id })).result, []); // تصویرها هم پاک می‌شوند
  await s.end();
  assert.deepEqual(fs.readdirSync(dir), ['a.db']); // هیچ فایل دیگری کنار دیتابیس نمی‌ماند
  fs.rmSync(dir, { recursive: true });
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
