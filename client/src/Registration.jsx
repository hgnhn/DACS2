import { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { EnvelopeSimple, ArrowClockwise, ShieldCheck, SignOut } from '@phosphor-icons/react';
import { useCopy, send } from './Market.jsx';
import { Notice, ResourceState, useResource, useAuth, MutationButton } from './shared.jsx';
import { safeAuthNext } from './authNavigation.js';
import './registration.css';

let turnstile;
function loadWidget() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstile)
    turnstile = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject());
      script.onerror = () => {
        script.remove();
        reject();
      };
      document.head.append(script);
    }).catch(() => {
      turnstile = null;
      throw new Error('CAPTCHA_UNAVAILABLE');
    });
  return turnstile;
}
export function Captcha({ action, refresh, error }) {
  const r = useResource(action === 'login' ? '/auth/challenge?action=login' : '/auth/challenge'),
    l = useCopy(),
    ref = useRef();
  const [token, setToken] = useState(''),
    [failed, setFailed] = useState(false);
  const key = r.data?.siteKey;
  useEffect(() => {
    if (!key) return;
    let cancelled = false,
      widget;
    const unavailable = () => {
      if (!cancelled) {
        setToken('');
        setFailed(true);
      }
    };
    loadWidget()
      .then((api) => {
        if (cancelled || !ref.current) return;
        widget = api.render(ref.current, {
          sitekey: key,
          size: 'flexible',
          action,
          'response-field': false,
          callback: (t) => {
            if (!cancelled) {
              setToken(t);
              setFailed(false);
            }
          },
          'error-callback': unavailable,
          'expired-callback': unavailable,
          'timeout-callback': unavailable,
        });
      })
      .catch(unavailable);
    return () => {
      cancelled = true;
      if (widget != null) window.turnstile.remove(widget);
    };
  }, [key, action]);
  return (
    <div className="signup-captcha">
      <div className="captcha-heading">
        <ShieldCheck size={20} weight="duotone" /> CAPTCHA
        <button type="button" className="text-button" onClick={refresh}>
          <ArrowClockwise size={16} />
          {l('Đổi mã', 'Refresh')}
        </button>
      </div>
      {r.loading && <p role="status">{l('Đang tải…', 'Loading…')}</p>}
      {r.data?.image ? (
        <div className="captcha-image">
          <img alt={l('Ảnh CAPTCHA gồm 6 ký tự', 'Six-character CAPTCHA')} src={r.data.image} />
          <label>
            {l('Nhập mã trong ảnh', 'Enter the code shown')}
            <input
              name="challenge"
              autoComplete="off"
              required
              maxLength={6}
              autoCapitalize="characters"
              spellCheck="false"
              placeholder="••••••"
              aria-invalid={!!error}
            />
          </label>
        </div>
      ) : (
        <>
          <div ref={ref} />
          <input type="hidden" name="challenge" value={token} required />
        </>
      )}
      {r.data?.image && (
        <p className="field-hint">
          {l(
            'Gồm 6 ký tự, không phân biệt chữ hoa và chữ thường.',
            'Six characters, case insensitive.',
          )}
        </p>
      )}
      {error && !failed && !r.error && (
        <p className="field-error" role="alert">
          {l('Vui lòng hoàn thành CAPTCHA.', 'Please complete the CAPTCHA.')}
        </p>
      )}
      <Notice error={r.error || (failed ? { code: 'CAPTCHA_UNAVAILABLE' } : null)} />
    </div>
  );
}

export function Verification() {
  const r = useResource('/me/verification'),
    l = useCopy();
  const { user, logout, reloadUser } = useAuth(),
    navigate = useNavigate(),
    location = useLocation();
  const [code, setCode] = useState(''),
    [error, setError] = useState(),
    [busy, setBusy] = useState(false),
    [now, setNow] = useState(Date.now());
  const [received, setReceived] = useState(Date.now());
  useEffect(() => {
    const n = Date.now();
    setReceived(n);
    setNow(n);
    if (r.data?.verified) {
      reloadUser().catch(setError);
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [r.data, reloadUser]);
  const elapsed = Math.max(0, Math.floor((now - received) / 1000));
  const cooldown = Math.max(0, (r.data?.retryIn ?? 0) - elapsed);
  const remaining = Math.max(0, (r.data?.expiresIn ?? 0) - elapsed);
  const next = safeAuthNext(new URLSearchParams(location.search).get('next'));
  async function verify(e) {
    e.preventDefault();
    if (busy || code.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      await send('/auth/verify-email', { code });
      await reloadUser();
    } catch (err) {
      setError(err);
      if (err.code === 'INVALID_CODE') {
        setCode('');
        r.reload();
      }
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setBusy(true);
    setError(null);
    try {
      await send('/auth/resend-verification');
      setCode('');
      r.reload();
    } catch (err) {
      setError(err);
      if (err.status === 429) r.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="email-step">
      <EnvelopeSimple size={42} color="var(--accent)" weight="duotone" />
      <h1>{l('Xác minh email', 'Verify your email')}</h1>
      <p>
        {l('Hoàn tất đăng ký cho', 'Finish signing up for')} <strong>{user.email}</strong>
      </p>
      <ResourceState resource={r}>
        {remaining > 0 ? (
          <>
            <p>
              {r.data?.demoMail
                ? l(
                    'Mở hộp thư thử nghiệm bên dưới để lấy mã.',
                    'Open the test inbox below to get your code.',
                  )
                : l(
                    'Kiểm tra hộp thư đến và thư rác để lấy mã.',
                    'Check your inbox and spam folder for the code.',
                  )}
            </p>
            <form onSubmit={verify}>
              <label>
                {l('Mã xác minh gồm 6 chữ số', 'Six-digit verification code')}
                <input
                  name="code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                  pattern="[0-9]{6}"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  placeholder="000000"
                  disabled={busy}
                />
              </label>
              <p className="field-hint">
                {l('Mã còn hiệu lực trong', 'Code expires in')} {Math.floor(remaining / 60)}:
                {String(remaining % 60).padStart(2, '0')}
              </p>
              <button className="button primary" disabled={busy || code.length !== 6}>
                {l('Xác minh email', 'Verify email')}
              </button>
            </form>
          </>
        ) : (
          <p>
            {l(
              'Chưa có mã hợp lệ. Hãy yêu cầu mã mới để tiếp tục.',
              'There is no active code. Request a new code to continue.',
            )}
          </p>
        )}
        <button className="text-button" disabled={busy || cooldown > 0} onClick={resend}>
          {l('Gửi lại mã', 'Resend code')}
          {cooldown > 0 ? ' (' + cooldown + 's)' : ''}
        </button>
        {remaining > 0 && r.data?.demoCode && (
          <details className="demo-inbox">
            <summary>{l('Hộp thư thử nghiệm', 'Test inbox')}</summary>
            <p>
              {l(
                'Máy cục bộ chưa kết nối SMTP. Không có email thật được gửi.',
                'SMTP is not connected. No real email has been sent.',
              )}
            </p>
            <strong>{r.data.demoCode}</strong>
          </details>
        )}
      </ResourceState>
      <Notice error={error} />
      <MutationButton
        className="text-button"
        disabled={busy}
        onClick={logout}
        onSuccess={() =>
          navigate('/login' + (next ? '?' + new URLSearchParams({ next }) : ''), { replace: true })
        }
      >
        <SignOut size={18} />
        {l('Đăng xuất', 'Log out')}
      </MutationButton>
    </section>
  );
}
