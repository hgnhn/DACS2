import { seedMatching } from './seed-matching.js';
import { localDemo } from '../src/captcha.js';
import argon2 from 'argon2';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, transaction } from '../src/db.js';
import { config } from '../src/config.js';
import { jobObject, jobSelect, jobJoin, publicUser } from '../src/domain.js';
export const seedId = (kind, index) =>
  `${kind.toString().padStart(8, '0')}-1111-4111-8111-${index.toString().padStart(12, '0')}`;
export function demoPdf(name = 'Demo Candidate', email = '') {
  const content = `BT /F1 18 Tf 50 770 Td (DEMO CV - fictional information) Tj 0 -30 Td /F1 12 Tf (${name.replace(/[()\\]/g, '')}) Tj ${email ? `0 -24 Td (${email}) Tj ` : ''}0 -24 Td (Experience: 2 years. Skills: teamwork, communication.) Tj 0 -24 Td (This PDF is synthetic sample data for the local demo.) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => `${n.toString().padStart(10, '0')} 00000 n \n`)
    .join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}
export async function seed(database = pool, cvDirectory = config.cvDirectory) {
  if (process.env.JOBRADIUS_MODE === 'live') throw Error('Demo accounts are disabled in live mode');
  const hash = await argon2.hash('DemoPassword123!', {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await mkdir(cvDirectory, { recursive: true });
  const createdFiles = [];
  return transaction(database, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(72199422)');
    const cityDefs = [
      ['HN', 'Hà Nội', 'Hanoi'],
      ['DN', 'Đà Nẵng', 'Da Nang'],
      ['HCM', 'TP. Hồ Chí Minh', 'Ho Chi Minh City'],
    ];
    const categoryDefs = [
      ['technology', 'Công nghệ thông tin', 'Technology'],
      ['marketing', 'Marketing & Truyền thông', 'Marketing & Communications'],
      ['sales', 'Kinh doanh & Bán hàng', 'Sales'],
      ['education', 'Giáo dục & Đào tạo', 'Education'],
      ['hospitality', 'Dịch vụ & Nhà hàng', 'Hospitality'],
      ['finance', 'Tài chính & Kế toán', 'Finance'],
      ['operations', 'Vận hành & Logistics', 'Operations'],
    ];
    for (const [code, vi, en] of cityDefs)
      await db.query(
        'INSERT INTO cities(code,name_vi,name_en) VALUES($1,$2,$3) ON CONFLICT(code) DO NOTHING',
        [code, vi, en],
      );
    for (const [code, vi, en] of categoryDefs)
      await db.query(
        'INSERT INTO job_categories(code,name_vi,name_en) VALUES($1,$2,$3) ON CONFLICT(code) DO NOTHING',
        [code, vi, en],
      );
    const cities = (await db.query('SELECT * FROM cities')).rows,
      categories = (await db.query('SELECT * FROM job_categories')).rows;
    const users = [];
    const defs = [
      ['admin@demo.local', 'Quản trị demo', 'admin'],
      ['employer@demo.local', 'Minh Anh', 'employer'],
      ['employer2@demo.local', 'Quang Huy', 'employer'],
      ['employer3@demo.local', 'Thu Hà', 'employer'],
      ['candidate@demo.local', 'Nguyễn Minh An', 'candidate'],
      ['candidate2@demo.local', 'Trần Hoài Linh', 'candidate'],
      ['candidate3@demo.local', 'Lê Bảo Ngọc', 'candidate'],
      ['candidate4@demo.local', 'Phạm Quốc Duy', 'candidate'],
      ['candidate5@demo.local', 'Vũ Thanh Mai', 'candidate'],
    ];
    for (const [email, name, role] of defs) {
      await db.query(
        'INSERT INTO users(email,name,role,password_hash) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING',
        [email, name, role, hash],
      );
      const user = (await db.query('SELECT * FROM users WHERE email=$1', [email])).rows[0];
      users.push(user);
      if (role === 'candidate')
        await db.query(
          'INSERT INTO candidate_profiles(user_id,phone,bio,education,experience) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
          [
            user.id,
            '0900000000',
            'Hồ sơ minh họa — yêu thích học hỏi và làm việc nhóm.',
            'Đại học — dữ liệu minh họa',
            '2 năm kinh nghiệm — dữ liệu minh họa',
          ],
        );
    }
    const names = ['Mầm Xanh Digital', 'Cầu Vồng Services', 'Horizon Việt Nam'],
      companies = [];
    for (let i = 0; i < 3; i++) {
      const owner = users[i + 1];
      await db.query(
        'INSERT INTO companies(owner_id,name,description,website,contact_email,phone) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(owner_id) DO NOTHING',
        [
          owner.id,
          names[i],
          'Công ty minh họa cho đồ án tuyển dụng. Môi trường hợp tác, đào tạo và phát triển nghề nghiệp.',
          'https://example.com',
          owner.email,
          '0280000000',
        ],
      );
      companies.push(
        (await db.query('SELECT * FROM companies WHERE owner_id=$1', [owner.id])).rows[0],
      );
    }
    await db.query('UPDATE users SET verified_at=now() WHERE id=ANY($1::uuid[])', [
      users.map((u) => u.id),
    ]);
    for (const [i, c] of companies.entries())
      await db.query("UPDATE companies SET verification='verified',city_id=$2 WHERE id=$1", [
        c.id,
        cities.find((t) => t.code === cityDefs[i][0]).id,
      ]);
    for (const [email, level, region, code] of [
      ['admin', 'root'],
      ['founder', 'root'],
      ['north', 'region', 'north'],
      ['central', 'region', 'central'],
      ['south', 'region', 'south'],
      ['hanoi', 'city', null, 'HN'],
      ['danang', 'city', null, 'DN'],
      ['hcm', 'city', null, 'HCM'],
    ]) {
      const uid = (
        await db.query(
          "INSERT INTO users(email,name,password_hash,role,verified_at) VALUES($1,$2,$3,'admin',now()) ON CONFLICT(email) DO UPDATE SET verified_at=now() WHERE users.role='admin' RETURNING id",
          [email + '@demo.local', 'Admin ' + email, hash],
        )
      ).rows[0]?.id;
      if (uid)
        await db.query(
          'INSERT INTO admin_assignments(user_id,level,region,city_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
          [uid, level, region, cities.find((t) => t.code === code)?.id],
        );
    }
    const dn = cities.find((t) => t.code === 'DN').id;
    await db.query(
      "UPDATE candidate_profiles SET skills=ARRAY['Làm vườn','Cắt tỉa cây'],recommendations=true,preferences=$2 WHERE user_id=$1 AND preferences='{}'",
      [users[8].id, { cities: [dn], years: 2, min: 7000000, max: 9000000, types: ['full_time'] }],
    );
    await db.query(
      "INSERT INTO talent_listings(user_id,city_id,status,expires_at) VALUES($1,$2,'active',now()+interval '30 days') ON CONFLICT DO NOTHING",
      [users[8].id, dn],
    );
    const titles = [
      'Frontend Developer',
      'Nhân viên Marketing',
      'Chuyên viên Kinh doanh',
      'Giáo viên Tiếng Anh',
      'Nhân viên Nhà hàng',
      'Kế toán tổng hợp',
      'Điều phối Logistics',
      'Backend Developer',
      'Content Creator',
      'Tư vấn khách hàng',
    ];
    const points = [
      [21.0285, 105.8542],
      [16.0544, 108.2022],
      [10.7769, 106.7009],
    ];
    for (let i = 0; i < 30; i++) {
      const id = seedId(10000001, i + 1),
        cityIndex = i % 3,
        city = cities.find((c) => c.code === cityDefs[cityIndex][0]),
        category = categories.find((c) => c.code === categoryDefs[i % 7][0]);
      const remote = i % 9 === 8,
        mode = remote ? 'remote' : i % 4 === 0 ? 'hybrid' : 'onsite',
        status = i === 28 ? 'draft' : i === 29 ? 'closed' : 'published';
      const point = points[cityIndex];
      const offset = i < 9 ? 0 : (i % 5) * 0.006;
      const deadline =
        i === 27 ? '2020-01-01' : new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
      await db.query(
        `INSERT INTO jobs(id,company_id,title,description,requirements,benefits,category_id,city_id,employment_type,work_mode,required_experience,salary_min,salary_max,address,lat,lng,deadline,due_at,status,published_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,($17::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh',$18,now()-($19::integer*interval '3 hours')) ON CONFLICT(id) DO NOTHING`,
        [
          id,
          companies[cityIndex].id,
          titles[i % titles.length],
          `${titles[i % titles.length]} tại ${names[cityIndex]}.\nTham gia đội ngũ làm việc hợp tác, xây dựng sản phẩm và phục vụ khách hàng. Đây là tin tuyển dụng minh họa.`,
          'Có tinh thần trách nhiệm, khả năng giao tiếp và mong muốn học hỏi.\nKỹ năng phù hợp với vị trí và hợp tác tốt trong nhóm.',
          'Lương cạnh tranh, đào tạo, bảo hiểm theo quy định và môi trường hỗ trợ.',
          category.id,
          city.id,
          i % 6 === 0 ? 'internship' : i % 5 === 0 ? 'part_time' : 'full_time',
          mode,
          i % 4,
          i % 6 === 1 ? null : 8000000 + (i % 7) * 2000000,
          i % 6 === 1 ? null : 14000000 + (i % 7) * 3000000,
          remote ? '' : `${20 + i} Nguyễn Văn Linh, ${city.name_vi}`,
          remote ? null : point[0] + offset,
          remote ? null : point[1] + offset,
          deadline,
          status,
          i,
        ],
      );
    }
    await db.query(
      `INSERT INTO jobs(id,company_id,title,description,requirements,category_id,city_id,employment_type,work_mode,required_experience,salary_min,salary_max,address,lat,lng,deadline,due_at,status) SELECT $1,$2,'Nhân viên tưới nước cho cây','Chăm sóc cây cảnh tại Đà Nẵng. Dữ liệu minh họa.','Tưới cây',id,$3,'full_time','onsite',1,8000000,9000000,'Đà Nẵng',16.0544,108.2022,current_date+30,now()+interval '31 days','draft' FROM job_categories WHERE code='general' ON CONFLICT DO NOTHING`,
      [seedId(10000001, 31), companies[0].id, dn],
    );
    const statuses = ['submitted', 'reviewing', 'interview_invited', 'accepted', 'rejected'];
    for (let i = 0; i < 5; i++) {
      const candidate = users[i + 4],
        cvId = seedId(10000002, i + 1),
        stored = `${cvId}.pdf`,
        pdf = demoPdf(`Candidate ${i + 1}`);
      try {
        const target = path.join(cvDirectory, stored);
        await writeFile(target, pdf, { flag: 'wx' });
        createdFiles.push(target);
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
      await db.query(
        'INSERT INTO cvs(id,user_id,original_name,stored_name,size) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING',
        [cvId, candidate.id, `CV-demo-${i + 1}.pdf`, stored, pdf.length],
      );
      const job = (
        await db.query(`SELECT ${jobSelect} ${jobJoin} WHERE j.id=$1`, [
          seedId(10000001, i * 3 + 1),
        ])
      ).rows[0];
      const appId = seedId(10000003, i + 1),
        status = statuses[i],
        profile = (
          await db.query(
            'SELECT phone,bio,education,experience FROM candidate_profiles WHERE user_id=$1',
            [candidate.id],
          )
        ).rows[0];
      const inserted = await db.query(
        "INSERT INTO applications(id,job_id,candidate_id,cv_id,cover_letter,status,candidate_snapshot,job_snapshot,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()-interval '2 days',CASE WHEN $6='submitted' THEN now()-interval '2 days' ELSE now() END) ON CONFLICT DO NOTHING RETURNING id",
        [
          appId,
          job.id,
          candidate.id,
          cvId,
          'Lời nhắn minh họa: tôi mong muốn được tham gia đội ngũ.',
          status,
          { ...publicUser(candidate), ...profile },
          jobObject(job),
        ],
      );
      if (inserted.rowCount) {
        await db.query(
          "INSERT INTO application_events(application_id,actor_id,to_status,note,created_at) VALUES($1,$2,'submitted','',now()-interval '2 days')",
          [appId, candidate.id],
        );
        if (status !== 'submitted') {
          const actor = companies[0].owner_id;
          if (['interview_invited', 'accepted'].includes(status))
            await db.query(
              "INSERT INTO application_events(application_id,actor_id,from_status,to_status,note,created_at) VALUES($1,$2,'submitted','reviewing','Đang xem hồ sơ minh họa.',now()-interval '1 day')",
              [appId, actor],
            );
          await db.query(
            'INSERT INTO application_events(application_id,actor_id,from_status,to_status,note) VALUES($1,$2,$3,$4,$5)',
            [
              appId,
              actor,
              ['interview_invited', 'accepted'].includes(status) ? 'reviewing' : 'submitted',
              status,
              status === 'interview_invited'
                ? 'Mời bạn phỏng vấn trực tuyến vào tuần tới — minh họa.'
                : 'Cập nhật trạng thái minh họa.',
            ],
          );
        }
      }
      await db.query(
        'INSERT INTO saved_jobs(user_id,job_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [candidate.id, seedId(10000001, i + 2)],
      );
    }
    await db.query(
      'INSERT INTO job_reports(id,reporter_id,job_id,reason,description) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING',
      [
        seedId(10000004, 1),
        users[4].id,
        seedId(10000001, 24),
        'inaccurate',
        'Báo cáo minh họa cần quản trị viên kiểm tra.',
      ],
    );
    if (localDemo) await seedMatching(db);
    console.log(
      'Demo seed ready: 8 admins, 3 employers, 5 candidates, 30 jobs and a gardening draft plus local matching samples. Credentials are documented in the demo guide.',
    );
  }).catch(async (error) => {
    await Promise.all(createdFiles.map((file) => unlink(file).catch(() => {})));
    throw error;
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await seed();
  } finally {
    await pool.end();
  }
}
