import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck } from '@phosphor-icons/react';
import { Notice, useAuth, useResource } from './shared.jsx';
import { api, refreshCsrf } from './api.js';
import { useCopy } from './Market.jsx';
import './admin-security.css';

function LostFactor({ mfa, back }) {
  const l = useCopy(),
    state = mfa.data.recovery?.state;
  const [waiting, setWaiting] = useState(state === 'pending'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [sent, setSent] = useState(null),
    [retry, setRetry] = useState(0);
  const approved = state === 'approved';
  useEffect(() => {
    if (!retry) return;
    const t = setTimeout(() => setRetry((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [retry]);
  async function act(e) {
    e.preventDefault();
    if (busy) return;
    const verify = e.currentTarget.tagName === 'FORM';
    setBusy(true);
    setError(null);
    try {
      const { data } = await api('/auth/admin-recovery/' + (verify ? 'confirm' : 'send'), {
        method: 'POST',
        body: verify ? { code: new FormData(e.currentTarget).get('code') } : {},
      });
      if (data.setupRequired) {
        back();
        mfa.reload();
      } else if (data.pending) setWaiting(true);
      else {
        setSent(data);
        setRetry(60);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lost-factor">
      {waiting ? (
        <>
          <strong>{l('Đang chờ xác minh độc lập', 'Independent review pending')}</strong>
          <p>
            {l(
              'Liên hệ quản trị viên tối cao khác để đối chiếu trực tiếp hoặc qua số điện thoại tổ chức đã lưu. Yêu cầu có hạn 24 giờ. Sau khi được duyệt, đăng nhập lại trong 30 phút để nhận mã liên kết thiết bị mới.',
              'Contact another root administrator to verify in person or by callback. Requests expire in 24 hours. Sign in again within 30 minutes of approval to receive a pairing code.',
            )}
          </p>
        </>
      ) : (
        <>
          <strong>
            {approved
              ? l('Đã duyệt khôi phục', 'Recovery approved')
              : l('Mất thiết bị và mã dự phòng', 'Lost device and backup codes')}
          </strong>
          <p>
            {approved
              ? l(
                  'Xác minh email lần cuối rồi liên kết thiết bị mới. Hoàn tất trong 30 phút kể từ lúc được duyệt.',
                  'Verify your email again and pair a new device within 30 minutes of approval.',
                )
              : l(
                  'Xác minh email đã đăng ký để gửi yêu cầu cho quản trị viên tối cao khác. Họ sẽ kiểm tra danh tính của bạn qua kênh độc lập.',
                  'Verify your registered email to request an independent identity check by another root administrator.',
                )}
          </p>
          <button
            type="button"
            className="button secondary"
            onClick={act}
            disabled={busy || !!retry}
          >
            {sent ? l('Gửi lại mã', 'Resend code') : l('Gửi mã qua email', 'Send email code')}
            {retry ? ' (' + retry + 's)' : ''}
          </button>
          {(sent || state === 'email' || approved) && (
            <form onSubmit={act}>
              {sent?.demoCode && (
                <p role="status">
                  {l('Hộp thư mô phỏng', 'Demo mailbox')} · <output>{sent.demoCode}</output>
                </p>
              )}
              <label>
                {l('Mã email 8 chữ số', '8-digit email code')}
                <input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  required
                />
              </label>
              <p>
                {l(
                  'Mã có hiệu lực 5 phút. Không cung cấp mã cho người duyệt.',
                  'Valid for 5 minutes. Never share the code with a reviewer.',
                )}
              </p>
              <button className="button primary" disabled={busy}>
                {approved
                  ? l('Liên kết thiết bị mới', 'Pair new device')
                  : l('Gửi yêu cầu khôi phục', 'Request recovery')}
              </button>
            </form>
          )}
          <Notice error={error} />
        </>
      )}
      {!mfa.data.suspended && (
        <button type="button" className="text-button" onClick={back}>
          {l('Dùng Authenticator', 'Use Authenticator')}
        </button>
      )}
    </div>
  );
}
export function AdminSecurity({ activate = false }) {
  const l = useCopy(),
    navigate = useNavigate(),
    auth = useAuth();
  const mfa = useResource(activate ? null : '/auth/admin-mfa');
  const setup = mfa.data?.setup;
  const [codes, setCodes] = useState(null),
    [done, setDone] = useState(false),
    [recovery, setRecovery] = useState(false),
    [lost, setLost] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError(null);
    try {
      if (activate) {
        if (data.password !== data.repeat) {
          setError({ code: 'ADMIN_PASSWORD_MISMATCH' });
          return;
        }
        await api('/auth/admin-activate', {
          method: 'POST',
          body: { password: data.password, token: location.hash.slice(1) },
        });
        window.history.replaceState(window.history.state, '', location.pathname);
        setDone(true);
        return;
      }
      const { data: result } = await api('/auth/admin-mfa', {
        method: 'POST',
        body: { code: data.code.trim() },
      });
      form.reset();
      if (result.setupRequired) {
        setRecovery(false);
        mfa.reload();
        return;
      }
      await refreshCsrf();
      auth.setUser(result.user);
      if (result.recoveryCodes) {
        setCodes(result.recoveryCodes);
        return;
      }
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-security">
      <div className="admin-kicker">
        <ShieldCheck size={22} weight="duotone" />
        JobRadius · {l('Quản trị', 'Administration')}
      </div>
      <h1>
        {activate
          ? l('Kích hoạt tài khoản', 'Activate account')
          : codes
            ? l('Lưu mã khôi phục', 'Save recovery codes')
            : setup
              ? l('Liên kết Authenticator', 'Set up Authenticator')
              : l('Xác thực hai lớp', 'Two-factor authentication')}
      </h1>
      {codes ? (
        <>
          <p>
            {l(
              'Cất 8 mã này ở nơi an toàn, tách khỏi điện thoại. Mỗi mã dùng một lần để liên kết lại thiết bị sau khi nhập mật khẩu. Mã chỉ hiện lần này.',
              'Store these 8 codes safely, separately from your phone. Each can be used once after entering your password to pair a new device. Shown only once.',
            )}
          </p>
          <div className="recovery-list">
            {codes.map((c) => (
              <code key={c}>{c}</code>
            ))}
          </div>
          <button className="button primary" onClick={() => navigate('/admin', { replace: true })}>
            {l('Đã lưu mã, vào quản trị', 'Codes saved, continue')}
          </button>
        </>
      ) : done ? (
        <p role="status">
          {l(
            'Đã đặt mật khẩu. Đăng nhập để liên kết ứng dụng xác thực.',
            'Password saved. Sign in to pair your authenticator.',
          )}
        </p>
      ) : mfa.loading ? (
        <p>{l('Đang kiểm tra…', 'Checking…')}</p>
      ) : mfa.error ? (
        <Notice error={mfa.error} />
      ) : !activate && !setup && (mfa.data?.suspended || (lost ?? !!mfa.data?.recovery)) ? (
        <LostFactor
          mfa={mfa}
          back={() => {
            setLost(false);
            setRecovery(false);
            setError(null);
          }}
        />
      ) : (
        <form onSubmit={submit}>
          {activate ? (
            <>
              <p>
                {l(
                  'Tự đặt mật khẩu cho tài khoản được mời. Liên kết chỉ dùng một lần trong 24 giờ.',
                  'Set your own password. This invitation is valid once within 24 hours.',
                )}
              </p>
              {['password', 'repeat'].map((name, i) => (
                <label key={name}>
                  {i
                    ? l('Nhập lại mật khẩu', 'Repeat password')
                    : l('Mật khẩu mới (ít nhất 12 ký tự)', 'New password (at least 12 characters)')}
                  <input
                    name={name}
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                </label>
              ))}
            </>
          ) : (
            <>
              {setup ? (
                <>
                  <p>
                    {l(
                      'Mở ứng dụng xác thực trên điện thoại, chọn thêm tài khoản rồi quét mã QR. Không chia sẻ mã này.',
                      'Add an account in your authenticator app, then scan the QR code. Keep it private.',
                    )}
                  </p>
                  <img
                    src={mfa.data.qr}
                    alt={l('Mã QR liên kết ứng dụng', 'Authenticator QR code')}
                  />
                  <details>
                    <summary>{l('Nhập khóa thủ công', 'Enter setup key manually')}</summary>
                    <code>{mfa.data.secret}</code>
                  </details>
                </>
              ) : (
                <p>
                  {recovery
                    ? l(
                        'Dùng một mã dự phòng để thiết lập lại ứng dụng xác thực.',
                        'Use a recovery code to set up your authenticator again.',
                      )
                    : l(
                        'Mở ứng dụng xác thực và nhập mã đang hiển thị cho JobRadius.',
                        'Enter the current JobRadius code from your authenticator app.',
                      )}
                </p>
              )}
              <label key={recovery ? 'recover' : 'code'}>
                {recovery
                  ? l('Mã khôi phục', 'Recovery code')
                  : l('Mã xác thực 6 chữ số', '6-digit code')}
                <input
                  name="code"
                  autoComplete="one-time-code"
                  inputMode={recovery ? 'text' : 'numeric'}
                  pattern={recovery ? '[0-9a-fA-F]{16}' : '[0-9]{6}'}
                  maxLength={recovery ? 16 : 6}
                  required
                />
              </label>
            </>
          )}
          <Notice error={error} />
          <button className="button primary" disabled={busy}>
            {activate ? l('Đặt mật khẩu', 'Set password') : l('Xác thực', 'Verify')}
          </button>
          {!activate && !setup && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setError(null);
                setRecovery(!recovery);
              }}
            >
              {recovery
                ? l('Dùng Authenticator', 'Use Authenticator')
                : l('Dùng mã khôi phục', 'Use a recovery code')}
            </button>
          )}
          {!activate && !setup && (
            <button type="button" className="text-button" onClick={() => setLost(true)}>
              {l('Mất cả thiết bị và mã dự phòng?', 'Lost your device and backup codes?')}
            </button>
          )}
        </form>
      )}
      {!codes && (
        <Link to="/login" replace>
          {l('Quay lại đăng nhập', 'Back to sign in')}
        </Link>
      )}
    </section>
  );
}
