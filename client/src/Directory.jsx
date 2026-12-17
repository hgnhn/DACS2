import { AdminDuty, RecoveryDesk } from './AdminDuty.jsx';
import { AdminTeam, Finance, dutyLabel } from './AdminTeam.jsx';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useNoticeFocus,
  Workspace,
  useResource,
  useAuth,
  useCatalogs,
  ResourceState,
  Notice,
} from './shared.jsx';
import { queryString } from './api.js';
import { Form, City, Input, Match, send, money, useCopy } from './Market.jsx';
export function Directory() {
  const { search, hash } = useLocation();
  const jobId = new URLSearchParams(search).get('jobId');
  const selected = jobId && /^[a-f0-9-]{36}$/i.test(jobId) ? jobId : '';
  const listingId = hash.match(/^#match-([a-f0-9-]{36})$/i)?.[1];
  return <TalentDirectory key={search + hash} selected={selected} listingId={listingId} />;
}
function TalentDirectory({ selected, listingId }) {
  const [job, setJob] = useState(selected),
    [filter, setFilter] = useState({ job: selected, listingId }),
    [page, setPage] = useState(1);
  const l = useCopy(),
    cat = useCatalogs(),
    { t } = useTranslation();
  const jobs = useResource('/employer/jobs?status=published&pageSize=50'),
    orders = useResource('/payment-orders');
  const data = useResource(
    (filter.job ? '/employer/jobs/' + filter.job + '/matches' : '/employer/talents') +
      '?' +
      queryString({ ...filter, page }),
  );
  useNoticeFocus('match', !data.loading && !cat.loading && !jobs.loading && !orders.loading);
  const paid =
    orders.data?.filter(
      (o) => o.status === 'paid' && jobs.data?.some((j) => j.id === o.job_id && j.canApply),
    ) || [];
  return (
    <Workspace role="employer">
      <div className="market">
        <h1>{l('Tìm ứng viên', 'Find talent')}</h1>
        <p>
          {l(
            'Xem hồ sơ ẩn danh. Chọn một tin đã thanh toán để mời ứng viên.',
            'Explore anonymous profiles. Select a paid vacancy to send invitations.',
          )}
        </p>
        <section className="market-section">
          <form
            className="market-form"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setFilter(Object.fromEntries(new FormData(e.currentTarget)));
            }}
          >
            <div className="market-grid">
              <Input
                label={l('Ghép với tin tuyển dụng', 'Match a job')}
                name="job"
                value={job}
                onChange={(e) => setJob(e.target.value)}
              >
                <option value="">{l('Tất cả hồ sơ', 'All profiles')}</option>
                {jobs.data
                  ?.filter((j) => j.canApply)
                  .map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title}
                    </option>
                  ))}
              </Input>
              <Input
                label={l('Kỹ năng hoặc vị trí', 'Skill or role')}
                name="q"
                maxLength={60}
                placeholder={l('Frontend, làm vườn…', 'Frontend, gardening…')}
              />
              <City />
              <Input label={l('Ngành nghề', 'Industry')} name="category">
                <option value="">{t('all')}</option>
                {cat.data?.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {l(c.nameVi, c.nameEn)}
                  </option>
                ))}
              </Input>
            </div>
            <details>
              <summary>
                {l('Lương, kinh nghiệm và điều kiện khác', 'Salary, experience and other filters')}
              </summary>
              <div className="market-grid">
                <Input
                  name="years"
                  min="0"
                  type="number"
                  label={l('Kinh nghiệm tối thiểu (năm)', 'Minimum years')}
                />
                <Input
                  name="salary"
                  min="0"
                  type="number"
                  label={l('Ngân sách tháng (₫)', 'Monthly budget (₫)')}
                />
                <Input name="type" label={l('Loại việc', 'Job type')}>
                  <option value="">{t('all')}</option>
                  {cat.data?.employmentTypes.map((k) => (
                    <option key={k} value={k}>
                      {t(k)}
                    </option>
                  ))}
                </Input>
                <Input
                  name="available"
                  type="date"
                  label={l('Có thể bắt đầu trước', 'Available by')}
                />
                {job && (
                  <Input
                    name="km"
                    type="number"
                    min="1"
                    label={l('Khoảng cách tối đa (km)', 'Maximum distance (km)')}
                  />
                )}
                <Input name="cert" label={l('Chứng chỉ', 'Certificates')}>
                  <option value="">{l('Tất cả', 'All')}</option>
                  <option value="yes">{l('Có minh chứng', 'Evidence submitted')}</option>
                  <option value="verified">
                    {l('Đã xác minh và còn hạn', 'Verified and valid')}
                  </option>
                </Input>
              </div>
            </details>
            <button className="button primary">{l('Lọc ứng viên', 'Find candidates')}</button>
          </form>
        </section>
        <div id="match">
          {filter.listingId &&
            !data.loading &&
            data.data &&
            !data.data.some((x) => x.id === filter.listingId) && (
              <p>
                {l(
                  'Hồ sơ này không còn trong danh sách phù hợp.',
                  'This profile is no longer a match.',
                )}
              </p>
            )}
        </div>
        <ResourceState resource={data}>
          {data.data?.map((x) => (
            <article id={'match-' + x.id} className="market-row" key={x.id}>
              <h2>
                #{x.id.slice(0, 8)} · {x.city}
              </h2>
              {x.verified_count > 0 && (
                <p>
                  {x.verified_count}{' '}
                  {l('chứng chỉ đã xác minh, còn hạn', 'verified valid certificates')}
                </p>
              )}
              {x.relatedSkills?.length > 0 && (
                <span className="job-related-term">
                  {l(
                    `Liên quan đến “${filter.q.trim()}” qua `,
                    `Related to “${filter.q.trim()}” via `,
                  )}
                  <strong>{x.relatedSkills.join(', ')}</strong>
                </span>
              )}
              {x.skills.length > (x.relatedSkills?.length ?? 0) && (
                <p>{x.skills.filter((skill) => !x.relatedSkills?.includes(skill)).join(' · ')}</p>
              )}
              <p>
                {x.preferences.years != null &&
                  x.preferences.years + l(' năm kinh nghiệm · ', ' years of experience · ')}
                {[x.preferences.min, x.preferences.max]
                  .filter((x) => x != null)
                  .map(money)
                  .join(' – ')}{' '}
                {x.preferences.available}
              </p>
              <Match match={x.match} />
              <div className="market-actions">
                {paid.length ? (
                  <Form
                    inline
                    submit={l('Mời ứng tuyển', 'Invite')}
                    run={(b) => send('/employer/invitations', { listingId: x.id, jobId: b.jobId })}
                  >
                    <Input
                      label={l('Mời vào tin', 'Invite to')}
                      name="jobId"
                      required
                      defaultValue={filter.job}
                    >
                      <option value="">{l('Chọn tin đã trả phí', 'Select a paid job')}</option>
                      {paid.map((o) => (
                        <option key={o.id} value={o.job_id}>
                          {o.title}
                        </option>
                      ))}
                    </Input>
                  </Form>
                ) : (
                  <Link className="text-link" to="/employer/jobs">
                    {l('Quản lý tin tuyển dụng', 'Manage jobs')}
                  </Link>
                )}
                <details>
                  <summary>{l('Báo cáo hồ sơ', 'Report profile')}</summary>
                  <Form
                    submit={l('Gửi báo cáo', 'Report')}
                    run={(b) => send('/employer/talents/' + x.id + '/reports', b)}
                  >
                    <Input required label={l('Lý do', 'Reason')} name="reason" />
                  </Form>
                </details>
              </div>
            </article>
          ))}
        </ResourceState>
        <Pager page={page} set={setPage} more={data.data?.length === 20} />
        <details className="market-section">
          <summary>{l('Lịch sử thanh toán', 'Payment history')}</summary>
          {orders.data?.map((o) => (
            <p key={o.id}>
              {o.title} · {money(o.amount)} · {o.status} · {o.id}
            </p>
          ))}
        </details>
      </div>
    </Workspace>
  );
}
function Pager({ page, set, more }) {
  const l = useCopy();
  return (
    <div className="market-actions">
      {page > 1 && (
        <button className="text-button" onClick={() => set(page - 1)}>
          {l('Trang trước', 'Previous')}
        </button>
      )}
      {more && (
        <button className="text-button" onClick={() => set(page + 1)}>
          {l('Trang tiếp', 'Next')}
        </button>
      )}
    </div>
  );
}
export function Governance() {
  const { hash, key } = useLocation();
  const caseId = hash.match(/^#case-([a-f0-9-]{36})$/i)?.[1];
  return <Operations key={key} caseId={caseId} />;
}
function Operations({ caseId }) {
  const [closed, setClosed] = useState(false),
    [mine, setMine] = useState(false),
    [page, setPage] = useState(1);
  const l = useCopy(),
    { user } = useAuth(),
    r = useResource(
      caseId
        ? '/admin/moderation-cases?caseId=' + caseId
        : '/admin/moderation-cases?mine=' +
            (mine ? 1 : 0) +
            '&closed=' +
            (closed ? 1 : 0) +
            '&offset=' +
            (page - 1) * 100,
    );
  const team = useResource('/admin/assignments'),
    a = team.data?.find((b) => b.user_id === user?.id),
    root = a?.level === 'root';
  const overview = useResource('/admin/overview'),
    s = overview.data;
  useNoticeFocus('case', !!a && !!s && !r.loading && !!r.data);
  const audit = useResource(root ? '/admin/audit' : null);
  const refresh = () => {
    team.reload();
    overview.reload();
    r.reload();
    audit.reload();
  };
  const regions = {
    north: l('Miền Bắc', 'North'),
    central: l('Miền Trung', 'Central'),
    south: l('Miền Nam', 'South'),
    other: l('Chưa gán miền', 'Unassigned'),
  };
  const titles = {
    certificate: l('Xác minh chứng chỉ', 'Verify certificate'),
    company: l('Xác minh doanh nghiệp', 'Verify company'),
    job: l('Tin tuyển dụng', 'Vacancy'),
    talent: l('Hồ sơ', 'Profile'),
    invitation: l('Lời mời', 'Invitation'),
    account: l('Tài khoản', 'Account'),
  };
  const roles = {
    city: l('Tỉnh / thành phố', 'City'),
    region: l('Miền', 'Region'),
    root: l('Toàn quốc', 'National'),
    national: l('Chuyên trách toàn quốc', 'National specialist'),
  };
  const actions = {
    auto_assign: l('Tự động giao theo ca', 'Auto-assigned on shift'),
    handover: l('Bàn giao về hàng chờ', 'Returned to queue'),
    claim: l('Nhận xử lý', 'Claim'),
    escalate: l('Chuyển cấp', 'Escalate'),
    dismiss: l('Bác báo cáo', 'Dismiss'),
    hide: l('Ẩn hoặc khóa', 'Hide or block'),
    restore: l('Khôi phục', 'Restore'),
    approve: l('Xác minh', 'Approve'),
    reject: l('Từ chối', 'Reject'),
    request_block: l('Đề nghị khóa', 'Request block'),
  };
  return (
    <Workspace role="admin">
      <div className="market">
        <h1>{l('Điều hành theo địa bàn', 'Regional operations')}</h1>
        <p>
          {roles[a?.level]} · {a?.name_vi || regions[a?.region] || user?.name} · {dutyLabel(a, l)}
        </p>
        {s && a?.duty !== 'finance' && (
          <p>
            {s.pending} {l('chờ xử lý', 'pending')} · {s.overdue}{' '}
            {l('quá 24 giờ', 'older than 24h')} · {s.resolved}{' '}
            {l('đã xử lý trong 7 ngày', 'resolved this week')}{' '}
            {s.hours != null && ' · ' + s.hours + ' h'}
          </p>
        )}
        {!!s?.coverage?.length && (
          <details className="market-section">
            <summary>
              {l('Địa bàn có quản trị viên tại chỗ', 'Areas with local admins')} ·{' '}
              {s.coverage.filter((c) => c.local > 0).length}/{s.coverage.length}
            </summary>
            <p>
              {l(
                'Khi địa phương chưa có người phụ trách, hệ thống chuyển vụ việc lên miền, rồi lên toàn quốc nếu miền cũng trống.',
                'Unstaffed areas route cases to the region or, if needed, the national team.',
              )}
            </p>
            {['north', 'central', 'south'].map((region, i) => {
              const areas = s.coverage.filter((c) => c.region === region);
              if (!areas.length) return null;
              const missing = areas.filter((c) => !c.local);
              return (
                <div className="market-row" key={region}>
                  <strong>
                    {
                      [l('Miền Bắc', 'North'), l('Miền Trung', 'Central'), l('Miền Nam', 'South')][
                        i
                      ]
                    }{' '}
                    · {areas[0].regional} {l('quản trị viên miền', 'regional admins')}
                  </strong>
                  <p>
                    {missing.length
                      ? l('Chưa có quản trị viên địa phương', 'No local admin') +
                        ' · ' +
                        missing.map((c) => l(c.name_vi, c.name_en)).join(', ')
                      : l('Mọi địa bàn đều có người phụ trách.', 'Every area has a local admin.')}
                  </p>
                </div>
              );
            })}
          </details>
        )}
        {s?.worker && (
          <p>
            {l('Ghép nối', 'Matching')} · {s.worker.tasks} {l('tác vụ', 'tasks')} ·{' '}
            {s.worker.failed} {l('lỗi', 'failed')} ·{' '}
            {s.worker.ai
              ? l('Đã có kết quả E5', 'E5 results available')
              : l('Chưa có kết quả E5', 'No E5 results yet')}
          </p>
        )}
        {!!s?.regions?.length && (
          <details className="market-section">
            <summary>{l('Hiệu suất xử lý theo miền', 'Regional performance')}</summary>
            <p>
              {l(
                'Thống kê 7 ngày gần nhất. Số quá hạn tính trên toàn bộ vụ đang mở quá 24 giờ.',
                'Last 7 days. Overdue includes all open cases older than 24 hours.',
              )}
            </p>
            {s.regions.map((v) => (
              <div className="market-row" key={v.region}>
                <strong>{regions[v.region]}</strong>
                <p>
                  {v.incoming} {l('vụ mới', 'new')} · {v.late} {l('quá hạn', 'overdue')} ·{' '}
                  {v.escalated} {l('chuyển cấp', 'escalated')} · {l('Trung vị', 'Median')}{' '}
                  {v.median === null ? '—' : v.median + ' h'}
                </p>
              </div>
            ))}
          </details>
        )}
        {a && a.duty !== 'finance' && <AdminDuty team={team.data} me={a} refresh={refresh} />}
        {root && <RecoveryDesk />}
        <AdminTeam {...{ a, roles, team, refresh }} />
        {(root || a?.duty === 'finance') && <Finance root={root} />}
        {root && (
          <details className="market-section">
            <summary>{l('Nhật ký quản trị', 'Audit log')}</summary>
            <button className="text-button" onClick={audit.reload}>
              {l('Làm mới', 'Refresh')}
            </button>
            <ResourceState resource={audit}>
              {audit.data?.map((e, i) => (
                <div className="market-row" key={i}>
                  <strong>
                    {e.name} · {e.action}
                  </strong>
                  <p>
                    {e.email} · {new Date(e.created_at).toLocaleString()} · {e.target_id}
                  </p>
                </div>
              ))}
            </ResourceState>
          </details>
        )}
        {a && a.duty !== 'finance' && (
          <>
            {caseId ? (
              <div id="case" className="market-actions">
                <Link to="/admin/operations">{l('Xem toàn bộ hàng chờ', 'View full queue')}</Link>
                {r.data?.length === 0 && (
                  <p>
                    {l(
                      'Vụ việc không còn trong phạm vi xử lý của bạn.',
                      'This case is no longer in your scope.',
                    )}
                  </p>
                )}
              </div>
            ) : (
              <div className="market-actions">
                <h2>
                  {closed ? l('Đã xử lý', 'Resolved') : l('Hàng chờ', 'Queue')} (
                  {r.data?.length || 0})
                </h2>
                <button
                  className="text-button"
                  aria-pressed={mine}
                  onClick={() => {
                    setMine(!mine);
                    setPage(1);
                  }}
                >
                  {mine ? l('Tất cả trong phạm vi', 'All in scope') : l('Việc của tôi', 'My cases')}
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    setClosed(!closed);
                    setPage(1);
                  }}
                >
                  {closed ? l('Xem hàng chờ', 'View queue') : l('Lịch sử', 'History')}
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    r.reload();
                    overview.reload();
                  }}
                >
                  {l('Làm mới', 'Refresh')}
                </button>
              </div>
            )}
            <ResourceState resource={r}>
              {r.data?.map((m) => (
                <article
                  key={m.id}
                  id={'case-' + m.id}
                  className={'market-row' + (m.assigned_to === user.id ? ' mine-case' : '')}
                >
                  {!m.decision && m.assigned_to === user.id && (
                    <strong>
                      {m.shift_id
                        ? l('Đã giao cho bạn trong ca', 'Assigned to you on shift')
                        : l('Bạn đang xử lý', 'Assigned to you')}
                    </strong>
                  )}
                  <p>
                    {m.appealed && l('Khiếu nại · ', 'Appeal · ')}
                    {m.kind === 'account' && !m.decision
                      ? m.account_status === 'blocked'
                        ? l('Đề xuất mở khóa', 'Unblock request')
                        : l('Đề xuất khóa tài khoản', 'Suspension request')
                      : titles[m.kind]}{' '}
                    · {m.name_vi || roles.root} · {new Date(m.created_at).toLocaleString()}
                  </p>
                  <h3>{m.title}</h3>
                  {m.kind === 'certificate' && !m.decision && m.assigned_to === user.id && (
                    <a href={'/api/v1/admin/moderation-cases/' + m.id + '/evidence'} download>
                      {l('Tải minh chứng', 'Download evidence')}
                    </a>
                  )}
                  {m.content && (
                    <details>
                      <summary>{l('Nội dung cần kiểm tra', 'Review content')}</summary>
                      <p>{m.content}</p>
                    </details>
                  )}
                  {m.registration && (
                    <p>
                      {m.registration} · {m.contact_email} · {m.phone}
                    </p>
                  )}
                  {m.reports?.map((b, i) => (
                    <p key={i}>
                      {b.reason} · {b.description}
                    </p>
                  ))}
                  {m.events?.map((b, i) => (
                    <p key={i}>
                      {actions[b.action] || b.action} · {b.note}
                    </p>
                  ))}
                  {!m.decision &&
                    (m.assigned_to && m.assigned_to !== user.id ? (
                      <p>
                        {l('Đã có người nhận', 'Claimed')}{' '}
                        {team.data?.find((b) => b.user_id === m.assigned_to)?.name}
                      </p>
                    ) : (
                      <Form
                        submit={l('Xác nhận xử lý', 'Confirm action')}
                        run={(b) => send('/admin/moderation-cases/' + m.id, b, 'PATCH')}
                        after={() => {
                          r.reload();
                          overview.reload();
                        }}
                      >
                        <div className="market-grid">
                          <Input name="action" label={l('Thao tác', 'Action')}>
                            {[
                              ...(!m.assigned_to ? ['claim'] : []),
                              ...(m.kind === 'certificate' && !m.assigned_to
                                ? []
                                : ['certificate', 'company'].includes(m.kind)
                                  ? ['approve', 'reject']
                                  : [
                                      'dismiss',
                                      ...(m.kind === 'account'
                                        ? [m.account_status === 'blocked' ? 'restore' : 'hide']
                                        : ['hide', 'restore', 'request_block']),
                                    ]),
                              ...(!root && m.level !== 'root' ? ['escalate'] : []),
                            ].map((k) => (
                              <option key={k} value={k}>
                                {actions[k]}
                              </option>
                            ))}
                          </Input>
                          <Input label={l('Lý do quyết định', 'Decision reason')} name="note" />
                        </div>
                      </Form>
                    ))}
                </article>
              ))}
            </ResourceState>
            <Pager page={page} set={setPage} more={r.data?.length === 100} />
          </>
        )}
      </div>
    </Workspace>
  );
}
