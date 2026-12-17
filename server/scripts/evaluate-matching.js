import { clean, rank } from '../src/matching.js';
import { encode, loadEncoder, model } from '../src/semantic.js';
// Synthetic test bank. Each row has five in-domain titles and five contrast examples.
// Reference labels are authored fixtures, not evaluations by independent recruiters.
const families = [
  [
    ['Làm vườn', 'Chăm sóc cây xanh', 'Chăm sóc cây cảnh', 'Gardening', 'Chăm vườn'],
    ['Tưới nước cho cây', 'Cắt tỉa cây', 'Bón phân', 'Làm vườn', 'Chăm sóc cây cảnh'],
  ],
  [
    ['Giao hàng', 'Shipper', 'Chạy giao hàng', 'Vận chuyển bưu phẩm', 'Phát hàng'],
    ['Shipper', 'Giao hàng', 'Giao bưu kiện', 'Giao đồ ăn', 'Vận chuyển đơn hàng'],
  ],
  [
    ['Pha chế', 'Barista', 'Pha cà phê', 'Pha chế đồ uống', 'Làm cà phê'],
    ['Pha chế cà phê', 'Barista', 'Nhân viên pha cà phê', 'Pha trà sữa', 'Chuẩn bị thức uống'],
  ],
  [
    ['Bán hàng', 'Sales', 'Tư vấn khách hàng', 'Nhân viên kinh doanh', 'Tư vấn bán lẻ'],
    ['Sales', 'Bán hàng tại quầy', 'Tư vấn khách hàng', 'Tư vấn mua hàng', 'Bán sản phẩm'],
  ],
  [
    ['ReactJS', 'React', 'React.js', 'Frontend React', 'Lập trình React'],
    [
      'Frontend developer',
      'React developer',
      'Phát triển giao diện web',
      'ReactJS',
      'Xây dựng giao diện với React.js',
    ],
  ],
  [
    ['SQL', 'Truy vấn SQL', 'SQL Server', 'Viết câu lệnh SQL', 'Truy vấn dữ liệu'],
    [
      'SQL',
      'Báo cáo bằng SQL',
      'Viết truy vấn SQL',
      'Truy vấn cơ sở dữ liệu',
      'Phân tích dữ liệu SQL',
    ],
  ],
];
await loadEncoder();
const results = [];
for (const [idx, [skills, titles]] of families.entries()) {
  for (const [n, s] of skills.entries()) {
    const t0 = performance.now();
    const p = { skills: [s] },
      v = await encode(null, s);
    const candidates = [];
    for (let i = 0; i < 10; i++) {
      const relevant = i % 2 === 1;
      const j = {
        title: relevant ? titles[(i - 1) / 2] : families[(idx + i / 2 + 1) % 6][1][n],
        work_mode: 'remote',
      };
      const w = await encode(null, j.title);
      const sim = v.reduce((sum, x, k) => sum + x * w[k], 0);
      candidates.push({
        title: j.title,
        relevant,
        keyword: clean(j.title).includes(clean(s)) ? 100 : 0,
        dictionary: rank(p, j)?.score || 0,
        hybrid: rank(p, j, sim)?.score || 0,
      });
    }
    results.push({
      skill: s,
      holdout: idx < 3 ? n >= 3 : n === 4,
      candidates,
      ms: performance.now() - t0,
    });
  }
}
console.log(model, results.length * 10, 'synthetic pairs. Independent human labels pending.');
for (const group of [false, true]) {
  const set = results.filter((r) => r.holdout === group);
  for (const method of ['keyword', 'dictionary', 'hybrid']) {
    let correct = 0,
      recall = 0,
      wrong = 0,
      alerts = 0;
    for (const r of set) {
      const selected = r.candidates
        .filter((c) => c[method] >= 50)
        .sort((a, b) => b[method] - a[method]);
      correct += selected.slice(0, 5).filter((c) => c.relevant).length;
      recall += selected.filter((c) => c.relevant).length;
      for (const c of selected)
        if (c[method] >= 85) {
          alerts++;
          if (!c.relevant) wrong++;
        }
    }
    console.log(
      group ? 'holdout' : 'dev',
      method,
      'P@5',
      correct / (5 * set.length),
      'R@10',
      recall / (5 * set.length),
      'false alerts',
      wrong,
      '/',
      alerts,
    );
  }
}
console.log('Inference + scoring (ms)', Math.round(results.reduce((sum, r) => sum + r.ms, 0)));
