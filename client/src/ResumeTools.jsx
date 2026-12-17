import { useState } from 'react';
import {
  Camera,
  CheckCircle,
  DownloadSimple,
  UploadSimple,
  UserCircle,
  FileText,
} from '@phosphor-icons/react';
import { api, queryString } from './api.js';
import { useCopy } from './Market.jsx';
import { DownloadButton, MutationButton, Notice } from './shared.jsx';
import { CvPreviewButton } from './CvPreviewButton.jsx';
import './resume.css';

export function SourcePicker({ file, active, onChange }) {
  const l = useCopy();
  return (
    <div
      className="resume-choice"
      role="group"
      aria-label={l('Cách tạo hồ sơ', 'Application source')}
    >
      {[
        [false, UserCircle, l('Tự tạo hồ sơ', 'Build a profile')],
        [true, UploadSimple, l('Dùng CV có sẵn', 'Use an existing CV')],
      ].map(([mode, Icon, title]) => (
        <button
          type="button"
          key={String(mode)}
          aria-pressed={file === mode}
          onClick={() => onChange(mode)}
        >
          <Icon size={23} />
          <span>{title}</span>
          {mode === active && (
            <small>
              <CheckCircle weight="fill" size={16} />
              {l('Đang dùng', 'In use')}
            </small>
          )}
        </button>
      ))}
    </div>
  );
}

function Portrait({ version, onChange }) {
  const l = useCopy(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState();
  async function upload(e) {
    const input = e.currentTarget,
      file = input.files?.[0];
    if (!file) return;
    input.value = '';
    if (file.size > 5242880) {
      setError({ code: 'FILE_TOO_LARGE' });
      return;
    }
    const body = new FormData();
    body.append('file', file);
    setBusy(true);
    setError(null);
    try {
      const result = await api('/me/profile/photo', { method: 'PUT', body });
      onChange(result.data.photoVersion);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="portrait">
      {version ? (
        <img src={'/api/v1/me/profile/photo?v=' + version} alt={l('Ảnh chân dung', 'Portrait')} />
      ) : (
        <span>
          <Camera size={29} />
        </span>
      )}
      <div>
        <label className="text-button">
          {busy
            ? l('Đang tải…', 'Uploading…')
            : version
              ? l('Đổi ảnh', 'Change photo')
              : l('Tải ảnh chân dung', 'Add portrait')}
          <input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={upload} />
        </label>
        <p className="field-hint">JPG, PNG · ≤ 5 MiB</p>
        {version && (
          <MutationButton
            disabled={busy}
            className="text-button"
            onClick={() => api('/me/profile/photo', { method: 'DELETE' })}
            onSuccess={() => {
              setError(null);
              onChange(null);
            }}
          >
            {l('Xóa ảnh', 'Remove photo')}
          </MutationButton>
        )}
      </div>
      <Notice error={error} />
    </div>
  );
}
export function ResumeTools({ file, cv, draft, dirty, version, onPhoto, template, onTemplate }) {
  const l = useCopy(),
    [photo, setPhoto] = useState(false);
  const ready = file ? cv && !cv.archived : !dirty && draft.phone?.trim() && draft.skills?.length;
  const path = (format) =>
    '/me/resume/download?' +
    queryString({ format, template, cvId: file ? cv?.id : null, photo: !file || photo ? 1 : 0 });
  return (
    <aside className="resume-tools">
      <h2>{l('Bản xuất', 'Export')}</h2>
      {file && (
        <p className="field-hint">
          {cv?.originalName || l('Chọn CV để xuất tệp.', 'Select a CV to export.')}
        </p>
      )}
      {!file && (
        <div className="cv-progress">
          <strong>{l('Nội dung CV', 'CV contents')}</strong>
          {[
            [l('Thông tin liên hệ', 'Contact'), !!draft.phone?.trim()],
            [l('Vị trí ứng tuyển', 'Target role'), draft.headline?.trim()],
            [l('Giới thiệu', 'Summary'), draft.bio?.trim()],
            [l('Kỹ năng', 'Skills'), draft.skills?.length],
            [
              l('Kinh nghiệm hoặc học vấn', 'Work or education'),
              draft.experience?.trim() ||
                draft.education?.trim() ||
                draft.history?.some((r) => r.title.trim()),
            ],
          ].map(([label, ok]) => (
            <div key={label}>
              <span>{label}</span>
              {ok ? (
                <CheckCircle size={18} weight="fill" aria-label={l('Đã có', 'Added')} />
              ) : (
                <small>{l('Chưa có', 'Missing')}</small>
              )}
            </div>
          ))}
        </div>
      )}
      {!file && <Portrait version={version} onChange={onPhoto} />}
      <fieldset className="resume-templates">
        <legend>{l('Mẫu trình bày', 'Layout')}</legend>
        {['basic', 'professional', 'student'].map((key, i) => (
          <button
            type="button"
            key={key}
            className={'layout-' + key}
            aria-pressed={template === key}
            onClick={() => onTemplate(key)}
          >
            <span aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {
              [l('Cơ bản', 'Basic'), l('Chuyên nghiệp', 'Professional'), l('Sinh viên', 'Student')][
                i
              ]
            }
          </button>
        ))}
      </fieldset>
      {file && (
        <>
          <label className="resume-photo-option">
            <input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} />
            {l('Thêm ảnh vào bản PDF và Word', 'Add a portrait to PDF and Word')}
          </label>
          {photo && (
            <>
              <Portrait version={version} onChange={onPhoto} />
              <p className="field-hint">
                {l(
                  'Ảnh dùng chung với hồ sơ tự tạo. CV gốc vẫn giữ nguyên.',
                  'This portrait is shared with the profile builder. Your original CV stays unchanged.',
                )}
              </p>
            </>
          )}
        </>
      )}
      <p className="field-hint">
        {file
          ? l(
              'Bản xuất sắp xếp lại phần chữ trong CV. Với ảnh hoặc bản quét, hệ thống đọc tối đa 3 trang cần OCR. Kiểm tra lại chữ và bố cục trước khi dùng.',
              'Exports reformat text. Scans use OCR for up to 3 pages. Check your text and layout.',
            )
          : dirty
            ? l('Lưu thay đổi trước khi xuất.', 'Save changes before exporting.')
            : ready
              ? l(
                  'Khi ứng tuyển, hệ thống sẽ tạo PDF theo mẫu đã lưu.',
                  'Applications use a PDF in the saved layout.',
                )
              : l(
                  'Lưu số điện thoại và ít nhất một kỹ năng để xuất.',
                  'Save a phone number and at least one skill to export.',
                )}
      </p>
      {ready ? (
        <>
          <div className="resume-formats">
            {['pdf', 'docx', 'txt'].map((format) => (
              <DownloadButton
                key={format}
                className="button secondary small"
                path={path(format)}
                filename={'JobRadius.' + format}
              >
                <DownloadSimple size={16} />
                {format === 'docx' ? 'Word' : format.toUpperCase()}
              </DownloadButton>
            ))}
          </div>
          <CvPreviewButton label="previewExport" path={path('pdf')} filename="JobRadius.pdf" />
        </>
      ) : file && cv?.archived ? (
        <p>
          <FileText size={16} />{' '}
          {l(
            'Khôi phục CV hoặc chọn bản khác để ứng tuyển.',
            'Restore this CV or choose another to apply.',
          )}
        </p>
      ) : null}
    </aside>
  );
}
