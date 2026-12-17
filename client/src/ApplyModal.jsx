import { useEffect, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FilePdf,
  UserCircle,
  UploadSimple,
  PaperPlaneTilt,
} from '@phosphor-icons/react';
import { PhoneCheck } from './PhoneCheck.jsx';
import { CvCheck } from './CvCheck.jsx';
import { cvIssues, normalizedPhone, validMobile } from '../../shared/resume.js';
import { api } from './api.js';
import { Field, Modal, Notice, ResourceState, useAuth, useFormat, useResource } from './shared.jsx';
import { CvInput, validCv } from './CvInput.jsx';
import { CvPreviewButton } from './CvPreviewButton.jsx';
import './apply.css';

export default function ApplyModal({ job, invitationId, onClose, onSuccess }) {
  const profile = useResource('/me/profile'),
    cvs = useResource('/me/cvs'),
    certs = useResource('/me/certificates');
  const [busy, setBusy] = useState(false);
  const state = [profile, cvs, certs].find((r) => r.error || r.loading) || profile;
  return (
    <Modal
      title="apply"
      className="apply-dialog"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="apply-job">
        <strong>{job.title}</strong>
        <span>{job.company?.name}</span>
      </div>
      <ResourceState resource={state}>
        {profile.data && cvs.data && certs.data && (
          <Wizard
            {...{ job, invitationId, onSuccess, onClose, busy, setBusy }}
            profile={profile.data}
            files={cvs.data.filter((c) => !c.archived)}
            certs={certs.data}
          />
        )}
      </ResourceState>
    </Modal>
  );
}
const manual = 'profile',
  upload = 'upload';
function Wizard({ job, invitationId, onSuccess, onClose, busy, setBusy, profile, files, certs }) {
  const { t, i18n } = useTranslation(),
    { user } = useAuth(),
    { date } = useFormat();
  const l = (vi, en) => (i18n.language === 'en' ? en : vi);
  const ready = !!(profile.phone?.trim() && profile.skills?.length);
  const primary = profile.activeCvId || manual;
  const [documents, setDocuments] = useState(() =>
    [...files].sort((a, b) => Number(b.id === primary) - Number(a.id === primary)),
  );
  const [choice, choose] = useState(() =>
    files.some((c) => c.id === primary) || (primary === manual && ready)
      ? primary
      : files.length || ready
        ? ''
        : upload,
  );
  const [step, setStep] = useState(0),
    [error, setError] = useState(),
    [selected, setSelected] = useState([]),
    [note, setNote] = useState(''),
    [answers, setAnswers] = useState([]),
    [contact, setContact] = useState({}),
    [confirmed, setConfirmed] = useState(false);
  const heading = useRef(),
    pending = useRef(false);
  const questions = job.questions || [];
  const file = documents.find((c) => c.id === choice);
  const online = choice === manual;
  const filename = online ? t('generatedCV') : file?.originalName;
  const preview = online ? '/me/resume/download?format=pdf' : '/me/cvs/' + choice + '/download';
  const read = useResource(file ? '/me/cvs/' + file.id + '/fields' : null);
  const recognized = read.data?.cvId === file?.id ? read.data?.fields : null;
  const name = profile.name;
  const [verifiedPhone, setVerifiedPhone] = useState(profile.verifiedPhone || '');
  const phone = online
    ? profile.phone
    : recognized?.phone || (contact.phone ?? (profile.phone || verifiedPhone));
  const verified = !!verifiedPhone && normalizedPhone(phone) === verifiedPhone;
  const checkedFile = !!(
    file &&
    recognized &&
    !read.loading &&
    !read.error &&
    !read.data.truncated &&
    !cvIssues(read.data, { name, email: user.email }, profile.phone).blocked
  );
  const steps = [l('Hồ sơ', 'Document'), l('Thông tin', 'Details'), l('Xác nhận', 'Review')];
  const canContinue = online ? ready : checkedFile;
  const phoneMismatch =
    !online &&
    phone.trim() &&
    profile.phone &&
    normalizedPhone(phone) !== normalizedPhone(profile.phone);
  const infoComplete =
    !phoneMismatch &&
    validMobile(phone) &&
    verified &&
    name.trim().length >= 2 &&
    questions.every((q, i) => answers[i]?.trim());
  const switchTo = (id) => {
    if (id !== choice) {
      choose(id);
      setError(null);
      setContact({});
      setConfirmed(false);
    }
  };
  const go = (n) => {
    setError(null);
    setConfirmed(false);
    setStep(n);
  };
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('dialog')?.scrollTo(0, 0);
  }, [step]);
  async function uploadFile(f) {
    if (!f || pending.current) return;
    if (!validCv(f)) {
      setError({ code: 'INVALID_UPLOAD_CV' });
      return;
    }
    setError(null);
    pending.current = true;
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', f);
      const { data } = await api('/me/cvs', { method: 'POST', body });
      setDocuments((prev) => [data, ...prev]);
      switchTo(data.id);
    } catch (e) {
      setError(e);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function submit() {
    if (pending.current || !canContinue || !infoComplete || (!online && !confirmed)) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    const body = {
      cvId: online ? null : file.id,
      profileRevision: profile.profileRevision,
      ...(!online && {
        reviewedCvId: file.id,
        contact: { name: name.trim(), phone: phone.trim() },
      }),
      coverLetter: note,
      certificateIds: selected,
      responses: questions.map((question, i) => ({ question, answer: answers[i] })),
    };
    try {
      const result = await api(
        invitationId ? '/me/invitations/' + invitationId : '/jobs/' + job.id + '/applications',
        {
          method: invitationId ? 'PATCH' : 'POST',
          body: invitationId ? { ...body, action: 'accept' } : body,
        },
      );
      onSuccess(result.data);
    } catch (e) {
      if (e.code === 'PHONE_UNVERIFIED') {
        setVerifiedPhone('');
        go(1);
      }
      setError(e);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }
  function option(id, Icon, title, desc, disabled = false) {
    return (
      <div
        key={id}
        className={
          'apply-choice' + (choice === id ? ' selected' : '') + (disabled ? ' incomplete' : '')
        }
      >
        <label>
          <input
            type="radio"
            name="source"
            disabled={busy || disabled}
            value={id}
            checked={choice === id}
            onChange={() => switchTo(id)}
          />
          <Icon size={23} />
          <span>
            <strong>{title}</strong>
            {id === primary && !disabled && <small>{l('Mặc định', 'Default')}</small>}
            <span>{desc}</span>
          </span>
        </label>
        {id !== upload && !disabled && (
          <CvPreviewButton
            path={id === manual ? '/me/resume/download?format=pdf' : '/me/cvs/' + id + '/download'}
            filename={id === manual ? 'JobRadius.pdf' : title}
          />
        )}
        {disabled && (
          <a href="/candidate/profile" target="_blank" rel="noreferrer">
            {l('Hoàn thiện', 'Complete')}
          </a>
        )}
      </div>
    );
  }
  const readHint = file && (
    <div role="status">
      {read.loading ? (
        <p className="field-hint">{l('Đang đối chiếu nội dung CV…', 'Checking your CV…')}</p>
      ) : read.error ? (
        <>
          <p className="field-error">
            {read.error.code === 'NO_TEXT'
              ? l(
                  'Không đọc được chữ. Hãy chọn tệp rõ hơn hoặc dùng hồ sơ trực tuyến.',
                  'No readable text. Choose a clearer file or your online profile.',
                )
              : l(
                  'Chưa đọc được tệp. Thử lại hoặc chọn tệp khác.',
                  'Could not read the file. Retry or select a different file.',
                )}
          </p>
          <button type="button" className="text-button" onClick={read.reload}>
            {l('Đọc lại', 'Retry')}
          </button>
        </>
      ) : (
        recognized && <CvCheck key={file.id} result={read.data} profile={profile} compact />
      )}
    </div>
  );
  return (
    <>
      <ol className="apply-progress">
        {steps.map((s, i) => (
          <li
            key={s}
            className={i <= step ? 'reached' : ''}
            aria-current={i === step ? 'step' : undefined}
          >
            <span>{i < step ? <Check size={15} weight="bold" /> : i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <h3 tabIndex="-1" ref={heading}>
        {
          [
            l('Chọn một hồ sơ để gửi', 'Choose one document'),
            l('Thông tin ứng tuyển', 'Application details'),
            l('Kiểm tra trước khi gửi', 'Review your application'),
          ][step]
        }
      </h3>
      {step === 0 && (
        <>
          <p className="field-hint">
            {l(
              'Ứng tuyển miễn phí. Lựa chọn này chỉ áp dụng cho vị trí hiện tại.',
              'Applying is free. This choice only applies to this position.',
            )}
          </p>
          <div className="apply-options">
            {primary === manual &&
              ready &&
              option(manual, UserCircle, t('generatedCV'), profile.name)}
            {documents.map((c) =>
              option(
                c.id,
                FilePdf,
                c.originalName,
                date(c.createdAt) + ' · ' + Math.ceil(c.size / 1024) + ' KB',
              ),
            )}
            {(primary !== manual || !ready) &&
              option(
                manual,
                UserCircle,
                l('Hồ sơ trực tuyến', 'Online profile'),
                ready ? profile.name : l('Cần số điện thoại và kỹ năng', 'Add phone and skills'),
                !ready,
              )}
            {option(
              upload,
              UploadSimple,
              l('Tải CV mới', 'Upload a new CV'),
              'PDF, DOCX, JPG, PNG · ≤ 5 MiB',
            )}
          </div>
          {choice === upload && (
            <>
              <CvInput onFile={uploadFile} disabled={busy} />
              <p className="field-hint">
                {l(
                  'Tệp được lưu vào thư viện riêng và không đổi bản mặc định. Ảnh và phần chữ trong DOCX được chuyển thành PDF. Hãy xem trước để kiểm tra bố cục.',
                  'Uploads stay in your library without changing the default. Images and DOCX text are converted to PDF. Preview before applying.',
                )}
              </p>
            </>
          )}
          {readHint}
        </>
      )}
      {step === 1 && (
        <div className="apply-details">
          <div className="form-grid">
            <Field name="name" value={name} required readOnly maxLength={120} />
            <Field
              name="phone"
              type="tel"
              required
              disabled={busy}
              value={phone}
              onChange={(e) => setContact({ ...contact, phone: e.target.value })}
              readOnly={online || !!recognized?.phone}
              error={
                phoneMismatch
                  ? 'phoneMismatch'
                  : phone && !validMobile(phone)
                    ? 'mobileRequired'
                    : null
              }
              maxLength={40}
            />
          </div>
          <Field name="email" value={user.email} readOnly />
          {!online && (
            <p className="field-hint">
              {recognized?.phone
                ? l(
                    'Số điện thoại lấy từ CV. Tên và email lấy từ tài khoản.',
                    'Phone from the CV. Name and email from your account.',
                  )
                : l(
                    'Không đọc được số trên CV. Kiểm tra hoặc bổ sung số di động dùng cho đơn này.',
                    'Check or enter a mobile number for this application.',
                  )}
            </p>
          )}
          {!validMobile(phone) && (online || recognized?.phone) && (
            <p className="field-error">
              {online ? (
                <a href="/candidate/profile" rel="noreferrer" target="_blank">
                  {l(
                    'Cập nhật số trong hồ sơ rồi mở lại đơn',
                    'Update your profile and reopen this application',
                  )}
                </a>
              ) : (
                l(
                  'Hãy sửa số di động trên CV và tải lại.',
                  'Correct your mobile number and upload the CV again.',
                )
              )}
            </p>
          )}
          <PhoneCheck
            number={!phoneMismatch && validMobile(phone) ? normalizedPhone(phone) : ''}
            verified={verified}
            mode={profile.smsMode}
            onVerified={setVerifiedPhone}
            busy={busy}
            setBusy={setBusy}
          />
          <Field
            name="coverLetter"
            as="textarea"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={4}
            maxLength={6000}
            hint="optional"
          />
          {!!certs.length && (
            <fieldset className="apply-cert">
              <legend>{t('shareDocs')}</legend>
              {certs.map((c) => (
                <label key={c.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(c.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, c.id]
                          : selected.filter((id) => id !== c.id),
                      )
                    }
                  />
                  {c.name}
                  {c.issuer && ' · ' + c.issuer}
                </label>
              ))}
            </fieldset>
          )}
          {!!questions.length && <h4>{l('Câu hỏi của nhà tuyển dụng', 'Employer questions')}</h4>}
          {questions.map((q, i) => (
            <label key={i}>
              {q} <span className="required-mark">*</span>
              <textarea
                name={'answer' + i}
                required
                maxLength={1500}
                rows={3}
                value={answers[i] || ''}
                onChange={(e) => {
                  const copy = [...answers];
                  copy[i] = e.target.value;
                  setAnswers(copy);
                }}
              />
            </label>
          ))}
        </div>
      )}
      {step === 2 && (
        <div className="apply-review">
          <div className="apply-choice selected">
            <FilePdf size={24} />
            <strong>{filename}</strong>
            <CvPreviewButton path={preview} filename={online ? 'JobRadius.pdf' : filename} />
          </div>
          <dl>
            <dt>{l('Liên hệ', 'Contact')}</dt>
            <dd>{[name.trim(), user.email, phone.trim()].filter(Boolean).join(' · ')}</dd>
            {!online && (
              <>
                <dt>{l('Kỹ năng đọc từ CV', 'Skills found in the CV')}</dt>
                <dd>
                  {recognized?.skills?.join(', ') || l('Chưa nhận diện được', 'None detected')}
                </dd>
              </>
            )}
            <dt>{l('Minh chứng đính kèm', 'Attached evidence')}</dt>
            <dd>
              {certs
                .filter((c) => selected.includes(c.id))
                .map((c) => c.name)
                .join(', ') || l('Không đính kèm', 'None')}
            </dd>
            {note.trim() && (
              <>
                <dt>{t('coverLetter')}</dt>
                <dd>{note.trim()}</dd>
              </>
            )}
            {questions.map((q, i) => (
              <div key={i}>
                <dt>{q}</dt>
                <dd>{answers[i].trim()}</dd>
              </div>
            ))}
          </dl>
          {!online && (
            <>
              {readHint}
              <label className="cv-confirm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                {l(
                  'Tôi đã kiểm tra CV và xác nhận thông tin liên hệ dùng cho đơn này.',
                  'I checked this CV and confirm the contact details for this application.',
                )}
              </label>
            </>
          )}
          <p className="field-hint">
            {l(
              'Nhà tuyển dụng sẽ nhận bản trên và thông tin hiển thị ở đây. Bạn chỉ có thể nộp một lần cho vị trí này.',
              'The employer receives this document and the details above. You can apply once for this position.',
            )}
          </p>
        </div>
      )}
      <Notice error={error} />
      <div className="apply-nav">
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => (step ? go(step - 1) : onClose())}
        >
          {step > 0 && <ArrowLeft size={17} />}
          {step ? l('Quay lại', 'Back') : l('Hủy', 'Cancel')}
        </button>
        <button
          type="button"
          className="button primary"
          disabled={
            busy ||
            !canContinue ||
            (step > 0 && !infoComplete) ||
            (step === 2 && !online && !confirmed)
          }
          onClick={() => {
            if (step === 1) setContact({ name, phone });
            step === 2 ? submit() : go(step + 1);
          }}
        >
          {busy
            ? t('working')
            : step === 0
              ? l('Tiếp tục', 'Continue')
              : step === 1
                ? l('Xem lại', 'Review')
                : t('sendApplication')}
          {step === 2 ? <PaperPlaneTilt size={18} /> : <ArrowRight size={18} />}
        </button>
      </div>
    </>
  );
}
