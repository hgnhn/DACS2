import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Plus, X } from '@phosphor-icons/react';
import {
  MAX_SKILLS,
  MAX_SKILL_LENGTH,
  normalizeSkill,
  normalizeSkills,
} from '../../shared/skills.js';

// Bài 6 · limit chỉ rút gọn phần trình bày trong danh sách. Bản chụp của đơn vẫn giữ các kỹ năng còn lại.
export function SkillsList({ skills = [], limit = MAX_SKILLS }) {
  const { t } = useTranslation();
  if (!skills.length) return <p className="field-hint">{t('noSkills')}</p>;
  return (
    <ul className="skills-list" aria-label={t('skills')}>
      {skills.slice(0, limit).map((skill) => (
        <li key={skill}>{skill}</li>
      ))}
      {skills.length > limit && (
        <li className="skills-more">{t('moreSkills', { count: skills.length - limit })}</li>
      )}
    </ul>
  );
}

export function SkillsEditor({ skills, onChange, draft, onDraftChange, error }) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef();
  const [feedback, setFeedback] = useState('');
  const add = () => {
    const skill = normalizeSkill(draft);
    if (!skill) return;
    if (skill.length > MAX_SKILL_LENGTH) return setFeedback('skillTooLong');
    if (normalizeSkills([...skills, skill]).length === skills.length)
      return setFeedback('skillDuplicate');
    if (skills.length >= MAX_SKILLS) return setFeedback('skillLimit');
    onChange([...skills, skill]);
    onDraftChange('');
    setFeedback('skillAdded');
    input.current?.focus();
  };
  const move = (index, direction) => {
    const items = [...skills];
    [items[index], items[index + direction]] = [items[index + direction], items[index]];
    onChange(items);
    setFeedback('skillMoved');
  };
  return (
    <section className="skills-editor" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>{t('skills')}</h2>
      <p className="field-hint" id={`${id}-help`}>
        {t('skillsHelp')}
      </p>
      <ol className="editable-skills">
        {skills.map((skill, index) => (
          <li key={skill}>
            <span className="skill-order">{index + 1}</span>
            <span className="skill-name">{skill}</span>
            <div className="skill-actions">
              <button
                type="button"
                className="icon-button"
                disabled={index === 0}
                onClick={() => move(index, -1)}
                aria-label={t('moveSkillEarlier', { skill })}
              >
                <ArrowLeft size={17} />
              </button>
              <button
                type="button"
                className="icon-button"
                disabled={index === skills.length - 1}
                onClick={() => move(index, 1)}
                aria-label={t('moveSkillLater', { skill })}
              >
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  onChange(skills.filter((_, i) => i !== index));
                  setFeedback('skillRemoved');
                  input.current?.focus();
                }}
                aria-label={t('removeSkill', { skill })}
              >
                <X size={17} />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <label htmlFor={id}>{t('addSkill')}</label>
      <div className="skill-input-row">
        <input
          ref={input}
          id={id}
          name="skills"
          value={draft}
          onChange={(e) => {
            onDraftChange(e.target.value);
            setFeedback('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
          aria-describedby={`${id}-help ${id}-feedback`}
          aria-invalid={Boolean(
            error || ['skillTooLong', 'skillLimit', 'skillDuplicate'].includes(feedback),
          )}
        />
        <button type="button" className="button secondary" onClick={add}>
          <Plus size={17} />
          {t('add')}
        </button>
      </div>
      <p id={`${id}-feedback`} role="status" className={error ? 'field-error' : 'field-hint'}>
        {error ? t(error) : feedback ? t(feedback) : t('skillsCount', { count: skills.length })}
      </p>
    </section>
  );
}
