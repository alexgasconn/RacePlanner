import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { GPXPoint, PlannedSector, UnitSystem } from '../types';
import { formatDuration } from '../utils/geoUtils';
import { formatDistance, formatElevation, formatPace } from '../utils/unitUtils';

interface RaceSimulationProps {
  points: GPXPoint[];
  sectors: PlannedSector[];
  units: UnitSystem;
  targetTimeSeconds: number;
}

const VIEW_WIDTH = 900;
const VIEW_HEIGHT = 330;
const PADDING = 34;

const RaceSimulation: React.FC<RaceSimulationProps> = ({ points, sectors, units, targetTimeSeconds }) => {
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(60);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setElapsed(current => Math.min(targetTimeSeconds, current + speed));
      if (elapsed + speed >= targetTimeSeconds) setPlaying(false);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playing, speed, elapsed, targetTimeSeconds]);

  const route = useMemo(() => {
    const stride = Math.max(1, Math.ceil(points.length / 900));
    const sampled = points.filter((_, index) => index === 0 || index % stride === 0 || index === points.length - 1);
    const latitudes = sampled.map(point => point.lat);
    const longitudes = sampled.map(point => point.lon);
    const minLat = Math.min(...latitudes);
    const maxLat = Math.max(...latitudes);
    const minLon = Math.min(...longitudes);
    const maxLon = Math.max(...longitudes);
    const latRange = maxLat - minLat || 1;
    const lonRange = maxLon - minLon || 1;
    const aspectRatio = (lonRange * Math.cos((minLat + maxLat) / 2 * Math.PI / 180)) / latRange;
    const width = Math.max(1, aspectRatio);
    const height = Math.max(1, 1 / aspectRatio);
    const scale = Math.min((VIEW_WIDTH - PADDING * 2) / width, (VIEW_HEIGHT - PADDING * 2) / height);
    const drawnWidth = width * scale;
    const drawnHeight = height * scale;
    const originX = (VIEW_WIDTH - drawnWidth) / 2;
    const originY = (VIEW_HEIGHT - drawnHeight) / 2;
    const xy = (point: GPXPoint) => ({
      x: originX + ((point.lon - minLon) * Math.cos((minLat + maxLat) / 2 * Math.PI / 180)) * scale,
      y: VIEW_HEIGHT - originY - (point.lat - minLat) * scale
    });
    const coordinates = sampled.map(xy);
    const path = coordinates.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');

    return { path, xy };
  }, [points]);

  const raceState = useMemo(() => {
    let remaining = elapsed;
    let distance = 0;
    let pace = sectors[0]?.targetPaceSeconds ?? 0;
    let elevation = points[0]?.ele ?? 0;
    let nextSector: PlannedSector | undefined;
    let atAidStop = false;

    for (const sector of sectors) {
      const movingSeconds = Math.max(0, sector.targetDurationSeconds - (sector.stopDurationSeconds ?? 0));
      if (remaining <= movingSeconds && movingSeconds > 0) {
        const fraction = remaining / movingSeconds;
        distance = sector.startDist + (sector.endDist - sector.startDist) * fraction;
        pace = sector.targetPaceSeconds;
        nextSector = sector;
        break;
      }
      remaining -= movingSeconds;
      if (remaining <= (sector.stopDurationSeconds ?? 0)) {
        distance = sector.endDist;
        pace = sector.targetPaceSeconds;
        nextSector = sector;
        atAidStop = true;
        break;
      }
      remaining -= sector.stopDurationSeconds ?? 0;
      distance = sector.endDist;
      nextSector = sectors[sector.id];
    }

    if (elapsed >= targetTimeSeconds) {
      distance = sectors[sectors.length - 1]?.endDist ?? 0;
      nextSector = undefined;
    }

    let low = 0;
    let high = points.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (points[middle].distFromStart < distance) low = middle + 1;
      else high = middle;
    }
    const after = points[low];
    const before = points[Math.max(0, low - 1)];
    const span = after.distFromStart - before.distFromStart;
    const fraction = span > 0 ? Math.max(0, Math.min(1, (distance - before.distFromStart) / span)) : 0;
    elevation = before.ele + (after.ele - before.ele) * fraction;
    const position = route.xy({
      ...before,
      lat: before.lat + (after.lat - before.lat) * fraction,
      lon: before.lon + (after.lon - before.lon) * fraction
    });

    return { distance, pace, elevation, position, nextSector, atAidStop };
  }, [elapsed, points, route, sectors, targetTimeSeconds]);

  const progress = targetTimeSeconds > 0 ? Math.min(100, elapsed / targetTimeSeconds * 100) : 0;
  const displayDistance = formatDistance(raceState.distance, units);
  const unit = units === 'metric' ? 'km' : 'mi';
  const movingPace = elapsed > 0 && raceState.distance > 0 ? elapsed / (raceState.distance / 1000) : raceState.pace;
  return (
    <section className="simulation-layout" aria-label="Race simulation">
      <div className="simulation-main">
        <div className="simulation-heading">
          <div>
            <p className="eyebrow">Projected race experience</p>
            <h3>See your race unfold</h3>
            <p className="text-slate-400 text-sm">A pacing simulation from your plan — not live GPS tracking.</p>
          </div>
          <label className="speed-control">Playback speed
            <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
              <option value={15}>0.25×</option>
              <option value={30}>0.5×</option>
              <option value={60}>1×</option>
              <option value={120}>2×</option>
              <option value={300}>5×</option>
            </select>
          </label>
        </div>

        <div className="race-course-visual">
          <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} role="img" aria-label={`Runner at ${displayDistance} ${unit} on the course`} className="race-course-svg">
            <defs>
              <pattern id="course-grid" width="36" height="36" patternUnits="userSpaceOnUse">
                <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(255,255,255,.035)" strokeWidth="1" />
              </pattern>
              <filter id="runner-glow" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            <rect width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="url(#course-grid)" />
            <path d={route.path} fill="none" stroke="#1b3831" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
            <path d={route.path} fill="none" stroke="#38534a" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <path d={route.path} fill="none" stroke="#c7f36b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 8" />
            {sectors.filter((_, index) => index === 0 || index === sectors.length - 1 || index % Math.max(1, Math.floor(sectors.length / 5)) === 0)
              .map(sector => {
                const marker = route.xy(points.find(point => point.distFromStart >= sector.startDist) ?? points[0]);
                return <circle key={sector.id} cx={marker.x} cy={marker.y} r="5" fill="#19231e" stroke="#91b488" strokeWidth="2" />;
              })}
            <g transform={`translate(${route.xy(points[0]).x} ${route.xy(points[0]).y})`}>
              <circle r="8" fill="#131b17" stroke="#fff" strokeWidth="2" />
              <text y="-15" textAnchor="middle" fill="#d2dfd4" fontSize="11" fontWeight="700">START</text>
            </g>
            <g transform={`translate(${route.xy(points[points.length - 1]).x} ${route.xy(points[points.length - 1]).y})`}>
              <circle r="8" fill="#c7f36b" stroke="#fff" strokeWidth="2" />
              <text y="-15" textAnchor="middle" fill="#e7f6ce" fontSize="11" fontWeight="700">FINISH</text>
            </g>
            <g transform={`translate(${raceState.position.x} ${raceState.position.y})`} filter="url(#runner-glow)" className="runner-marker">
              <circle r="15" fill="#c7f36b" fillOpacity=".22" />
              <circle r="8" fill="#c7f36b" stroke="#f8ffe9" strokeWidth="2" />
              <text y="4" textAnchor="middle" fontSize="10" aria-hidden="true">🏃</text>
            </g>
          </svg>
          <div className="course-distance-badge"><span>Distance</span><strong>{displayDistance} <small>{unit}</small></strong></div>
        </div>

        <div className="simulation-controls">
          <div className="simulation-buttons">
            <button type="button" className="primary-button" onClick={() => setPlaying(value => !value)} disabled={elapsed >= targetTimeSeconds} aria-label={playing ? 'Pause simulation' : 'Play simulation'}>
              {playing ? <Pause size={17} /> : <Play size={17} />} {playing ? 'Pause' : elapsed ? 'Continue' : 'Start simulation'}
            </button>
            <button type="button" className="quiet-button" onClick={() => { setPlaying(false); setElapsed(0); }} aria-label="Restart simulation"><RotateCcw size={16} /> Reset</button>
          </div>
          <div className="timeline-wrap">
            <div className="timeline-labels"><span>Start</span><span>{formatDuration(elapsed)} elapsed</span><span>Finish · {formatDuration(targetTimeSeconds)}</span></div>
            <input aria-label="Simulation progress" className="timeline-slider" type="range" min="0" max={targetTimeSeconds} step={1} value={elapsed} onChange={event => { setPlaying(false); setElapsed(Number(event.target.value)); }} style={{ '--progress': `${progress}%` } as React.CSSProperties} />
          </div>
        </div>
      </div>

      <aside className="simulation-stats">
        <div className="simulation-live"><span className={playing ? 'live-dot is-live' : 'live-dot'} /> {playing ? 'SIMULATION RUNNING' : 'RACE PREVIEW'}</div>
        <div className="runner-stat-highlight"><span>Elapsed time</span><strong>{formatDuration(elapsed)}</strong><small>of {formatDuration(targetTimeSeconds)}</small></div>
        <div className="runner-stat-grid">
          <div><span>Current pace</span><strong>{formatPace(raceState.pace, units)}</strong></div>
          <div><span>Average pace</span><strong>{formatPace(movingPace, units)}</strong></div>
          <div><span>Elevation</span><strong>{formatElevation(raceState.elevation, units)} {units === 'metric' ? 'm' : 'ft'}</strong></div>
          <div><span>Remaining</span><strong>{formatDuration(targetTimeSeconds - elapsed)}</strong></div>
        </div>
        <div className="runner-next">
          <Timer size={17} />
          <div><span>{raceState.atAidStop ? 'Aid station stop' : raceState.nextSector ? 'Next split' : 'Finish line'}</span>
            <strong>{raceState.atAidStop ? 'Take a breather' : raceState.nextSector ? `${formatDistance(raceState.nextSector.endDist, units)} ${unit}` : 'You made it!'}</strong>
          </div>
        </div>
      </aside>
    </section>
  );
};

export default RaceSimulation;
