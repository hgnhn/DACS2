import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from './api.js';
import {
  ActionForm,
  Badge,
  EnumSelect,
  Field,
  JobSnapshot,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  ResourceState,
  Workspace,
  useFormat,
  useResource,
} from './shared.jsx';

export function AdminHome() {
  const resource = useResource('/admin/stats');
  const { t } = useTranslation();
  const { number } = useFormat();
  const stats = resource.data;
  return (
    <Workspace role="admin">
      <PageHeader title="administration" intro="adminIntro" />
      <ResourceState resource={resource}>
        <dl className="admin-statistics">
          {[
            ['totalUsers', 'users'],
            ['totalJobs', 'jobs'],
            ['totalApplications', 'applications'],
            ['pendingReports', 'pendingReports'],
          ].map(([label, key]) => (
            <div key={key}>
              <dt>{t(label)}</dt>
              <dd>{number(stats?.[key] ?? stats?.[label] ?? 0)}</dd>
            </div>
          ))}
        </dl>
        <div className="admin-quick-links">
          <Link to="/admin/reports">{t('reports')}</Link>
          <Link to="/admin/jobs">{t('manageJobs')}</Link>
          <Link to="/admin/users">{t('users')}</Link>
        </div>
      </ResourceState>
    </Workspace>
  );
}
function useAdminList(path) {
  const [params, setParams] = useSearchParams();
  const resource = useResource(`${path}?${params.toString()}`);
  const change = (event) =>
    setParams((previous) => {
      event.target.value
        ? previous.set(event.target.name, event.target.value)
        : previous.delete(event.target.name);
      previous.set('page', '1');
      return previous;
    });
  const page = (value) =>
    setParams((previous) => {
      previous.set('page', String(value));
      return previous;
    });
  return { resource, params, change, page };
}
export function AdminReports() {
  const { resource, params, change, page } = useAdminList('/admin/reports');
  const { t } = useTranslation();
  const { date } = useFormat();
  const [selected, setSelected] = useState(null);
  return (
    <Workspace role="admin">
      <PageHeader title="reports" intro="adminReportsIntro" />
      <div className="list-toolbar">
        <EnumSelect
          name="status"
          values={['pending', 'job_hidden', 'dismissed']}
          value={params.get('status') || ''}
          onChange={change}
        />
      </div>
      <ResourceState resource={resource}>
        <div className="management-list">
          {(resource.data || []).map((report) => (
            <article className="management-row" key={report.id}>
              <div>
                <h2>{report.job?.title || report.jobTitle || report.jobId}</h2>
                <p>{t(report.reason, { defaultValue: report.reason })}</p>
                {report.description && <p className="preserve-lines">{report.description}</p>}
                <span className="field-hint">{date(report.createdAt)}</span>
                <div className="row-badges">
                  <Badge status={report.status} />
                </div>
              </div>
              <div className="row-actions">
                <Link
                  className="text-link"
                  to={`/admin/jobs?q=${encodeURIComponent(report.jobTitle || report.job?.title || '')}`}
                >
                  {t('detail')}
                </Link>
                {report.status === 'pending' && (
                  <button className="button secondary" onClick={() => setSelected(report)}>
                    {t('confirm')}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </ResourceState>
      <Pagination meta={resource.meta} onPage={page} />
      {selected && (
        <Modal title="reports" onClose={() => setSelected(null)}>
          <p>{selected.job?.title || selected.jobTitle}</p>
          <p className="preserve-lines">{selected.description}</p>
          <ActionForm
            submit="confirm"
            onSubmit={(values) =>
              api(`/admin/reports/${selected.id}`, { method: 'PATCH', body: values })
            }
            onSuccess={() => {
              setSelected(null);
              resource.reload();
            }}
          >
            {({ errors }) => (
              <>
                <Field name="action" label="status" as="select" required error={errors.action}>
                  <option value="dismiss">{t('dismissReport')}</option>
                  <option value="hide_job">{t('hideReportedJob')}</option>
                </Field>
                <Field
                  name="note"
                  label="moderationReason"
                  as="textarea"
                  rows={4}
                  maxLength={2000}
                  required
                  error={errors.note}
                />
              </>
            )}
          </ActionForm>
        </Modal>
      )}
    </Workspace>
  );
}
export function AdminJobs() {
  const { resource, params, change, page } = useAdminList('/admin/jobs');
  const { t } = useTranslation();
  const [selected, setSelected] = useState(null);
  const [inspecting, setInspecting] = useState(null);
  return (
    <Workspace role="admin">
      <PageHeader title="manageJobs" intro="adminJobsIntro" />
      <div className="list-toolbar">
        <Field name="q" label="keyword" value={params.get('q') || ''} onChange={change} />
        <EnumSelect
          name="status"
          values={['draft', 'published', 'closed']}
          value={params.get('status') || ''}
          onChange={change}
        />
      </div>
      <ResourceState resource={resource}>
        <div className="management-list">
          {(resource.data || []).map((job) => (
            <article className="management-row" key={job.id}>
              <div>
                <h2>{job.title}</h2>
                <p>{job.company?.name}</p>
                <div className="row-badges">
                  <Badge status={job.status} />
                  {job.hidden && <Badge status="hidden" />}
                </div>
                {job.hiddenReason && <p className="field-hint">{job.hiddenReason}</p>}
              </div>
              <div className="row-actions">
                <button className="text-button" onClick={() => setInspecting(job)}>
                  {t('detail')}
                </button>
                <button className="button secondary" onClick={() => setSelected(job)}>
                  {t(job.hidden ? 'restoreJob' : 'hideJob')}
                </button>
              </div>
            </article>
          ))}
        </div>
      </ResourceState>
      <Pagination meta={resource.meta} onPage={page} />
      {inspecting && (
        <Modal title="detail" wide onClose={() => setInspecting(null)}>
          <JobSnapshot job={inspecting} />
        </Modal>
      )}
      {selected && (
        <Modal title={selected.hidden ? 'restoreJob' : 'hideJob'} onClose={() => setSelected(null)}>
          <p>{selected.title}</p>
          <p className="field-hint">{t('moderationHelp')}</p>
          <ActionForm
            submit="confirm"
            onSubmit={(values) =>
              api(`/admin/jobs/${selected.id}/moderation`, {
                method: 'PATCH',
                body: { hidden: !selected.hidden, reason: values.reason },
              })
            }
            onSuccess={() => {
              setSelected(null);
              resource.reload();
            }}
          >
            {({ errors }) => (
              <Field
                name="reason"
                label="moderationReason"
                as="textarea"
                rows={4}
                maxLength={2000}
                required
                error={errors.reason}
              />
            )}
          </ActionForm>
        </Modal>
      )}
    </Workspace>
  );
}
export function AdminUsers() {
  const [proposed, setProposed] = useState(false);
  const { resource, params, change, page } = useAdminList('/admin/users');
  const { t } = useTranslation();
  const [selected, setSelected] = useState(null);
  return (
    <Workspace role="admin">
      <PageHeader title="users" intro="adminUsersIntro" />
      {proposed && <Notice>{t('accountProposed')}</Notice>}
      <div className="list-toolbar">
        <Field name="q" label="keyword" value={params.get('q') || ''} onChange={change} />
        <EnumSelect
          name="status"
          values={['active', 'blocked']}
          value={params.get('status') || ''}
          onChange={change}
        />
        <EnumSelect
          name="role"
          values={['candidate', 'employer', 'admin']}
          value={params.get('role') || ''}
          onChange={change}
        />
      </div>
      <ResourceState resource={resource}>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {['name', 'email', 'role', 'status', 'confirm'].map((label) => (
                  <th key={label}>{t(label)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(resource.data || []).map((user) => (
                <tr key={user.id}>
                  <td>{user.name}</td>
                  <td>{user.email}</td>
                  <td>{t(user.role)}</td>
                  <td>
                    <Badge status={user.status} />
                  </td>
                  <td>
                    <button
                      className="button small secondary"
                      disabled={user.role === 'admin'}
                      onClick={() => setSelected(user)}
                    >
                      {t(user.status === 'blocked' ? 'unblock' : 'block')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ResourceState>
      <Pagination meta={resource.meta} onPage={page} />
      {selected && (
        <Modal
          title={selected.status === 'blocked' ? 'unblock' : 'block'}
          onClose={() => setSelected(null)}
        >
          <p>
            {selected.name} · {selected.email}
          </p>
          <p className="field-hint">{t('blockHelp')}</p>
          <ActionForm
            submit="confirm"
            onSubmit={(values) =>
              api(`/admin/users/${selected.id}/status`, {
                method: 'PATCH',
                body: {
                  status: selected.status === 'blocked' ? 'active' : 'blocked',
                  reason: values.reason,
                },
              })
            }
            onSuccess={() => {
              setSelected(null);
              setProposed(true);
              resource.reload();
            }}
          >
            {({ errors }) => (
              <Field
                name="reason"
                label="moderationReason"
                as="textarea"
                rows={3}
                maxLength={2000}
                required
                error={errors.reason}
              />
            )}
          </ActionForm>
        </Modal>
      )}
    </Workspace>
  );
}
