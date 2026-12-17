import { useEffect, useState } from 'react';
import { Camera, ImageSquare, UserCircle } from '@phosphor-icons/react';
import { api } from './api.js';
import { Notice, useAuth, companyImageUrl } from './shared.jsx';
import { useCopy } from './Market.jsx';

function ImageSlot({ kind, title, description, initial, Icon }) {
  const l = useCopy();
  const [version, setVersion] = useState(initial);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const endpoint = '/employer/company/images/' + kind;
  useEffect(
    () => () => {
      if (pending) URL.revokeObjectURL(pending.url);
    },
    [pending],
  );
  function choose(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setSaved('');
    setPending(null);
    setError(null);
    if (file.size > 5242880) return setError({ code: 'FILE_TOO_LARGE' });
    if (!['image/jpeg', 'image/png'].includes(file.type))
      return setError({ code: 'INVALID_IMAGE' });
    setPending({ file, url: URL.createObjectURL(file) });
  }
  async function save() {
    if (busy) return;
    const body = pending ? new FormData() : undefined;
    if (pending) body.append('file', pending.file);
    setBusy(true);
    setError(null);
    try {
      const { data } = await api(endpoint, { method: pending ? 'PUT' : 'DELETE', body });
      setVersion(data.version);
      setPending(null);
      setSaved(data.version ? 'published' : 'removed');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={'media-row media-' + kind} role="group" aria-label={title}>
      <div className="media-thumb">
        {pending || version ? (
          <img
            alt={title}
            src={pending?.url || companyImageUrl(version)}
            onError={() => {
              if (pending) {
                setPending(null);
                setError({ code: 'INVALID_IMAGE' });
              }
            }}
          />
        ) : (
          <Icon size={32} />
        )}
      </div>
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
        <div className="media-actions">
          <label className="text-button">
            <Camera size={18} />
            {version || pending ? l('Đổi ảnh', 'Change image') : l('Chọn ảnh', 'Choose image')}
            <input
              type="file"
              aria-label={title}
              accept="image/jpeg,image/png"
              disabled={busy}
              onChange={choose}
            />
          </label>
          {pending ? (
            <>
              <button className="button primary" type="button" disabled={busy} onClick={save}>
                {l('Đăng ảnh', 'Publish image')}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setPending(null);
                  setError(null);
                }}
              >
                {l('Hủy', 'Cancel')}
              </button>
            </>
          ) : (
            version && (
              <button type="button" className="text-button" disabled={busy} onClick={save}>
                {l('Xóa ảnh', 'Remove image')}
              </button>
            )
          )}
        </div>
        <span role="status">
          {busy
            ? l('Đang lưu…', 'Saving…')
            : saved === 'published'
              ? l('Đã đăng ảnh', 'Image published')
              : saved === 'removed'
                ? l('Đã xóa ảnh', 'Image removed')
                : ''}
        </span>
        <Notice error={error} />
      </div>
    </div>
  );
}

export function CompanyImages({ company }) {
  const l = useCopy(),
    { user } = useAuth();
  return (
    <section className="company-media">
      <h2>{l('Hình ảnh tuyển dụng', 'Company and recruiter images')}</h2>
      {!company ? (
        <p>
          {l(
            'Lưu thông tin công ty để thêm logo, ảnh bìa và ảnh nhà tuyển dụng.',
            'Save your company to add a logo, cover and recruiter photo.',
          )}
        </p>
      ) : (
        <>
          <p>
            {l(
              'Chọn ảnh để xem trước. Ảnh chỉ công khai khi bạn bấm “Đăng ảnh”.',
              'Preview before publishing. Images become public when you select “Publish image”.',
            )}{' '}
            JPG, PNG · ≤ 5 MiB · ≤ 20 MP
          </p>
          <ImageSlot
            kind="cover"
            title={l('Ảnh bìa công ty', 'Company cover')}
            initial={company.images?.cover}
            Icon={ImageSquare}
            description={l(
              'Hiện trên trang công ty. Ảnh được cắt ở giữa theo tỉ lệ 4:1.',
              'Shown on your company page. Centered crop at 4:1.',
            )}
          />
          <ImageSlot
            kind="logo"
            title={l('Logo công ty', 'Company logo')}
            initial={company.images?.logo}
            Icon={ImageSquare}
            description={l(
              'Hiện bên cạnh tên công ty trên tin tuyển dụng. Logo được giữ nguyên tỉ lệ trên nền trắng.',
              'Appears on jobs. The full logo fits in a white square.',
            )}
          />
          <ImageSlot
            kind="recruiter"
            title={l('Ảnh nhà tuyển dụng', 'Recruiter photo')}
            initial={company.images?.recruiter}
            Icon={UserCircle}
            description={l(
              'Ảnh tròn và tên “' +
                user.name +
                '” sẽ hiện công khai trên trang công ty và chi tiết tin tuyển dụng.',
              'Your portrait and name “' +
                user.name +
                '” will be public on the company page and job details.',
            )}
          />
        </>
      )}
    </section>
  );
}
