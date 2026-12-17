import argon2 from 'argon2';
import { fileURLToPath } from 'node:url';
import { pool, transaction } from '../src/db.js';
import { localDemo } from '../src/captcha.js';

export async function seedMatching(db) {
  if (!localDemo) throw Error('Matching samples are only available in the local demo');
  const {
    rows: [context],
  } = await db.query(`SELECT c.id company,d.id city,g.id category FROM companies c
 JOIN users u ON u.id=c.owner_id CROSS JOIN cities d CROSS JOIN job_categories g
 WHERE u.email='employer2@demo.local' AND d.code='DN' AND g.code='general'`);
  if (!context) throw Error('Run the base demo seed first');
  const hash = await argon2.hash('DemoPassword123!', {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  const {
    rows: [account],
  } = await db.query(
    `INSERT INTO users(email,name,role,password_hash,verified_at)
 VALUES('matching@demo.local','An Nhiên · Hồ sơ mẫu','candidate',$1,now()) ON CONFLICT(email) DO NOTHING RETURNING id`,
    [hash],
  );
  if (account)
    await db.query(
      `INSERT INTO candidate_profiles(user_id,phone,skills,preferences,recommendations,match_frequency)
 VALUES($1,'0900000000',ARRAY['Làm vườn','Cắt tỉa cây'],$2,true,'frequent')`,
      [
        account.id,
        { cities: [context.city], years: 3, min: 7000000, max: 10000000, types: ['full_time'] },
      ],
    );
  await db.query(`UPDATE background_tasks t SET requested=true FROM users u
 WHERE t.ref=u.id AND t.kind='profile' AND u.email='matching@demo.local'
 AND NOT EXISTS(SELECT FROM recommendation_runs r WHERE r.user_id=u.id)`);
  const samples = [
    [
      'Chăm sóc cây xanh tại văn phòng',
      'Chăm sóc cây xanh',
      'Kiểm tra độ ẩm, vệ sinh lá và thay chậu theo lịch.',
    ],
    [
      'Nhân viên tưới nước cho cây tại vườn ươm',
      'Tưới nước cho cây',
      'Theo dõi độ ẩm của các luống cây giống vào đầu ca.',
    ],
    [
      'Thợ cắt tỉa cây công viên',
      'Cắt tỉa cây',
      'Tạo dáng cây bụi và duy trì lối đi trong công viên.',
    ],
    ['Phụ trách vườn rau hữu cơ', 'Làm vườn', 'Theo dõi cây giống, ghi nhật ký và thu hoạch rau.'],
    [
      'Nhân viên chăm sóc bồn hoa',
      'Bón phân',
      'Theo dõi sinh trưởng và bổ sung dinh dưỡng cho hoa.',
    ],
  ];
  for (const [i, [title, requirement, description]] of samples.entries()) {
    await db.query(
      `INSERT INTO jobs(id,company_id,title,description,requirements,benefits,category_id,city_id,employment_type,work_mode,required_experience,salary_min,salary_max,address,lat,lng,deadline,due_at,status,published_at)
 VALUES($1,$2,$3,$4,$5,'Đào tạo và hỗ trợ bữa trưa.',$6,$7,'full_time','onsite',1,$8,$9,'Hải Châu, Đà Nẵng',16.0544,108.2022,current_date+60,((current_date+61)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'),'published',now()-($10::int*interval '1 day'))
 ON CONFLICT(id) DO NOTHING`,
      [
        '10000008-1111-4111-8111-00000000000' + i,
        context.company,
        title,
        description + ' Tin minh họa để thử gợi ý việc làm.',
        requirement,
        context.category,
        context.city,
        7500000 + i * 500000,
        10000000 + i * 500000,
        i + 2,
      ],
    );
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await transaction(pool, seedMatching);
    console.log('Matching sample ready. Existing accounts, jobs and dismissals preserved.');
  } finally {
    await pool.end();
  }
}
