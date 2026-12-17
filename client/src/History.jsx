import { Input, useCopy } from './Market.jsx';
export default function History({ rows, onChange, errors }) {
  const l = useCopy();
  const change = (index, fields) =>
    onChange(rows.map((r, i) => (index === i ? { ...r, ...fields } : r)));
  return (
    <details className="history-editor" open={rows.length > 0}>
      <summary>
        {l('Thêm từng công việc hoặc khóa học', 'Add individual jobs or courses')} ({rows.length})
      </summary>
      <p className="field-hint">
        {l(
          'Các mục này bổ sung cho phần mô tả tự do và sẽ xuất hiện trên CV.',
          'These entries supplement your free text and will appear on your CV.',
        )}
      </p>
      {rows.map((r, i) => (
        <fieldset key={i} className="market-grid">
          <legend>
            {l('Mục', 'Entry')} {i + 1}
          </legend>
          <Input
            label={l('Loại', 'Type')}
            value={r.kind}
            onChange={(e) => change(i, { kind: e.target.value })}
          >
            <option value="experience">{l('Công việc', 'Job')}</option>
            <option value="education">{l('Học tập', 'Education')}</option>
          </Input>
          {['title', 'organization', 'period', 'description'].map((k, n) => (
            <Input
              key={k}
              required={k === 'title'}
              aria-invalid={!!errors?.[`history.${i}.${k}`]}
              maxLength={n === 3 ? 500 : 120}
              label={
                [
                  l('Vị trí / Chuyên ngành', 'Position / Major'),
                  l('Công ty / Trường', 'Company / School'),
                  l('Thời gian', 'Period'),
                  l('Nhiệm vụ / Thành tích', 'Duties / Achievements'),
                ][n]
              }
              value={r[k]}
              onChange={(e) => change(i, { [k]: e.target.value })}
            />
          ))}
          {errors?.[`history.${i}.title`] && (
            <p className="field-error" role="alert">
              {l(
                'Nhập vị trí hoặc chuyên ngành, hoặc bỏ mục trống.',
                'Add a position or major, or remove this entry.',
              )}
            </p>
          )}
          <button
            className="text-button danger-text"
            type="button"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
          >
            {l('Bỏ mục', 'Remove entry')}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="button small secondary"
        disabled={rows.length >= 20}
        onClick={() =>
          onChange([
            ...rows,
            { kind: 'experience', title: '', organization: '', period: '', description: '' },
          ])
        }
      >
        {l('Thêm mục', 'Add entry')}
      </button>
    </details>
  );
}
