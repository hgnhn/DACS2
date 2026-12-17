import { useEffect, useState, useRef } from 'react';
import { CheckCircle, DeviceMobile } from '@phosphor-icons/react';
import { api } from './api.js';
import { useCopy } from './Market.jsx';
import { Notice } from './shared.jsx';

export function PhoneCheck({ number, mode, verified, onVerified, busy, setBusy }) {
  const l = useCopy();
  const [challenge, setChallenge] = useState(null),
    [code, setCode] = useState(''),
    [error, setError] = useState(null),
    [now, setNow] = useState(Date.now);
  const input = useRef(null);
  const retry = Math.max(0, Math.ceil(((challenge?.retryAt || 0) - now) / 1000));
  const sent = challenge?.number === number;
  const expired = sent && challenge.expiresAt <= now;
  useEffect(() => {
    if (!challenge || expired) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [challenge, expired]);
  useEffect(() => {
    setError(null);
    setCode('');
  }, [number]);
  async function run(confirm) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await api('/me/phone/' + (confirm ? 'verify' : 'request'), {
        method: 'POST',
        body: confirm ? { phone: number, code } : { phone: number },
      });
      if (confirm) {
        onVerified(data.verifiedPhone);
        return;
      }
      const time = Date.now();
      setNow(time);
      setCode('');
      setChallenge({
        number,
        retryAt: time + data.retryIn * 1000,
        expiresAt: time + data.expiresIn * 1000,
        demoCode: data.demoCode,
      });
      requestAnimationFrame(() => input.current?.focus());
    } catch (e) {
      if (e.code === 'ALREADY_VERIFIED') onVerified(number);
      else setError(e);
    } finally {
      setBusy(false);
    }
  }
  if (verified)
    return (
      <div className="otp-ok" role="status">
        <CheckCircle weight="fill" size={20} />
        {mode === 'demo'
          ? l('Đã xác minh số điện thoại (mô phỏng)', 'Phone verified (demo)')
          : l('Đã xác minh số điện thoại', 'Phone verified')}
      </div>
    );
  if (mode === 'off') return <Notice error={{ code: 'SMS_UNAVAILABLE' }} />;
  return (
    <section className="apply-otp">
      <strong>
        <DeviceMobile size={21} />
        {l('Xác minh số điện thoại', 'Verify your phone')}
      </strong>
      <p>
        {l(
          'Xác minh một lần trước khi nộp đơn đầu tiên. Nếu đổi số, bạn cần xác minh lại.',
          'Verify once before your first application and again if you change numbers.',
        )}
      </p>
      {mode === 'demo' && (
        <p role="status">
          {l(
            'Mô phỏng SMS tại máy này. Không gửi tin nhắn thật.',
            'Local SMS simulation. No real SMS will be sent.',
          )}{' '}
          {sent && !expired && challenge.demoCode && (
            <b>
              {l('Mã thử', 'Demo code')} <output>{challenge.demoCode}</output>
            </b>
          )}
        </p>
      )}
      {mode !== 'demo' && sent && !challenge.resume && !expired && (
        <p role="status">
          {l('Đã gửi mã đến', 'Code sent to')} {number}.{' '}
          {l('Mã có hiệu lực trong 5 phút.', 'Valid for 5 minutes.')}
        </p>
      )}
      {expired && (
        <p role="alert">
          {l('Mã đã hết hạn. Hãy gửi lại mã.', 'Code expired. Request a new code.')}
        </p>
      )}
      <div className="otp-actions">
        <button
          type="button"
          className="button secondary"
          disabled={!number || busy || retry > 0}
          onClick={() => run(false)}
        >
          {sent ? l('Gửi lại mã', 'Resend code') : l('Gửi mã OTP', 'Send OTP')}
          {retry > 0 && ' (' + retry + 's)'}
        </button>
        {!sent && number && (
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() =>
              setChallenge({
                number,
                expiresAt: Date.now() + 300000,
                retryAt: challenge?.retryAt || 0,
                resume: true,
              })
            }
          >
            {l('Đã có mã', 'I have a code')}
          </button>
        )}
      </div>
      {sent && !expired && (
        <div className="otp-actions">
          <label>
            {l('Mã OTP', 'OTP code')}
            <input
              ref={input}
              autoComplete="one-time-code"
              inputMode="numeric"
              placeholder="000000"
              maxLength={6}
              disabled={busy}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (code.length === 6) run(true);
                }
              }}
            />
          </label>
          <button
            type="button"
            className="button primary"
            disabled={busy || code.length !== 6}
            onClick={() => run(true)}
          >
            {l('Xác minh mã', 'Verify code')}
          </button>
        </div>
      )}
      <Notice error={error} />
    </section>
  );
}
