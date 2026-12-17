import { BellLink, Inbox } from './Notifications.jsx';
import { authSuccessPath, safeAuthNext } from './authNavigation.js';
import { AdminSecurity } from './AdminSecurity.jsx';
import { Verification } from './Registration.jsx';
import { Opportunities } from './Market.jsx';
import { Directory, Governance } from './Directory.jsx';
import { Component, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin, List, X, UserCircle, SignOut, CaretDown } from '@phosphor-icons/react';
import {
  MutationButton,
  Notice,
  Providers,
  RequireRole,
  useAuth,
  useCatalogs,
  useResource,
} from './shared.jsx';
import Search from './Search.jsx';
import { AuthPage, CompanyDetail, JobDetail, NotFound, PasswordPage } from './PublicPages.jsx';
import { ApplicationDetail, ApplicationsPage, ProfilePage, SavedPage } from './CandidatePages.jsx';
import { EmployerCompany, EmployerJobs, JobEditor } from './EmployerPages.jsx';
import { AdminHome, AdminJobs, AdminReports, AdminUsers } from './AdminPages.jsx';

function Header() {
  const { t, i18n } = useTranslation();
  const { user: account, logout } = useAuth();
  const user = account?.verified === false ? null : account;
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);
  const accountHome =
    user?.role === 'employer'
      ? '/employer/company'
      : user?.role === 'admin'
        ? '/admin'
        : '/candidate/profile';
  return (
    <>
      <a href="#main" className="skip-link">
        {t('skip')}
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/jobs" aria-label={t('brand')}>
            <span className="brand-mark">
              <MapPin weight="fill" size={24} />
            </span>
            <span>
              Job<span className="brand-accent">Radius</span>
            </span>
          </Link>
          <nav className={`main-nav ${open ? 'open' : ''}`} aria-label={t('menu')}>
            <NavLink to="/jobs">{t('searchJobs')}</NavLink>
            {user?.role === 'candidate' && (
              <>
                <NavLink to="/candidate/opportunities">{t('openWork')}</NavLink>
                <NavLink to="/candidate/saved">{t('savedJobs')}</NavLink>
                <NavLink to="/candidate/applications">{t('applications')}</NavLink>
              </>
            )}
            {user?.role === 'employer' && (
              <>
                <NavLink to="/employer/talents">{t('directory')}</NavLink>
                <NavLink to="/employer/jobs">{t('manageJobs')}</NavLink>
                <NavLink to="/employer/applications">{t('candidates')}</NavLink>
              </>
            )}
            {user?.role === 'admin' && <NavLink to="/admin">{t('administration')}</NavLink>}
          </nav>
          <div className="header-actions">
            <select
              className="language-select"
              aria-label={t('language')}
              value={i18n.language}
              onChange={(event) => i18n.changeLanguage(event.target.value)}
            >
              <option value="vi">VI</option>
              <option value="en">EN</option>
            </select>
            {user && <BellLink key={user.id} />}
            {account?.verified === false ? null : user ? (
              <details className="account-menu">
                <summary>
                  <UserCircle size={23} />
                  <span>{user.name}</span>
                  <CaretDown size={14} />
                </summary>
                <div className="account-dropdown">
                  <p>{user.email}</p>
                  <Link to={accountHome}>
                    {t(
                      user.role === 'candidate'
                        ? 'profile'
                        : user.role === 'employer'
                          ? 'company'
                          : 'administration',
                    )}
                  </Link>
                  <Link to="/account/password">{t('changePassword')}</Link>
                  <MutationButton className="text-button" onClick={logout}>
                    <SignOut size={18} />
                    {t('logout')}
                  </MutationButton>
                </div>
              </details>
            ) : (
              <>
                <Link to="/login" className="header-login">
                  {t('login')}
                </Link>
                <Link to="/register" className="button small primary header-register">
                  {t('register')}
                </Link>
              </>
            )}
            <button
              className="icon-button mobile-menu-button"
              aria-label={t(open ? 'close' : 'menu')}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={23} /> : <List size={23} />}
            </button>
          </div>
        </div>
      </header>
    </>
  );
}
class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="state-panel">
        <p>
          {document.documentElement.lang === 'en'
            ? 'This page could not load. Please return to job search.'
            : 'Không tải được trang. Vui lòng quay lại trang tìm việc.'}
        </p>
        <a href="/jobs">JobRadius</a>
      </div>
    ) : (
      this.props.children
    );
  }
}
function AdminStart() {
  const a = useResource('/me/verification');
  if (!a.data) return <Notice error={a.error} />;
  return a.data.assignment?.level === 'root' ? <AdminHome /> : <Governance />;
}
function Shell() {
  const { t } = useTranslation();
  const location = useLocation();
  const { user, ready } = useAuth();
  const pending = user?.verified === false;
  const requested = safeAuthNext(new URLSearchParams(location.search).get('next'));
  const afterVerify = requested?.startsWith('/verify-email') ? null : requested;
  const catalogs = useCatalogs();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);
  return (
    <>
      <Header />
      <main id="main" className="main-container" tabIndex={-1}>
        {catalogs.error && (
          <div className="catalog-error">
            <Notice error={catalogs.error} />
            <button className="button secondary" onClick={catalogs.reload}>
              {t('retry')}
            </button>
          </div>
        )}
        <ErrorBoundary key={location.pathname}>
          {!ready && location.pathname === '/verify-email' ? null : pending ? (
            <Verification key={user.id} />
          ) : (
            <Routes>
              <Route path="/admin/verify" element={<AdminSecurity />} />
              <Route path="/admin/activate" element={<AdminSecurity activate />} />
              <Route
                path="/verify-email"
                element={
                  <Navigate
                    to={
                      user
                        ? authSuccessPath(user, afterVerify)
                        : '/login' +
                          (afterVerify ? '?' + new URLSearchParams({ next: afterVerify }) : '')
                    }
                    replace
                  />
                }
              />
              <Route
                path="/notifications"
                element={
                  <RequireRole>
                    <Inbox />
                  </RequireRole>
                }
              />
              <Route
                path="/candidate/opportunities"
                element={
                  <RequireRole role="candidate">
                    <Opportunities />
                  </RequireRole>
                }
              />
              <Route
                path="/employer/talents"
                element={
                  <RequireRole role="employer">
                    <Directory />
                  </RequireRole>
                }
              />
              <Route
                path="/admin/operations"
                element={
                  <RequireRole role="admin">
                    <Governance />
                  </RequireRole>
                }
              />
              <Route path="/" element={<Search />} />
              <Route path="/jobs" element={<Search />} />
              <Route path="/jobs/:id" element={<JobDetail />} />
              <Route path="/companies/:id" element={<CompanyDetail />} />
              <Route path="/login" element={<AuthPage />} />
              <Route path="/register" element={<AuthPage register />} />
              <Route path="/candidate/profile" element={<ProfilePage />} />
              <Route path="/candidate/saved" element={<SavedPage />} />
              <Route path="/candidate/applications" element={<ApplicationsPage />} />
              <Route path="/candidate/applications/:id" element={<ApplicationDetail />} />
              <Route path="/employer/company" element={<EmployerCompany />} />
              <Route path="/employer/jobs" element={<EmployerJobs />} />
              <Route path="/employer/jobs/new" element={<JobEditor />} />
              <Route path="/employer/jobs/:id/edit" element={<JobEditor />} />
              <Route path="/employer/applications" element={<ApplicationsPage employer />} />
              <Route path="/employer/applications/:id" element={<ApplicationDetail employer />} />
              <Route
                path="/admin"
                element={
                  <RequireRole role="admin">
                    <AdminStart />
                  </RequireRole>
                }
              />
              <Route path="/admin/reports" element={<AdminReports />} />
              <Route path="/admin/jobs" element={<AdminJobs />} />
              <Route path="/admin/users" element={<AdminUsers />} />
              <Route
                path="/account/password"
                element={
                  <RequireRole>
                    <PasswordPage />
                  </RequireRole>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Routes>
          )}
        </ErrorBoundary>
      </main>
      <footer className="site-footer">
        <span>{t('footer')}</span>
        <span className="demo-label">{t('demo')}</span>
      </footer>
    </>
  );
}
export default function App() {
  return (
    <Providers>
      <Shell />
    </Providers>
  );
}
