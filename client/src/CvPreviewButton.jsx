import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye } from '@phosphor-icons/react';
import { Modal, Notice } from './shared.jsx';

function PdfLoader(props) {
  const { t } = useTranslation();
  const [Viewer, setViewer] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    import('./PdfPreview.jsx')
      .then((module) => {
        if (active) setViewer(() => module.default);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  if (Viewer) return <Viewer {...props} />;
  if (failed)
    return (
      <div className="pdf-error">
        <Notice error={{ code: 'NETWORK_ERROR' }} />
        <button type="button" className="button secondary" onClick={() => setAttempt((n) => n + 1)}>
          {t('retry')}
        </button>
      </div>
    );
  return <p role="status">{t('pdfLoading')}</p>;
}
export function CvPreviewButton({ path, filename, label = 'previewCV' }) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  return (
    <>
      <button
        type="button"
        className="button secondary cv-preview-trigger"
        onClick={() => setOpen(true)}
      >
        <Eye size={18} />
        {t(label)}
      </button>
      {open && (
        <Modal title={label} onClose={() => setOpen(false)} wide className="pdf-modal">
          <PdfLoader path={path} filename={filename} />
        </Modal>
      )}
    </>
  );
}
