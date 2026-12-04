import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  MapPin,
  BookmarkSimple,
  ArrowLeft,
  ArrowSquareOut,
  Flag,
  Briefcase,
  Copy,
} from '@phosphor-icons/react';
import { api, refreshCsrf } from './api.js';
import {
  ActionForm,
  Badge,
  EnumSelect,
  Field,
  JobRow,
  Modal,
  MutationButton,
  Notice,
  PageHeader,
  ResourceState,
  useAuth,
  useCatalogs,
  useFormat,
  useResource,
} from './shared.jsx';
import MapView from './MapView.jsx';
import { authSuccessPath, authSwitchPath, isJobNext, safeAuthNext } from './authNavigation.js';

function ApplyModal({ job, onClose, onSuccess }) {
  const { t } = useTranslation();
  const cvs = useResource('/me/cvs');
  const available = (cvs.data || []).filter((cv) => !cv.archived);
  return (
    <Modal title="apply" onClose={onClose}>
      <p className="modal-intro">
        {job.title} · {job.company?.name}
      </p>
      <ResourceState resource={cvs} emptyTitle="emptyCV" emptyHelp="emptyCVHelp">
        <>
          {available.length ? (
            <ActionForm
              submit="sendApplication"
              successMessage={null}
              onSubmit={(values) =>
                api(`/jobs/${job.id}/applications`, {
                  method: 'POST',
                  body: { cvId: values.cvId, coverLetter: values.coverLetter },
                })
              }
              onSuccess={onSuccess}
            >
              {({ errors }) => (
                <>
                  <Field
                    name="cvId"
                    label="selectCV"
                    as="select"
                    required
                    error={errors.cvId}
                    hint="selectCVHelp"
                  >
                    <option value="">{t('selectCV')}</option>
                    {available.map((cv) => (
                      <option value={cv.id} key={cv.id}>
                        {cv.originalName}
                      </option>
                    ))}
                  </Field>
                  <Field
                    name="coverLetter"
                    as="textarea"
                    rows={5}
                    maxLength={5000}
                    hint="optional"
                  />
                  <p className="field-hint">{t('profileIntro')}</p>
                </>
              )}
            </ActionForm>
          ) : (
            <Notice>{t('noActiveCV')}</Notice>
          )}
        </>
      </ResourceState>
      <Link className="text-link" to="/candidate/profile">
        {t('manageCV')}
      </Link>
    </Modal>
  );
}
function ReportModal({ job, onClose }) {
  const { t } = useTranslation();
  return (
    <Modal title="reportJob" onClose={onClose}>
      <p>{t('reportIntro')}</p>
      <ActionForm
        submit="sendReport"
        successMessage="reportSent"
        onSubmit={(values) => api(`/jobs/${job.id}/reports`, { method: 'POST', body: values })}
      >
        {({ errors }) => (
          <>
            <EnumSelect
              name="reason"
              values={['spam', 'scam', 'inappropriate', 'other']}
              empty="reason"
              required
              error={errors.reason}
            />
            <Field
              name="description"
              label="reportDescription"
              as="textarea"
              rows={4}
              maxLength={3000}
            />
          </>
        )}
      </ActionForm>
    </Modal>
  );
}
export function JobDetail() {
  const { id } = useParams();
  const job = useResource(`/jobs/${id}`);
  const { user } = useAuth();
  const { t } = useTranslation();
  const format = useFormat();
  const catalogs = useCatalogs();
  const [modal, setModal] = useState(null);
  const [applied, setApplied] = useState(false);
  const [isSaved, setSaved] = useState(false);
  const savedJobs = useResource(user?.role === 'candidate' ? '/me/saved-jobs?pageSize=50' : null);
  const saved =
    isSaved ||
    (savedJobs.data || []).some((item) => (item.jobId || item.id || item.job?.id) === id);
  const item = job.data;
  const city = catalogs.data?.cities?.find((city) => city.id === item?.cityId);
  const category = catalogs.data?.categories?.find((category) => category.id === item?.categoryId);
  return (
    <div className="detail-page">
      <Link className="back-link" to="/jobs">
        <ArrowLeft size={18} />
        {t('searchJobs')}
      </Link>
      <ResourceState resource={job}>
        <>
          {item && (
            <>
              <div className="job-detail-heading">
                <div className="company-monogram large" aria-hidden="true">
                  {item.company?.name?.slice(0, 1) || <Briefcase size={28} />}
                </div>
                <div>
                  <Link className="company-link" to={`/companies/${item.company?.id}`}>
                    {item.company?.name}
                  </Link>
                  <h1>{item.title}</h1>
                  <div className="job-meta">
                    <span>
                      <MapPin size={17} />
                      {format.catalog(city) || t(item.workMode)}
                    </span>
                    <span>{t(item.employmentType)}</span>
                    <span>{t(item.workMode)}</span>
                  </div>
                </div>
              </div>
              <div className="detail-layout">
                <div className="detail-main">
                  <div className="job-facts">
                    <div>
                      <span>{t('salary')}</span>
                      <strong>{format.salary(item)}</strong>
                    </div>
                    <div>
                      <span>{t('experience')}</span>
                      <strong>
                        {format.number(item.requiredExperience ?? 0)} {t('experienceYears')}
                      </strong>
                    </div>
                    <div>
                      <span>{t('deadline')}</span>
                      <strong>{format.date(item.deadline)}</strong>
                    </div>
                  </div>
                  {[
                    ['description', 'description'],
                    ['requirements', 'requirements'],
                    ['benefits', 'benefits'],
                  ].map(([key, label]) => (
                    <section className="prose-section" key={key}>
                      <h2>{t(label)}</h2>
                      <p className="preserve-lines">{item[key] || t('notProvided')}</p>
                    </section>
                  ))}
                  <section className="prose-section">
                    <h2>{t('jobLocation')}</h2>
                    <p>{item.address || t('noLocation')}</p>
                    {item.lat != null && item.lng != null ? (
                      <MapView jobs={[item]} selected={item} />
                    ) : (
                      <p className="field-hint">{t('remoteHelp')}</p>
                    )}
                  </section>
                </div>
                <aside className="detail-aside">
                  <div className="application-panel">
                    <h2>{t('apply')}</h2>
                    <p className="field-hint">
                      {t('deadline')}: {format.date(item.deadline)}
                    </p>
                    {applied ? (
                      <Notice success="applied" />
                    ) : !user ? (
                      <Link
                        className="button primary full-width"
                        to={`/login?next=${encodeURIComponent(`/jobs/${id}`)}`}
                      >
                        {t('loginToApply')}
                      </Link>
                    ) : user.role === 'candidate' ? (
                      <button
                        className="button primary full-width"
                        disabled={!item.canApply}
                        onClick={() => setModal('apply')}
                      >
                        {t(item.canApply ? 'apply' : 'cannotApply')}
                      </button>
                    ) : (
                      <p className="field-hint">{t('candidateOnly')}</p>
                    )}
                    {user?.role === 'candidate' && (
                      <MutationButton
                        className="button secondary full-width"
                        onClick={async () => {
                          await api(`/me/saved-jobs/${id}`, { method: saved ? 'DELETE' : 'PUT' });
                          setSaved(!saved);
                          savedJobs.reload();
                        }}
                      >
                        <BookmarkSimple weight={saved ? 'fill' : 'regular'} size={19} />
                        {t(saved ? 'saved' : 'saveJob')}
                      </MutationButton>
                    )}
                    {user?.role === 'candidate' && (
                      <button className="text-button" onClick={() => setModal('report')}>
                        <Flag size={16} />
                        {t('reportJob')}
                      </button>
                    )}
                  </div>
                  <section className="company-panel">
                    <h2>{t('aboutCompany')}</h2>
                    <Link className="company-link" to={`/companies/${item.company?.id}`}>
                      {item.company?.name}
                    </Link>
                    <p className="preserve-lines">{item.company?.description}</p>
                    {item.company?.website && (
                      <a
                        className="text-link"
                        href={item.company.website}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t('website')}
                        <ArrowSquareOut size={15} />
                      </a>
                    )}
                    <dl className="compact-facts">
                      <dt>{t('category')}</dt>
                      <dd>{format.catalog(category) || t('notProvided')}</dd>
                      <dt>{t('publishedAt')}</dt>
                      <dd>{format.date(item.publishedAt)}</dd>
                    </dl>
                  </section>
                </aside>
              </div>
            </>
          )}
          {modal === 'apply' && (
            <ApplyModal
              job={item}
              onClose={() => setModal(null)}
              onSuccess={() => {
                setModal(null);
                setApplied(true);
              }}
            />
          )}
          {modal === 'report' && <ReportModal job={item} onClose={() => setModal(null)} />}
        </>
      </ResourceState>
    </div>
  );
}
export function CompanyDetail() {
  const { id } = useParams();
  const resource = useResource(`/companies/${id}`);
  const { t } = useTranslation();
  const company = resource.data;
  return (
    <div className="detail-page">
      <Link className="back-link" to="/jobs">
        <ArrowLeft size={18} />
        {t('searchJobs')}
      </Link>
      <ResourceState resource={resource}>
        <>
          {company && (
            <>
              <div className="company-detail-heading">
                <div className="company-monogram large" aria-hidden="true">
                  {company.name?.slice(0, 1)}
                </div>
                <div>
                  <h1>{company.name}</h1>
                  <p>{company.contactEmail}</p>
                </div>
              </div>
              <section className="prose-section">
                <h2>{t('aboutCompany')}</h2>
                <p className="preserve-lines">{company.description}</p>
                {company.website && (
                  <a className="text-link" href={company.website} target="_blank" rel="noreferrer">
                    {company.website}
                    <ArrowSquareOut size={16} />
                  </a>
                )}
              </section>
              <section className="prose-section">
                <h2>{t('companyJobs')}</h2>
                {(company.jobs || []).length ? (
                  (company.jobs || []).map((job) => (
                    <JobRow job={{ ...job, company }} key={job.id} />
                  ))
                ) : (
                  <p className="field-hint">{t('emptyJobs')}</p>
                )}
              </section>
            </>
          )}
        </>
      </ResourceState>
    </div>
  );
}
export function AuthPage({ register = false }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeAuthNext(params.get('next'));
  const continuingApplication = isJobNext(next);
  const [values, setValues] = useState({ name: '', email: '', password: '', role: 'candidate' });
  const change = (event) =>
    setValues((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  return (
    <div className="auth-page">
      <div className="auth-form-panel">
        <PageHeader
          title={register ? 'register' : 'login'}
          intro={
            continuingApplication
              ? register
                ? 'registerApplyIntro'
                : 'loginApplyIntro'
              : register
                ? 'registerIntro'
                : 'loginIntro'
          }
        />
        <Notice success={params.get('changed') === '1' && 'passwordChanged'} />
        <ActionForm
          submit={register ? 'register' : 'login'}
          successMessage={null}
          onSubmit={(values) =>
            auth.login(
              register ? values : { email: values.email, password: values.password },
              register,
            )
          }
          onSuccess={(user) => {
            navigate(authSuccessPath(user, next));
          }}
        >
          {({ errors }) => (
            <>
              {register && (
                <>
                  <Field
                    name="name"
                    required
                    autoComplete="name"
                    maxLength={120}
                    value={values.name}
                    onChange={change}
                    error={errors.name}
                  />
                  <EnumSelect
                    name="role"
                    values={['candidate', 'employer']}
                    empty={null}
                    value={values.role}
                    onChange={change}
                  />
                </>
              )}
              <Field
                name="email"
                type="email"
                required
                autoComplete="email"
                maxLength={254}
                value={values.email}
                onChange={change}
                error={errors.email}
              />
              <Field
                name="password"
                type="password"
                required
                autoComplete={register ? 'new-password' : 'current-password'}
                minLength={12}
                maxLength={128}
                hint={register ? 'passwordLength' : undefined}
                value={values.password}
                onChange={change}
                error={errors.password}
              />
            </>
          )}
        </ActionForm>
        <p className="auth-switch">
          {t(register ? 'hasAccount' : 'noAccount')}{' '}
          <Link to={authSwitchPath(register, next)}>{t(register ? 'login' : 'register')}</Link>
        </p>
      </div>
      <DemoCredentials />
    </div>
  );
}

const demoAccounts = [
  ['candidate', 'candidate@demo.local'],
  ['employer', 'employer@demo.local'],
  ['admin', 'admin@demo.local'],
];
const demoPassword = 'DemoPassword123!';
const demoRoleLabels = {
  candidate: 'demoCandidateRole',
  employer: 'demoEmployerRole',
  admin: 'demoAdminRole',
};

function DemoCredentials() {
  const { t } = useTranslation();
  const [copyFeedback, setCopyFeedback] = useState(null);
  const [copyPending, setCopyPending] = useState(false);
  const copy = async (value, role) => {
    setCopyPending(true);
    setCopyFeedback(null);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      setCopyFeedback({ key: role ? 'demoEmailCopied' : 'demoPasswordCopied', role });
    } catch {
      setCopyFeedback({ key: 'demoCopyFailed', error: true });
    } finally {
      setCopyPending(false);
    }
  };
  return (
    <aside className="demo-panel">
      <Briefcase size={30} aria-hidden="true" />
      <h2>{t('demoCredentials')}</h2>
      <p className="field-hint">{t('demo')}</p>
      <p>{t('demoAccountHelp')}</p>
      <dl className="demo-accounts">
        {demoAccounts.map(([role, email]) => (
          <div className="demo-account" key={role}>
            <dt>{t(demoRoleLabels[role])}</dt>
            <dd>
              <span className="demo-email">{email}</span>
              <button
                type="button"
                className="button secondary demo-copy-button"
                aria-label={t('copyEmailFor', { role: t(demoRoleLabels[role]) })}
                disabled={copyPending}
                onClick={() => copy(email, role)}
              >
                <Copy size={16} aria-hidden="true" />
                {t('copyEmail')}
              </button>
            </dd>
          </div>
        ))}
      </dl>
      <div className="demo-password">
        <span className="demo-password-label">{t('password')}</span>
        <div className="demo-password-details">
          <strong className="demo-password-value">{demoPassword}</strong>
          <button
            type="button"
            className="button secondary demo-copy-button"
            disabled={copyPending}
            onClick={() => copy(demoPassword)}
          >
            <Copy size={16} aria-hidden="true" />
            {t('copyPassword')}
          </button>
        </div>
      </div>
      <p
        className={`demo-copy-status${copyFeedback?.error ? ' error' : ''}`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {copyFeedback &&
          t(copyFeedback.key, {
            role: copyFeedback.role ? t(demoRoleLabels[copyFeedback.role]) : '',
          })}
      </p>
    </aside>
  );
}
export function PasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();
  return (
    <div className="narrow-page">
      <PageHeader title="changePassword" intro="passwordHelp" />
      <ActionForm
        onSubmit={async (values) => {
          const result = await api('/me/password', { method: 'PATCH', body: values });
          auth.setUser(null);
          await refreshCsrf();
          return result;
        }}
        onSuccess={() => navigate('/login?changed=1')}
        submit="changePassword"
        successMessage={null}
      >
        {({ errors }) => (
          <>
            <Field
              name="currentPassword"
              type="password"
              required
              autoComplete="current-password"
              error={errors.currentPassword}
            />
            <Field
              name="newPassword"
              type="password"
              required
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              error={errors.newPassword}
              hint="passwordLength"
            />
          </>
        )}
      </ActionForm>
    </div>
  );
}
export function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="empty-state">
      <h1>{t('notFound')}</h1>
      <p>{t('notFoundHelp')}</p>
      <Link className="button primary" to="/jobs">
        {t('goSearch')}
      </Link>
    </div>
  );
}
