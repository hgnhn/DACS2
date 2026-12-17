import { CvCheck } from './CvCheck.jsx';
import { PhoneCheck } from './PhoneCheck.jsx';
import {
  cvIssues,
  extraSections,
  sectionLimits,
  validPhone,
  validMobile,
  normalizedPhone,
} from '../../shared/resume.js';
import History from './History.jsx';
import { Certificates, useCopy } from './Market.jsx';
import { ResumeTools, SourcePicker } from './ResumeTools.jsx';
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
  useAuth,
  useFormat,
  useResource,
} from './shared.jsx';

import { CvInput, validCv } from './CvInput.jsx';
const profileFields = [...extraSections, 'name', 'phone', 'bio', 'education', 'experience'];

function SuggestFromProfile({ source, disabled }) {
  const l = useCopy(),
    prefs = useResource('/me/talent-listing');
  const enabled = prefs.data?.recommendations && prefs.data?.use_profile_match;
  return (
    <div className="readback">
      <strong>{l('Gợi ý việc làm riêng cho bạn', 'Personal job suggestions')}</strong>
      <p>
        {source
          ? l(
              'Dùng nội dung CV mặc định, bỏ qua kỹ năng và thông tin của biểu mẫu cũ.',
              'Use your default CV and skip the saved form and its skills.',
            )
          : l(
              'Gợi ý dựa trên các mục đã lưu, gồm mục tiêu nghề nghiệp, kinh nghiệm, học vấn và hoạt động.',
              'Use saved details including goals, experience, education and volunteering.',
            )}{' '}
        {l(
          'Không công khai thêm thông tin. Bạn có thể tắt trong Hồ sơ chờ việc.',
          'These details stay private. Turn this off in Open to work.',
        )}
      </p>
      {enabled ? (
        <Link to="/candidate/opportunities">{l('Xem việc phù hợp', 'View recommended jobs')}</Link>
      ) : (
        <MutationButton
          className="text-button"
          type="button"
          disabled={disabled || prefs.loading}
          onClick={() =>
            api('/me/talent-listing', {
              method: 'PUT',
              body: {
                expectedSource: source || null,
                recommendations: true,
                useProfileMatch: true,
              },
            })
          }
          onSuccess={prefs.reload}
        >
          {source
            ? l('Dùng CV này để gợi ý việc', 'Use this CV for recommendations')
            : l('Dùng hồ sơ để gợi ý việc', 'Use my profile for recommendations')}
        </MutationButton>
      )}
    </div>
  );
}
export function ProfilePage() {
  const { user } = useAuth();
  const profile = useResource('/me/profile');
  const cvs = useResource('/me/cvs');
  const { t } = useTranslation();
  const { date, number } = useFormat();
  const [savedProfile, setSavedProfile] = useState(null);
  const [edits, setEdits] = useState({});
  const [skillDraft, setSkillDraft] = useState('');
  const [fileSelected, setFileSelected] = useState(false);
  const [cvFeedback, setCvFeedback] = useState(false);
  const [readId, setReadId] = useState(null);
  const reading = useResource(readId ? '/me/cvs/' + readId + '/fields' : null);
  const detected = reading.data?.cvId === readId ? reading.data : null;
  const baseline = savedProfile ?? profile.data;
  const draft = { ...baseline, ...edits };
  const blockedImport =
    detected &&
    (detected.truncated ||
      cvIssues(detected, { name: baseline?.name, email: user?.email }, baseline?.phone).blocked);
  const skills = draft.skills ?? [];
  const l = useCopy();
  const [tab, setTab] = useState(null);
  const [selected, setSelected] = useState();
  const [photo, setPhoto] = useState();
  const [verifiedNumber, setVerifiedNumber] = useState();
  const [phoneBusy, setPhoneBusy] = useState(false);
  const checkNumber = (phone) =>
    validMobile(phone) ? (
      <PhoneCheck
        number={normalizedPhone(phone)}
        mode={profile.data.smsMode}
        verified={normalizedPhone(phone) === (verifiedNumber ?? profile.data.verifiedPhone)}
        onVerified={setVerifiedNumber}
        busy={phoneBusy}
        setBusy={setPhoneBusy}
      />
    ) : (
      <p className="field-hint">
        {l(
          'Dùng số di động Việt Nam để nhận mã OTP trước khi nộp đơn.',
          'Use a Vietnamese mobile number to receive a verification code before applying.',
        )}
      </p>
    );
  const [layout, setLayout] = useState('basic');
  const source = selected === undefined ? baseline?.activeCvId : selected;
  const current = cvs.data?.find((c) => c.id === source);
  const file = tab ?? Boolean(source);
  const manualDirty = Boolean(
    draft.template !== baseline?.template ||
    skillDraft.trim() ||
    profileFields.some((name) => (draft[name] ?? '') !== (baseline?.[name] ?? '')) ||
    JSON.stringify(draft.history ?? []) !== JSON.stringify(baseline?.history ?? []) ||
    JSON.stringify(skills) !== JSON.stringify(baseline?.skills ?? []),
  );
  const changeField = ({ target: { name, value } }) =>
    setEdits((previous) => ({ ...previous, [name]: value }));
  const extraField = (name, errors, placeholder, rows) => (
    <Field
      key={name}
      name={name}
      label={name === 'location' ? 'locationResume' : name}
      value={draft[name] ?? ''}
      maxLength={sectionLimits[name]}
      onChange={changeField}
      error={errors[name]}
      placeholder={placeholder}
      as={rows ? 'textarea' : 'input'}
      rows={rows}
    />
  );
  const usedBytes = (cvs.data || []).reduce((sum, cv) => sum + cv.size, 0);
  const usedMiB = usedBytes / 1048576;
  const quotaSize =
    usedMiB > 0 && usedMiB < 0.1 ? `<${number(0.1)}` : number(Number(usedMiB.toFixed(1)));
  return (
    <Workspace role="candidate">
      <UnsavedChanges dirty={manualDirty || fileSelected} />
      <PageHeader title="profile" intro="profileIntro" />
      {baseline && (
        <SourcePicker
          file={file}
          active={
            source
              ? current?.archived
                ? null
                : true
              : baseline.phone?.trim() && baseline.skills?.length
                ? false
                : null
          }
          onChange={setTab}
        />
      )}
      <div className="profile-layout resume-layout">
        <section className="profile-editor" hidden={file}>
          <h2>{t('profileDetails')}</h2>
          {source && (
            <p className="field-hint">
              {l(
                'Lưu để dùng hồ sơ này thay cho CV đã tải lên.',
                'Save to use this profile in place of the uploaded CV.',
              )}
            </p>
          )}
          <ResourceState resource={profile}>
            <ActionForm
              submit={source ? 'saveAndUse' : 'save'}
              onSubmit={(values) =>
                api('/me/profile', {
                  method: 'PATCH',
                  body: {
                    ...values,
                    skills,
                    history: draft.history || [],
                    template: draft.template,
                  },
                })
              }
              onSuccess={({ data }) => {
                setSavedProfile(data);
                setSelected(null);
                setTab(false);
                setEdits({});
                setSkillDraft('');
              }}
              validate={(values) => ({
                ...(!validPhone(values.phone) ? { phone: 'invalidPhone' } : {}),
                ...(source && !values.phone?.trim() ? { phone: 'required' } : {}),
                ...(values.skills?.trim()
                  ? { skills: 'SKILLS_PENDING' }
                  : source && !skills.length
                    ? { skills: 'required' }
                    : {}),
                ...Object.fromEntries(
                  (draft.history || []).flatMap((r, i) =>
                    r.title.trim() ? [] : [[`history.${i}.title`, 'required']],
                  ),
                ),
              })}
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
                  <div className="profile-verification">
                    <strong>{l('Trước khi ứng tuyển', 'Before applying')}</strong>
                    <p>
                      {l('Email đã xác minh', 'Verified email')} · {user.email}
                    </p>
                    {checkNumber(draft.phone)}
                    <p>
                      {skills.length
                        ? manualDirty
                          ? l(
                              'Lưu thay đổi để dùng thông tin mới khi ứng tuyển.',
                              'Save changes to apply with your latest information.',
                            )
                          : l(
                              'Đã có kỹ năng. Các mục bổ sung bên dưới là tùy chọn.',
                              'Skills added. Additional sections below are optional.',
                            )
                        : l(
                            'Thêm ít nhất một kỹ năng rồi lưu hồ sơ. Ảnh và chứng chỉ là tùy chọn.',
                            'Add at least one skill and save your profile. A photo and certificates are optional.',
                          )}
                    </p>
                  </div>
                  <div className="form-grid">
                    {extraField(
                      'headline',
                      errors,
                      l('Ví dụ, kỹ thuật viên cây xanh', 'e.g. Landscape technician'),
                    )}
                    {extraField(
                      'location',
                      errors,
                      l('Quận, tỉnh hoặc thành phố', 'District or city'),
                    )}
                  </div>
                  {extraField('portfolio', errors, 'https://…')}
                  <Field
                    name="bio"
                    as="textarea"
                    rows={3}
                    maxLength={3000}
                    value={draft.bio ?? ''}
                    onChange={changeField}
                    error={errors.bio}
                    placeholder={l(
                      'Tóm tắt thế mạnh và một kết quả nổi bật bạn đã đạt được.',
                      'Summarize your strengths and a key result you achieved.',
                    )}
                  />
                  {extraField(
                    'objective',
                    errors,
                    l(
                      'Ví dụ, tôi muốn làm kỹ thuật viên cây xanh và học thêm về hệ thống tưới tự động.',
                      'For example, I want to work in landscape maintenance and learn automated irrigation.',
                    ),
                    2,
                  )}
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
                  <h2 className="cv-heading">
                    {l('Kinh nghiệm và học vấn', 'Work and education')}
                  </h2>
                  <p className="field-hint">
                    {l(
                      'Viết tóm tắt hoặc thêm từng mốc bên dưới. Cả hai phần đều xuất hiện trên CV.',
                      'Write a summary or add entries below. Both appear on the CV.',
                    )}
                  </p>
                  <Field
                    name="experience"
                    label="experienceDetails"
                    as="textarea"
                    rows={3}
                    maxLength={6000}
                    value={draft.experience ?? ''}
                    onChange={changeField}
                    error={errors.experience}
                    placeholder={l(
                      'Công việc đã làm và kết quả cụ thể',
                      'Responsibilities and outcomes',
                    )}
                  />
                  <Field
                    name="education"
                    as="textarea"
                    rows={3}
                    maxLength={6000}
                    value={draft.education ?? ''}
                    onChange={changeField}
                    error={errors.education}
                    placeholder={l(
                      'Trường, chuyên ngành và thời gian học',
                      'School, major and dates',
                    )}
                  />
                  <History
                    errors={errors}
                    rows={draft.history || []}
                    onChange={(history) => setEdits((previous) => ({ ...previous, history }))}
                  />
                  <h2 className="cv-heading">
                    {l('Dự án và năng lực bổ sung', 'Projects and qualifications')}
                  </h2>
                  <p className="field-hint">
                    {l(
                      'Các mục để trống sẽ được ẩn khi xuất CV.',
                      'Empty fields are left out of your CV.',
                    )}
                  </p>
                  {extraField(
                    'projects',
                    errors,
                    l(
                      'Tên dự án, vai trò, kết quả và liên kết nếu có',
                      'Project, role, outcome and link',
                    ),
                    3,
                  )}
                  {extraField(
                    'activities',
                    errors,
                    l(
                      'Câu lạc bộ, hoạt động cộng đồng, vai trò và kết quả bạn đóng góp',
                      'Clubs, community projects, your role and impact',
                    ),
                    3,
                  )}
                  {extraField('languages', errors, l('Ví dụ, tiếng Anh B2', 'e.g. English B2'))}
                  {extraField(
                    'credentials',
                    errors,
                    l('Tên chứng chỉ, đơn vị cấp và năm cấp', 'Title, issuer and year'),
                    2,
                  )}
                  <p className="field-hint">
                    {l(
                      'Chứng chỉ tự khai chưa được xác minh. Đính kèm minh chứng riêng khi ứng tuyển.',
                      'Self-reported qualifications are unverified. Attach evidence when applying.',
                    )}
                  </p>
                  {extraField(
                    'achievements',
                    errors,
                    l('Giải thưởng hoặc thành tích nổi bật', 'Awards and achievements'),
                    2,
                  )}
                </>
              )}
            </ActionForm>
          </ResourceState>
          {!file && !source && baseline && <SuggestFromProfile disabled={manualDirty} />}
        </section>
        <section hidden={!file} className="cv-section">
          <h2>{t('cvs')}</h2>
          <p className="field-hint">{t('cvHelp')}</p>
          <p className="field-hint cv-account">
            {l(
              'CV cần đọc được đủ trang, có họ tên và email khớp với tài khoản',
              'All pages must be readable. Name and email must match your account',
            )}{' '}
            ({baseline?.name} · {user?.email}).{' '}
            {l(
              'Dùng số di động đã xác minh bằng OTP. Nếu CV thiếu số, bạn có thể bổ sung lúc nộp đơn.',
              'Verify your mobile number by OTP. If missing from your CV, add it when applying.',
            )}
          </p>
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
              const result = await api('/me/cvs?use=1', {
                method: 'POST',
                body: new FormData(form),
              });
              form.reset();
              setFileSelected(false);
              return result;
            }}
            validate={(_, form) => {
              const file = form.elements.file.files?.[0];
              return !validCv(file) ? { file: 'invalidFile' } : {};
            }}
            onSuccess={({ data }) => {
              setSelected(data.id);
              setReadId(data.id);
              setTab(true);
              setCvFeedback(false);
              cvs.reload();
            }}
          >
            {({ errors }) => (
              <CvInput error={errors.file} onFile={(f) => setFileSelected(Boolean(f))} />
            )}
          </ActionForm>
          {readId && (
            <section className="readback" id="cv-readback" aria-live="polite">
              <strong>
                {l('Dữ liệu đọc từ CV', 'Extracted CV details')} ·{' '}
                {cvs.data?.find((c) => c.id === readId)?.originalName}
              </strong>
              {reading.loading ? (
                <p>{l('Đang đọc CV…', 'Reading CV…')}</p>
              ) : reading.error ? (
                <p>
                  {l(
                    'Chưa đọc được CV. Hãy thử lại, tải bản rõ hơn hoặc dùng biểu mẫu trước khi ứng tuyển.',
                    'Could not read the CV. Retry, upload a clearer copy or use the builder before applying.',
                  )}
                </p>
              ) : (
                detected && (
                  <>
                    <CvCheck result={detected} profile={baseline} />
                    {!blockedImport &&
                      (detected.fields.phone || baseline.phone) &&
                      checkNumber(detected.fields.phone || baseline.phone)}
                    {!blockedImport && (
                      <p className="field-hint">
                        {l(
                          'Bạn có thể dùng trực tiếp CV này khi đọc đủ trang. Nếu chuyển sang biểu mẫu, bản nháp mới chỉ dùng các mục đọc được và tên tài khoản. Hồ sơ cũ giữ nguyên đến khi bạn lưu.',
                          'Use this CV directly once all pages are read. Importing starts a clean draft with detected fields and the account name. Changes take effect on save.',
                        )}
                      </p>
                    )}
                    {!blockedImport &&
                      Object.keys(detected.fields).some((k) => !['name', 'email'].includes(k)) && (
                        <button
                          className="text-button"
                          disabled={manualDirty}
                          onClick={() => {
                            setEdits({
                              ...Object.fromEntries(
                                profileFields.map((key) => [key, detected.fields[key] ?? '']),
                              ),
                              name: baseline.name,
                              skills: detected.fields.skills || [],
                              history: [],
                            });
                            setTab(false);
                            window.scrollTo(0, 0);
                          }}
                        >
                          {l('Nhập vào bản nháp hồ sơ', 'Import into draft profile')}
                        </button>
                      )}
                  </>
                )
              )}
              <button type="button" className="text-button" onClick={() => setReadId(null)}>
                {t('close')}
              </button>
            </section>
          )}
          {file && current && !current.archived && (
            <SuggestFromProfile key={source} source={source} />
          )}
          {cvFeedback && <Notice success="cvRestored" />}
          <ResourceState resource={cvs} emptyTitle="emptyCV" emptyHelp="emptyCVHelp">
            <div className="cv-list">
              {[...(cvs.data || [])]
                .sort((a, b) => Number(b.id === source) - Number(a.id === source))
                .map((cv) => (
                  <article className="cv-item" key={cv.id}>
                    <FilePdf size={27} />
                    <div>
                      <h3>{cv.originalName}</h3>
                      <p>
                        {date(cv.createdAt)} · {number(Math.ceil(cv.size / 1024))} KB
                      </p>
                      {(cv.archived || source === cv.id) && (
                        <Badge status={cv.archived ? 'archived' : 'activeCV'} />
                      )}
                      <div className="row-actions">
                        {!cv.archived && source !== cv.id && (
                          <MutationButton
                            className="button primary small"
                            onClick={() =>
                              api('/me/profile/source', { method: 'PUT', body: { cvId: cv.id } })
                            }
                            onSuccess={() => {
                              setSelected(cv.id);
                              setCvFeedback(false);
                            }}
                          >
                            {l('Dùng CV này', 'Use this CV')}
                          </MutationButton>
                        )}
                        <CvPreviewButton
                          path={`/me/cvs/${cv.id}/download`}
                          filename={cv.originalName}
                        />
                        <DownloadButton
                          path={`/me/cvs/${cv.id}/download`}
                          filename={cv.originalName}
                        >
                          <DownloadSimple size={16} />
                          {t('download')}
                        </DownloadButton>
                        {!cv.archived && (
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => {
                              if (readId === cv.id) reading.reload();
                              else setReadId(cv.id);
                              requestAnimationFrame(() =>
                                document
                                  .getElementById('cv-readback')
                                  ?.scrollIntoView({ block: 'center' }),
                              );
                            }}
                          >
                            {l('Đọc thông tin', 'Read details')}
                          </button>
                        )}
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
                          {cv.archived ? (
                            <ArrowCounterClockwise size={16} />
                          ) : (
                            <Archive size={16} />
                          )}
                          {t(cv.archived ? 'restoreCV' : 'archive')}
                        </MutationButton>
                      </div>
                    </div>
                  </article>
                ))}
            </div>
          </ResourceState>
          <p className="field-hint">
            {manualDirty
              ? l(
                  'Lưu bản đang sửa trước khi nhập dữ liệu từ CV.',
                  'Save your draft before importing CV data.',
                )
              : t('archiveHelp')}
          </p>
        </section>
        {baseline && (
          <ResumeTools
            key={file ? source || 'upload' : 'manual'}
            file={file}
            cv={current}
            draft={draft}
            dirty={manualDirty}
            version={photo === undefined ? baseline.photoVersion : photo}
            onPhoto={setPhoto}
            template={file ? layout : draft.template}
            onTemplate={
              file ? setLayout : (template) => setEdits((prev) => ({ ...prev, template }))
            }
          />
        )}
      </div>
      <Certificates />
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
            'hired',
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
                {employer &&
                  app.status !== 'withdrawn' &&
                  (app.candidateSnapshot?.source !== 'upload' ||
                    !!app.candidateSnapshot?.skills?.length) && (
                    <SkillsList skills={app.candidateSnapshot?.skills || []} limit={3} />
                  )}
                <span className="field-hint">
                  {t('submittedAt')}: {date(app.createdAt)}
                  {!employer && app.viewedAt && ' · ' + t('application_viewed')}
                  {!employer && app.downloadedAt && ' · ' + t('cv_downloaded')}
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
  const [confirming, setConfirming] = useState(false);
  const app = resource.data;
  const activities = [...(app?.events || [])];
  if (app?.viewedAt)
    activities.push({ toStatus: 'application_viewed', createdAt: app.viewedAt, activity: true });
  if (app?.downloadedAt)
    activities.push({ toStatus: 'cv_downloaded', createdAt: app.downloadedAt, activity: true });
  activities.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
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
              {!employer && app.certificates?.map((c) => <p key={c.id}>{c.name}</p>)}
              {employer &&
                app.certificates?.map((c) => (
                  <DownloadButton
                    key={c.id}
                    path={'/employer/applications/' + app.id + '/certificates/' + c.id}
                    filename={c.name}
                  >
                    {c.name}
                  </DownloadButton>
                ))}
              {!app.cvId && app.status !== 'withdrawn' ? (
                <Notice>{t('redacted')}</Notice>
              ) : employer && app.status === 'withdrawn' ? (
                <Notice>{t('withdrawnPrivacy')}</Notice>
              ) : (
                <div className="application-detail-grid">
                  <section>
                    <div className="candidate-overview">
                      <h2>{app.candidateSnapshot?.name || t('candidateName')}</h2>
                      {app.candidateSnapshot?.source && (
                        <p className="field-hint">
                          {app.candidateSnapshot.source === 'upload'
                            ? t('sentCV')
                            : t('generatedCV')}
                        </p>
                      )}
                      {(app.candidateSnapshot?.source !== 'upload' ||
                        !!app.candidateSnapshot.skills?.length) && (
                        <>
                          <h3>{t('skills')}</h3>
                          <SkillsList skills={app.candidateSnapshot?.skills || []} />
                        </>
                      )}
                      {app.candidateSnapshot?.history?.map((entry, index) => (
                        <p key={index}>
                          {[entry.title, entry.organization, entry.period, entry.description]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      ))}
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
                    {app.candidateSnapshot?.source === 'upload' ? (
                      <>
                        <p>{app.candidateSnapshot.email}</p>
                        {app.candidateSnapshot.phone && <p>{app.candidateSnapshot.phone}</p>}
                      </>
                    ) : (
                      <>
                        <h2>{t('profileSnapshot')}</h2>
                        <dl className="profile-facts">
                          {[
                            ['name', 'name'],
                            ['email', 'email'],
                            ['phone', 'phone'],
                            ['bio', 'bio'],
                            ['education', 'education'],
                            ['experience', 'experienceDetails'],
                            ...extraSections
                              .filter((key) => app.candidateSnapshot?.[key])
                              .map((key) => [key, key === 'location' ? 'locationResume' : key]),
                          ].map(([key, label]) => (
                            <div key={key}>
                              <dt>{t(label)}</dt>
                              <dd className="preserve-lines">
                                {app.candidateSnapshot?.[key] || t('notProvided')}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </>
                    )}
                    {!!app.candidateSnapshot?.responses?.length && (
                      <>
                        <h2>{t('questions')}</h2>
                        <dl className="screening-responses">
                          {app.candidateSnapshot.responses.map(({ question, answer }, i) => (
                            <div key={i}>
                              <dt>{question}</dt>
                              <dd>{answer}</dd>
                            </div>
                          ))}
                        </dl>
                      </>
                    )}
                    <h2>{t('coverLetter')}</h2>
                    <p className="preserve-lines">{app.coverLetter || t('noNote')}</p>
                  </section>
                  <section className="application-history">
                    <h2>{t('applicationHistory')}</h2>
                    <ol className="timeline">
                      {activities.map((event, index) => (
                        <li key={event.id || index}>
                          <Badge status={event.toStatus || event.status} />
                          <time>{date(event.createdAt, true)}</time>
                          {!event.activity && (
                            <p className="preserve-lines">{event.note || t('noNote')}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                    {!employer && app.status === 'accepted' && (
                      <>
                        <button className="button primary" onClick={() => setConfirming(true)}>
                          {t('confirmHire')}
                        </button>
                        {confirming && (
                          <Modal title="confirmHire" onClose={() => setConfirming(false)}>
                            <p>{t('hireHint')}</p>
                            <MutationButton
                              className="button primary"
                              onClick={() =>
                                api('/me/applications/' + app.id + '/confirm', {
                                  method: 'PATCH',
                                  body: { expectedStatus: 'accepted' },
                                })
                              }
                              onSuccess={() => {
                                setConfirming(false);
                                resource.reload();
                              }}
                            >
                              {t('confirm')}
                            </MutationButton>
                          </Modal>
                        )}
                      </>
                    )}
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
                                // Bài 8 · Gửi cả trạng thái đã thấy khi mở đơn để phát hiện người khác vừa cập nhật.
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
