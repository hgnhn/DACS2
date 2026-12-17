import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  ArrowRight,
  Envelope,
  Briefcase,
  CheckCircle,
  Clock,
  Users,
  ShieldCheck,
  X,
} from '@phosphor-icons/react';
import { Badge, useAuth, useResource, Notice, useNoticeFocus } from './shared.jsx';
import { useCopy, send, Form, Input } from './Market.jsx';
import { DismissJob, UndoDismiss } from './RecommendationActions.jsx';
import './notifications.css';

function useFeed() {
  const r = useResource('/me/notifications');
  useEffect(() => {
    const refresh = () => r.reload();
    const id = setInterval(refresh, 30000);
    window.addEventListener('notifications-read', refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener('notifications-read', refresh);
    };
  }, [r.reload]);
  return r;
}
function Item({ n, compact = false }) {
  const { user } = useAuth(),
    l = useCopy();
  const [error, setError] = useState(),
    [pending, setPending] = useState(false);
  const defaultPage = user.role === 'employer' ? '/employer/talents' : '/candidate/opportunities';
  const employerApplication = '/employer/applications/' + n.ref;
  const candidateApplication = '/candidate/applications/' + n.ref;
  const company = n.company_name && <strong>{n.company_name}</strong>;
  const jobMatches = '/employer/talents?jobId=' + n.ref;
  const casePage = '/admin/operations#case-' + n.ref;
  const [Icon, title, page] = {
    application_received: [
      Envelope,
      l('Có hồ sơ ứng tuyển mới', 'New application'),
      employerApplication,
    ],
    invitation_applied: [
      CheckCircle,
      l('Ứng viên đã đồng ý và nộp hồ sơ', 'Invitation accepted and application submitted'),
      employerApplication,
    ],
    application_viewed: [
      Briefcase,
      company ? (
        <>
          {company} {l('đã xem hồ sơ của bạn', 'viewed your application')}
        </>
      ) : (
        l('Nhà tuyển dụng đã xem đơn', 'Application viewed')
      ),
      candidateApplication,
    ],
    cv_downloaded: [
      Briefcase,
      company ? (
        <>
          {company} {l('đã tải CV của bạn', 'downloaded your CV')}
        </>
      ) : (
        l('Nhà tuyển dụng đã tải CV', 'CV downloaded')
      ),
      candidateApplication,
    ],
    hire_confirmed: [
      CheckCircle,
      l('Ứng viên đã xác nhận nhận việc', 'Candidate confirmed employment'),
      employerApplication,
    ],
    shift_changed: [
      Clock,
      l('Lịch trực của bạn đã thay đổi', 'Your duty roster changed'),
      '/admin/operations#shift-' + n.ref,
    ],
    case_assigned: [
      ShieldCheck,
      l('Bạn được giao vụ việc mới', 'New case assigned to you'),
      casePage,
    ],
    recovery_request: [
      ShieldCheck,
      l('Yêu cầu khôi phục 2FA chờ duyệt', '2FA recovery request'),
      '/admin/operations#recovery-' + n.ref,
    ],
    escalated: [ShieldCheck, l('Vụ việc chuyển cấp', 'Escalated case'), casePage],
    job_match: [Briefcase, l('Việc làm phù hợp với bạn', 'Recommended for you'), '/jobs/' + n.ref],
    talent_match: [
      Users,
      l('Có ứng viên phù hợp', 'New candidate match'),
      jobMatches + (n.listing_id ? '#match-' + n.listing_id : ''),
    ],
    digest: [Bell, l('Xem thêm các gợi ý hôm nay', 'More matches today')],
    paid: [CheckCircle, l('Thanh toán thành công', 'Payment received'), '/jobs/' + n.ref],
    resolved: [
      ShieldCheck,
      l('Có kết quả kiểm duyệt', 'Moderation decision'),
      '/notifications#notice-' + n.id,
    ],
    application: [
      Briefcase,
      company ? (
        <>
          {company} {l('đã cập nhật đơn ứng tuyển', 'updated your application')}
        </>
      ) : (
        l('Đơn ứng tuyển đã cập nhật', 'Application updated')
      ),
      candidateApplication,
    ],
    invited: [
      Envelope,
      l('Lời mời ứng tuyển mới', 'Invitation received'),
      '/candidate/opportunities#invitation-' + n.ref,
    ],
    accepted: [
      CheckCircle,
      l('Ứng viên đã đồng ý', 'Invitation accepted'),
      '/employer/applications?jobId=' + n.ref,
    ],
    declined: [Envelope, l('Ứng viên đã từ chối', 'Invitation declined'), '/jobs/' + n.ref],
    expires: [
      Clock,
      l('Hồ sơ sắp hết hạn', 'Listing expires soon'),
      '/candidate/opportunities#listing',
    ],
  }[n.kind] || [Bell, n.kind];
  async function mark() {
    if (n.read_at || pending) return;
    setPending(true);
    setError(null);
    try {
      await send('/me/notifications/' + n.id + '/read', {}, 'PATCH');
      window.dispatchEvent(new Event('notifications-read'));
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }
  const text = (
    <>
      <span className="feed-icon">
        <Icon size={19} />
      </span>
      <span className={n.candidate_name || company ? 'feed-copy feed-application' : 'feed-copy'}>
        {n.candidate_name ? (
          <>
            <strong>{n.candidate_name}</strong>{' '}
            {n.kind === 'invitation_applied'
              ? l('đã nhận lời mời và ứng tuyển', 'accepted your invitation and applied')
              : l('đã ứng tuyển', 'applied')}
          </>
        ) : (
          title
        )}{' '}
        {n.decision}
        {company && (n.kind === 'invited' || n.kind === 'job_match') && (
          <span className="feed-company">{company}</span>
        )}
        {n.job_title && <span className="feed-job">{n.job_title}</span>}
        {n.application_status && (
          <span className="feed-status">
            {n.kind === 'application'
              ? l('Trạng thái mới', 'New status')
              : l('Trạng thái lúc đó', 'Status at the time')}
            <Badge status={n.application_status} />
          </span>
        )}
        <time dateTime={n.created_at}>
          {new Date(n.created_at).toLocaleString(l('vi-VN', 'en-GB'), {
            dateStyle: 'short',
            timeStyle: 'short',
          })}
        </time>
      </span>
    </>
  );
  return (
    <article
      id={compact ? undefined : 'notice-' + n.id}
      className={'feed-item' + (n.read_at ? '' : ' unread')}
    >
      <Link className="feed-summary" onClick={mark} to={page || defaultPage}>
        {text}
      </Link>
      {!compact && !n.read_at && (
        <button className="text-button" disabled={pending} onClick={mark}>
          {l('Đánh dấu đã đọc', 'Mark read')}
        </button>
      )}
      {!compact && n.kind === 'resolved' && (
        <details>
          <summary>{l('Khiếu nại', 'Appeal')}</summary>
          <Form
            submit={l('Gửi khiếu nại', 'Submit appeal')}
            run={(b) => send('/me/appeals/' + n.ref, b)}
          >
            <Input name="reason" label={l('Giải thích', 'Reason')} required minLength={3} />
          </Form>
        </details>
      )}
      {n.kind === 'job_match' && <DismissJob id={n.ref} />}
      <Notice error={error} />
    </article>
  );
}
function Feed({ r, compact }) {
  const l = useCopy();
  if (r.error)
    return (
      <div className="feed-state">
        <Notice error={r.error} />
        <button className="text-button" onClick={r.reload}>
          {l('Thử lại', 'Retry')}
        </button>
      </div>
    );
  if (!r.data)
    return (
      <p className="feed-state" role="status">
        {l('Đang tải…', 'Loading…')}
      </p>
    );
  if (!r.data.length)
    return (
      <div className="feed-state">
        <Bell size={26} />
        <p>{l('Bạn chưa có thông báo nào.', 'No notifications yet.')}</p>
      </div>
    );
  const priority = (n) => n.pending_invitation && !n.read_at;
  const items = compact
    ? [...r.data.filter(priority), ...r.data.filter((n) => !priority(n))].slice(0, 5)
    : r.data;
  return items.map((n) => <Item n={n} compact={compact} key={n.id} />);
}
export function BellLink() {
  const r = useFeed(),
    l = useCopy(),
    [open, set] = useState(false),
    ref = useRef(),
    button = useRef(),
    location = useLocation();
  const count = r.data?.filter((n) => !n.read_at).length || 0;
  useEffect(() => set(false), [location.key]);
  useEffect(() => {
    if (!open) return;
    function outside(e) {
      if (!ref.current?.contains(e.target)) set(false);
    }
    function escape(e) {
      if (e.key === 'Escape') {
        set(false);
        button.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div className="bell-anchor" ref={ref}>
      <button
        className="bell-link"
        type="button"
        ref={button}
        aria-label={l('Thông báo', 'Notifications')}
        aria-expanded={open}
        aria-controls={open ? 'notification-panel' : undefined}
        onClick={() => {
          if (!open) r.reload();
          set(!open);
        }}
      >
        <Bell weight={open ? 'fill' : 'regular'} size={21} />
        {count > 0 && <b>{count}</b>}
      </button>
      {open && (
        <section
          id="notification-panel"
          aria-label={l('Thông báo gần đây', 'Recent notifications')}
        >
          <div className="feed-heading">
            <h2>{l('Thông báo', 'Notifications')}</h2>
            <small>
              {count} {l('chưa đọc', 'unread')}
            </small>
            <button
              type="button"
              aria-label={l('Đóng', 'Close')}
              onClick={() => {
                set(false);
                button.current.focus();
              }}
            >
              <X size={18} />
            </button>
          </div>
          <div className="feed-scroll">
            <UndoDismiss />
            <Feed r={r} compact />
          </div>
          <Link to="/notifications" onClick={() => set(false)} className="feed-more">
            {l('Xem chi tiết', 'View details')}
            <ArrowRight size={16} />
          </Link>
        </section>
      )}
    </div>
  );
}
export function Inbox() {
  const l = useCopy(),
    r = useFeed();
  useNoticeFocus('notice', !!r.data);
  return (
    <div className="market">
      <h1>{l('Thông báo', 'Notifications')}</h1>
      <div className="feed-all">
        <UndoDismiss />
        <Feed r={r} />
      </div>
    </div>
  );
}
