import { sectionLimits, validPhone } from '../../shared/resume.js';
import { z } from 'zod';
import {
  MAX_SKILLS,
  MAX_SKILL_LENGTH,
  normalizeSkill,
  normalizeSkills,
} from '../../shared/skills.js';
export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}
export const fail = (status, code, message, fields) => {
  throw new ApiError(status, code, message, fields);
};
export const uuid = z.uuid();
const text = (max) => z.string().trim().max(max);
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z.string().min(12).max(128);
export const schemas = {
  register: z
    .object({ name: text(120).min(2), email, password, role: z.enum(['candidate', 'employer']) })
    .strict(),
  login: z.object({ email, password: z.string().min(1).max(128) }).strict(),
  password: z
    .object({ currentPassword: z.string().min(1).max(128), newPassword: password })
    .strict(),
  profile: z
    .object({
      name: text(120).min(2).optional(),
      phone: text(40).refine(validPhone).optional(),
      ...Object.fromEntries(
        Object.entries(sectionLimits).map(([key, max]) => [key, text(max).optional()]),
      ),
      bio: text(3000).optional(),
      education: text(6000).optional(),
      experience: text(6000).optional(),
      template: z.enum(['basic', 'professional', 'student']).optional(),
      history: z
        .array(
          z
            .object({
              kind: z.enum(['experience', 'education']),
              title: text(120).min(1),
              organization: text(120),
              period: text(120),
              description: text(500),
            })
            .strict(),
        )
        .max(20)
        .optional(),
      skills: z
        .array(z.string().transform(normalizeSkill).pipe(z.string().min(1).max(MAX_SKILL_LENGTH)))
        .max(MAX_SKILLS)
        .transform(normalizeSkills)
        .optional(),
    })
    .strict(),
  company: z
    .object({
      name: text(160).min(2),
      description: text(6000),
      website: z.union([
        z.literal(''),
        z
          .url()
          .max(1000)
          .refine((v) => /^https?:\/\//i.test(v), 'Use HTTP or HTTPS'),
      ]),
      contactEmail: z.union([z.literal(''), email]),
      phone: text(40),
    })
    .strict(),
  application: z
    .object({
      cvId: uuid.nullable().optional(),
      reviewedCvId: uuid.optional(),
      profileRevision: z.string().length(64).optional(),
      contact: z
        .object({ name: text(120).min(2), phone: text(40).refine(validPhone) })
        .strict()
        .optional(),
      responses: z
        .array(z.object({ question: text(240).min(1), answer: text(1500).min(1) }).strict())
        .max(5)
        .default([]),
      expectedSource: uuid.nullable().optional(),
      certificateIds: z.array(uuid).max(20).default([]),
      coverLetter: text(6000).default(''),
    })
    .strict(),
  withdraw: z
    .object({
      expectedStatus: z.enum([
        'submitted',
        'reviewing',
        'interview_invited',
        'accepted',
        'rejected',
        'withdrawn',
      ]),
    })
    .strict(),
  applicationStatus: z
    .object({
      status: z.enum(['reviewing', 'interview_invited', 'accepted', 'rejected']),
      expectedStatus: z.enum([
        'submitted',
        'reviewing',
        'interview_invited',
        'accepted',
        'rejected',
        'withdrawn',
      ]),
      note: text(3000).default(''),
    })
    .strict(),
  report: z.object({ reason: text(160).min(2), description: text(3000).default('') }).strict(),
  moderation: z.object({ hidden: z.boolean(), reason: text(3000).default('') }).strict(),
  reportAction: z
    .object({ action: z.enum(['dismiss', 'hide_job']), note: text(3000).default('') })
    .strict(),
  userStatus: z
    .object({ status: z.enum(['active', 'blocked']), reason: text(3000).default('') })
    .strict(),
  archive: z.object({ archived: z.boolean().default(true) }).strict(),
  jobStatus: z
    .object({
      status: z.enum(['published', 'closed']),
      expectedStatus: z.enum(['draft', 'published', 'closed']).optional(),
    })
    .strict(),
};
const nullable = (type) => type.nullable().optional();
export const jobSchema = z
  .object({
    title: text(200).optional(),
    description: text(16000).optional(),
    requirements: text(12000).optional(),
    benefits: text(8000).optional(),
    categoryId: nullable(uuid),
    cityId: nullable(uuid),
    employmentType: nullable(z.enum(['full_time', 'part_time', 'internship'])),
    workMode: nullable(z.enum(['onsite', 'hybrid', 'remote'])),
    requiredExperience: z.number().int().min(0).max(50).optional(),
    questions: z.array(text(240).min(1)).max(5).optional(),
    requiredSkills: z.array(text(40).min(1)).max(20).optional(),
    requiredCertificate: text(160).optional(),
    salaryMin: nullable(z.number().int().min(0).max(1000000000)),
    salaryMax: nullable(z.number().int().min(0).max(1000000000)),
    address: text(500).optional(),
    lat: nullable(z.number().min(-90).max(90)),
    lng: nullable(z.number().min(-180).max(180)),
    deadline: nullable(z.iso.date()),
    status: z.enum(['draft', 'published']).optional(),
  })
  .strict();
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const fields = {};
    for (const issue of result.error.issues) {
      let code = 'FIELD_INVALID';
      if (issue.code === 'unrecognized_keys') code = 'FIELD_UNKNOWN';
      else if (issue.code === 'too_big')
        code = issue.origin === 'string' ? 'FIELD_TOO_LONG' : 'FIELD_TOO_LARGE';
      else if (issue.code === 'too_small')
        code = issue.origin === 'string' ? 'FIELD_TOO_SHORT' : 'FIELD_TOO_SMALL';
      else if (issue.code === 'invalid_type' && issue.message.includes('undefined'))
        code = 'FIELD_REQUIRED';
      else if (issue.code === 'invalid_format') code = 'FIELD_FORMAT_INVALID';
      fields[issue.path.join('.') || '_form'] = code;
    }
    fail(422, 'VALIDATION_ERROR', 'Some fields are invalid', fields);
  }
  return result.data;
}
export const validate = (schema) => (req, res, next) => {
  try {
    req.input = parse(schema, req.body);
    next();
  } catch (e) {
    next(e);
  }
};
export const validId = (value) => parse(uuid, value);
export const transitionGraph = {
  submitted: ['reviewing', 'rejected', 'withdrawn'],
  reviewing: ['interview_invited', 'accepted', 'rejected', 'withdrawn'],
  interview_invited: ['accepted', 'rejected', 'withdrawn'],
  accepted: ['hired'],
  hired: [],
  rejected: [],
  withdrawn: [],
};
// Bài 8 · Kiểm tra bản người dùng đang xem có cũ không, sau đó mới xét bước chuyển có hợp lệ không.
export function checkTransition(current, next, expected) {
  if (current !== expected)
    fail(409, 'STATUS_CONFLICT', 'The status changed; reload the application');
  if (!transitionGraph[current]?.includes(next))
    fail(409, 'INVALID_TRANSITION', 'This status transition is not allowed');
}
export function validateJob(job) {
  const fields = {};
  if (
    (job.salary_min === null) !== (job.salary_max === null) ||
    (job.salary_min != null && job.salary_min > job.salary_max)
  )
    fields.salaryMin = 'SALARY_RANGE_INVALID';
  if ((job.lat === null) !== (job.lng === null)) fields.lat = 'COORDINATES_REQUIRED';
  if (job.status !== 'draft') {
    for (const [db, api] of [
      ['title', 'title'],
      ['description', 'description'],
      ['requirements', 'requirements'],
      ['category_id', 'categoryId'],
      ['employment_type', 'employmentType'],
      ['work_mode', 'workMode'],
      ['deadline', 'deadline'],
    ])
      if (!job[db]) fields[api] = 'FIELD_REQUIRED';
    if (job.work_mode !== 'remote')
      for (const [db, api] of [
        ['address', 'address'],
        ['city_id', 'cityId'],
        ['lat', 'lat'],
        ['lng', 'lng'],
      ])
        if (job[db] == null || job[db] === '') fields[api] = 'LOCATION_REQUIRED';
    if (
      job.status === 'published' &&
      job.deadline &&
      job.deadline < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
    )
      fields.deadline = 'DEADLINE_PAST';
  }
  if (Object.keys(fields).length)
    fail(422, 'VALIDATION_ERROR', 'Job information is incomplete or invalid', fields);
}
export const jobColumns = {
  title: 'title',
  description: 'description',
  requirements: 'requirements',
  benefits: 'benefits',
  categoryId: 'category_id',
  cityId: 'city_id',
  employmentType: 'employment_type',
  workMode: 'work_mode',
  requiredExperience: 'required_experience',
  questions: 'questions',
  requiredSkills: 'required_skills',
  requiredCertificate: 'required_certificate',
  salaryMin: 'salary_min',
  salaryMax: 'salary_max',
  address: 'address',
  lat: 'lat',
  lng: 'lng',
  deadline: 'deadline',
  status: 'status',
};
export function companyComplete(company) {
  return Boolean(
    company?.name?.trim() &&
    company.description?.trim() &&
    company.contact_email?.trim() &&
    company.phone?.trim(),
  );
}
export const isoDate = (v) =>
  v instanceof Date
    ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
    : v;
export const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
export const cvObject = (c) => ({
  id: c.id,
  originalName: c.original_name,
  generated: !!c.generated,
  size: Number(c.size),
  archived: c.archived,
  createdAt: c.created_at,
});
// Only version identifiers go into lists, never the image bytes.
export const companyMedia = `(SELECT jsonb_object_agg(i.kind,i.version)
  FROM company_images i WHERE i.company_id=c.id) AS images,u.name AS recruiter_name`;
const mediaFields = (row) => ({
  images: row.images || {},
  ...(row.images?.recruiter && { recruiterName: row.recruiter_name }),
});
export const companyObject = (c) => ({
  ...mediaFields(c),
  id: c.id,
  name: c.name,
  description: c.description,
  website: c.website,
  contactEmail: c.contact_email,
  phone: c.phone,
});
export function jobObject(j, management = false) {
  const active =
    j.status === 'published' &&
    !j.hidden &&
    j.owner_status === 'active' &&
    new Date(j.due_at) > new Date();
  const out = {
    id: j.id,
    title: j.title,
    description: j.description,
    requirements: j.requirements,
    benefits: j.benefits,
    categoryId: j.category_id,
    cityId: j.city_id,
    employmentType: j.employment_type,
    workMode: j.work_mode,
    requiredExperience: j.required_experience,
    featured: !!j.featured,
    questions: j.questions || [],
    requiredSkills: j.required_skills || [],
    requiredCertificate: j.required_certificate || '',
    salaryMin: j.salary_min == null ? null : Number(j.salary_min),
    salaryMax: j.salary_max == null ? null : Number(j.salary_max),
    address: j.address,
    lat: j.lat,
    lng: j.lng,
    deadline: isoDate(j.deadline),
    status: j.status,
    dueAt: j.due_at,
    hidden: j.hidden,
    publishedAt: j.published_at,
    createdAt: j.created_at,
    updatedAt: j.updated_at,
    company: {
      ...mediaFields(j),
      id: j.company_id,
      name: j.company_name,
      description: j.company_description,
      website: j.company_website,
      contactEmail: j.company_contact_email,
    },
    canApply: active,
  };
  if (j.distance_km != null) out.distanceKm = Number(j.distance_km);
  if (management) out.hiddenReason = j.hidden_reason;
  return out;
}
export const jobSelect = `j.*,${companyMedia},c.name company_name,c.description company_description,c.website company_website,c.contact_email company_contact_email,u.status owner_status`;
export const jobJoin = `FROM jobs j JOIN companies c ON c.id=j.company_id JOIN users u ON u.id=c.owner_id`;
export function applicationObject(a, employer = false) {
  const out = {
    id: a.id,
    jobId: a.job_id,
    jobTitle: a.job_title,
    companyName: a.company_name,
    status: a.status,
    createdAt: a.created_at,
    updatedAt: a.updated_at,
  };
  // Bài 9 · Trả sớm để cả danh sách và chi tiết phía tuyển dụng chỉ còn dữ liệu lịch sử được phép xem.
  if (employer && (a.purged_at || ['withdrawn', 'rejected'].includes(a.status))) return out;
  return {
    ...out,
    viewedAt: a.viewed_at,
    downloadedAt: a.downloaded_at,
    jobSnapshot: a.job_snapshot,
    certificates: a.certificates || [],
    cvId: a.cv_id,
    coverLetter: a.cover_letter,
    candidateSnapshot: a.candidate_snapshot,
    candidateId: a.candidate_id,
    cv: a.cv ? cvObject(a.cv) : null,
    events: (a.events || []).map((e) => ({
      id: e.id,
      fromStatus: e.from_status,
      toStatus: e.to_status,
      note: e.note,
      createdAt: e.created_at,
      actorRole: e.actor_role,
    })),
  };
}
export function pagination(query) {
  return parse(
    z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      pageSize: z.coerce.number().int().min(1).max(50).default(20),
    }),
    query,
  );
}
export const pageMeta = (total, p) => ({
  ...p,
  total: Number(total),
  totalPages: Math.ceil(Number(total) / p.pageSize),
});
