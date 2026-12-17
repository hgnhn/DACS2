export const searchDefaults = {
  q: '',
  cityId: '',
  categoryId: '',
  employmentType: '',
  workMode: '',
  maxRequiredExperience: '',
  salaryMin: '',
  salaryMax: '',
  sort: 'newest',
  radiusKm: '10',
};

export const readSearch = (params) =>
  Object.fromEntries(
    Object.keys(searchDefaults).map((key) => [key, params.get(key) ?? searchDefaults[key]]),
  );

export function readSearchPoint(params) {
  const latitude = params.get('lat');
  const longitude = params.get('lng');
  const lat = Number(latitude);
  const lng = Number(longitude);
  return latitude !== null &&
    latitude !== '' &&
    longitude !== null &&
    longitude !== '' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
    ? { lat, lng, source: 'manual' }
    : null;
}

// Page and ordering change the displayed results, not the edited search criteria.
export function searchFilterKey(params) {
  const values = readSearch(params);
  delete values.sort;
  return JSON.stringify({ ...values, lat: params.get('lat'), lng: params.get('lng') });
}

export function appliedSearchCriteria(params, gps) {
  const values = readSearch(params);
  const criteria = [
    'q',
    'cityId',
    'categoryId',
    'employmentType',
    'workMode',
    'maxRequiredExperience',
  ]
    .filter((key) => values[key].trim() !== '')
    .map((key) => ({ key, value: values[key].trim() }));
  if (values.salaryMin !== '' || values.salaryMax !== '') {
    criteria.push({ key: 'salary', min: values.salaryMin, max: values.salaryMax });
  }
  const point = readSearchPoint(params) || gps;
  if (point)
    criteria.push({ key: 'radius', point, radius: values.radiusKm || searchDefaults.radiusKm });
  return criteria;
}

export function removeSearchCriterion(params, key) {
  const next = new URLSearchParams(params);
  const fields =
    key === 'salary'
      ? ['salaryMin', 'salaryMax']
      : key === 'radius'
        ? ['radiusKm', 'lat', 'lng']
        : [key];
  fields.forEach((field) => next.delete(field));
  if (key === 'q' && next.get('sort') === 'relevance') next.delete('sort');
  if (key === 'radius' && next.get('sort') === 'distance_asc') next.delete('sort');
  next.set('page', '1');
  return next;
}

export function hasUnappliedSearchChanges(draft, point, params, gps) {
  const applied = readSearch(params);
  if (
    Object.keys(searchDefaults).some(
      (key) => key !== 'sort' && key !== 'radiusKm' && draft[key] !== applied[key],
    )
  )
    return true;
  const appliedPoint = readSearchPoint(params) || gps;
  if (!!point !== !!appliedPoint) return true;
  if (!point) return false;
  return (
    point.source !== appliedPoint.source ||
    Number(point.lat) !== Number(appliedPoint.lat) ||
    Number(point.lng) !== Number(appliedPoint.lng) ||
    draft.radiusKm !== (applied.radiusKm || searchDefaults.radiusKm)
  );
}
