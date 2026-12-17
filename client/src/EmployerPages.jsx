import { CompanyImages } from './CompanyImages.jsx';
import { Checkout, CompanyCheck } from './Market.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, PencilSimple } from '@phosphor-icons/react';
import { api } from './api.js';
import {
  ActionForm,
  Badge,
  CatalogSelect,
  Empty,
  EnumSelect,
  Field,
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
import { LocationPicker } from './MapView.jsx';
import { UnsavedChanges } from './UnsavedChanges.jsx';

export function EmployerCompany() {
  const resource = useResource('/employer/company');
  const { t } = useTranslation();
  const noCompany = resource.error?.status === 404;
  const existing = resource.data;
  return (
    <Workspace role="employer">
      <PageHeader title="company" intro="companyHelp" />
      {resource.loading ? (
        <ResourceState resource={resource} />
      ) : resource.error && !noCompany ? (
        <ResourceState resource={resource} />
      ) : (
        <div className="company-editor">
          <CompanyImages company={existing} />
          {existing && <CompanyCheck company={existing} reload={resource.reload} />}
          <ActionForm
            onSubmit={(values) =>
              api('/employer/company', { method: existing ? 'PATCH' : 'POST', body: values })
            }
            onSuccess={resource.reload}
          >
            {({ errors }) => (
              <>
                <Field
                  name="name"
                  label="companyName"
                  defaultValue={existing?.name || ''}
                  required
                  minLength={2}
                  maxLength={160}
                  error={errors.name}
                />
                <Field
                  name="description"
                  label="companyDescription"
                  as="textarea"
                  rows={7}
                  defaultValue={existing?.description || ''}
                  required
                  maxLength={6000}
                  error={errors.description}
                />
                <div className="form-grid">
                  <Field
                    name="website"
                    type="url"
                    defaultValue={existing?.website || ''}
                    error={errors.website}
                  />
                  <Field
                    name="contactEmail"
                    type="email"
                    required
                    defaultValue={existing?.contactEmail || ''}
                    error={errors.contactEmail}
                  />
                  <Field
                    name="phone"
                    type="tel"
                    required
                    maxLength={30}
                    defaultValue={existing?.phone || ''}
                    error={errors.phone}
                  />
                </div>
              </>
            )}
          </ActionForm>
        </div>
      )}
    </Workspace>
  );
}
export function EmployerJobs() {
  const { t } = useTranslation();
  const { date } = useFormat();
  const [params, setParams] = useSearchParams();
  const resource = useResource(`/employer/jobs?${params.toString()}`);
  const [closing, setClosing] = useState(null);
  return (
    <Workspace role="employer">
      <PageHeader title="manageJobs" intro="employerJobsIntro">
        <Link to="/employer/jobs/new" className="button primary">
          <Plus size={19} />
          {t('newJob')}
        </Link>
      </PageHeader>
      <ResourceState resource={resource} emptyTitle="noJobsEmployer" emptyHelp="noJobsEmployerHelp">
        <div className="management-list">
          {(resource.data || []).map((job) => (
            <article className="management-row" key={job.id}>
              <div>
                <Link className="job-title" to={`/employer/jobs/${job.id}/edit`}>
                  {job.title || t('draft')}
                </Link>
                <p className="field-hint">
                  {t('deadline')}: {date(job.deadline)}
                </p>
                <div className="row-badges">
                  <Badge status={job.status} />
                  {job.hidden && <Badge status="hidden" />}
                </div>
                {job.hiddenReason && <Notice>{job.hiddenReason}</Notice>}
              </div>
              <div className="row-actions">
                <Link className="text-link" to={`/employer/jobs/${job.id}/edit`}>
                  <PencilSimple size={16} />
                  {t('edit')}
                </Link>
                <Link className="text-link" to={`/employer/applications?jobId=${job.id}`}>
                  {t('viewApplicants')}
                </Link>
                {job.status === 'draft' && (
                  <Checkout id={job.id} compact reload={resource.reload} />
                )}
                {job.status === 'published' && (
                  <button className="text-button danger-text" onClick={() => setClosing(job)}>
                    {t('closeJob')}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </ResourceState>
      <Pagination meta={resource.meta} onPage={(page) => setParams({ page })} />
      {closing && (
        <Modal title="closeJob" onClose={() => setClosing(null)}>
          <p>{t('closeJobHelp')}</p>
          <MutationButton
            className="button danger"
            onClick={() =>
              api(`/employer/jobs/${closing.id}/status`, {
                method: 'PATCH',
                body: { status: 'closed', expectedStatus: closing.status },
              })
            }
            onSuccess={() => {
              setClosing(null);
              resource.reload();
            }}
          >
            {t('confirmClose')}
          </MutationButton>
        </Modal>
      )}
    </Workspace>
  );
}
const emptyJob = {
  title: '',
  description: '',
  requirements: '',
  requiredSkills: '',
  questions: '',
  requiredCertificate: '',
  benefits: '',
  categoryId: '',
  cityId: '',
  employmentType: 'full_time',
  workMode: 'onsite',
  requiredExperience: '0',
  salaryMin: '',
  salaryMax: '',
  address: '',
  lat: null,
  lng: null,
  deadline: '',
};
const allowedFields = Object.keys(emptyJob);
const jobFormValues = (job) =>
  Object.fromEntries(
    allowedFields.map((key) => [
      key,
      key === 'questions'
        ? (job?.questions || []).join('\n')
        : key === 'requiredSkills'
          ? job?.requiredSkills?.join(', ') || ''
          : (job?.[key] ?? emptyJob[key]),
    ]),
  );

export function JobEditor() {
  const { id } = useParams();
  const resource = useResource(id ? `/employer/jobs/${id}` : null);
  const company = useResource('/employer/company');
  const [values, setValues] = useState(emptyJob);
  const [savedValues, setSavedValues] = useState(emptyJob);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const allowSavedNavigation = useRef(false);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (resource.data) {
      const current = jobFormValues(resource.data);
      setValues(current);
      setSavedValues(current);
    }
  }, [resource.data]);
  const change = (event) =>
    setValues((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  const point =
    values.lat != null && values.lng != null
      ? { lat: Number(values.lat), lng: Number(values.lng) }
      : null;
  const published = resource.data?.status === 'published';
  const dirty = allowedFields.some(
    (key) => String(values[key] ?? '') !== String(savedValues[key] ?? ''),
  );
  const questions = values.questions
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const validate = () => {
    const errors = {};
    if (questions.length > 5 || questions.some((q) => q.length > 240))
      errors.questions = 'questionLimit';
    if (
      (values.salaryMin === '') !== (values.salaryMax === '') ||
      (values.salaryMin !== '' && Number(values.salaryMin) > Number(values.salaryMax))
    )
      errors.salaryMin = 'invalidRange';
    if (published) {
      ['description', 'requirements', 'benefits', 'categoryId', 'deadline'].forEach((key) => {
        if (!values[key]) errors[key] = 'required';
      });
      if (values.workMode !== 'remote') {
        ['cityId', 'address'].forEach((key) => {
          if (!values[key]) errors[key] = 'required';
        });
        if (!point) errors.lat = 'required';
      }
    }
    return errors;
  };
  const editor = (
    <ActionForm
      submit={id ? 'save' : 'saveDraft'}
      validate={validate}
      onSubmit={async () => {
        const body = {
          ...values,
          questions,
          requiredSkills: values.requiredSkills
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean),
          categoryId: values.categoryId || null,
          cityId: values.cityId || null,
          deadline: values.deadline || null,
          requiredExperience: Number(values.requiredExperience || 0),
          salaryMin: values.salaryMin === '' ? null : Number(values.salaryMin),
          salaryMax: values.salaryMax === '' ? null : Number(values.salaryMax),
          lat: point?.lat ?? null,
          lng: point?.lng ?? null,
        };
        return api(id ? `/employer/jobs/${id}` : '/employer/jobs', {
          method: id ? 'PATCH' : 'POST',
          body,
        });
      }}
      onSuccess={(result) => {
        const saved = jobFormValues(result.data);
        setValues(saved);
        setSavedValues(saved);
        if (id) {
          resource.reload();
          return;
        }
        allowSavedNavigation.current = true;
        try {
          navigate(`/employer/jobs/${result.data.id}/edit`);
        } finally {
          allowSavedNavigation.current = false;
        }
      }}
    >
      {({ errors }) => (
        <>
          <section className="form-section">
            <h2>{t('jobContent')}</h2>
            <Field
              name="title"
              required
              maxLength={200}
              value={values.title}
              onChange={change}
              error={errors.title}
            />
            <Field
              name="description"
              as="textarea"
              rows={7}
              maxLength={16000}
              value={values.description}
              onChange={change}
              required={published}
              error={errors.description}
            />
            <Field
              name="requirements"
              as="textarea"
              rows={5}
              maxLength={12000}
              value={values.requirements}
              onChange={change}
              required={published}
              error={errors.requirements}
            />
            <Field name="requiredSkills" value={values.requiredSkills} onChange={change} />
            <Field
              name="questions"
              as="textarea"
              label="questions"
              hint="questionLimit"
              rows={3}
              value={values.questions}
              onChange={change}
              error={errors.questions}
            />
            <Field
              name="requiredCertificate"
              value={values.requiredCertificate}
              maxLength={160}
              onChange={change}
            />
            <Field
              name="benefits"
              as="textarea"
              rows={4}
              maxLength={8000}
              value={values.benefits}
              onChange={change}
              required={published}
              error={errors.benefits}
            />
          </section>
          <section className="form-section">
            <h2>{t('jobConditions')}</h2>
            <div className="form-grid">
              <CatalogSelect
                name="categoryId"
                label="category"
                list="categories"
                empty="category"
                value={values.categoryId}
                onChange={change}
                required={published}
                error={errors.categoryId}
              />
              <EnumSelect
                name="employmentType"
                values={['full_time', 'part_time', 'internship']}
                empty={null}
                value={values.employmentType}
                onChange={change}
              />
              <EnumSelect
                name="workMode"
                values={['onsite', 'hybrid', 'remote']}
                empty={null}
                value={values.workMode}
                onChange={change}
              />
              <Field
                name="requiredExperience"
                type="number"
                min="0"
                max="50"
                step="1"
                value={values.requiredExperience}
                onChange={change}
                error={errors.requiredExperience}
              />
              <Field
                name="salaryMin"
                type="number"
                min="0"
                max="1000000000"
                step="1"
                value={values.salaryMin}
                onChange={change}
                error={errors.salaryMin}
                hint="negotiable"
              />
              <Field
                name="salaryMax"
                type="number"
                min="0"
                max="1000000000"
                step="1"
                value={values.salaryMax}
                onChange={change}
                error={errors.salaryMax}
              />
              <Field
                name="deadline"
                type="date"
                value={values.deadline}
                onChange={change}
                required={published}
                error={errors.deadline}
              />
            </div>
          </section>
          <section className="form-section">
            <h2>{t('jobLocation')}</h2>
            <p className="field-hint">{t('locationHelp')}</p>
            <div className="form-grid">
              <CatalogSelect
                name="cityId"
                label="city"
                list="cities"
                empty="city"
                value={values.cityId}
                onChange={change}
                required={published && values.workMode !== 'remote'}
                error={errors.cityId}
              />
              <Field
                name="address"
                maxLength={500}
                value={values.address}
                onChange={change}
                required={published && values.workMode !== 'remote'}
                error={errors.address}
              />
            </div>
            <LocationPicker
              value={point}
              onChange={(picked) => setValues((previous) => ({ ...previous, ...picked }))}
            />
            <input type="hidden" name="lat" value={values.lat ?? ''} />
            <input type="hidden" name="lng" value={values.lng ?? ''} />
            {(errors.lat || errors.lng) && <Notice>{t(errors.lat || errors.lng)}</Notice>}
            {point && (
              <button
                className="text-button"
                type="button"
                onClick={() => setValues((previous) => ({ ...previous, lat: null, lng: null }))}
              >
                {t('removePoint')}
              </button>
            )}
            {values.workMode === 'remote' && <p className="field-hint">{t('remoteHelp')}</p>}
          </section>
          {!published && <p className="field-hint">{t('draftHelp')}</p>}
        </>
      )}
    </ActionForm>
  );
  return (
    <Workspace role="employer">
      <UnsavedChanges dirty={Boolean(dirty)} allowNavigation={allowSavedNavigation} />
      <Link className="back-link" to="/employer/jobs">
        <ArrowLeft size={17} />
        {t('manageJobs')}
      </Link>
      <PageHeader title={id ? 'editJob' : 'newJob'}>
        {id && resource.data && (
          <>
            <Badge status={resource.data.status} />
            {resource.data.status === 'draft' && (
              <Checkout id={id} disabled={dirty} reload={resource.reload} />
            )}
            {resource.data.status === 'published' && (
              <button className="button danger-outline" onClick={() => setClosing(true)}>
                {t('closeJob')}
              </button>
            )}
          </>
        )}
      </PageHeader>
      {company.error?.status === 404 && (
        <Notice>
          {t('companyHelp')} <Link to="/employer/company">{t('company')}</Link>
        </Notice>
      )}
      {resource.data?.hidden && (
        <Notice>
          {t('hidden')}: {resource.data.hiddenReason}
        </Notice>
      )}
      {dirty && resource.data?.status === 'draft' && (
        <p className="field-hint editor-dirty">{t('saveFirst')}</p>
      )}
      <div className="job-editor">
        {id ? <ResourceState resource={resource}>{editor}</ResourceState> : editor}
      </div>
      {closing && (
        <Modal title="closeJob" onClose={() => setClosing(false)}>
          <p>{t('closeJobHelp')}</p>
          <MutationButton
            className="button danger"
            onClick={() =>
              api(`/employer/jobs/${id}/status`, {
                method: 'PATCH',
                body: { status: 'closed', expectedStatus: 'published' },
              })
            }
            onSuccess={() => {
              setClosing(false);
              resource.reload();
            }}
          >
            {t('confirmClose')}
          </MutationButton>
        </Modal>
      )}
    </Workspace>
  );
}
