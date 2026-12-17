import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from './api.js';
import { MutationButton } from './shared.jsx';

function changed(jobId) {
  window.dispatchEvent(new CustomEvent('recommendations-changed', { detail: jobId }));
  window.dispatchEvent(new Event('notifications-read'));
}
export function DismissJob({ id }) {
  const { i18n } = useTranslation();
  return (
    <MutationButton
      type="button"
      className="text-button dismiss-job"
      onClick={() => api('/me/recommendations/jobs/' + id + '/dismiss', { method: 'PUT' })}
      onSuccess={() => changed(id)}
    >
      {i18n.language === 'en' ? 'Dismiss' : 'Bỏ qua'}
    </MutationButton>
  );
}
export function UndoDismiss({ reload }) {
  const [job, setJob] = useState(null);
  const { i18n } = useTranslation();
  const en = i18n.language === 'en';
  useEffect(() => {
    const update = (e) => {
      setJob(e.detail);
      reload?.();
    };
    window.addEventListener('recommendations-changed', update);
    return () => window.removeEventListener('recommendations-changed', update);
  }, [reload]);
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(() => setJob(null), 15000);
    return () => clearTimeout(timer);
  }, [job]);
  if (!job) return null;
  return (
    <div className="dismiss-feedback" role="status">
      {en ? 'Job hidden from suggestions and alerts.' : 'Đã ẩn tin khỏi gợi ý và thông báo.'}
      <MutationButton
        type="button"
        className="text-button"
        onClick={() => api('/me/recommendations/jobs/' + job + '/dismiss', { method: 'DELETE' })}
        onSuccess={() => changed(null)}
      >
        {en ? 'Undo' : 'Hoàn tác'}
      </MutationButton>
    </div>
  );
}
