import { z } from 'zod';
import { parse, uuid, fail } from './domain.js';
const number = (min, max) => z.coerce.number().finite().min(min).max(max).optional();
export function searchInput(query) {
  const value = parse(
    z
      .object({
        q: z.string().trim().max(200).optional(),
        cityId: uuid.optional(),
        categoryId: uuid.optional(),
        employmentType: z.enum(['full_time', 'part_time', 'internship']).optional(),
        workMode: z.enum(['onsite', 'hybrid', 'remote']).optional(),
        maxRequiredExperience: number(0, 50),
        salaryMin: number(0, 1e9),
        salaryMax: number(0, 1e9),
        lat: number(-90, 90),
        lng: number(-180, 180),
        radiusKm: z.coerce
          .number()
          .refine((n) => [3, 5, 10, 20, 50].includes(n))
          .optional(),
        sort: z.enum(['newest', 'salary_desc', 'distance_asc']).default('newest'),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        pageSize: z.coerce.number().int().min(1).max(50).default(20),
      })
      .strict(),
    query,
  );
  // Bài 5 · Không có tâm thì tìm toàn vùng. Nếu có, cần đủ hai tọa độ và bán kính, kể cả khi tọa độ bằng 0.
  const count = [value.lat, value.lng, value.radiusKm].filter((v) => v !== undefined).length;
  if (count !== 0 && count !== 3)
    fail(422, 'VALIDATION_ERROR', 'Latitude, longitude and radius must be provided together', {
      radiusKm: 'LOCATION_REQUIRED',
    });
  if (value.sort === 'distance_asc' && count !== 3)
    fail(422, 'VALIDATION_ERROR', 'Distance sorting requires a search location', {
      sort: 'LOCATION_REQUIRED',
    });
  if (
    value.salaryMin !== undefined &&
    value.salaryMax !== undefined &&
    value.salaryMin > value.salaryMax
  )
    fail(422, 'VALIDATION_ERROR', 'Invalid salary range', { salaryMin: 'SALARY_RANGE_INVALID' });
  return value;
}
export const escapeLike = (value) => value.replace(/[\\%_]/g, '\\$&');
export function buildSearch(filters) {
  const values = [];
  // Bài 4 · SQL chỉ chứa vị trí $1, $2… Câu lệnh và mảng giá trị được chuyển riêng cho PostgreSQL.
  const bind = (v) => {
    values.push(v);
    return `$${values.length}`;
  };
  const where = [`j.status='published'`, `j.hidden=false`, `u.status='active'`, `j.due_at>now()`];
  if (filters.q) {
    const p = bind(`%${escapeLike(filters.q)}%`);
    where.push(
      `unaccent(lower(j.title||' '||c.name||' '||j.description)) LIKE unaccent(lower(${p})) ESCAPE '\\'`,
    );
  }
  for (const [api, column] of [
    ['cityId', 'city_id'],
    ['categoryId', 'category_id'],
    ['employmentType', 'employment_type'],
    ['workMode', 'work_mode'],
  ])
    if (filters[api] !== undefined) where.push(`j.${column}=${bind(filters[api])}`);
  if (filters.maxRequiredExperience !== undefined)
    where.push(`j.required_experience<=${bind(filters.maxRequiredExperience)}`);
  // Bài 5 · Hai khoảng lương giao nhau khi trần tin đủ cao và sàn tin đủ thấp. Tin thỏa thuận bị loại khi có lọc lương.
  if (filters.salaryMin !== undefined || filters.salaryMax !== undefined)
    where.push('j.salary_min IS NOT NULL AND j.salary_max IS NOT NULL');
  if (filters.salaryMin !== undefined) where.push(`j.salary_max>=${bind(filters.salaryMin)}`);
  if (filters.salaryMax !== undefined) where.push(`j.salary_min<=${bind(filters.salaryMax)}`);
  let distance = 'NULL::double precision';
  if (filters.lat !== undefined) {
    const lat = bind(filters.lat),
      lng = bind(filters.lng);
    // Bài 5 · Haversine tính km theo cung tròn. Chặn sai số trong [0, 1] trước khi lấy căn và tính asin.
    distance = `(6371.0088*2*asin(sqrt(LEAST(1.0,GREATEST(0.0,power(sin(radians(j.lat-${lat})/2),2)+cos(radians(${lat}))*cos(radians(j.lat))*power(sin(radians(j.lng-${lng})/2),2))))))`;
    where.push(
      `j.lat IS NOT NULL AND j.lng IS NOT NULL AND ${distance}<=${bind(filters.radiusKm)}`,
    );
  }
  const order = {
    newest: 'featured DESC,published_at DESC NULLS LAST,id ASC',
    salary_desc: 'salary_max DESC NULLS LAST,published_at DESC NULLS LAST,id ASC',
    distance_asc: 'distance_km ASC NULLS LAST,published_at DESC NULLS LAST,id ASC',
  }[filters.sort];
  return { values, where: where.join(' AND '), distance, order };
}
