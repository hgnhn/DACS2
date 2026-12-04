import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Modal } from './shared.jsx';

export function UnsavedChanges({ dirty, allowNavigation }) {
  const { t } = useTranslation();
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !allowNavigation?.current && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!dirty && blocker.state === 'blocked') blocker.reset();
  }, [dirty, blocker]);

  if (blocker.state !== 'blocked') return null;
  return (
    <Modal title="unsavedChanges" onClose={blocker.reset}>
      <p>{t('unsavedChangesHelp')}</p>
      <div className="row-actions">
        <button type="button" className="button primary" onClick={blocker.reset}>
          {t('keepEditing')}
        </button>
        <button type="button" className="button danger-outline" onClick={blocker.proceed}>
          {t('discardAndLeave')}
        </button>
      </div>
    </Modal>
  );
}
