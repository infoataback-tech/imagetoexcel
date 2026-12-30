// خواندن جدول دست‌نویس روی خود دستگاه: پیدا کردن خط‌های جدول، بریدن خانه‌ها و خواندن عددها با شبکه کوچک digits.bin
const Ocr = (() => {
  const HT = 48, PAD = .16, WIDE = 232, LONG = 2560;
  const COLS = { monthly: [2, 3], count: [3, 4], total: [4, 5], code: [6, 8] }; // شماره خط‌های عمودی، از چپ
  const val = (c, x) => c.reduce((a, k) => a * x + k, 0);

  // ---------- جدول ----------
  function binary({ g, w, h }) { // آستانه محلی: تیره‌تر از میانگین پنجره ۵۱×۵۱
    const S = new Float64Array((w + 1) * (h + 1)), b = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < w; x++) { s += g[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + s; }
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - 25), c = Math.min(h, y + 26);
      for (let x = 0; x < w; x++) {
        const l = Math.max(0, x - 25), r = Math.min(w, x + 26);
        const m = (S[c * (w + 1) + r] - S[a * (w + 1) + r] - S[c * (w + 1) + l] + S[a * (w + 1) + l]) / ((c - a) * (r - l));
        b[y * w + x] = g[y * w + x] <= m - 14 ? 1 : 0;
      }
    }
    return b;
  }
  function fit(P, deg) { // کمترین مربعات؛ x برای پایداری مقیاس می‌شود
    const n = deg + 1, K = 1000, A = Array.from({ length: n }, () => new Float64Array(n + 1));
    for (const [x, y] of P) for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += (x / K) ** (2 * deg - i - j); A[i][n] += y * (x / K) ** (deg - i); }
    return solve(A).map((c, i) => c / K ** (deg - i));
  }
  function solve(A) {
    const n = A.length;
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]];
      for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; }
    }
    return A.map((r, i) => r[n] / r[i]);
  }
  function lines(b, w, h) { // خط‌های تقریباً افقی؛ برای عمودی‌ها تصویر ترانهاده داده می‌شود
    const min = Math.floor(w / 22), runs = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (b[y * w + x]) { const s = x; while (x < w && b[y * w + x]) x++; if (x - s >= min) runs.push([y, s, x - 1]); }
    const up = runs.map((_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0, from = 0; i < runs.length; i++) {
      while (runs[from][0] < runs[i][0] - 3) from++;
      for (let j = from; j < i; j++) if (runs[j][1] <= runs[i][2] + 9 && runs[i][1] <= runs[j][2] + 9) up[root(j)] = root(i);
    }
    const G = {}; runs.forEach((r, i) => (G[root(i)] ??= []).push(r));
    const segs = Object.values(G).map(R => {
      const x0 = Math.min(...R.map(r => r[1])), x1 = Math.max(...R.map(r => r[2])), P = [];
      for (const [y, s, e] of R) for (let x = s; x <= e; x += 4) P.push([x, y]);
      return { P, R, x0, x1, tall: R.at(-1)[0] - R[0][0] };
    }).filter(s => s.x1 - s.x0 >= w * .05 && s.tall <= h * .05).sort((a, b) => b.x1 - b.x0 - a.x1 + a.x0);
    const out = [], median = a => a.sort((p, q) => p - q)[a.length >> 1];
    for (const s of segs) {
      const L = out.find(L => Math.abs(median(s.P.map(([x, y]) => y - val(L.c, x)))) < h * .0065);
      if (!L) { out.push({ ...s, c: fit(s.P, s.x1 - s.x0 > w * .4 ? 2 : 1) }); continue; }
      L.P = L.P.concat(s.P); L.R = L.R.concat(s.R); L.x0 = Math.min(L.x0, s.x0); L.x1 = Math.max(L.x1, s.x1);
      L.c = fit(L.P, L.x1 - L.x0 > w * .4 ? 2 : 1);
    }
    for (const L of out) { const on = new Uint8Array(w); for (const [, s, e] of L.R) on.fill(1, Math.max(0, s - 4), e + 5); L.cover = on.reduce((a, v) => a + v, 0) / w; }
    return out;
  }
  function table(im) {
    const { w, h } = im, b = binary(im), t = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[x * h + y] = b[y * w + x];
    const by = n => (p, q) => val(p.c, n / 2) - val(q.c, n / 2), mid = a => a.sort((p, q) => p - q)[a.length >> 1];
    const hs = lines(b, w, h).filter(l => l.cover > .45).sort(by(w));
    if (hs.length < 4) return null;
    const top = val(hs[0].c, w / 2), end = val(hs.at(-1).c, w / 2), lo = mid(hs.map(l => l.x0)) - .02 * w, hi = mid(hs.map(l => l.x1)) + .02 * w;
    const vs = lines(t, h, w).filter(l => l.cover > .35 && l.x0 < top + .05 * h && l.x1 > end - .05 * h && l.x1 - l.x0 < (end - top) * 1.15)
      .filter(l => { const x = val(l.c, h / 2); return x > lo && x < hi; }).sort(by(h));
    return vs.length === 9 ? { hs, vs } : null;
  }
  const cross = (l, v) => { let x = val(v.c, 0), y = 0; for (let i = 0; i < 20; i++) { y = val(l.c, x); x = val(v.c, y); } return [x, y]; };

  function cell({ g, w, h }, { hs, vs }, r, [a, b]) { // خانه با ارتفاع ثابت و پس‌زمینه یکدست
    const q = [cross(hs[r], vs[a]), cross(hs[r], vs[b]), cross(hs[r + 1], vs[b]), cross(hs[r + 1], vs[a])], D = (m, n) => Math.hypot(m[0] - n[0], m[1] - n[1]);
    const H2 = HT / (1 + 2 * PAD), W = Math.round((D(q[1], q[0]) + D(q[2], q[3])) / (D(q[3], q[0]) + D(q[2], q[1])) * H2);
    const to = [[0, PAD * H2], [W, PAD * H2], [W, (1 + PAD) * H2], [0, (1 + PAD) * H2]], A = [];
    to.forEach(([x, y], i) => { const [u, v] = q[i]; A.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u], [0, 0, 0, x, y, 1, -x * v, -y * v, v]); });
    const m = solve(A), c = new Uint8Array(W * HT), px = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 255 : g[y * w + x];
    for (let y = 0; y < HT; y++) for (let x = 0; x < W; x++) {
      const k = m[6] * x + m[7] * y + 1, u = (m[0] * x + m[1] * y + m[2]) / k, v = (m[3] * x + m[4] * y + m[5]) / k, i = Math.floor(u), j = Math.floor(v), f = u - i, t = v - j;
      c[y * W + x] = Math.round((px(i, j) * (1 - f) + px(i + 1, j) * f) * (1 - t) + (px(i, j + 1) * (1 - f) + px(i + 1, j + 1) * f) * t);
    }
    const out = new Float32Array(W * HT), n = 31, half = n * n >> 1, at = (v, m) => Math.min(m - 1, Math.max(0, v));
    const flat = W > n ? null : [...c].sort((p, q) => p - q)[Math.floor(c.length * .9)];
    for (let y = 0; y < HT; y++) {
      const hist = new Uint16Array(256), add = (x, s) => { for (let j = -15; j <= 15; j++) hist[c[at(y + j, HT) * W + at(x, W)]] += s; };
      if (flat === null) for (let x = -15; x <= 15; x++) add(x, 1);
      for (let x = 0; x < W; x++) {
        let bg = flat;
        if (bg === null) { bg = 0; for (let s = hist[0]; s <= half; s += hist[++bg]); add(x - 15, -1); add(x + 16, 1); }
        out[y * W + x] = Math.min(1, Math.max(0, (bg - c[y * W + x]) / 110));
      }
    }
    return { a: out, w: W };
  }
  function filled({ a, w }) { let n = 0, on = 0; for (let y = 12; y < 36; y++) for (let x = 6; x < w - 6; x++) { n++; on += a[y * w + x] > .5; } return on / n > .03; }

  // ---------- شبکه ----------
  // digits.bin: تعداد لایه (int32)، برای هر لایه ۹ عدد int32 (in out kh kw sh sw ph pw dil) و سپس وزن‌ها و بایاس‌ها float32
  function load(buf) {
    const I = new Int32Array(buf, 0, 1 + 9 * new Int32Array(buf, 0, 1)[0]), F = new Float32Array(buf, I.length * 4), L = [];
    for (let i = 0, p = 0; i < I[0]; i++) {
      const [ci, co, kh, kw, sh, sw, ph, pw, dil] = I.subarray(1 + 9 * i, 10 + 9 * i), n = ci * co * kh * kw;
      L.push({ ci, co, kh, kw, sh, sw, ph, pw, dil, k: F.subarray(p, p + n), b: F.subarray(p + n, p + n + co) }); p += n + co;
    }
    return L;
  }
  function run(net, { a, w }) { // خروجی: برای هر ستون، لگاریتم احتمال ۰ تا ۹ و خالی
    let W = Math.max(WIDE, w), H = HT, x = new Float32Array(W * H);
    for (let y = 0; y < H; y++) x.set(a.subarray(y * w, y * w + w), y * W);
    net.forEach((l, n) => {
      const h2 = Math.floor((H + 2 * l.ph - l.kh) / l.sh) + 1, w2 = Math.floor((W + 2 * l.pw - l.dil * (l.kw - 1) - 1) / l.sw) + 1, o = new Float32Array(l.co * h2 * w2);
      for (let c = 0, ki = 0; c < l.co; c++) {
        const base = c * h2 * w2; o.fill(l.b[c], base, base + h2 * w2);
        for (let i = 0; i < l.ci; i++) for (let ky = 0; ky < l.kh; ky++) for (let kx = 0; kx < l.kw; kx++) {
          const k = l.k[ki++], dx = kx * l.dil - l.pw, x0 = Math.max(0, Math.ceil(-dx / l.sw)), x1 = Math.min(w2, Math.floor((W - 1 - dx) / l.sw) + 1);
          for (let y = 0; y < h2; y++) {
            const sy = y * l.sh + ky - l.ph; if (sy < 0 || sy >= H) continue;
            let s = (i * H + sy) * W + x0 * l.sw + dx;
            for (let q = base + y * w2 + x0, e = base + y * w2 + x1; q < e; q++, s += l.sw) o[q] += k * x[s];
          }
        }
      }
      if (n < net.length - 1) for (let i = 0; i < o.length; i++) if (o[i] < 0) o[i] = 0;
      x = o; H = h2; W = w2;
    });
    return Array.from({ length: W }, (_, t) => {
      const v = Array.from({ length: 11 }, (_, c) => x[c * W + t]), m = Math.max(...v), z = m + Math.log(v.reduce((s, q) => s + Math.exp(q - m), 0));
      return v.map(q => q - z);
    });
  }

  // ---------- رشته‌ها ----------
  const lse = (a, b) => { if (a < b) [a, b] = [b, a]; return b === -Infinity ? a : a + Math.log1p(Math.exp(b - a)); };
  function best(lp, n = 12, width = 40) { // n رشته محتمل‌تر: [متن، امتیاز]
    let B = new Map([['', [0, -Infinity]]]);
    for (const row of lp) {
      const N = new Map(), add = (k, i, v) => { const q = N.get(k) || [-Infinity, -Infinity]; q[i] = lse(q[i], v); N.set(k, q); };
      for (const [s, [b, nb]] of B) {
        const t = lse(b, nb); add(s, 0, t + row[10]);
        for (let d = 0; d < 10; d++) if (row[d] >= -12) {
          if (s && +s.at(-1) === d) { add(s, 1, nb + row[d]); add(s + d, 1, b + row[d]); } else add(s + d, 1, t + row[d]);
        }
      }
      B = new Map([...N].sort((p, q) => lse(...q[1]) - lse(...p[1])).slice(0, width));
    }
    return [...B].map(([s, v]) => [s, lse(...v)]).slice(0, n);
  }
  function score(lp, s) { // لگاریتم احتمال یک رشته معین
    const L = [10]; for (const c of s) L.push(+c, 10);
    let a = L.map((c, i) => i < 2 ? lp[0][c] : -Infinity);
    for (const row of lp.slice(1)) a = L.map((c, i) => {
      let v = a[i]; if (i) v = lse(v, a[i - 1]);
      if (i > 1 && c !== 10 && c !== L[i - 2]) v = lse(v, a[i - 2]);
      return v + row[c];
    });
    return lse(a.at(-1), a.at(-2));
  }
  // مبلغ کل = تعداد × قسط، پس سه خانه با هم خوانده می‌شوند. known: آیا کد شناخته‌شده است؛ all: فهرست پرسنل کامل است
  function decide(lp, known, all) {
    const nb = Object.fromEntries(Object.keys(COLS).map(k => [k, best(lp[k])])), C = [], pos = s => s && s[0] !== '0';
    for (const [c, sc] of nb.count) if (pos(c) && +c <= 60) for (const [m, sm] of nb.monthly) if (pos(m)) { const t = String(c * m); C.push([sc + sm + score(lp.total, t), c, m, t]); }
    C.sort((a, b) => b[0] - a[0]);
    const free = nb.count[0][1] + nb.monthly[0][1] + nb.total[0][1], sure = C.length > 0 && free - C[0][0] < 4 && (C.length < 2 || C[0][0] - C[1][0] > 2);
    const [count, monthly, total] = C.length ? C[0].slice(1) : [nb.count, nb.monthly, nb.total].map(q => q[0][0]);
    const fits = q => q[0].length === 8 || q[0].length === 10, hit = known && nb.code.find(q => known(q[0]));
    const code = hit || nb.code.find(fits) || nb.code[0], lead = nb.code[0][1] - (nb.code[1]?.[1] ?? -Infinity);
    const codeSure = hit ? nb.code[0][1] - hit[1] < 2 : !all && code === nb.code[0] && fits(code) && lead > 2;
    return { code: code[0], count, monthly, total, unsure: [...(sure ? [] : ['total', 'count', 'monthly']), ...(codeSure ? [] : ['code'])] };
  }

  // im: { g: خاکستری ۸ بیتی، w، h } با ضلع بلند LONG. اگر جدول پیدا نشود null
  async function read(im, net, { known, all, step } = {}) {
    const t = table(im); if (!t) return null;
    const rows = [], n = t.hs.length - 2; // ردیف اول سرستون است
    for (let r = 1; r <= n; r++) {
      await step?.(r, n);
      if (!filled(cell(im, t, r, COLS.total))) continue;
      rows.push(decide(Object.fromEntries(Object.entries(COLS).map(([k, c]) => [k, run(net, cell(im, t, r, c))])), known, all));
    }
    return rows;
  }
  return { LONG, load, read, table, run, best, score, decide };
})();
// همین فایل در Worker هم اجرا می‌شود تا پنجره هنگام خواندن قفل نشود
if (typeof importScripts === 'function') onmessage = async ({ data: { im, net, codes, all } }) => {
  const rows = await Ocr.read(im, Ocr.load(net), { all, known: c => codes.has(c.replace(/^0+/, '')), step: (r, n) => postMessage({ r, n }) });
  postMessage({ rows });
};
if (typeof module !== 'undefined') module.exports = Ocr;
