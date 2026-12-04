import pg from 'pg';
import request from 'supertest';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { migrate } from './migrate.js';

// Fixed dedicated database: this script never uses the E2E or development databases.
const databaseName = 'dacs2_perf_test';
const root = fileURLToPath(new URL('../../', import.meta.url));
const sourceUrl = new URL(config.databaseUrl);
const targetUrl = new URL(sourceUrl);
targetUrl.pathname = `/${databaseName}`;
const adminUrl = new URL(sourceUrl);
adminUrl.pathname = '/postgres';
if (
  sourceUrl.pathname === targetUrl.pathname ||
  new URL(process.env.TEST_DATABASE_URL || config.databaseUrl).pathname === targetUrl.pathname
)
  throw new Error(
    'The performance database must differ from configured application/test databases',
  );
const administrator = new pg.Client({ connectionString: adminUrl.toString() });
await administrator.connect();
try {
  const exists = await administrator.query('SELECT 1 FROM pg_database WHERE datname=$1', [
    databaseName,
  ]);
  if (!exists.rowCount) await administrator.query('CREATE DATABASE dacs2_perf_test');
} finally {
  await administrator.end();
}

const pool = new pg.Pool({ connectionString: targetUrl.toString(), max: 10 });
const cvDirectory = path.join(root, '.local', 'performance', 'cvs');
const warmupIterations = 5,
  measuredIterations = 40;
const round = (value) => Number(value.toFixed(3));
const summarize = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    medianMs: round((sorted[19] + sorted[20]) / 2),
    p95Ms: round(sorted[Math.ceil(sorted.length * 0.95) - 1]),
    minMs: round(sorted[0]),
    maxMs: round(sorted.at(-1)),
  };
};
try {
  await migrate(pool);
  await mkdir(cvDirectory, { recursive: true });
  await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(root, 'server', 'scripts', 'seed-performance.js')],
      {
        cwd: root,
        env: { ...process.env, DATABASE_URL: targetUrl.toString(), CV_DIRECTORY: cvDirectory },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    // Never relay environment/connection details from subprocess failures.
    child.on('error', () => reject(new Error('Performance seed process could not start')));
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`Performance seed failed (exit ${code})`)),
    );
    child.stdout.resume();
    child.stderr.resume();
  });
  await pool.query('ANALYZE');
  const version = (await pool.query('SELECT version() value')).rows[0].value;
  const counts = (
    await pool.query(
      `SELECT (SELECT count(*)::integer FROM jobs) "allJobs",(SELECT count(*)::integer FROM jobs WHERE id::text LIKE '20000001-%') "performanceJobs",(SELECT count(*)::integer FROM cvs) "cvFiles",(SELECT count(*)::integer FROM jobs j JOIN companies c ON c.id=j.company_id JOIN users u ON u.id=c.owner_id WHERE j.status='published' AND NOT j.hidden AND u.status='active' AND j.due_at>now()) "publicActiveJobs"`,
    )
  ).rows[0];
  const catalogs = (
    await pool.query(
      `SELECT j.city_id,j.category_id FROM jobs j WHERE id='20000001-1111-4111-8111-000000000001'`,
    )
  ).rows[0];
  const app = createApp({ pool, cvDirectory });
  const center = { lat: 21.0285, lng: 105.8542, radiusKm: 3 };
  const andFilter = {
    q: 'lap trinh vien',
    cityId: catalogs.city_id,
    categoryId: catalogs.category_id,
    employmentType: 'full_time',
    workMode: 'onsite',
    maxRequiredExperience: 2,
    salaryMin: 18000000,
    salaryMax: 21000000,
  };
  const scenarios = [
    {
      name: 'Danh sách mới nhất',
      endpoint: '/api/v1/jobs',
      query: { sort: 'newest', page: 1, pageSize: 20 },
    },
    {
      name: 'Từ khóa không dấu',
      endpoint: '/api/v1/jobs',
      query: { q: 'lap trinh vien', sort: 'newest', pageSize: 20 },
    },
    {
      name: 'Lọc AND, lương giao nhau, sắp xếp lương',
      endpoint: '/api/v1/jobs',
      query: { ...andFilter, sort: 'salary_desc', pageSize: 20 },
    },
    {
      name: 'Bán kính 3 km và sắp xếp khoảng cách',
      endpoint: '/api/v1/jobs',
      query: { q: 'lap trinh vien', ...center, sort: 'distance_asc', pageSize: 20 },
    },
    {
      name: 'Từ khóa + AND + bán kính + khoảng cách',
      endpoint: '/api/v1/jobs',
      query: { ...andFilter, ...center, sort: 'distance_asc', pageSize: 20 },
    },
    {
      name: 'Bản đồ toàn bộ: giới hạn 200',
      endpoint: '/api/v1/jobs/map',
      query: { sort: 'newest' },
    },
    {
      name: 'Bản đồ cùng bộ lọc AND + bán kính',
      endpoint: '/api/v1/jobs/map',
      query: { ...andFilter, ...center, sort: 'distance_asc' },
    },
    {
      name: 'Trang 20: offset và sắp xếp ổn định',
      endpoint: '/api/v1/jobs',
      query: { q: 'lap trinh vien', page: 20, pageSize: 20, sort: 'salary_desc' },
    },
  ];
  const results = [];
  for (const scenario of scenarios) {
    async function execute() {
      const start = performance.now();
      const response = await request(app).get(scenario.endpoint).query(scenario.query);
      const duration = performance.now() - start;
      if (response.status !== 200)
        throw new Error(
          `Benchmark request failed: ${scenario.name}, status ${response.status}, code ${response.body.error?.code}`,
        );
      return { duration, response };
    }
    for (let i = 0; i < warmupIterations; i++) await execute();
    const timings = [];
    let sample;
    for (let i = 0; i < measuredIterations; i++) {
      const { duration, response } = await execute();
      timings.push(duration);
      sample = response.body;
    }
    results.push({
      ...scenario,
      returnedCount: sample.data.length,
      total: sample.meta.total ?? sample.meta.totalMappable,
      truncated: sample.meta.truncated ?? false,
      ...summarize(timings),
      samplesMs: timings.map(round),
    });
    console.log(
      `${scenario.name}: median ${results.at(-1).medianMs} ms, p95 ${results.at(-1).p95Ms} ms, total ${results.at(-1).total}`,
    );
  }
  // Compare the complete list total and the map's capped prefix using the same filters.
  const mapQuery = { ...andFilter, ...center, sort: 'distance_asc' };
  const mapResponse = (await request(app).get('/api/v1/jobs/map').query(mapQuery)).body;
  const listIds = [];
  let page = 1,
    totalPages = 1;
  do {
    const response = (
      await request(app)
        .get('/api/v1/jobs')
        .query({ ...mapQuery, page, pageSize: 50 })
    ).body;
    listIds.push(...response.data.map((j) => j.id));
    totalPages = response.meta.totalPages;
    page++;
  } while (page <= totalPages);
  const mapIds = mapResponse.data.map((j) => j.id);
  const sharedFilterVerified =
    mapResponse.meta.totalMappable === listIds.length &&
    mapResponse.meta.truncated === listIds.length > 200 &&
    JSON.stringify(listIds.slice(0, 200)) === JSON.stringify(mapIds);
  if (!sharedFilterVerified)
    throw new Error('Shared list/map filter mismatch in the benchmark dataset');
  const result = {
    generatedAt: new Date().toISOString(),
    database: databaseName,
    environment: {
      node: process.version,
      postgresql: version,
      platform: os.platform(),
      release: os.release(),
      architecture: os.arch(),
      cpuModel: os.cpus()[0]?.model,
      logicalCpus: os.cpus().length,
      totalMemoryGiB: round(os.totalmem() / 1024 ** 3),
    },
    dataset: counts,
    method: {
      transport: 'Supertest through createApp with real PostgreSQL; one serial request at a time',
      warmupIterations,
      measuredIterations,
      percentile: 'nearest-rank p95',
      includes:
        'Express middleware, PostgreSQL count+list queries, JSON serialization and local HTTP round trip',
      excludes: 'browser rendering, frontend assets, OSM tiles and concurrent load',
    },
    sharedFilterVerification: {
      verified: sharedFilterVerified,
      totalListIds: listIds.length,
      totalMapIds: mapIds.length,
      totalMappable: mapResponse.meta.totalMappable,
      truncated: mapResponse.meta.truncated,
      comparedPrefixCount: mapIds.length,
    },
    allMaximumsUnderOneSecond: results.every((r) => r.maxMs < 1000),
    scenarios: results,
  };
  await mkdir(path.join(root, 'docs'), { recursive: true });
  await writeFile(
    path.join(root, 'docs', 'performance-results.json'),
    JSON.stringify(result, null, 2) + '\n',
  );
  const rows = results
    .map(
      (r) =>
        `| ${r.name} | ${r.returnedCount} / ${r.total} | ${r.medianMs} | ${r.p95Ms} | ${r.maxMs} |`,
    )
    .join('\n');
  const markdown = `# Kết quả đo hiệu năng local\n\nĐo lúc **${result.generatedAt}** trên database riêng \`dacs2_perf_test\`; không dùng database đồ án hoặc database E2E. Dữ liệu giả gồm **${counts.allJobs} tin** (${counts.performanceJobs} tin kiểm tra bổ sung, 30 tin demo), trong đó **${counts.publicActiveJobs} tin** đang công khai và còn hạn. CV mẫu nằm riêng tại \`.local/performance/cvs\`.\n\n## Môi trường và phương pháp\n\n- Node.js ${process.version}; ${version}.\n- ${os.platform()} ${os.release()}, ${os.arch()}; CPU ${os.cpus()[0]?.model}, ${os.cpus().length} luồng logic; RAM ${result.environment.totalMemoryGiB} GiB.\n- Mỗi truy vấn warmup ${warmupIterations} lần, sau đó đo ${measuredIterations} lần, thực hiện tuần tự. p95 dùng nearest rank; median là trung bình của hai mẫu giữa.\n- Supertest gọi \`createApp({pool, cvDirectory})\` qua HTTP local, PostgreSQL thật. Thời gian gồm middleware, truy vấn đếm và lấy kết quả, serialize JSON, vòng HTTP local; không gồm giao diện, tài nguyên frontend hoặc tile OpenStreetMap.\n- Có \`ANALYZE\` trước đo; đây là trạng thái cache ấm sau warmup. Các tiến trình khác trên máy, gồm E2E trên database khác, có thể ảnh hưởng dao động. Không giữ kết nối phiên đăng nhập cho các truy vấn tìm việc công khai.\n\n## Kết quả\n\nĐơn vị thời gian: **ms**. Cột số tin là số tin trả trong response / tổng tin phù hợp.\n\n| Truy vấn | Tin trả / tổng | Median | p95 | Max |\n|---|---:|---:|---:|---:|\n${rows}\n\nTất cả thời gian lớn nhất trong mẫu ${result.allMaximumsUnderOneSecond ? 'đều dưới' : 'không đều dưới'} 1 giây. Đây là kết quả thực đo trên máy này với dữ liệu giả khoảng 500 tin, không phải cam kết tải thực tế hoặc hiệu năng trên máy khác.\n\nTruy vấn AND dùng từ khóa không dấu \`lap trinh vien\`, khu vực/ngành của bộ performance, full-time, onsite, kinh nghiệm tối đa 2 năm, lương 18–21 triệu VND/tháng theo khoảng giao nhau. Truy vấn bán kính dùng điểm demo Hà Nội (21.0285, 105.8542), 3 km, khoảng cách đường thẳng Haversine. Bản đồ toàn bộ trả tối đa 200 tin và báo tổng phù hợp/truncated.\n\nĐối chiếu danh sách qua tất cả các trang với bản đồ cùng bộ lọc AND+bán kính: **${sharedFilterVerified ? 'đạt' : 'không đạt'}**, ${listIds.length} id danh sách và ${mapIds.length} id bản đồ, đúng thứ tự.\n\n## Cách chạy lại và giới hạn\n\nChạy từ gốc repository sau khi PostgreSQL local đã sẵn sàng:\n\n\`\`\`powershell\nnode server/scripts/benchmark.js\n\`\`\`\n\nScript đọc thông tin kết nối và secret từ \`.env\` nhưng không ghi chúng vào báo cáo. Database cố định \`dacs2_perf_test\` phải khác cả DATABASE_URL và TEST_DATABASE_URL. Script tạo database này nếu chưa có, migrate và seed có thể chạy lại, không xóa dữ liệu. Kết quả chi tiết từng mẫu, tham số và môi trường nằm trong [performance-results.json](./performance-results.json).\n\nSố đo này không kiểm thử nhiều người dùng đồng thời, dữ liệu lớn hơn 530 tin, latency mạng ngoài máy, lưu trữ lạnh, tốc độ tải CV hay thời gian render bản đồ. Các bài kiểm thử nghiệp vụ/đồng thời được báo riêng; không suy rộng kết quả benchmark thành khả năng chịu tải production. Nếu đã thay đổi dữ liệu trong database performance, các số đếm khi chạy lại có thể khác.\n`;
  const verifiedMarkdown = markdown.replace(
    `${listIds.length} id danh sách và ${mapIds.length} id bản đồ, đúng thứ tự.`,
    `${listIds.length} id trong toàn bộ danh sách; ${mapIds.length} id bản đồ trùng chính xác với ${mapIds.length} kết quả đầu tiên của danh sách, đúng thứ tự. Tổng bản đồ là ${mapResponse.meta.totalMappable}, cờ truncated=${mapResponse.meta.truncated}; kết quả còn lại được giữ trong danh sách phân trang.`,
  );
  await writeFile(path.join(root, 'docs', 'performance.md'), verifiedMarkdown);
  console.log(
    `Benchmark reports saved. Shared list/map filter: total ${listIds.length}, identical capped prefix ${mapIds.length}. All max <1s: ${result.allMaximumsUnderOneSecond}`,
  );
} finally {
  await pool.end();
}
