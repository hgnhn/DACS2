import { useEffect, useRef, useState } from 'react';
import { useNavigationType, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  MagnifyingGlass,
  SlidersHorizontal,
  MapPin,
  List,
  Crosshair,
  X,
} from '@phosphor-icons/react';
import { queryString } from './api.js';
import {
  CatalogSelect,
  EnumSelect,
  Field,
  JobRow,
  Modal,
  Notice,
  Pagination,
  ResourceState,
  useFormat,
  useCatalogs,
  useResource,
} from './shared.jsx';
import MapView, { LocationPicker } from './MapView.jsx';
import {
  searchDefaults as defaults,
  readSearch as read,
  readSearchPoint as readPoint,
  searchFilterKey,
  appliedSearchCriteria,
  removeSearchCriterion,
  hasUnappliedSearchChanges,
} from './searchState.js';
export default function Search() {
  const { t } = useTranslation();
  const { number, money, catalog } = useFormat();
  const catalogs = useCatalogs();
  const [params, setParams] = useSearchParams();
  const navigationType = useNavigationType();
  const filterKey = searchFilterKey(params);
  const lastFilterKey = useRef(filterKey);
  // Bài 2 · draft là nội dung đang gõ. Kết quả vẫn theo bộ lọc đã áp dụng cho đến khi người dùng xác nhận.
  const [draft, setDraft] = useState(() => read(params));
  const [point, setPoint] = useState(() => readPoint(params));
  const [gps, setGps] = useState(null);
  const [selected, setSelected] = useState(null);
  const [mobileView, setMobileView] = useState('list');
  const [filterOpen, setFilterOpen] = useState(false);
  const [pointOpen, setPointOpen] = useState(false);
  const [pendingPoint, setPendingPoint] = useState(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState(false);
  const [filterError, setFilterError] = useState('');
  const mapRegion = useRef();
  useEffect(() => {
    if (lastFilterKey.current === filterKey) return;
    lastFilterKey.current = filterKey;
    setDraft(read(params));
    const manual = readPoint(params);
    // A history change to criteria restores the URL search. GPS stays private to
    // this search, and page/order navigation does not discard unfinished edits.
    if (navigationType === 'POP' || manual) setGps(null);
    setPoint(manual || (navigationType === 'POP' ? null : gps));
    setFilterError('');
  }, [filterKey, navigationType, params, gps]);
  const appliedPoint = readPoint(params) || gps;
  const hasKeyword = !!params.get('q')?.trim();
  const defaultSort = hasKeyword ? 'relevance' : defaults.sort;
  const requestedSort = params.get('sort');
  const appliedSort =
    !requestedSort ||
    (requestedSort === 'distance_asc' && !appliedPoint) ||
    (requestedSort === 'relevance' && !hasKeyword)
      ? defaultSort
      : requestedSort;
  const invalidPoint = (params.has('lat') || params.has('lng')) && !readPoint(params);
  const request = {
    ...read(params),
    sort: appliedSort,
    page: params.get('page') || 1,
    pageSize: 20,
    ...(appliedPoint
      ? {
          lat: appliedPoint.lat,
          lng: appliedPoint.lng,
          radiusKm: params.get('radiusKm') || defaults.radiusKm,
        }
      : { radiusKm: '' }),
  };
  // Bài 5 · Cùng một bộ lọc, nhưng bản đồ lấy các điểm của toàn vùng tìm kiếm, không chia trang như danh sách.
  const jobs = useResource(`/jobs?${queryString(request)}`);
  const mapJobs = useResource(`/jobs/map?${queryString({ ...request, page: '', pageSize: '' })}`);
  const criteria = appliedSearchCriteria(params, gps);
  const unappliedChanges = hasUnappliedSearchChanges(draft, point, params, gps);
  const criterionLabel = (criterion) => {
    const { key, value } = criterion;
    if (key === 'cityId' || key === 'categoryId') {
      const list = key === 'cityId' ? 'cities' : 'categories';
      const item = catalogs.data?.[list]?.find((entry) => String(entry.id) === value);
      return `${t(key === 'cityId' ? 'city' : 'category')}: ${catalog(item) || value}`;
    }
    if (key === 'salary') {
      return t(
        criterion.min !== '' && criterion.max !== ''
          ? 'salaryCriterionRange'
          : criterion.min !== ''
            ? 'salaryCriterionMin'
            : 'salaryCriterionMax',
        {
          min: money(criterion.min),
          max: money(criterion.max),
        },
      );
    }
    if (key === 'maxRequiredExperience') return t('experienceCriterion', { years: number(value) });
    if (key === 'radius')
      return t('radiusCriterion', {
        point: t(criterion.point.source === 'gps' ? 'gpsPoint' : 'manualPoint'),
        radius: number(criterion.radius),
      });
    return `${t(key === 'q' ? 'keyword' : key)}: ${key === 'q' ? value : t(value)}`;
  };
  const removeCriterion = (key) => {
    const next = removeSearchCriterion(params, key);
    if (key === 'radius') {
      setGps(null);
      setPoint(null);
      setPendingPoint(null);
      setGeoError(false);
    }
    setDraft(read(next));
    setFilterError('');
    setSelected(null);
    setParams(next);
  };
  const change = (event) =>
    setDraft((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  const commit = (event) => {
    event?.preventDefault();
    setFilterError('');
    if (
      draft.salaryMin !== '' &&
      draft.salaryMax !== '' &&
      Number(draft.salaryMin) > Number(draft.salaryMax)
    ) {
      setFilterError('invalidRange');
      return;
    }
    // Keep the default implicit so entering or clearing a keyword updates it.
    const sort =
      requestedSort === appliedSort && (appliedSort !== 'relevance' || draft.q.trim())
        ? appliedSort
        : '';
    if (sort === 'distance_asc' && !point) {
      setFilterError('locationRequired');
      return;
    }
    if (
      [draft.salaryMin, draft.salaryMax, draft.maxRequiredExperience].some(
        (value) => value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0),
      )
    ) {
      setFilterError('invalidNumber');
      return;
    }
    // Bài 5 · Chỉ đưa điểm chọn tay vào thanh địa chỉ. Điểm GPS nằm trong state và vẫn được gửi cho API tính khoảng cách.
    setGps(point?.source === 'gps' ? point : null);
    setDraft((previous) => ({ ...previous, sort }));
    setParams(
      queryString({
        ...draft,
        sort,
        radiusKm: point ? draft.radiusKm : '',
        ...(point?.source === 'manual' ? { lat: point.lat, lng: point.lng } : {}),
        page: 1,
      }),
    );
    setFilterOpen(false);
    setSelected(null);
  };
  const clear = () => {
    setDraft(defaults);
    setPoint(null);
    setGps(null);
    setParams({});
    setFilterError('');
    setGeoError(false);
    setSelected(null);
  };
  const locate = () => {
    setGeoBusy(true);
    setGeoError(false);
    if (!navigator.geolocation) {
      setGeoBusy(false);
      setGeoError(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPoint({ lat: position.coords.latitude, lng: position.coords.longitude, source: 'gps' });
        setGeoBusy(false);
      },
      () => {
        setGeoBusy(false);
        setGeoError(true);
      },
      { timeout: 10000, maximumAge: 60000, enableHighAccuracy: false },
    );
  };
  const filters = (
    <form className="filter-form" onSubmit={commit} noValidate>
      <div className="filter-heading">
        <h2>{t('filters')}</h2>
        <button type="button" className="text-button" onClick={clear}>
          {t('clearFilters')}
        </button>
      </div>
      <p className="field-hint filter-intro">{t('filterIntro')}</p>
      <CatalogSelect
        name="categoryId"
        label="category"
        list="categories"
        empty="allCategories"
        value={draft.categoryId}
        onChange={change}
      />
      <EnumSelect
        name="employmentType"
        values={['full_time', 'part_time', 'internship']}
        value={draft.employmentType}
        onChange={change}
      />
      <EnumSelect
        name="workMode"
        values={['onsite', 'hybrid', 'remote']}
        value={draft.workMode}
        onChange={change}
      />
      <Field
        name="maxRequiredExperience"
        type="number"
        min="0"
        max="50"
        step="any"
        value={draft.maxRequiredExperience}
        onChange={change}
      />
      <div className="filter-group">
        <h3>{t('salary')}</h3>
        <Field
          name="salaryMin"
          type="number"
          min="0"
          step="100000"
          value={draft.salaryMin}
          onChange={change}
        />
        <Field
          name="salaryMax"
          type="number"
          min="0"
          step="100000"
          value={draft.salaryMax}
          onChange={change}
        />
        <p className="field-hint">{t('salaryHint')}</p>
      </div>
      <div className="filter-group">
        <h3>{t('locationSearch')}</h3>
        <button
          className="button secondary full-width"
          type="button"
          disabled={geoBusy}
          onClick={locate}
        >
          <Crosshair size={18} />
          {t(geoBusy ? 'loading' : 'currentLocation')}
        </button>
        <button
          className="text-button"
          type="button"
          onClick={() => {
            setPendingPoint(point);
            setPointOpen(true);
          }}
        >
          <MapPin size={18} />
          {t('pickPoint')}
        </button>
        {geoError && <Notice>{t('gpsDenied')}</Notice>}
        {point && (
          <div className="point-summary">
            <p>{t(point.source === 'gps' ? 'gpsPoint' : 'manualPoint')}</p>
            <span>
              {Number(point.lat).toFixed(4)}, {Number(point.lng).toFixed(4)}
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label={t('removePoint')}
              onClick={() => setPoint(null)}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {/* radius uses numeric values and localized units */}
        <label className="radius-label">
          <span>{t('radius')}</span>
          <select name="radiusKm" value={draft.radiusKm} onChange={change} disabled={!point}>
            {[3, 5, 10, 20, 50].map((radius) => (
              <option key={radius} value={radius}>
                {radius} km
              </option>
            ))}
          </select>
        </label>
        <p className="field-hint">{t('distanceHint')}</p>
      </div>
      {filterError && <Notice>{t(filterError)}</Notice>}
      <button className="button primary full-width" type="submit">
        {t('applyFilters')}
      </button>
    </form>
  );
  return (
    <div className="search-page">
      <div className="search-heading">
        <h1>{t('searchTitle')}</h1>
        <p>{t('searchIntro')}</p>
      </div>
      <form className="search-bar" noValidate onSubmit={commit}>
        <div className="search-keyword">
          <MagnifyingGlass size={21} />
          <Field
            name="q"
            label="keyword"
            placeholder={t('keywordPlaceholder')}
            value={draft.q}
            onChange={change}
          />
        </div>
        <CatalogSelect
          name="cityId"
          label="city"
          list="cities"
          empty="allCities"
          value={draft.cityId}
          onChange={change}
        />
        <button type="submit" className="button primary">
          <MagnifyingGlass size={19} />
          {t('search')}
        </button>
      </form>
      <div className="mobile-search-tools">
        <button type="button" className="button secondary" onClick={() => setFilterOpen(true)}>
          <SlidersHorizontal size={19} />
          {criteria.length ? t('filtersWithCount', { count: criteria.length }) : t('filters')}
        </button>
        <div className="segmented" role="group" aria-label={t('resultView')}>
          <button
            className={mobileView === 'list' ? 'active' : ''}
            aria-pressed={mobileView === 'list'}
            onClick={() => setMobileView('list')}
          >
            <List size={18} />
            {t('list')}
          </button>
          <button
            className={mobileView === 'map' ? 'active' : ''}
            aria-pressed={mobileView === 'map'}
            onClick={() => setMobileView('map')}
          >
            <MapPin size={18} />
            {t('map')}
          </button>
        </div>
      </div>
      {(criteria.length > 0 || unappliedChanges) && (
        <section className="applied-search-summary" aria-label={t('appliedFilters')}>
          {criteria.length > 0 && (
            <>
              <div className="applied-search-heading">
                <span>{t('appliedFilters')}</span>
                <button type="button" className="text-button" onClick={clear}>
                  {t('clearFilters')}
                </button>
              </div>
              <ul className="applied-search-criteria">
                {criteria.map((criterion) => {
                  const label = criterionLabel(criterion);
                  return (
                    <li key={criterion.key}>
                      <button
                        type="button"
                        className="search-criterion"
                        aria-label={t('removeSearchCriterion', { criterion: label })}
                        onClick={() => removeCriterion(criterion.key)}
                      >
                        <span>{label}</span>
                        <X size={16} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {unappliedChanges && (
            <p className="search-draft-notice" role="status">
              {t('unappliedFilterChanges')}
            </p>
          )}
        </section>
      )}
      {invalidPoint && (
        <Notice>
          {t('invalidNumber')}{' '}
          <button className="text-button" onClick={clear}>
            {t('clearFilters')}
          </button>
        </Notice>
      )}
      <div className="search-layout">
        <aside className="filter-rail">{filters}</aside>
        <section
          className={`results-region ${mobileView === 'map' ? 'mobile-hidden' : ''}`}
          aria-labelledby="results-heading"
        >
          <div className="results-heading">
            <div>
              <h2 id="results-heading">{t('resultLabel')}</h2>
              {!jobs.loading && !jobs.error && (
                <p>{t('results', { count: jobs.meta?.total || 0 })}</p>
              )}
            </div>
            <Field
              name="sort"
              label="sort"
              as="select"
              value={appliedSort}
              onChange={(event) => {
                if (event.target.value === 'distance_asc' && !appliedPoint) {
                  setFilterError('locationRequired');
                  return;
                }
                setParams((previous) => {
                  previous.set('sort', event.target.value);
                  previous.set('page', '1');
                  return previous;
                });
              }}
            >
              {hasKeyword && <option value="relevance">{t('relevance')}</option>}
              <option value="newest">{t('newest')}</option>
              <option value="salary_desc">{t('salary_desc')}</option>
              <option value="distance_asc" disabled={!appliedPoint}>
                {t('distance_asc')}
              </option>
            </Field>
          </div>
          <ResourceState resource={jobs} emptyTitle="emptyJobs" emptyHelp="emptyJobsHelp">
            <div className="job-list">
              {(jobs.data || []).map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  selected={selected?.id === job.id}
                  onLocation={(item) => {
                    setSelected(item);
                    setMobileView('map');
                    if (window.innerWidth < 1100)
                      mapRegion.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                />
              ))}
            </div>
          </ResourceState>
          <Pagination
            meta={jobs.meta}
            onPage={(page) =>
              setParams((previous) => {
                previous.set('page', String(page));
                return previous;
              })
            }
          />
        </section>
        <section
          ref={mapRegion}
          className={`search-map-region ${mobileView === 'list' ? 'mobile-hidden' : ''}`}
          aria-label={t('map')}
        >
          <div className="map-heading">
            <h2>{t('map')}</h2>
            <span>
              {mapJobs.loading
                ? t('loading')
                : t('mapCount', {
                    shown: number(mapJobs.data?.length || 0),
                    total: number(mapJobs.meta?.totalMappable || 0),
                  })}
            </span>
          </div>
          <MapView
            jobs={mapJobs.data || []}
            selected={selected}
            point={appliedPoint}
            radius={appliedPoint ? request.radiusKm : null}
          />
          {mapJobs.error && <Notice error={mapJobs.error} />}
          <button
            type="button"
            className="text-button map-choose"
            onClick={() => {
              setPendingPoint(point);
              setPointOpen(true);
            }}
          >
            <MapPin size={17} />
            {t('pickPoint')}
          </button>
          {mapJobs.meta?.truncated && <Notice>{t('mapCap')}</Notice>}
          <p className="field-hint map-hint">{t('distanceHint')}</p>
        </section>
      </div>
      {filterOpen && (
        <Modal title="filters" onClose={() => setFilterOpen(false)}>
          {filters}
        </Modal>
      )}
      {pointOpen && (
        <Modal title="pickPoint" wide onClose={() => setPointOpen(false)}>
          <LocationPicker
            value={pendingPoint}
            onChange={(picked) => setPendingPoint({ ...picked, source: 'manual' })}
          />
          <div className="form-actions">
            <button
              className="button primary"
              disabled={!pendingPoint}
              onClick={() => {
                setPoint({ ...pendingPoint, source: pendingPoint.source || 'manual' });
                setPointOpen(false);
              }}
            >
              {t('confirm')}
            </button>
            <button className="button secondary" onClick={() => setPointOpen(false)}>
              {t('cancel')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
