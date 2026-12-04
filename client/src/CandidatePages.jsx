import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  DownloadSimple,
  Archive,
  ArrowCounterClockwise,
  ArrowLeft,
  FilePdf,
} from '@phosphor-icons/react';
import { api, queryString } from './api.js';
import { SkillsEditor, SkillsList } from './Skills.jsx';
import { CvPreviewButton } from './CvPreviewButton.jsx';
import { UnsavedChanges } from './UnsavedChanges.jsx';
import {
  ActionForm,
  Badge,
  DownloadButton,
  Empty,
  EnumSelect,
  Field,
  JobRow,
  JobSnapshot,
  Modal,
  MutationButton,
  Notice,
  PageHeader,
  Pagination,
  ResourceState,
  Workspace,
  useFormat,
  useResource,
} from './shared.jsx';

const profileFields = ['name', 'phone', 'bio', 'education', 'experience'];

export function ProfilePage() {
  const profile = useResource('/me/profile');
  const cvs = useResource('/me/cvs');
  const { t } = useTranslation();
  const { date, number } = useFormat();
  const [savedProfile, setSavedProfile] = useState(null);
  const [edits, setEdits] = useState({});
  const [skillDraft, setSkillDraft] = useState('');
  const [fileSelected, setFileSelected] = useState(false);
  const [cvFeedback, setCvFeedback] = useState(false);
  const baseline = savedProfile ?? profile.data;
  const draft = { ...baseline, ...edits };
  const skills = draft.skills ?? [];
  const dirty = Boolean(
    fileSelected ||
    skillDraft.trim() ||
    profileFields.some((name) => (draft[name] ?? '') !== (baseline?.[name] ?? '')) ||
    JSON.stringify(skills) !== JSON.stringify(baseline?.skills ?? []),
  );
  const changeField = ({ target: { name, value } }) =>
    setEdits((previous) => ({ ...previous, [name]: value }));
  const usedBytes = (cvs.data || []).reduce((sum, cv) => sum + cv.size, 0);
  const usedMiB = usedBytes / 1048576;
  const quotaSize =
    usedMiB > 0 && usedMiB < 0.1 ? `<${number(0.1)}` : number(Number(usedMiB.toFixed(1)));
  return (
    <Workspace role="candidate">
      <UnsavedChanges dirty={dirty} />
      <PageHeader title="profile" intro="profileIntro" />
      <div className="profile-layout">
        <section className="profile-editor">
          <h2>{t('profileDetails')}</h2>
          <ResourceState resource={profile}>
            <ActionForm
              onSubmit={(values) =>
                api('/me/profile', { method: 'PATCH', body: { ...values, skills } })
              }
              onSuccess={({ data }) => {
                setSavedProfile(data);
                setEdits({});
                setSkillDraft('');
              }}
              validate={(values) => (values.skills?.trim() ? { skills: 'SKILLS_PENDING' } : {})}
            >
              {({ errors }) => (
                <>
                  <div className="form-grid">
                    <Field
                      name="name"
                      required
                      value={draft.name ?? ''}
                      onChange={changeField}
                      autoComplete="name"
                      maxLength={120}
                      error={errors.name}
                    />
                    <Field
                      name="phone"
                      value={draft.phone ?? ''}
                      onChange={changeField}
                      type="tel"
                      autoComplete="tel"
                      maxLength={40}
                      error={errors.phone}
                    />
                  </div>
                  <SkillsEditor
                    skills={skills}
                    onChange={(skills) => setEdits((previous) => ({ ...previous, skills }))}
                    draft={skillDraft}
                    onDraftChange={setSkillDraft}
                    error={
                      errors.skills ||
                      Object.entries(errors).find(([key]) => key.startsWith('skills.'))?.[1]
                    }
                  />
                  <Field
                    name="bio"
                    as="textarea"
                    rows={4}
                    maxLength={3000}
                    value={draft.bio ?? ''}
                    onChange={changeField}
                    error={errors.bio}
                  />
                  <Field
                    name="education"
                    as="textarea"
                    rows={4}
                    maxLength={6000}
                    value={draft.education ?? ''}
                    onChange={changeField}
                    error={errors.education}
                  />
                  <Field
                    name="experience"
                    label="experienceDetails"
                    as="textarea"
                    rows={5}
                    maxLength={6000}
                    value={draft.experience ?? ''}
                    onChange={changeField}
                    error={errors.experience}
                  />
                </>
              )}
            </ActionForm>
          </ResourceState>
        </section>
        <section className="cv-section">
          <h2>{t('cvs')}</h2>
          <p className="field-hint">{t('cvHelp')}</p>
          {cvs.data && (
            <p className="cv-quota">
              {t('cvQuota', {
                count: cvs.data.length,
                size: quotaSize,
              })}
            </p>
          )}
          <ActionForm
            className="upload-form"
            submit="uploadCV"
            onSubmit={async (_, form) => {
              const result = await api('/me/cvs', { method: 'POST', body: new FormData(form) });
              form.reset();
              setFileSelected(false);
              return result;
            }}
            validate={(_, form) => {
              const file = form.elements.file.files?.[0];
              return !file ||
                !file.name.toLowerCase().endsWith('.pdf') ||
                file.size > 5 * 1024 * 1024
                ? { file: 'invalidFile' }
                : {};
            }}
            onSuccess={cvs.reload}
          >
            {({ errors }) => (
              <Field
                name="file"
                label="cvFile"
                type="file"
                accept="application/pdf,.pdf"
                required
                onChange={(event) => setFileSelected(Boolean(event.target.files?.length))}
                error={errors.file}
              />
            )}
          </ActionForm>
          {cvFeedback && <Notice success="cvRestored" />}
          <ResourceState resource={cvs} emptyTitle="emptyCV" emptyHelp="emptyCVHelp">
            <div className="cv-list">
              {(cvs.data || []).map((cv) => (
                <article className="cv-item" key={cv.id}>
                  <FilePdf size={27} />
                  <div>
                    <h3>{cv.originalName}</h3>
                    <p>
                      {date(cv.createdAt)} · {number(Math.ceil(cv.size / 1024))} KB
                    </p>
                    <Badge status={cv.archived ? 'archived' : 'activeCV'} />
                    <div className="row-actions">
                      <CvPreviewButton
                        path={`/me/cvs/${cv.id}/download`}
                        filename={cv.originalName}
                      />
                      <DownloadButton path={`/me/cvs/${cv.id}/download`} filename={cv.originalName}>
                        <DownloadSimple size={16} />
                        {t('download')}
                      </DownloadButton>
                      <MutationButton
                        className="text-button"
                        onClick={() =>
                          api(`/me/cvs/${cv.id}/archive`, {
                            method: 'PATCH',
                            body: { archived: !cv.archived },
                          })
                        }
                        onSuccess={() => {
                          setCvFeedback(cv.archived);
                          cvs.reload();
                        }}
                      >
                        {cv.archived ? <ArrowCounterClockwise size={16} /> : <Archive size={16} />}
                        {t(cv.archived ? 'restoreCV' : 'archive')}
                      </MutationButton>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </ResourceState>
          <p className="field-hint">{t('archiveHelp')}</p>
        </section>
      </div>
    </Workspace>
  );
}
export function SavedPage() {
  const [params, setParams] = useSearchParams();
  const resource = useResource(`/me/saved-jobs?page=${params.get('page') || 1}`);
  return (
    <Workspace role="candidate">
      <PageHeader title="savedJobs" intro="savedIntro" />
      <ResourceState resource={resource} emptyTitle="emptySaved" emptyHelp="emptySavedHelp">
        <div className="saved-list">
          {(resource.data || []).map((item) => {
            const job = item.job || item;
            return (
              <JobRow
                key={job.id || item.jobId}
                job={{ ...job, id: job.id || item.jobId }}
                onUnsave={async () => {
                  await api(`/me/saved-jobs/${job.id || item.jobId}`, { method: 'DELETE' });
                  resource.reload();
                }}
              />
            );
          })}
        </div>
      </ResourceState>
      <Pagination meta={resource.meta} onPage={(page) => setParams({ page })} />
    </Workspace>
  );
}
export const applicationTitle = (app) =>
  app.jobSnapshot?.title || app.jobTitle || app.job?.title || app.title || app.jobId;
export const applicationCompany = (app) =>
  app.jobSnapshot?.company?.name ||
  app.jobSnapshot?.companyName ||
  app.companyName ||
  app.company?.name ||
  '';

function ApplicantJobFilter({ value, onChange }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const jobs = useResource(`/employer/jobs?pageSize=50&page=${page}`);
  const options = jobs.data ?? [];
  const onPage = options.some((job) => job.id === value);
  const selected = useResource(
    value && !onPage ? `/employer/jobs/${encodeURIComponent(value)}` : null,
  );
  const selectedTitle = selected.data?.id === value ? selected.data.title || t('draft') : null;

  return (
    <div className="applicant-job-filter">
      <Field name="jobId" label="manageJobs" as="select" value={value} onChange={onChange}>
        <option value="">{t('all')}</option>
        {value && !onPage && (
          <option value={value}>
            {selectedTitle || t(selected.error ? 'jobFilterUnavailable' : 'loading')}
          </option>
        )}
        {options.map((job) => (
          <option value={job.id} key={job.id}>
            {job.title || t('draft')}
          </option>
        ))}
      </Field>
      {jobs.loading && (
        <p className="field-hint" role="status">
          {t('loading')}
        </p>
      )}
      {jobs.error && (
        <>
          <Notice error={jobs.error} />
          <button type="button" className="text-button" onClick={jobs.reload}>
            {t('retry')}
          </button>
        </>
      )}
      <Pagination
        meta={jobs.meta}
        onPage={setPage}
        label="jobFilterPages"
        compact
        disabled={jobs.loading || jobs.meta?.page !== page}
      />
    </div>
  );
}

export function ApplicationsPage({ employer = false }) {
  const { t } = useTranslation();
  const { date } = useFormat();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const [candidateSearch, setCandidateSearch] = useState(q);
  useEffect(() => setCandidateSearch(q), [q]);
  const resource = useResource(
    `${employer ? '/employer' : '/me'}/applications?${params.toString()}`,
  );
  const role = employer ? 'employer' : 'candidate';
  const applyFilter = (name, value) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(name, value);
      else next.delete(name);
      next.set('page', '1');
      return next;
    });
  const filter = ({ target: { name, value } }) => applyFilter(name, value);
  const search = params.toString();
  const detailLink = (id) => ({
    pathname: `/${role}/applications/${id}`,
    search: search ? `?${search}` : '',
  });
  return (
    <Workspace role={role}>
      <PageHeader
        title={employer ? 'candidates' : 'applications'}
        intro={employer ? 'employerApplicationsIntro' : 'applicationsIntro'}
      />
      {employer && (
        <form
          className="applicant-search"
          onSubmit={(event) => {
            event.preventDefault();
            applyFilter('q', candidateSearch.trim());
          }}
        >
          <Field
            name="q"
            label="searchApplicants"
            type="search"
            value={candidateSearch}
            maxLength={120}
            onChange={(event) => setCandidateSearch(event.target.value)}
          />
          <button type="submit" className="button primary">
            {t('search')}
          </button>
          {q && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                setCandidateSearch('');
                applyFilter('q', '');
              }}
            >
              {t('clearApplicantSearch')}
            </button>
          )}
        </form>
      )}
      <div className="list-toolbar">
        {employer && <ApplicantJobFilter value={params.get('jobId') || ''} onChange={filter} />}
        <EnumSelect
          name="status"
          values={[
            'submitted',
            'reviewing',
            'interview_invited',
            'accepted',
            'rejected',
            'withdrawn',
          ]}
          value={params.get('status') || ''}
          onChange={filter}
        />
      </div>
      <ResourceState
        resource={resource}
        emptyTitle={q && employer ? 'noApplicantMatches' : 'emptyApplications'}
        emptyHelp={
          q && employer
            ? 'noApplicantMatchesHelp'
            : employer
              ? 'emptyHelp'
              : 'emptyApplicationsHelp'
        }
      >
        <div className="application-list">
          {(resource.data || []).map((app) => (
            <article className="application-row" key={app.id}>
              <div>
                <Link className="job-title" to={detailLink(app.id)}>
                  {employer && app.status !== 'withdrawn'
                    ? app.candidateSnapshot?.name || t('candidateName')
                    : applicationTitle(app)}
                </Link>
                <p>
                  {employer
                    ? app.status === 'withdrawn'
                      ? t('withdrawnPrivacy')
                      : applicationTitle(app)
                    : applicationCompany(app)}
                </p>
                {employer && app.status !== 'withdrawn' && (
                  <SkillsList skills={app.candidateSnapshot?.skills || []} limit={3} />
                )}
                <span className="field-hint">
                  {t('submittedAt')}: {date(app.createdAt)}
                </span>
              </div>
              <div className="application-row-state">
                <Badge status={app.status} />
                <Link className="text-link" to={detailLink(app.id)}>
                  {t('detail')}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </ResourceState>
      <Pagination
        meta={resource.meta}
        onPage={(page) =>
          setParams((previous) => {
            previous.set('page', String(page));
            return previous;
          })
        }
      />
    </Workspace>
  );
}
const nextStatuses = {
  submitted: ['reviewing', 'rejected'],
  reviewing: ['interview_invited', 'accepted', 'rejected'],
  interview_invited: ['accepted', 'rejected'],
};
export function ApplicationDetail({ employer = false }) {
  const { id } = useParams();
  const [returnParams] = useSearchParams();
  const resource = useResource(`${employer ? '/employer' : '/me'}/applications/${id}`);
  const { t } = useTranslation();
  const { date } = useFormat();
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState('');
  const role = employer ? 'employer' : 'candidate';
  const app = resource.data;
  return (
    <Workspace role={role}>
      <Link
        className="back-link"
        to={{ pathname: `/${role}/applications`, search: returnParams.toString() }}
      >
        <ArrowLeft size={17} />
        {t(employer ? 'candidates' : 'applications')}
      </Link>
      <PageHeader title="applicationDetail" />
      <ResourceState resource={resource}>
        <>
          {app && (
            <>
              <div className="application-detail-summary">
                <div>
                  <h2>{applicationTitle(app)}</h2>
                  <p>{applicationCompany(app)}</p>
                  <p className="field-hint">
                    {t('submittedAt')}: {date(app.createdAt)}
                  </p>
                </div>
                <Badge status={app.status} />
              </div>
              {employer && app.status === 'withdrawn' ? (
                <Notice>{t('withdrawnPrivacy')}</Notice>
              ) : (
                <div className="application-detail-grid">
                  <section>
                    <div className="candidate-overview">
                      <h2>{app.candidateSnapshot?.name || t('candidateName')}</h2>
                      <h3>{t('skills')}</h3>
                      <SkillsList skills={app.candidateSnapshot?.skills || []} />
                      <div className="cv-review-actions">
                        <CvPreviewButton
                          path={
                            employer
                              ? `/employer/applications/${app.id}/cv`
                              : `/me/cvs/${app.cvId || app.cv?.id}/download`
                          }
                          filename={app.cv?.originalName}
                        />
                        <DownloadButton
                          path={
                            employer
                              ? `/employer/applications/${app.id}/cv`
                              : `/me/cvs/${app.cvId || app.cv?.id}/download`
                          }
                          filename={app.cv?.originalName}
                        >
                          <DownloadSimple size={17} />
                          {t('download')}
                        </DownloadButton>
                      </div>
                      <p className="field-hint">{app.cv?.originalName || t('sentCV')}</p>
                    </div>
                    <h2>{t('profileSnapshot')}</h2>
                    <dl className="profile-facts">
                      {[
                        ['name', 'name'],
                        ['email', 'email'],
                        ['phone', 'phone'],
                        ['bio', 'bio'],
                        ['education', 'education'],
                        ['experience', 'experienceDetails'],
                      ].map(([key, label]) => (
                        <div key={key}>
                          <dt>{t(label)}</dt>
                          <dd className="preserve-lines">
                            {app.candidateSnapshot?.[key] || t('notProvided')}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <h2>{t('coverLetter')}</h2>
                    <p className="preserve-lines">{app.coverLetter || t('noNote')}</p>
                  </section>
                  <section className="application-history">
                    <h2>{t('applicationHistory')}</h2>
                    <ol className="timeline">
                      {(app.events || []).map((event, index) => (
                        <li key={event.id || index}>
                          <Badge status={event.toStatus || event.status} />
                          <time>{date(event.createdAt)}</time>
                          <p className="preserve-lines">{event.note || t('noNote')}</p>
                        </li>
                      ))}
                    </ol>
                    {employer ? (
                      nextStatuses[app.status]?.length ? (
                        <div className="status-update">
                          <h2>{t('updateStatus')}</h2>
                          <p className="field-hint">{t('noteHelp')}</p>
                          <ActionForm
                            key={app.status}
                            submit="updateStatus"
                            onSubmit={(values) =>
                              api(`/employer/applications/${app.id}/status`, {
                                method: 'PATCH',
                                body: { ...values, expectedStatus: app.status },
                              })
                            }
                            onSuccess={() => {
                              setSelectedStatus('');
                              resource.reload();
                            }}
                          >
                            {({ errors }) => (
                              <>
                                <EnumSelect
                                  name="status"
                                  values={nextStatuses[app.status]}
                                  empty="status"
                                  required
                                  error={errors.status}
                                  value={selectedStatus}
                                  onChange={(event) => setSelectedStatus(event.target.value)}
                                />
                                <Field
                                  name="note"
                                  as="textarea"
                                  rows={4}
                                  maxLength={3000}
                                  required={selectedStatus === 'interview_invited'}
                                  error={errors.note}
                                />
                              </>
                            )}
                          </ActionForm>
                          <button className="text-button" onClick={resource.reload}>
                            {t('retry')}
                          </button>
                        </div>
                      ) : (
                        <p className="field-hint">{t('finalStatus')}</p>
                      )
                    ) : (
                      ['submitted', 'reviewing', 'interview_invited'].includes(app.status) && (
                        <button
                          className="button danger-outline"
                          onClick={() => setWithdrawOpen(true)}
                        >
                          {t('withdraw')}
                        </button>
                      )
                    )}
                  </section>
                </div>
              )}
              {!employer && (
                <>
                  <JobSnapshot job={app.jobSnapshot} />
                  <p className="field-hint">{t('profileIntro')}</p>
                </>
              )}
            </>
          )}
          {withdrawOpen && (
            <Modal title="withdraw" onClose={() => setWithdrawOpen(false)}>
              <p>{t('withdrawIntro')}</p>
              <Notice>{t('copiesNotice')}</Notice>
              <MutationButton
                className="button danger"
                onClick={() =>
                  api(`/me/applications/${id}/withdraw`, {
                    method: 'PATCH',
                    body: { expectedStatus: app.status },
                  })
                }
                onSuccess={() => {
                  setWithdrawOpen(false);
                  resource.reload();
                }}
              >
                {t('withdrawConfirm')}
              </MutationButton>
            </Modal>
          )}
        </>
      </ResourceState>
    </Workspace>
  );
}
