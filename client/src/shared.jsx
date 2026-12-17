import { createContext, useContext, useEffect, useId, useRef, useState, useCallback } from 'react';
import { Link, Navigate, useLocation, NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  MapPin,
  ArrowRight,
  CaretLeft,
  CaretRight,
  X,
  Briefcase,
  CheckCircle,
  WarningCircle,
  ArrowClockwise,
  MagnifyingGlass,
  BookmarkSimple,
} from '@phosphor-icons/react';
import { api, refreshCsrf, downloadFile } from './api.js';

const AuthContext = createContext(null);
const CatalogContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
export const useCatalogs = () => useContext(CatalogContext);
export function Providers({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const catalogs = useResource('/catalogs');
  const reloadUser = useCallback(async () => {
    const result = await api('/auth/me');
    setUser(result.data);
    return result.data;
  }, []);
  useEffect(() => {
    let current = true;
    api('/auth/me')
      .then((result) => {
        if (current) setUser(result.data);
      })
      .catch(() => {})
      .finally(() => {
        if (current) setReady(true);
      });
    return () => {
      current = false;
    };
  }, []);
  const login = async (body, register = false) => {
    const { challenge, ...payload } = body;
    const response = await api(register ? '/auth/register' : '/auth/login', {
      method: 'POST',
      body: payload,
      headers: { 'X-Challenge': challenge },
    });
    await refreshCsrf();
    const authenticated = await reloadUser();
    return authenticated || response.data;
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
    await refreshCsrf();
  };
  return (
    <AuthContext.Provider value={{ user, ready, login, logout, reloadUser, setUser }}>
      <CatalogContext.Provider value={catalogs}>{children}</CatalogContext.Provider>
    </AuthContext.Provider>
  );
}
// A route can render before its notification target arrives from the API.
export function useNoticeFocus(prefix, ready) {
  const { hash, key } = useLocation();
  const id = hash.slice(1);
  const focused = useRef();
  useEffect(() => {
    if (!ready || (id !== prefix && !id.startsWith(prefix + '-')) || focused.current === key)
      return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(id) || document.getElementById(prefix);
      if (!target) return;
      focused.current = key;
      const details = target.closest('details');
      if (details) details.open = true;
      const element = target.tagName === 'DETAILS' ? target.querySelector('summary') : target;
      if (element.tagName !== 'SUMMARY') element.tabIndex = -1;
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [id, key, prefix, ready]);
}
export function useResource(path, options = {}) {
  const [state, setState] = useState({ data: null, meta: null, loading: !!path, error: null });
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    if (!path) {
      setState({ data: null, meta: null, loading: false, error: null });
      return;
    }
    // Bài 2 · Mỗi lần tải có bộ hủy riêng. Khi đổi đường dẫn, cleanup hủy lượt cũ để kết quả chậm không ghi đè lượt mới.
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: null }));
    api(path, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted)
          setState({ ...result, resolvedPath: path, loading: false, error: null });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setState((previous) => ({ ...previous, loading: false, error }));
      });
    return () => controller.abort();
  }, [path, revision]);
  return { ...state, reload, ...options };
}
export function useFormat() {
  const { i18n, t } = useTranslation();
  const locale = i18n.language === 'en' ? 'en-GB' : 'vi-VN';
  const number = (value) => new Intl.NumberFormat(locale).format(Number(value));
  const money = (value) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'VND',
      maximumFractionDigits: 0,
    }).format(Number(value));
  const date = (value, includeTime = false) =>
    value && !Number.isNaN(new Date(value).getTime())
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          ...(includeTime === true && { timeStyle: 'short' }),
          timeZone: 'Asia/Ho_Chi_Minh',
        }).format(new Date(value.includes?.('T') ? value : `${value}T00:00:00+07:00`))
      : t('notProvided');
  const salary = (job) =>
    job.salaryMin == null && job.salaryMax == null
      ? t('negotiable')
      : `${money(job.salaryMin)} - ${money(job.salaryMax)} ${t('month')}`;
  const catalog = (item) =>
    item?.[i18n.language === 'en' ? 'nameEn' : 'nameVi'] || item?.name || '';
  return { number, money, date, salary, catalog };
}
const errorAliases = {
  VALIDATION_FAILED: 'VALIDATION_ERROR',
  EMAIL_TAKEN: 'EMAIL_EXISTS',
  ALREADY_EXISTS: 'EMAIL_EXISTS',
  CONFLICT: 'STATUS_CONFLICT',
  APPLICATION_ALREADY_EXISTS: 'APPLICATION_EXISTS',
  ALREADY_APPLIED: 'APPLICATION_EXISTS',
  INVALID_FILE_TYPE: 'CV_INVALID',
  INVALID_PDF: 'CV_INVALID',
  INVALID_UPLOAD: 'CV_INVALID',
  FILE_REQUIRED: 'CV_INVALID',
  FILE_TOO_LARGE: 'CV_TOO_LARGE',
  TOO_MANY_REQUESTS: 'RATE_LIMITED',
  CSRF_ERROR: 'CSRF_INVALID',
  INVALID_CSRF: 'CSRF_INVALID',
  SESSION_EXPIRED: 'UNAUTHORIZED',
  AUTH_REQUIRED: 'UNAUTHORIZED',
  PASSWORD_INCORRECT: 'INVALID_PASSWORD',
  COMPANY_INCOMPLETE: 'COMPANY_REQUIRED',
  JOB_NOT_ACTIVE: 'JOB_UNAVAILABLE',
};
export function errorKey(error) {
  const code = errorAliases[error?.code] || error?.code;
  return code === 'NETWORK_ERROR' ? 'networkError' : `error_${code}`;
}
export function Notice({ error, success, children }) {
  const { t, i18n } = useTranslation();
  const key = errorKey(error);
  if (!error && !success && !children) return null;
  return (
    <div
      className={`notice ${error ? 'error' : success ? 'success' : 'info'}`}
      role={error ? 'alert' : 'status'}
    >
      {error ? <WarningCircle size={20} /> : success ? <CheckCircle size={20} /> : null}
      <span>
        {error
          ? children ||
            t(
              i18n.exists(key)
                ? key
                : error.status === 401
                  ? 'unauthorized'
                  : error.status === 403
                    ? 'forbidden'
                    : 'genericError',
            )
          : success
            ? t(success)
            : children}
        {error?.status === 401 && (
          <>
            {' '}
            <Link to="/login">{t('login')}</Link>
          </>
        )}
      </span>
    </div>
  );
}
export function ResourceState({
  resource,
  children,
  emptyTitle = 'empty',
  emptyHelp = 'emptyHelp',
}) {
  const { t } = useTranslation();
  if (resource.loading)
    return (
      <div className="loading-state" role="status" aria-label={t('loading')}>
        <div className="skeleton wide" />
        <div className="skeleton" />
        <div className="skeleton short" />
        <span>{t('loading')}</span>
      </div>
    );
  if (resource.error)
    return (
      <div className="state-panel">
        <Notice error={resource.error} />
        <button className="button secondary" onClick={resource.reload}>
          <ArrowClockwise size={18} />
          {t('retry')}
        </button>
      </div>
    );
  if (!resource.data || (Array.isArray(resource.data) && resource.data.length === 0))
    return <Empty title={emptyTitle} help={emptyHelp} />;
  return children;
}
export function Empty({ title = 'empty', help = 'emptyHelp', children }) {
  const { t } = useTranslation();
  return (
    <div className="empty-state">
      <MagnifyingGlass size={30} />
      <h2>{t(title)}</h2>
      <p>{t(help)}</p>
      {children}
    </div>
  );
}
export function RequireRole({ role, children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <ResourceState resource={{ loading: true }} />;
  if (!user)
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  if (role && user.role !== role) return <Notice error={{ status: 403 }} />;
  return children;
}
export function PageHeader({ title, intro, children }) {
  const { t } = useTranslation();
  return (
    <div className="page-heading">
      <div>
        <h1>{t(title)}</h1>
        {intro && <p>{t(intro)}</p>}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}
export function Workspace({ role, children }) {
  const { t } = useTranslation();
  const scope = useResource(role === 'admin' ? '/me/verification' : null);
  const links =
    role === 'candidate'
      ? [
          ['/candidate/profile', 'profile'],
          ['/candidate/opportunities', 'openWork'],
          ['/candidate/saved', 'savedJobs'],
          ['/candidate/applications', 'applications'],
        ]
      : role === 'employer'
        ? [
            ['/employer/jobs', 'manageJobs'],
            ['/employer/talents', 'directory'],
            ['/employer/applications', 'candidates'],
            ['/employer/company', 'company'],
          ]
        : scope.data?.assignment?.level !== 'root'
          ? [['/admin/operations', 'operations']]
          : [
              ['/admin', 'administration'],
              ['/admin/operations', 'operations'],
              ['/admin/reports', 'reports'],
              ['/admin/jobs', 'manageJobs'],
              ['/admin/users', 'users'],
            ];
  return (
    <RequireRole role={role}>
      <div className="workspace">
        <nav className="workspace-nav" aria-label={t(role)}>
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/admin'}>
              {t(label)}
            </NavLink>
          ))}
        </nav>
        <div className="workspace-content">{children}</div>
      </div>
    </RequireRole>
  );
}
export function Field({ name, label = name, hint, error, children, as = 'input', ...props }) {
  const { t } = useTranslation();
  const id = useId();
  const Element = as;
  return (
    <div className={`field ${props.className || ''}`}>
      <label htmlFor={id}>
        {t(label)}
        {props.required && (
          <span className="required-mark" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      <Element
        {...props}
        className={undefined}
        id={id}
        name={name}
        aria-invalid={!!error}
        aria-describedby={hint || error ? `${id}-help` : undefined}
      >
        {children}
      </Element>
      {(hint || error) && (
        <p id={`${id}-help`} className={error ? 'field-error' : 'field-hint'}>
          {t(error || hint)}
        </p>
      )}
    </div>
  );
}
export function CatalogSelect({ name, label, list, empty = 'all', ...props }) {
  const catalogs = useCatalogs();
  const { catalog } = useFormat();
  const { t } = useTranslation();
  return (
    <Field
      name={name}
      label={label || name}
      as="select"
      {...props}
      disabled={props.disabled || catalogs.loading}
    >
      <option value="">{t(catalogs.loading ? 'loading' : empty)}</option>
      {(catalogs.data?.[list] || []).map((item) => (
        <option key={item.id} value={item.id}>
          {catalog(item)}
        </option>
      ))}
    </Field>
  );
}
export function EnumSelect({ name, label, values, empty = 'all', ...props }) {
  const { t } = useTranslation();
  return (
    <Field name={name} label={label || name} as="select" {...props}>
      {empty && <option value="">{t(empty)}</option>}
      {values.map((value) => (
        <option key={value} value={value}>
          {t(value)}
        </option>
      ))}
    </Field>
  );
}
export function validateForm(form) {
  const errors = {};
  for (const input of form.elements) {
    if (!input.name || input.disabled) continue;
    const value = input.value.trim();
    if (input.required && !value) errors[input.name] = 'required';
    else if (value && input.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
      errors[input.name] = 'invalidEmail';
    else if (value && input.type === 'url' && !/^https?:\/\/[^\s]+$/.test(value))
      errors[input.name] = 'invalidUrl';
    else if (
      value &&
      input.type === 'password' &&
      ((input.minLength > 0 && value.length < input.minLength) || value.length > 128)
    )
      errors[input.name] = 'passwordLength';
    else if (
      value &&
      input.type === 'number' &&
      (!Number.isFinite(Number(value)) ||
        (input.min !== '' && Number(value) < Number(input.min)) ||
        (input.max !== '' && Number(value) > Number(input.max)) ||
        (input.step === '1' && !Number.isInteger(Number(value))))
    )
      errors[input.name] = 'invalidNumber';
  }
  return errors;
}
export function ActionForm({
  onSubmit,
  children,
  submit = 'save',
  successMessage = 'success',
  onSuccess,
  className = '',
  validate,
  ...props
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});
  const [success, setSuccess] = useState(false);
  const pending = useRef(false);
  const { t } = useTranslation();
  const handle = async (event) => {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const fieldErrors = { ...validateForm(form), ...validate?.(values, form) };
    setErrors(fieldErrors);
    setError(null);
    setSuccess(false);
    if (Object.keys(fieldErrors).length) {
      form.elements.namedItem(Object.keys(fieldErrors)[0])?.focus();
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const result = await onSubmit(values, form);
      setSuccess(true);
      onSuccess?.(result);
    } catch (failure) {
      setError(failure);
      if (failure.fields) {
        const entries = Array.isArray(failure.fields)
          ? failure.fields.map((field) => [
              field.path?.join?.('.') || field.field,
              field.code || 'FIELD_INVALID',
            ])
          : Object.entries(failure.fields);
        setErrors(
          Object.fromEntries(
            entries
              .filter(([key]) => key)
              .map(([key, value]) => [
                key,
                (typeof value === 'string' && value.startsWith('FIELD_')) ||
                [
                  'LOCATION_REQUIRED',
                  'COORDINATES_REQUIRED',
                  'SALARY_RANGE_INVALID',
                  'DEADLINE_PAST',
                  'PASSWORD_INCORRECT',
                ].includes(value)
                  ? value
                  : 'FIELD_INVALID',
              ]),
          ),
        );
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <form {...props} noValidate onSubmit={handle} className={`action-form ${className}`}>
      <fieldset disabled={busy}>
        {typeof children === 'function' ? children({ busy, errors }) : children}
      </fieldset>
      <Notice error={error} success={success && successMessage} />
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={busy}>
          {t(busy ? 'saving' : submit)}
        </button>
        {busy && <span role="status">{t('working')}</span>}
      </div>
      {error?.code === 'STATUS_CONFLICT' && <p className="field-hint">{t('reloadBeforeRetry')}</p>}
    </form>
  );
}
export function MutationButton({
  onClick,
  children,
  className = 'button secondary',
  onSuccess,
  ...props
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const pending = useRef(false);
  const { t } = useTranslation();
  return (
    <div className="mutation">
      <button
        {...props}
        className={className}
        disabled={busy || props.disabled}
        onClick={async () => {
          if (pending.current) return;
          pending.current = true;
          setBusy(true);
          setError(null);
          try {
            await onClick();
            onSuccess?.();
          } catch (failure) {
            setError(failure);
          } finally {
            pending.current = false;
            setBusy(false);
          }
        }}
      >
        {busy ? t('working') : children}
      </button>
      <Notice error={error} />
    </div>
  );
}
export function DownloadButton({ path, filename, children, className = 'text-button' }) {
  return (
    <MutationButton className={className} onClick={() => downloadFile(path, filename)}>
      {children}
    </MutationButton>
  );
}
export function Modal({ title, children, onClose, wide = false, className = '' }) {
  const dialog = useRef();
  const { t } = useTranslation();
  const headingId = useId();
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element.showModal();
    return () => {
      element.close();
      previous?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={headingId}
      className={`${wide ? 'modal wide-modal' : 'modal'} ${className}`}
      onCancel={(event) => {
        // Escape in a nested PDF preview must leave the application draft open.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < left ||
          event.clientX > right ||
          event.clientY < top ||
          event.clientY > bottom
        )
          onClose();
      }}
    >
      <div className="modal-heading">
        <h2 id={headingId}>{t(title)}</h2>
        <button type="button" className="icon-button" aria-label={t('close')} onClick={onClose}>
          <X size={22} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Badge({ status }) {
  const { t } = useTranslation();
  return <span className={`badge status-${status}`}>{t(status)}</span>;
}
export function Pagination({ meta, onPage, label = 'page', disabled = false, compact = false }) {
  const { t } = useTranslation();
  if (!meta || meta.totalPages < 2) return null;
  return (
    <nav
      className={compact ? 'pagination pagination-compact' : 'pagination'}
      aria-label={t(label, { page: meta.page, total: meta.totalPages })}
    >
      <button
        className={compact ? 'icon-button' : 'button secondary'}
        aria-label={compact ? t('previous') : undefined}
        disabled={disabled || meta.page <= 1}
        onClick={() => onPage(meta.page - 1)}
      >
        {compact ? <CaretLeft size={18} aria-hidden="true" /> : t('previous')}
      </button>
      <span>{t('page', { page: meta.page, total: meta.totalPages })}</span>
      <button
        className={compact ? 'icon-button' : 'button secondary'}
        aria-label={compact ? t('next') : undefined}
        disabled={disabled || meta.page >= meta.totalPages}
        onClick={() => onPage(meta.page + 1)}
      >
        {compact ? <CaretRight size={18} aria-hidden="true" /> : t('next')}
      </button>
    </nav>
  );
}
export const companyImageUrl = (version) => '/api/v1/company-images/' + version;
export function CompanyLogo({ company, large = false }) {
  const [failed, setFailed] = useState();
  const version = company?.images?.logo;
  return (
    <div className={'company-monogram' + (large ? ' large' : '')} aria-hidden="true">
      {version && failed !== version ? (
        <img
          src={companyImageUrl(version)}
          loading="lazy"
          alt=""
          onError={() => setFailed(version)}
        />
      ) : (
        company?.name?.slice(0, 1) || <Briefcase size={22} />
      )}
    </div>
  );
}
export function JobRow({ job, onLocation, onUnsave, selected = false }) {
  const { t } = useTranslation();
  const { salary, catalog, number } = useFormat();
  const catalogs = useCatalogs();
  const city = catalogs.data?.cities?.find((city) => city.id === job.cityId);
  if (job.unavailable)
    return (
      <article className="job-row unavailable-job">
        <div className="company-monogram" aria-hidden="true">
          <Briefcase size={22} />
        </div>
        <div className="job-row-main">
          <h3>{t('unavailableJob')}</h3>
          <p className="company-line">{t('unavailableJobHelp')}</p>
          {onUnsave && (
            <div className="row-actions">
              <MutationButton className="text-button" onClick={onUnsave}>
                <BookmarkSimple size={16} />
                {t('unsave')}
              </MutationButton>
            </div>
          )}
        </div>
      </article>
    );
  return (
    <article className={`job-row ${selected ? 'selected' : ''}`}>
      <CompanyLogo company={job.company} />
      <div className="job-row-main">
        {job.featured && <span className="field-hint">{t('sponsoredJob')}</span>}
        <Link className="job-title" to={`/jobs/${job.id}`}>
          {job.title}
        </Link>
        <p className="company-line">{job.company?.name}</p>
        {job.relatedTerm && (
          <p className="job-related-term">{t('relatedTerm', { term: job.relatedTerm })}</p>
        )}
        <p className="salary-line">{salary(job)}</p>
        <div className="job-meta">
          <span>
            <MapPin size={15} />
            {city ? catalog(city) : t(job.workMode || 'noLocation')}
          </span>
          <span>{t(job.employmentType)}</span>
          <span>{t(job.workMode)}</span>
          {job.distanceKm != null && <span>{number(Number(job.distanceKm).toFixed(1))} km</span>}
        </div>
        {(job.status !== 'published' || job.hidden || job.canApply === false) && (
          <div className="row-badges">
            <Badge
              status={job.hidden ? 'hidden' : job.status === 'published' ? 'expired' : job.status}
            />
          </div>
        )}
        <div className="row-actions">
          {onLocation && job.lat != null && job.lng != null && (
            <button className="text-button" onClick={() => onLocation(job)}>
              <MapPin size={16} />
              {t('viewLocation')}
            </button>
          )}
          {onUnsave && (
            <MutationButton className="text-button" onClick={onUnsave}>
              <BookmarkSimple size={16} />
              {t('unsave')}
            </MutationButton>
          )}
        </div>
      </div>
      <Link
        className="icon-button row-arrow"
        aria-label={`${t('detail')}: ${job.title}`}
        to={`/jobs/${job.id}`}
      >
        <ArrowRight size={20} />
      </Link>
    </article>
  );
}
export function JobSnapshot({ job }) {
  const { t } = useTranslation();
  const { salary, date, number, catalog } = useFormat();
  const catalogs = useCatalogs();
  if (!job) return null;
  const city = catalogs.data?.cities?.find((city) => city.id === job.cityId);
  const category = catalogs.data?.categories?.find((category) => category.id === job.categoryId);
  return (
    <section className="job-snapshot prose-section">
      <h2>{t('jobSnapshot')}</h2>
      <h3>{job.title}</h3>
      <p>{job.company?.name || job.companyName}</p>
      <dl className="profile-facts">
        <div>
          <dt>{t('salary')}</dt>
          <dd>{salary(job)}</dd>
        </div>
        <div>
          <dt>{t('employmentType')}</dt>
          <dd>{t(job.employmentType)}</dd>
        </div>
        <div>
          <dt>{t('workMode')}</dt>
          <dd>{t(job.workMode)}</dd>
        </div>
        <div>
          <dt>{t('experience')}</dt>
          <dd>
            {number(job.requiredExperience || 0)} {t('experienceYears')}
          </dd>
        </div>
        <div>
          <dt>{t('category')}</dt>
          <dd>{catalog(category) || t('notProvided')}</dd>
        </div>
        <div>
          <dt>{t('city')}</dt>
          <dd>{catalog(city) || t('notProvided')}</dd>
        </div>
        <div>
          <dt>{t('address')}</dt>
          <dd>{job.address || t('notProvided')}</dd>
        </div>
        <div>
          <dt>{t('deadline')}</dt>
          <dd>{date(job.deadline)}</dd>
        </div>
      </dl>
      {['description', 'requirements', 'benefits'].map((key) => (
        <div className="snapshot-copy" key={key}>
          <h3>{t(key)}</h3>
          <p className="preserve-lines">{job[key] || t('notProvided')}</p>
        </div>
      ))}
    </section>
  );
}
