import ApplyModal from './ApplyModal.jsx';
import { DismissJob, UndoDismiss } from './RecommendationActions.jsx';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle, ArrowsClockwise, Bell } from '@phosphor-icons/react';
import { api } from './api.js';
import {
  useNoticeFocus,
  MutationButton,
  Notice,
  ResourceState,
  Workspace,
  useResource,
  useCatalogs,
  Modal,
} from './shared.jsx';
import { normalizeSkills, MAX_SKILLS } from '../../shared/skills.js';
import { SkillsEditor } from './Skills.jsx';
import './market.css';

export function useCopy() {
  const { i18n } = useTranslation();
  return (vi, en) => (i18n.language === 'en' ? en : vi);
}
export const send = (url, body = {}, method = 'POST') =>
  api(url, { body, method }).then((r) => r.data);
export const money = (x) => Number(x).toLocaleString('vi-VN') + ' ₫';
export function Form({ children, submit, run, after, primary = true, inline = false }) {
  const [state, set] = useState({}),
    l = useCopy();
  return (
    <form
      className={'market-form ' + (inline ? 'inline' : '')}
      onSubmit={async (e) => {
        e.preventDefault();
        if (state.busy) return;
        const form = e.currentTarget,
          d = new FormData(form);
        set({ busy: true });
        try {
          const result = await run(Object.fromEntries(d), d, form);
          await after?.(result, form);
          set({ done: true });
        } catch (error) {
          set({ error });
        }
      }}
    >
      {children}
      <button
        disabled={state.busy}
        className={'button small ' + (primary ? 'primary' : 'secondary')}
      >
        {state.busy ? l('Đang xử lý…', 'Working…') : submit}
      </button>
      {state.error && <Notice error={state.error} />}
      {state.done && (
        <span role="status" className="done">
          <CheckCircle size={18} />
          {l('Đã lưu', 'Saved')}
        </span>
      )}
    </form>
  );
}
export function Input({ label, children, ...props }) {
  return (
    <label className="market-input">
      {label}
      {children ? <select {...props}>{children}</select> : <input {...props} />}
    </label>
  );
}
export function City({ region, ...props }) {
  const cat = useCatalogs(),
    l = useCopy();
  return (
    <Input label={l('Tỉnh / thành phố', 'Province / city')} name="cityId" {...props}>
      <option value="">{l('Chọn địa bàn', 'Select a location')}</option>
      {cat.data?.cities
        .filter((c) => !region || c.region === region)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {l(c.nameVi, c.nameEn)}
          </option>
        ))}
    </Input>
  );
}
export function Certificates() {
  const l = useCopy(),
    certs = useResource('/me/certificates');
  return (
    <section className="market-section certificates">
      <details>
        <summary>
          {l('Bằng cấp và minh chứng', 'Certificates and evidence')} ({certs.data?.length || 0})
        </summary>
        {certs.data?.map((c) => (
          <p key={c.id}>
            {c.name} · {c.issuer} ·{' '}
            {{
              verified: l('Đã xác minh', 'Verified'),
              pending: l('Chờ xác minh', 'Pending verification'),
              rejected: l('Xác minh bị từ chối', 'Verification rejected'),
            }[c.status] || l('Đã nộp, chưa xác minh', 'Submitted, unverified')}
          </p>
        ))}
        <Form
          run={(_, d) => {
            for (const k of ['issued', 'expires', 'cityId']) if (!d.get(k)) d.delete(k);
            return send('/me/certificates', d);
          }}
          after={(_, form) => {
            form.reset();
            certs.reload();
          }}
          submit={l('Thêm minh chứng', 'Add evidence')}
        >
          <div className="market-grid">
            <Input label={l('Tên chứng chỉ', 'Certificate')} name="name" required />
            <Input label={l('Nơi cấp', 'Issuer')} name="issuer" />
            <Input label={l('Mã chứng chỉ', 'Identifier')} name="serial" />
            <City label={l('Gửi xác minh tại (tùy chọn)', 'Request verification in (optional)')} />
            <p className="field-hint">
              {l(
                'Chỉ chọn địa bàn nếu bạn đồng ý cho quản trị viên phụ trách xem minh chứng để xác minh.',
                'Choose a location only if you consent to a reviewer inspecting this evidence.',
              )}
            </p>
            <Input label={l('Ngày cấp', 'Issued')} type="date" name="issued" />
            <Input label={l('Ngày hết hạn', 'Expires')} type="date" name="expires" />
            <Input
              label={l('PDF hoặc ảnh, tối đa 5 MiB', 'PDF or image, up to 5 MiB')}
              type="file"
              name="file"
              accept=".pdf,.jpg,.jpeg,.png"
              required
            />
          </div>
        </Form>
      </details>
    </section>
  );
}
export function CompanyCheck({ company, reload }) {
  const l = useCopy();
  return (
    <section className="market-section">
      <h2>{l('Xác minh doanh nghiệp', 'Verify company')}</h2>
      {company.verification === 'verified' ? (
        <p className="done">
          <CheckCircle size={20} />
          {l('Đã xác minh', 'Verified')}
        </p>
      ) : company.verification === 'pending' ? (
        <p>{l('Đang chờ quản trị viên kiểm tra.', 'Waiting for local review.')}</p>
      ) : (
        <Form
          submit={l('Gửi yêu cầu', 'Request review')}
          run={(b) => send('/employer/verification', b)}
          after={reload}
        >
          <div className="market-grid">
            <City required />
            <Input
              name="registration"
              required
              minLength="5"
              label={l('Mã số đăng ký doanh nghiệp', 'Business registration ID')}
            />
          </div>
        </Form>
      )}
    </section>
  );
}
export function Checkout({ id, disabled, reload, compact }) {
  const [open, set] = useState(false),
    [order, setOrder] = useState(null),
    l = useCopy();
  const plans = useResource(open ? '/pricing-plans' : null),
    company = useResource(open ? '/employer/company' : null);
  const finish = (paid) => send('/payment-orders/' + order.id + '/simulate', { paid });
  return (
    <>
      <button
        type="button"
        className={compact ? 'text-button' : 'button primary'}
        disabled={disabled}
        onClick={() => set(true)}
      >
        {l('Đăng tin', 'Publish')}
      </button>
      {open && (
        <Modal
          title="checkout"
          onClose={() => {
            set(false);
            setOrder(null);
          }}
        >
          <Notice>
            {l(
              'Doanh nghiệp trả phí đăng tin. Ứng viên nộp hồ sơ miễn phí. Đây là giao dịch mô phỏng.',
              'Employers pay to publish. Candidates apply for free. Simulated payment only.',
            )}
          </Notice>
          {company.data?.verification !== 'verified' ? (
            <Link className="text-link" to="/employer/company">
              {l('Xác minh doanh nghiệp trước khi đăng', 'Verify company before posting')}
            </Link>
          ) : !order ? (
            <Form
              submit={l('Tạo đơn thanh toán', 'Create order')}
              run={(b) => send('/payment-orders', { ...b, jobId: id })}
              after={setOrder}
            >
              {plans.data?.map((p) => (
                <label className="plan-choice" key={p.code}>
                  <input
                    type="radio"
                    name="plan"
                    required
                    defaultChecked={p.code === 'standard'}
                    value={p.code}
                  />
                  {
                    {
                      basic: l('Cơ bản', 'Basic'),
                      standard: l('Tiêu chuẩn', 'Standard'),
                      featured: l('Nổi bật', 'Featured'),
                    }[p.code]
                  }{' '}
                  · {p.days} {l('ngày', 'days')}
                  <strong>{money(p.price)}</strong>
                </label>
              ))}
              <p>
                {l(
                  'Tin kết thúc khi gói hoặc hạn tuyển dụng hết hiệu lực, tùy ngày nào đến trước.',
                  'The earlier of your plan expiry and application deadline applies.',
                )}
              </p>
              <Notice error={plans.error} />
            </Form>
          ) : (
            <>
              <h2>{money(order.amount)}</h2>
              <p>{order.id}</p>
              <Form
                run={() => finish(true)}
                after={() => {
                  set(false);
                  reload();
                }}
                submit={l('Mô phỏng thành công', 'Simulate success')}
              />
              <Form
                run={() => finish(false)}
                after={() => setOrder(null)}
                primary={false}
                submit={l('Mô phỏng thất bại', 'Simulate failure')}
              />
            </>
          )}
        </Modal>
      )}
    </>
  );
}
function sourceNames(list, l) {
  const labels = {
    skills: l('Kỹ năng đã chọn', 'Selected skills'),
    cvSkills: l('Kỹ năng trong CV', 'CV skills'),
    bio: l('Giới thiệu', 'About me'),
    experience: l('Kinh nghiệm làm việc', 'Work experience'),
    education: l('Học vấn', 'Education'),
    headline: l('Vị trí ứng tuyển', 'Target role'),
    projects: l('Dự án', 'Projects'),
    objective: l('Mục tiêu nghề nghiệp', 'Career objective'),
    activities: l('Hoạt động và tình nguyện', 'Activities and volunteering'),
    languages: l('Ngoại ngữ', 'Languages'),
    credentials: l('Chứng chỉ', 'Certificates'),
    achievements: l('Thành tích', 'Achievements'),
    cvText: l('Nội dung CV', 'CV text'),
  };
  return list
    .map((key) => labels[key])
    .filter(Boolean)
    .join(' · ');
}
export function Match({ match: m }) {
  const l = useCopy();
  if (!m) return null;
  return (
    <div className="match">
      <strong>
        {m.score}/100 · {l('Phù hợp', 'Match')}
      </strong>{' '}
      {m.engine === 'e5' ? 'E5' : l('Từ điển', 'Dictionary')}
      <p>
        {[
          ...m.skills,
          ...m.factors.map(
            (f) =>
              ({
                distance: m.km + ' km',
                location: l('Địa bàn', 'Area'),
                experience: l('Kinh nghiệm', 'Experience'),
                salary: l('Mức lương', 'Pay'),
                type: l('Loại việc', 'Job type'),
              })[f],
          ),
        ].join(' · ')}
      </p>
      {!!m.sources?.length && (
        <p className="match-sources">
          {l('Khớp từ', 'Matched from')} · {sourceNames(m.sources, l)}
        </p>
      )}
      {!!m.missing.length && (
        <p>
          {l('Cần kiểm tra', 'Check')} · {m.missing.join(', ')}
        </p>
      )}
    </div>
  );
}
function SkillSuggestions({ cvId, skills, onChange }) {
  const l = useCopy();
  const [read, setRead] = useState(false);
  const result = useResource(read ? '/me/cvs/' + cvId + '/fields' : null);
  const extra = normalizeSkills([...skills, ...(result.data?.fields.skills || [])]).slice(
    skills.length,
  );
  if (!read)
    return (
      <button className="text-button" type="button" onClick={() => setRead(true)}>
        {l('Gợi ý kỹ năng từ CV đang dùng', 'Suggest skills from my CV')}
      </button>
    );
  if (result.loading) return <p role="status">{l('Đang đọc CV…', 'Reading CV…')}</p>;
  if (result.error)
    return (
      <p>
        {l(
          'Không đọc được kỹ năng. Bạn có thể nhập thủ công.',
          'No skills extracted. Add skills manually.',
        )}
      </p>
    );
  return (
    <div className="readback">
      <strong>
        {extra.length
          ? l('Chọn kỹ năng muốn thêm', 'Choose skills to add')
          : l('Không tìm thấy kỹ năng mới', 'No new skills found')}
      </strong>
      <div className="market-actions">
        {extra.map((skill) => (
          <button
            type="button"
            className="button secondary small"
            key={skill}
            disabled={skills.length >= MAX_SKILLS}
            onClick={() => onChange([...skills, skill])}
          >
            + {skill}
          </button>
        ))}
      </div>
      <p className="field-hint">
        {l(
          'Kiểm tra kỹ năng và bỏ thông tin liên hệ trước khi lưu.',
          'Review your skills and remove personal details before saving.',
        )}
      </p>
    </div>
  );
}
function JobSuggestions({ jobs, skills }) {
  const l = useCopy();
  const m = jobs.meta || {};
  const [message, setMessage] = useState('');
  const ready = m.enabled && m.hasInputs;
  const waiting = ready && m.pending;
  const date = (value) =>
    new Date(value).toLocaleString(l('vi-VN', 'en-GB'), {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      timeZone: 'Asia/Ho_Chi_Minh',
    });
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (!document.hidden) jobs.reload();
      },
      waiting ? 1400 : 60000,
    );
    return () => clearInterval(timer);
  }, [jobs.reload, waiting]);
  useEffect(() => {
    if (m.scannedAt) window.dispatchEvent(new Event('notifications-read'));
  }, [m.scannedAt]);
  return (
    <section id="recommendations" className="market-section job-suggestions">
      <div className="market-actions">
        <h2>{l('Việc làm phù hợp', 'Recommended jobs')}</h2>
        {ready && (
          <MutationButton
            type="button"
            className="button primary small"
            disabled={waiting && m.requested}
            onClick={() => send('/me/recommendations/refresh')}
            onSuccess={() => {
              setMessage('');
              jobs.reload();
            }}
          >
            <ArrowsClockwise size={17} />
            {waiting && m.requested ? l('Đang quét…', 'Scanning…') : l('Quét ngay', 'Scan now')}
          </MutationButton>
        )}
      </div>
      {m.demo && (
        <div className="match-demo">
          {m.sample ? (
            <>
              <span>
                {l('Hồ sơ mẫu · Làm vườn tại Đà Nẵng', 'Sample profile · Gardening in Da Nang')}
              </span>
              <MutationButton
                type="button"
                className="text-button"
                disabled={!ready || waiting}
                onClick={async () => {
                  const { jobId } = await send('/me/recommendations/demo');
                  setMessage(
                    jobId
                      ? l('Đã gửi gợi ý vào chuông thông báo.', 'Check the notification bell.')
                      : l('Không còn tin mẫu phù hợp.', 'No eligible sample jobs remain.'),
                  );
                  window.dispatchEvent(new Event('notifications-read'));
                }}
              >
                <Bell size={16} />
                {l('Thử thông báo', 'Test alert')}
              </MutationButton>
            </>
          ) : (
            <span>
              {l('Thử gợi ý với tài khoản mẫu', 'Try the sample profile')}{' '}
              <strong>matching@demo.local</strong> ·{' '}
              {l('Làm vườn tại Đà Nẵng', 'Gardening in Da Nang')}
            </span>
          )}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {!jobs.meta && !jobs.error && <p>{l('Đang tải…', 'Loading…')}</p>}
      {jobs.error && <Notice error={jobs.error} />}
      {jobs.meta && !ready && (
        <p>
          {!m.hasInputs && m.useProfileMatch && m.enabled ? (
            <Link to="/candidate/profile">
              {l('Thêm thông tin vào hồ sơ hoặc tải CV', 'Add profile details or upload a CV')}
            </Link>
          ) : (
            <a href="#match-settings">
              {l(
                'Bật đề xuất và chọn nguồn dữ liệu ở phần cài đặt',
                'Enable recommendations and save to start',
              )}
            </a>
          )}
        </p>
      )}
      {ready && (
        <>
          <p>
            {m.useProfileMatch
              ? m.filename
                ? l('CV mặc định', 'Default CV') + ' · ' + m.filename
                : l('Hồ sơ trực tuyến', 'Online profile')
              : l('Dựa trên kỹ năng', 'Based on skills')}
            {skills?.length ? ' · ' + skills.join(' · ') : ''}
          </p>
          {m.useProfileMatch && !waiting && (
            <>
              {m.archived ? (
                <p>
                  {l(
                    'CV mặc định đã lưu trữ. Chọn CV khác để ghép việc.',
                    'Your default CV is archived. Choose another file.',
                  )}
                </p>
              ) : m.inputs?.unreadable ? (
                <p>
                  {l(
                    'Không đọc được nội dung nghề nghiệp. Thử dùng PDF có chữ hoặc bổ sung kỹ năng.',
                    'Could not read career details. Use a text PDF or add skills.',
                  )}
                </p>
              ) : (
                m.inputs?.sources?.length > 0 && (
                  <p>
                    {l('Đã đối chiếu', 'Scanned sections')} · {sourceNames(m.inputs.sources, l)}
                    {m.inputs.scanned ? ' · OCR' : ''}
                  </p>
                )
              )}
              {m.inputs?.truncated && (
                <p>{l('CV chỉ được đọc một phần.', 'Only part of the document was read.')}</p>
              )}
            </>
          )}
          <p className="scan-time" role="status">
            {m.failed
              ? l('Chưa quét được. Hãy thử lại.', 'Scan failed. Please retry.')
              : waiting
                ? l(
                    'Đang đối chiếu với các tin còn tuyển trên sàn…',
                    'Scanning all active listings…',
                  )
                : m.scannedAt && (
                    <>
                      {l('Đã quét', 'Scanned')} {m.jobsScanned} {l('tin lúc', 'jobs at')}{' '}
                      {date(m.scannedAt)} · {l('Lần tới', 'Next')} {date(m.nextScanAt)} (
                      {l('giờ Việt Nam', 'Vietnam time')})
                    </>
                  )}
          </p>
        </>
      )}
      <UndoDismiss reload={jobs.reload} />
      {ready && jobs.data && (
        <>
          {!jobs.data.length && !waiting && !m.failed && (
            <p>
              {l(
                'Chưa có việc phù hợp. Thử điều chỉnh kỹ năng hoặc khu vực.',
                'No matches yet. Try editing your skills or location.',
              )}
            </p>
          )}
          {jobs.data.map((j) => (
            <article key={j.id} className="market-row">
              <div className="suggestion-title">
                <Link to={'/jobs/' + j.id}>{j.title}</Link>
                <DismissJob id={j.id} />
              </div>
              <p>
                {j.company.name}
                {j.salaryMin != null ? ' · ' + money(j.salaryMin) + ' – ' + money(j.salaryMax) : ''}
              </p>
              <Match match={j.match} />
            </article>
          ))}
        </>
      )}
    </section>
  );
}
export function Opportunities() {
  const l = useCopy(),
    { t } = useTranslation(),
    cat = useCatalogs();
  const invitationId = useLocation().hash.match(/^#invitation-([a-f0-9-]{36})$/i)?.[1];
  const invitationPath = '/me/invitations' + (invitationId ? '?invitationId=' + invitationId : '');
  const r = useResource('/me/talent-listing'),
    inv = useResource(invitationPath),
    jobs = useResource('/me/recommendations/jobs');
  useNoticeFocus(
    'invitation',
    !r.loading &&
      !jobs.loading &&
      !inv.loading &&
      !cat.loading &&
      inv.resolvedPath === invitationPath,
  );
  useNoticeFocus('listing', !r.loading && !cat.loading && !!r.data);
  const [invitation, setInvitation] = useState(null),
    [submitted, setSubmitted] = useState(null);
  const p = r.data?.preferences || {};
  const [skills, setSkills] = useState(null),
    [draft, setDraft] = useState('');
  const reload = () => {
    r.reload();
    inv.reload();
    jobs.reload();
  };
  const status = {
    active: l('Đang tìm việc', 'Active'),
    paused: l('Tạm dừng', 'Paused'),
    filled: l('Đã tìm được việc', 'Hired'),
    draft: l('Bản nháp', 'Draft'),
    hidden: l('Đã ẩn', 'Hidden'),
    expired: l('Hết hạn', 'Expired'),
  };
  return (
    <Workspace role="candidate">
      <div className="market">
        <h1>{l('Hồ sơ chờ việc', 'Open to work')}</h1>
        <a className="text-link" href="#recommendations">
          {l('Xem việc phù hợp', 'View recommended jobs')} ↓
        </a>
        <p>
          {l(
            'Chỉ doanh nghiệp đã xác minh xem được kỹ năng và nhu cầu của bạn. Họ nhận CV khi bạn đồng ý nộp.',
            'Verified companies can see your skills and preferences. They receive your CV when you apply.',
          )}
        </p>
        <ResourceState
          resource={{ ...r, loading: r.loading || cat.loading, error: r.error || cat.error }}
        >
          <section id="listing" className="market-section">
            <h2>{status[r.data?.status] || l('Hồ sơ riêng tư', 'Private profile')}</h2>
            {r.data?.status === 'active' && (
              <p>
                {l('Hiển thị đến', 'Visible until')}{' '}
                {new Date(r.data.expires_at).toLocaleDateString(l('vi-VN', 'en-GB'))}
              </p>
            )}
            <Form
              submit={l('Lưu lựa chọn', 'Save preferences')}
              run={(b, d) => {
                if (r.data?.active_cv_id && draft.trim()) throw { code: 'SKILLS_PENDING' };
                const preferences = {
                  cities: [...new Set([b.cityId, ...d.getAll('more')].filter(Boolean))],
                  types: d.getAll('types'),
                  fields: d.getAll('fields'),
                  available: b.available || null,
                };
                for (const k of ['min', 'max', 'lat', 'lng', 'radius', 'years'])
                  preferences[k] = b[k] ? Number(b[k]) : null;
                return send(
                  '/me/talent-listing',
                  {
                    preferences,
                    expectedSource: r.data?.active_cv_id,
                    skills: r.data?.active_cv_id ? (skills ?? undefined) : undefined,
                    status: b.status || undefined,
                    recommendations: !!b.recommendations,
                    useProfileMatch: !!b.useProfileMatch,
                    matchFrequency: b.matchFrequency,
                  },
                  'PUT',
                );
              }}
              after={reload}
            >
              {r.data?.active_cv_id && (
                <>
                  <SkillSuggestions
                    key={r.data.active_cv_id}
                    cvId={r.data.active_cv_id}
                    skills={skills ?? r.data.skills}
                    onChange={setSkills}
                  />
                  <SkillsEditor
                    skills={skills ?? r.data.skills}
                    onChange={setSkills}
                    draft={draft}
                    onDraftChange={setDraft}
                  />
                  <p className="field-hint">
                    {l(
                      'Dùng để gợi ý việc và hiển thị trên hồ sơ chờ việc. CV đã tải lên vẫn giữ nguyên.',
                      'Used to match jobs and display your listing. The uploaded CV stays unchanged.',
                    )}
                  </p>
                </>
              )}
              <div className="market-grid">
                <City defaultValue={p.cities?.[0]} />
                <Input
                  label={l('Trạng thái chia sẻ', 'Visibility')}
                  name="status"
                  defaultValue={r.data?.status || ''}
                >
                  {!r.data?.status && <option value="">{l('Riêng tư', 'Private')}</option>}
                  {Object.entries(status).map(([k, v]) => (
                    <option key={k} value={k} disabled={['hidden', 'expired'].includes(k)}>
                      {v}
                    </option>
                  ))}
                </Input>
                {['min', 'max', 'years'].map((k, i) => (
                  <Input
                    key={k}
                    label={
                      [
                        l('Lương tối thiểu (₫)', 'Minimum salary (₫)'),
                        l('Lương tối đa (₫)', 'Maximum salary (₫)'),
                        l('Số năm kinh nghiệm', 'Years of experience'),
                      ][i]
                    }
                    type="number"
                    min="0"
                    name={k}
                    defaultValue={p[k]}
                  />
                ))}
                <Input
                  label={l('Có thể bắt đầu', 'Available from')}
                  type="date"
                  name="available"
                  defaultValue={p.available}
                />
              </div>
              <div className="market-actions">
                {cat.data?.employmentTypes.map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      name="types"
                      value={k}
                      defaultChecked={p.types?.includes(k)}
                    />{' '}
                    {t(k)}
                  </label>
                ))}
              </div>
              <details>
                <summary>
                  {l(
                    'Ngành nghề, địa bàn bổ sung và bán kính',
                    'Industry, other locations and radius',
                  )}
                </summary>
                <div className="market-grid">
                  {['categories', 'cities'].map((k, i) => (
                    <Input
                      key={k}
                      label={i ? l('Thành phố khác', 'Other cities') : l('Ngành nghề', 'Fields')}
                      multiple
                      name={i ? 'more' : 'fields'}
                      defaultValue={i ? p.cities?.slice(1) : p.fields}
                    >
                      {cat.data?.[k].map((c) => (
                        <option key={c.id} value={c.id}>
                          {l(c.nameVi, c.nameEn)}
                        </option>
                      ))}
                    </Input>
                  ))}
                </div>
                <p>
                  {l(
                    'Chọn điểm tìm việc gần bạn. Không nhập địa chỉ nhà.',
                    'Use a nearby search point. Omit your home address.',
                  )}
                </p>
                <div className="market-grid">
                  {['lat', 'lng', 'radius'].map((k, i) => (
                    <Input
                      key={k}
                      name={k}
                      type="number"
                      step="any"
                      defaultValue={p[k]}
                      label={
                        [
                          l('Vĩ độ', 'Latitude'),
                          l('Kinh độ', 'Longitude'),
                          l('Bán kính (km)', 'Radius (km)'),
                        ][i]
                      }
                    />
                  ))}
                </div>
              </details>
              <div className="match-settings" id="match-settings">
                <label>
                  <input
                    type="checkbox"
                    name="recommendations"
                    defaultChecked={r.data?.recommendations}
                  />{' '}
                  {l('Nhận đề xuất việc làm', 'Receive job recommendations')}
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="useProfileMatch"
                    defaultChecked={r.data?.use_profile_match}
                    onChange={(e) => {
                      if (e.target.checked) e.target.form.elements.recommendations.checked = true;
                    }}
                  />{' '}
                  {r.data?.active_cv_id
                    ? l(
                        'Dùng CV mặc định thay cho kỹ năng tự nhập',
                        'Use my default CV instead of manual skills',
                      ) +
                      ' · ' +
                      r.data.original_name
                    : l(
                        'Dùng thêm giới thiệu, kinh nghiệm và học vấn',
                        'Include my summary, work history and education',
                      )}
                </label>
                <p>
                  {l(
                    'Chỉ dùng cho gợi ý riêng của bạn. Khi đổi bản mặc định, hệ thống sẽ dùng bản mới. Nhà tuyển dụng chỉ thấy kỹ năng đã chia sẻ và nhu cầu tìm việc trước khi bạn ứng tuyển.',
                    'Only for your private suggestions. Changing the default switches the document used. Employers see only shared skills and preferences before you apply.',
                  )}
                </p>
                <Input
                  label={l('Lịch quét toàn sàn · giờ Việt Nam', 'Market scan · Vietnam time')}
                  name="matchFrequency"
                  defaultValue={r.data?.match_frequency || 'daily'}
                >
                  <option value="daily">{l('Hằng ngày lúc 08:00', 'Daily at 08:00')}</option>
                  <option value="frequent">
                    {l('4 lần mỗi ngày · 08h, 12h, 16h, 20h', '4 times daily · 08h, 12h, 16h, 20h')}
                  </option>
                </Input>
                <p>
                  {l(
                    'Tin mới rất phù hợp được báo ngay. Tối đa 5 thông báo gợi ý mỗi ngày. Bỏ qua để ngừng nhận gợi ý về một tin.',
                    'Strong new matches are sent immediately. Up to 5 alerts a day. Dismiss a job to stop its suggestions.',
                  )}
                </p>
              </div>
            </Form>
          </section>
        </ResourceState>
        <JobSuggestions jobs={jobs} skills={r.data?.skills} />
        <section id="invitation" className="market-section">
          <h2>{l('Lời mời ứng tuyển', 'Invitations')}</h2>
          {invitationId &&
            inv.data &&
            !inv.loading &&
            !inv.data.some((i) => i.id === invitationId) && (
              <p>{l('Lời mời này không còn hiển thị.', 'This invitation is unavailable.')}</p>
            )}
          {invitation && (
            <ApplyModal
              job={{
                id: invitation.job_id,
                title: invitation.title,
                company: { name: invitation.name },
                questions: invitation.questions,
              }}
              invitationId={invitation.id}
              onClose={() => setInvitation(null)}
              onSuccess={(app) => {
                setInvitation(null);
                setSubmitted(app.id);
                reload();
              }}
            />
          )}
          {submitted && (
            <Link to={'/candidate/applications/' + submitted}>
              {l('Xem đơn vừa nộp', 'View submitted application')}
            </Link>
          )}
          <ResourceState resource={inv} emptyTitle="noInvites" emptyHelp="inviteHelp">
            {inv.data?.map((i) => (
              <article id={'invitation-' + i.id} className="market-row" key={i.id}>
                <Link to={'/jobs/' + i.job_id}>{i.title}</Link>
                <p>
                  {i.name} · {t(i.status, { defaultValue: i.status })}
                </p>
                {i.status === 'pending' && r.data && (
                  <>
                    <div className="market-actions">
                      <button
                        type="button"
                        className="button primary small"
                        onClick={() => setInvitation(i)}
                      >
                        {l('Đồng ý nộp CV', 'Accept and apply')}
                      </button>
                      {['decline', 'block', 'report'].map((action, n) => (
                        <Form
                          primary={false}
                          key={action}
                          submit={
                            [
                              l('Từ chối', 'Decline'),
                              l('Chặn công ty', 'Block company'),
                              l('Báo cáo', 'Report'),
                            ][n]
                          }
                          run={() => send('/me/invitations/' + i.id, { action }, 'PATCH')}
                          after={reload}
                        />
                      ))}
                    </div>
                  </>
                )}
              </article>
            ))}
          </ResourceState>
        </section>
      </div>
    </Workspace>
  );
}
