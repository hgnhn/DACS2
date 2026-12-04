import { pool, transaction } from '../src/db.js';
import { seed, seedId } from './seed.js';
try {
  await seed();
  await transaction(pool, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(72199422)');
    const sample = (
      await db.query(
        "SELECT j.* FROM jobs j JOIN companies c ON c.id=j.company_id JOIN users u ON u.id=c.owner_id WHERE u.email='employer@demo.local' AND j.status='published' ORDER BY j.id LIMIT 1",
      )
    ).rows[0];
    for (let i = 1; i <= 500; i++)
      await db.query(
        `INSERT INTO jobs(id,company_id,title,description,requirements,benefits,category_id,city_id,employment_type,work_mode,required_experience,salary_min,salary_max,address,lat,lng,deadline,due_at,status,published_at) VALUES($1,$2,$3,'Tin giả dùng đo hiệu năng tìm kiếm, không phải tuyển dụng thực tế.',$4,$5,$6,$7,'full_time','onsite',$8,$9,$10,$11,$12,$13,current_date+60,((current_date+61)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'),'published',now()-($14::integer*interval '1 minute')) ON CONFLICT(id) DO NOTHING`,
        [
          seedId(20000001, i),
          sample.company_id,
          `Performance demo — Lập trình viên ${i}`,
          sample.requirements,
          sample.benefits,
          sample.category_id,
          sample.city_id,
          i % 6,
          8000000 + (i % 10) * 1000000,
          16000000 + (i % 10) * 1000000,
          'Điểm thử nghiệm Hà Nội',
          21.0285 + (i % 20) * 0.001,
          105.8542 + (i % 20) * 0.001,
          i,
        ],
      );
  });
  console.log('Added optional performance set: 500 jobs, rerunnable without deleting records.');
} finally {
  await pool.end();
}
