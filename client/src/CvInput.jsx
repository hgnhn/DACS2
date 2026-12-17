import { useRef, useState } from 'react';
import { UploadSimple } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { Field } from './shared.jsx';

export function validCv(file) {
  return (
    !!file && /\.(docx|pdf|jpe?g|png)$/i.test(file.name) && file.size > 0 && file.size <= 5242880
  );
}
export function CvInput({ onFile, disabled, error }) {
  const box = useRef(),
    [drag, setDrag] = useState(false),
    { i18n } = useTranslation();
  return (
    <div
      ref={box}
      className={'cv-drop' + (drag ? ' dragging' : '')}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (disabled || !e.dataTransfer.files.length) return;
        const input = box.current.querySelector('input');
        const files = new DataTransfer();
        files.items.add(e.dataTransfer.files[0]);
        input.files = files.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }}
    >
      <div>
        <UploadSimple size={22} />
        {i18n.language === 'en'
          ? 'Drop a CV here or choose a file'
          : 'Kéo thả CV vào đây hoặc chọn tệp'}
      </div>
      <Field
        type="file"
        required
        name="file"
        label="cvFile"
        accept=".pdf,.docx,.jpg,.jpeg,.png"
        disabled={disabled}
        error={error}
        onChange={(e) => onFile(e.target.files?.[0])}
      />
    </div>
  );
}
