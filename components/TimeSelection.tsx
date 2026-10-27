import React, { useState } from 'react';
import { Play, Droplets, Trash2, Plus, ArrowLeft, Timer } from 'lucide-react';
import { AidStation, RaceConfiguration, UnitSystem } from '../types';
import { KM_TO_MILES, formatPace } from '../utils/unitUtils';
import { formatDuration } from '../utils/geoUtils';

interface Props {
  onConfirm: (seconds: number, sectorSize: number, units: UnitSystem, date: string, stations: AidStation[]) => void;
  defaultDistanceKm: number;
  initialConfig?: RaceConfiguration;
  busy?: boolean;
  error?: string;
  onBack: () => void;
}

const TimeSelection: React.FC<Props> = ({ onConfirm, defaultDistanceKm, initialConfig, busy, error, onBack }) => {
  const initialTime = initialConfig?.totalSeconds ?? Math.round(defaultDistanceKm * 360);
  const [hours, setHours] = useState(String(Math.floor(initialTime / 3600)));
  const [minutes, setMinutes] = useState(String(Math.floor(initialTime % 3600 / 60)));
  const [seconds, setSeconds] = useState(String(initialTime % 60));
  const [units, setUnits] = useState<UnitSystem>(initialConfig?.units ?? 'metric');
  const [sectorSize, setSectorSize] = useState(initialConfig?.sectorSize ?? 500);
  const [date, setDate] = useState(initialConfig?.date ?? '');
  const [stations, setStations] = useState<AidStation[]>(initialConfig?.aidStations ?? []);
  const [distance, setDistance] = useState('');
  const [stop, setStop] = useState('30');
  const [validation, setValidation] = useState('');
  const total = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  const stopped = stations.reduce((sum, station) => sum + station.penaltySeconds, 0);
  const displayDistance = defaultDistanceKm * (units === 'metric' ? 1 : KM_TO_MILES);
  const unit = units === 'metric' ? 'km' : 'mi';
  const options = units === 'metric' ? [100, 250, 500, 1000, 2000, 5000] : [0.1, 0.25, 0.5, 1, 2, 3].map(value => value * 1000 / KM_TO_MILES);

  const changeUnits = (next: UnitSystem) => {
    if (next === units) return;
    const factor = next === 'imperial' ? KM_TO_MILES : 1 / KM_TO_MILES;
    setStations(stations.map(station => ({ ...station, distanceFromStart: station.distanceFromStart * factor })));
    if (distance) setDistance(String(Number(distance) * factor));
    setUnits(next);
    setSectorSize(next === 'metric' ? 500 : 1000 / KM_TO_MILES);
  };

  const addStation = () => {
    const position = Number(distance);
    const penalty = Number(stop);
    if (!distance.trim() || !stop.trim() || !Number.isFinite(position) || position < 0 || position > displayDistance ||
        !Number.isInteger(penalty) || penalty < 0) {
      setValidation(`Enter a distance between 0 and ${displayDistance.toFixed(2)} ${unit} and a non-negative whole number of seconds.`);
      return;
    }
    setStations([...stations, { id: crypto.randomUUID(), distanceFromStart: position, penaltySeconds: penalty }]
      .sort((first, second) => first.distanceFromStart - second.distanceFromStart));
    setDistance('');
    setValidation('');
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (![hours, minutes, seconds].every(value => value.trim() && Number.isInteger(Number(value))) ||
        Number(hours) < 0 || Number(hours) > 999 || Number(minutes) < 0 || Number(minutes) > 59 ||
        Number(seconds) < 0 || Number(seconds) > 59 || total <= stopped) {
      setValidation('Target time must be valid and greater than all planned stops.');
      return;
    }
    setValidation('');
    onConfirm(total, sectorSize, units, date, stations);
  };

  const timeFields = [
    { label: 'Hours', value: hours, setter: setHours, max: 999 },
    { label: 'Minutes', value: minutes, setter: setMinutes, max: 59 },
    { label: 'Seconds', value: seconds, setter: setSeconds, max: 59 },
  ];

  return (
    <section className="config-page max-w-3xl mx-auto py-6">
      <button type="button" className="quiet-button mb-8" onClick={onBack} disabled={busy}><ArrowLeft size={16} /> Back</button>
      <p className="eyebrow">02 / Race settings</p>
      <h2 className="text-3xl font-semibold mt-2 mb-2">Set your finish line.</h2>
      <p className="text-slate-400 mb-8">{displayDistance.toFixed(2)} {unit}</p>
      <form onSubmit={submit} className="space-y-7">
        <fieldset disabled={busy} className="space-y-7 min-w-0">
          <div className="grid sm:grid-cols-2 gap-6">
            <div><label className="field-label">Units</label><div className="segmented">
              {(['metric', 'imperial'] as const).map(value => <button key={value} type="button" aria-pressed={units === value} onClick={() => changeUnits(value)}>{value === 'metric' ? 'km / m' : 'mi / ft'}</button>)}
            </div></div>
            <div><label className="field-label" htmlFor="race-date">Race date <span className="text-slate-500">(optional)</span></label>
              <input id="race-date" type="date" value={date} onChange={event => setDate(event.target.value)} />
            </div>
          </div>
          <div className="border-y border-slate-700 py-6">
            <h3 className="field-label flex items-center gap-2"><Timer size={16} /> Target finish time</h3>
            <div className="grid grid-cols-3 gap-3 max-w-md">
              {timeFields.map(field => <label key={field.label} className="text-sm text-slate-400">{field.label}
                <input aria-label={field.label} type="number" min="0" max={field.max} step="1" required value={field.value}
                  onChange={event => field.setter(event.target.value)} className="time-input mt-2" />
              </label>)}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400 mt-4">
              <span>Moving: <strong className="text-white">{formatDuration(Math.max(0, total - stopped))}</strong></span>
              <span>Stops: <strong className="text-white">{formatDuration(stopped)}</strong></span>
              <span>Moving average: <strong className="text-emerald-400">{total > stopped ? formatPace((total - stopped) / defaultDistanceKm, units) : '--'}</strong></span>
            </div>
          </div>
          <div>
            <h3 className="field-label flex items-center gap-2"><Droplets size={16} /> Aid stations</h3>
            <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
              <label className="text-sm text-slate-400" htmlFor="aid-distance">Distance ({unit})<input id="aid-distance" type="number" step="any" value={distance} onChange={event => setDistance(event.target.value)} min="0" max={displayDistance} className="mt-2" /></label>
              <label className="text-sm text-slate-400" htmlFor="aid-stop">Stop (seconds)<input id="aid-stop" type="number" step="1" value={stop} onChange={event => setStop(event.target.value)} min="0" className="mt-2" /></label>
              <button type="button" className="icon-button" aria-label="Add aid station" title="Add aid station" onClick={addStation}><Plus size={20} /></button>
            </div>
            <ul className="divide-y divide-slate-700 mt-4">
              {stations.map(station => <li key={station.id} className="flex items-center justify-between py-2 text-sm">
                <span>{station.distanceFromStart.toFixed(2)} {unit} <span className="text-slate-400 ml-4">{formatDuration(station.penaltySeconds)} stop</span></span>
                <button type="button" className="icon-button" title="Remove aid station" aria-label={`Remove station at ${station.distanceFromStart.toFixed(2)} ${unit}`} onClick={() => setStations(stations.filter(item => item.id !== station.id))}><Trash2 size={16} /></button>
              </li>)}
            </ul>
          </div>
          <div><label className="field-label" htmlFor="sector-size">Sector length</label>
            <select id="sector-size" value={sectorSize} onChange={event => setSectorSize(Number(event.target.value))}>
              {options.map(value => <option key={value} value={value}>{units === 'metric' ? (value >= 1000 ? `${value / 1000} km` : `${value} m`) : `${Number((value * KM_TO_MILES / 1000).toFixed(2))} mi`}</option>)}
            </select>
          </div>
        </fieldset>
        {(validation || error) && <p role="alert" className="error-message">{validation || error}</p>}
        <button type="submit" disabled={busy} className="primary-button w-full"><Play size={18} /> {busy ? 'Building plan...' : 'Generate race plan'}</button>
      </form>
    </section>
  );
};

export default TimeSelection;