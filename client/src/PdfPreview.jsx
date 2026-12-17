import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CaretLeft,
  CaretRight,
  DownloadSimple,
  Minus,
  Plus,
  ArrowsOutSimple,
} from '@phosphor-icons/react';
import { getDocument, GlobalWorkerOptions, TextLayer } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'pdfjs-dist/web/pdf_viewer.css';
import { checkFileAccess, fetchFile } from './api.js';
import { DownloadButton, Notice } from './shared.jsx';

GlobalWorkerOptions.workerSrc = workerUrl;

export default function PdfPreview({ path, filename }) {
  const { t, i18n } = useTranslation();
  const [document, setDocument] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [rendering, setRendering] = useState(true);
  const [imageOnly, setImageOnly] = useState(false);
  const [width, setWidth] = useState(600);
  const frame = useRef();
  const canvas = useRef();
  const text = useRef();
  const loadingTask = useRef(null);
  const revoke = useCallback((failure) => {
    setDocument(null);
    if (canvas.current) {
      canvas.current.width = 0;
      canvas.current.height = 0;
    }
    text.current?.replaceChildren();
    setError(failure);
    loadingTask.current?.destroy().catch(() => {});
    loadingTask.current = null;
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let task;
    let disposed = false;
    setDocument(null);
    setError(null);
    setPage(1);
    setZoom(1);
    setImageOnly(false);
    (async () => {
      const blob = await fetchFile(path, { signal: controller.signal, preview: true });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (disposed) return;
      task = getDocument({
        data: bytes,
        isEvalSupported: false,
        enableXfa: false,
        useWasm: false,
        standardFontDataUrl: '/pdf-assets/standard_fonts/',
        cMapUrl: '/pdf-assets/cmaps/',
        cMapPacked: true,
      });
      loadingTask.current = task;
      const loaded = await task.promise;
      if (disposed) return;
      setDocument(loaded);
    })().catch((failure) => {
      if (!disposed && failure.name !== 'AbortError') setError(failure);
    });
    return () => {
      disposed = true;
      controller.abort();
      task?.destroy().catch(() => {});
      if (loadingTask.current === task) loadingTask.current = null;
    };
  }, [path, attempt]);
  useEffect(() => {
    if (!document) return;
    const controller = new AbortController();
    let disposed = false;
    const check = () => {
      checkFileAccess(path, { signal: controller.signal }).catch((failure) => {
        if (!disposed && [401, 403, 404].includes(failure.status)) revoke(failure);
      });
    };
    window.addEventListener('focus', check);
    // Bài 9 · Kiểm tra lại quyền khi đang xem. Đóng bản xem không thu hồi được những byte trình duyệt đã nhận.
    const timer = window.setInterval(check, 30000);
    return () => {
      disposed = true;
      controller.abort();
      window.removeEventListener('focus', check);
      window.clearInterval(timer);
    };
  }, [path, document, revoke]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(180, entry.contentRect.width - 24)),
    );
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!document || !canvas.current) return;
    let disposed = false;
    let renderTask;
    let textTask;
    setRendering(true);
    (async () => {
      const sheet = await document.getPage(page);
      if (disposed) return;
      const base = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({ scale: (width / base.width) * zoom });
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        2,
        Math.sqrt(8000000 / (viewport.width * viewport.height)),
      );
      const element = canvas.current;
      element.width = Math.floor(viewport.width * ratio);
      element.height = Math.floor(viewport.height * ratio);
      element.style.width = `${viewport.width}px`;
      element.style.height = `${viewport.height}px`;
      const layer = text.current;
      layer.replaceChildren();
      layer.parentElement.style.setProperty('--scale-factor', viewport.scale);
      layer.parentElement.style.setProperty('--total-scale-factor', viewport.scale);
      const content = await sheet.getTextContent();
      if (disposed) return;
      setImageOnly(!content.items.some((item) => item.str?.trim()));
      renderTask = sheet.render({
        canvas: element,
        viewport,
        transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0],
      });
      textTask = new TextLayer({ textContentSource: content, container: layer, viewport });
      await Promise.all([renderTask.promise, textTask.render()]);
      if (!disposed) setRendering(false);
    })().catch((failure) => {
      if (
        !disposed &&
        failure.name !== 'RenderingCancelledException' &&
        failure.name !== 'AbortException'
      ) {
        setError(failure);
        setRendering(false);
      }
    });
    return () => {
      disposed = true;
      // Bài 9 · Khi đổi trang hoặc mức thu phóng, dừng cả việc vẽ ảnh lẫn việc tạo lớp văn bản cũ.
      renderTask?.cancel();
      textTask?.cancel();
    };
  }, [document, page, zoom, width]);
  const errorMessage =
    error?.status === 401
      ? 'pdfSessionEnded'
      : [403, 404].includes(error?.status)
        ? 'pdfUnavailable'
        : error?.code === 'NETWORK_ERROR'
          ? 'networkError'
          : error?.name === 'PasswordException'
            ? 'pdfPassword'
            : 'pdfInvalid';
  return (
    <div className="pdf-reader">
      <p className="pdf-filename">{filename || t('sentCV')}</p>
      <div className="pdf-toolbar" role="group" aria-label={t('pdfControls')}>
        <div className="pdf-control-group">
          <button
            type="button"
            className="icon-button"
            disabled={!document || page <= 1}
            aria-label={t('previousPage')}
            onClick={() => setPage((n) => n - 1)}
          >
            <CaretLeft size={19} />
          </button>
          <span aria-live="polite">{t('page', { page, total: document?.numPages || '—' })}</span>
          <button
            type="button"
            className="icon-button"
            disabled={!document || page >= document.numPages}
            aria-label={t('nextPage')}
            onClick={() => setPage((n) => n + 1)}
          >
            <CaretRight size={19} />
          </button>
        </div>
        <div className="pdf-control-group">
          <button
            type="button"
            className="icon-button"
            disabled={!document || zoom <= 0.5}
            aria-label={t('zoomOut')}
            onClick={() => setZoom((n) => Math.max(0.5, n - 0.25))}
          >
            <Minus size={18} />
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="icon-button"
            disabled={!document || zoom >= 2}
            aria-label={t('zoomIn')}
            onClick={() => setZoom((n) => Math.min(2, n + 0.25))}
          >
            <Plus size={18} />
          </button>
          <button
            type="button"
            className="button secondary small"
            disabled={!document}
            onClick={() => setZoom(1)}
          >
            <ArrowsOutSimple size={17} />
            {t('fitWidth')}
          </button>
        </div>
        {!error && (
          <DownloadButton path={path} filename={filename}>
            <DownloadSimple size={17} />
            {t('download')}
          </DownloadButton>
        )}
        <select
          className="pdf-language"
          aria-label={t('language')}
          value={i18n.language}
          onChange={(event) => i18n.changeLanguage(event.target.value)}
        >
          <option value="vi">VI</option>
          <option value="en">EN</option>
        </select>
      </div>
      {error && (
        <div className="pdf-error">
          <Notice error={error}>{t(errorMessage)}</Notice>
          <button
            type="button"
            className="button secondary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t('retry')}
          </button>
        </div>
      )}
      {!error && (
        <p className="pdf-render-status field-hint" role="status">
          {!document ? t('pdfLoading') : rendering ? t('pdfRendering') : t('pdfReady')}
        </p>
      )}
      {document && imageOnly && !error && <p className="field-hint">{t('pdfImageOnly')}</p>}
      <div
        ref={frame}
        className="pdf-viewport"
        tabIndex={0}
        aria-label={t('pdfPageArea')}
        aria-busy={!error && (!document || rendering)}
        hidden={Boolean(error)}
      >
        <div className="pdf-sheet">
          <canvas ref={canvas} aria-label={t('pdfCanvas', { page })} />
          <div ref={text} className="textLayer" />
        </div>
      </div>
      <p className="field-hint pdf-privacy">{t('pdfPrivacy')}</p>
    </div>
  );
}
