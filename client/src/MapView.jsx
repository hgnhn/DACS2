import { useEffect, useRef, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  useMap,
  useMapEvents,
  Circle,
} from 'react-leaflet';
import L from 'leaflet';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Field, Notice, useFormat } from './shared.jsx';

function AccessibleMarker({ label, markerRef, icon, children, ...props }) {
  const ownRef = useRef();
  const reference = markerRef || ownRef;
  useEffect(() => {
    const instance = reference.current;
    if (!instance) return;
    L.setOptions(instance, { title: label, alt: label });
    // Leaflet does not refresh title/ARIA when only its options change.
    const element = instance.getElement();
    element?.setAttribute('title', label);
    element?.setAttribute('aria-label', label);
  }, [reference, label, icon]);
  return (
    <Marker {...props} ref={reference} icon={icon} title={label} alt={label}>
      {children}
    </Marker>
  );
}

function LocalizedZoom() {
  const map = useMap();
  const { t, i18n } = useTranslation();
  useEffect(() => {
    const control = map.zoomControl;
    if (!control) return;
    const titles = { zoomInTitle: t('zoomIn'), zoomOutTitle: t('zoomOut') };
    L.setOptions(control, titles);
    const container = control.getContainer();
    for (const [selector, title] of [
      ['.leaflet-control-zoom-in', titles.zoomInTitle],
      ['.leaflet-control-zoom-out', titles.zoomOutTitle],
    ]) {
      const button = container.querySelector(selector);
      button?.setAttribute('title', title);
      button?.setAttribute('aria-label', title);
    }
  }, [map, t, i18n.language]);
  return null;
}

function Events({ onPick, picking, selected, point, markers }) {
  const map = useMap();
  const markerKey = markers.map((item) => `${item.id}:${item.lat}:${item.lng}`).join('|');
  const pointKey = point ? `${point.lat}:${point.lng}` : '';
  useMapEvents({
    click: (event) => {
      if (picking) onPick?.({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  useEffect(() => {
    if (point) map.setView([Number(point.lat), Number(point.lng)], 13);
    else if (markers.length)
      map.fitBounds(
        markers.map((item) => [Number(item.lat), Number(item.lng)]),
        { padding: [32, 32], maxZoom: 13 },
      );
  }, [map, markerKey, pointKey]);
  useEffect(() => {
    if (selected?.lat != null && selected?.lng != null)
      map.setView([Number(selected.lat), Number(selected.lng)], 15);
  }, [map, selected]);
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}
function JobMarker({ jobs, selected }) {
  const { t } = useTranslation();
  const { salary, number } = useFormat();
  const marker = useRef();
  const active = jobs.some((job) => job.id === selected?.id);
  const label = jobs.length === 1
    ? t('jobMarker', { title: jobs[0].title, company: jobs[0].company?.name || t('notProvided') })
    : t('groupMarker', { count: jobs.length, latitude: number(Number(jobs[0].lat).toFixed(4)), longitude: number(Number(jobs[0].lng).toFixed(4)) });
  useEffect(() => {
    if (active) marker.current?.openPopup();
  }, [active, selected]);
  const icon = L.divIcon({
    className: '',
    html: `<span class="map-pin${active ? ' active' : ''}">${jobs.length > 1 ? `<span class="pin-count">${jobs.length}</span>` : '<span class="pin-dot"></span>'}</span>`,
    iconSize: [32, 38],
    iconAnchor: [16, 36],
    popupAnchor: [0, -33],
  });
  return (
    <AccessibleMarker markerRef={marker} label={label} position={[Number(jobs[0].lat), Number(jobs[0].lng)]} icon={icon}>
      <Popup>
        <div className="map-popup">
          {jobs.map((job) => (
            <div key={job.id}>
              <Link to={`/jobs/${job.id}`}>{job.title}</Link>
              <p>{job.company?.name}</p>
              <p>{salary(job)}</p>
              <Link className="popup-detail" to={`/jobs/${job.id}`}>
                {t('detail')}
              </Link>
            </div>
          ))}
        </div>
      </Popup>
    </AccessibleMarker>
  );
}
export default function MapView({
  jobs = [],
  selected,
  point,
  onPick,
  picking = false,
  radius,
  className = '',
}) {
  const { t } = useTranslation();
  const { number } = useFormat();
  const [tileError, setTileError] = useState(false);
  const grouped = new Map();
  const validLocation = (job) =>
    job?.lat != null &&
    job?.lng != null &&
    Number.isFinite(Number(job.lat)) &&
    Number.isFinite(Number(job.lng)) &&
    Math.abs(Number(job.lat)) <= 90 &&
    Math.abs(Number(job.lng)) <= 180;
  const markers = jobs.filter(validLocation);
  const safePoint = validLocation(point) ? point : null;
  markers.forEach((job) => {
    const key = `${Number(job.lat)}:${Number(job.lng)}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(job);
  });
  const pointIcon = L.divIcon({
    className: '',
    html: '<span class="search-point"></span>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
  return (
    <div className={`map-view ${className} ${picking ? 'picking' : ''}`} aria-label={t('map')}>
      <MapContainer
        center={[10.7769, 106.7009]}
        zoom={11}
        scrollWheelZoom={false}
        attributionControl={true}
      >
        <LocalizedZoom />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            tileerror: () => setTileError(true),
            tileload: () => setTileError(false),
          }}
        />
        <Events
          markers={markers}
          selected={validLocation(selected) ? selected : null}
          point={safePoint}
          onPick={onPick}
          picking={picking}
        />
        {[...grouped.entries()].map(([key, items]) => (
          <JobMarker key={key} jobs={items} selected={selected} />
        ))}
        {safePoint && (
          <>
            <AccessibleMarker
              label={t('searchPointMarker', { latitude: number(Number(safePoint.lat).toFixed(4)), longitude: number(Number(safePoint.lng).toFixed(4)) })}
              position={[Number(safePoint.lat), Number(safePoint.lng)]}
              icon={pointIcon}
            />
            {radius && (
              <Circle
                center={[Number(safePoint.lat), Number(safePoint.lng)]}
                radius={Number(radius) * 1000}
                pathOptions={{ color: '#087e79', fillOpacity: 0.035, weight: 1 }}
              />
            )}
          </>
        )}
      </MapContainer>
      {picking && <div className="map-instruction">{t('choosingPoint')}</div>}
      {tileError && (
        <div className="tile-error" role="status">
          {t('mapUnavailable')}
        </div>
      )}
    </div>
  );
}
export function LocationPicker({ value, onChange }) {
  const { t } = useTranslation();
  const [coordinates, setCoordinates] = useState({ lat: value?.lat ?? '', lng: value?.lng ?? '' });
  const [error, setError] = useState(null);
  useEffect(() => {
    setCoordinates({ lat: value?.lat ?? '', lng: value?.lng ?? '' });
  }, [value?.lat, value?.lng]);
  const apply = () => {
    const lat = Number(coordinates.lat),
      lng = Number(coordinates.lng);
    if (
      coordinates.lat === '' ||
      coordinates.lng === '' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setError(true);
      return;
    }
    setError(null);
    onChange({ lat, lng });
  };
  return (
    <div className="location-picker">
      <MapView point={value} selected={value} picking onPick={onChange} />
      <div className="coordinate-fields">
        <Field
          name="latitudeInput"
          label="latitude"
          type="number"
          step="any"
          min="-90"
          max="90"
          value={coordinates.lat}
          onChange={(event) =>
            setCoordinates((previous) => ({ ...previous, lat: event.target.value }))
          }
        />
        <Field
          name="longitudeInput"
          label="longitude"
          type="number"
          step="any"
          min="-180"
          max="180"
          value={coordinates.lng}
          onChange={(event) =>
            setCoordinates((previous) => ({ ...previous, lng: event.target.value }))
          }
        />
        <button className="button secondary" type="button" onClick={apply}>
          {t('useCoordinates')}
        </button>
      </div>
      {error && <Notice>{t('invalidNumber')}</Notice>}
    </div>
  );
}
