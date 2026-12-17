import { useTranslation } from 'react-i18next';
import { cvIssues } from '../../shared/resume.js';
import { useAuth } from './shared.jsx';
import { useCopy } from './Market.jsx';

export function CvCheck({ result, profile, compact = false }) {
  const { user } = useAuth(),
    { t } = useTranslation(),
    l = useCopy();
  const { fields, pageCount, pagesRead, unreadPages, ocrPages, truncated, text, overflow } = result;
  const labels = (key) =>
    t({ experience: 'experienceDetails', location: 'locationResume' }[key] || key);
  const { different, missing, ambiguous, blocked } = cvIssues(
    result,
    { name: profile.name, email: user.email },
    profile.phone,
  );
  const values = { name: profile.name, email: user.email, phone: profile.phone };
  return (
    <div className="cv-check">
      <p className="field-hint">
        {l('Đã đọc', 'Read')} {pagesRead}/{pageCount} {l('trang', 'pages')}
        {!!ocrPages.length && ' · OCR ' + l('trang ', 'pages ') + ocrPages.join(', ')}
      </p>
      {truncated && (
        <p role="alert" className="field-error">
          {t('error_CV_INCOMPLETE')}{' '}
          {unreadPages.length > 0 &&
            l('Trang chưa rõ ', 'Unreadable pages ') + unreadPages.join(', ')}
        </p>
      )}
      {blocked && (
        <section
          className="cv-conflict"
          role="alert"
          aria-label={l('Đối chiếu liên hệ', 'Compare contact details')}
        >
          <strong>{l('Thông tin cần đối chiếu', 'Check these differences')}</strong>
          <p>
            <b>{l('Chưa thể nộp CV này', 'This CV cannot be submitted')}</b>
          </p>
          {!!missing.length && (
            <p>
              {l('Chưa đọc được', 'Not detected')} · {missing.map(labels).join(', ')}
            </p>
          )}
          {!!ambiguous.length && (
            <p>
              {l('Có nhiều giá trị khác nhau', 'Conflicting values')} ·{' '}
              {ambiguous.map(labels).join(', ')}
            </p>
          )}
          {different.map((key) => (
            <div key={key}>
              <b>{labels(key)}</b>
              <span>CV · {fields[key]}</span>
              <span>
                {key === 'phone' ? l('Biểu mẫu đã lưu', 'Saved form') : l('Tài khoản', 'Account')} ·{' '}
                {values[key]}
              </span>
            </div>
          ))}
          <p>
            {l(
              'Hãy sửa CV gốc rồi tải lại. Ghi rõ họ tên và email đã xác minh của tài khoản. Nếu có số điện thoại ở cả hai nơi, hai số phải khớp. Nếu bản quét bị đọc sai, hãy dùng PDF có lớp chữ.',
              'Upload a corrected CV with your account name and verified email. Phone numbers must match when present in both places. If OCR is incorrect, use a text PDF.',
            )}
          </p>
        </section>
      )}
      {!!overflow.length && (
        <p className="field-hint">
          {l('Các mục dài đã được rút gọn trong biểu mẫu', 'Shortened form fields')} ·{' '}
          {overflow.map(labels).join(', ')}.{' '}
          {l('Tệp đính kèm vẫn giữ nguyên.', 'The attached file stays intact.')}
        </p>
      )}
      <details open={!compact}>
        <summary>
          {l('Các mục nhận diện được', 'Detected fields')} ({Object.keys(fields).length})
        </summary>
        <dl>
          {Object.entries(fields).map(([key, v]) => (
            <div key={key}>
              <dt>{labels(key)}</dt>
              <dd>{Array.isArray(v) ? v.join(', ') : v}</dd>
            </div>
          ))}
        </dl>
        {Object.keys(fields).length === 0 && (
          <p>
            {l(
              'Chưa phân loại được các mục. Kiểm tra văn bản và bản PDF.',
              'Sections could not be identified. Check the text and PDF.',
            )}
          </p>
        )}
      </details>
      <details>
        <summary>{l('Xem toàn bộ chữ đã đọc', 'View all extracted text')}</summary>
        <pre tabIndex={0}>{text}</pre>
      </details>
    </div>
  );
}
