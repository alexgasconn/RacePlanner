import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { AidStation, GPXPoint, PlannedSector, UnitSystem } from '../types';
import { formatDuration } from '../utils/geoUtils';
import { formatDistance, formatElevation, formatPace } from '../utils/unitUtils';
import { buildSimulationTimeline, getSimulationFrame, projectSimulationRoute, SIMULATION_HEIGHT, SIMULATION_WIDTH } from '../utils/simulationUtils';

interface RaceSimulationProps {
  points: GPXPoint[];
  sectors: PlannedSector[];
  units: UnitSystem;
  targetTimeSeconds: number;
  aidStations?: AidStation[];
}

const NO_STATIONS: AidStation[] = [];

const RaceSimulation: React.FC<RaceSimulationProps> = ({ points, sectors, units, targetTimeSeconds, aidStations = NO_STATIONS }) => {
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(60);
  const elapsedRef = useRef(0);

  const seek = (seconds: number) => {
    elapsedRef.current = seconds;
    setElapsed(seconds);
  };

  useEffect(() => {
    if (!playing) return;
    const startedAt = performance.now();
    const startElapsed = elapsedRef.current;
    let frameId: number;
    const tick = (now: number) => {
      const next = Math.min(targetTimeSeconds, startElapsed + (now - startedAt) / 1000 * speed);
      elapsedRef.current = next;
      setElapsed(next);
      if (next >= targetTimeSeconds) setPlaying(false);
      else frameId = requestAnimationFrame(tick);
    };
    const pauseWhenHidden = () => { if (document.hidden) setPlaying(false); };
    frameId = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener('visibilitychange', pauseWhenHidden);
    };
  }, [playing, speed, targetTimeSeconds]);

  const route = useMemo(() => projectSimulationRoute(points), [points]);
  const timeline = useMemo(() => buildSimulationTimeline(sectors, aidStations, units), [sectors, aidStations, units]);
  const landmarks = useMemo(() => sectors.filter((_, index) => index === 0 || index === sectors.length - 1 ||
    index % Math.max(1, Math.floor(sectors.length / 5)) === 0).map(sector => ({
      id: sector.id, ...route.xy(sector.points[0])
    })), [sectors, route]);
  const raceState = getSimulationFrame(timeline, elapsed);
  const position = route.xy(raceState.point);
  const distance = raceState.point.distFromStart;
  const totalDistance = points[points.length - 1].distFromStart;
  const nextSector = raceState.finished ? undefined : sectors.find(sector => sector.endDist > distance);
  const distanceProgress = distance / totalDistance * 100;

  const progress = targetTimeSeconds > 0 ? Math.min(100, elapsed / targetTimeSeconds * 100) : 0;
  const displayDistance = formatDistance(distance, units);
  const unit = units === 'metric' ? 'km' : 'mi';
  const movingPace = distance > 0 ? raceState.movingSeconds / (distance / 1000) : raceState.pace;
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
              <option value={1}>1× · real time</option>
              <option value={15}>15×</option>
              <option value={30}>30×</option>
              <option value={60}>60× · 1 min / sec</option>
              <option value={120}>120×</option>
              <option value={300}>300×</option>
            </select>
          </label>
        </div>

        <div className="race-course-visual">
          <svg viewBox={`0 0 ${SIMULATION_WIDTH} ${SIMULATION_HEIGHT}`} role="img" aria-label={`Runner at ${displayDistance} ${unit} on the course`} className="race-course-svg">
            <defs>
              <pattern id="course-grid" width="36" height="36" patternUnits="userSpaceOnUse">
                <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(255,255,255,.035)" strokeWidth="1" />
              </pattern>
              <filter id="runner-glow" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            <rect width={SIMULATION_WIDTH} height={SIMULATION_HEIGHT} fill="url(#course-grid)" />
            <path d={route.path} fill="none" stroke="#1b3831" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
            <path d={route.path} fill="none" stroke="#38534a" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <path d={route.path} fill="none" stroke="#c7f36b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 8" />
            {landmarks.map(marker => <circle key={marker.id} cx={marker.x} cy={marker.y} r="5" fill="#19231e" stroke="#91b488" strokeWidth="2" />)}
            <g transform={`translate(${route.xy(points[0]).x} ${route.xy(points[0]).y})`}>
              <circle r="8" fill="#131b17" stroke="#fff" strokeWidth="2" />
              <text y="-18" textAnchor="middle" fill="#d2dfd4" fontSize="11" fontWeight="700">START</text>
            </g>
            <g transform={`translate(${route.xy(points[points.length - 1]).x} ${route.xy(points[points.length - 1]).y})`}>
              <circle r="8" fill="#c7f36b" stroke="#fff" strokeWidth="2" />
              <text y="23" textAnchor="middle" fill="#e7f6ce" fontSize="11" fontWeight="700">FINISH</text>
            </g>
            <g transform={`translate(${position.x} ${position.y})`} className="runner-marker" data-testid="runner-marker">
              <circle r="19" fill="#c7f36b" fillOpacity=".18" filter="url(#runner-glow)" />
              <ellipse cy="7" rx="11" ry="4" fill="#0b130d" fillOpacity=".6" />
              <g className={`runner-figure${playing && !raceState.atAidStop ? ' is-running' : ''}`} fill="none" stroke="#e1ff9d" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="3" cy="-22" r="4" fill="#e1ff9d" stroke="none" />
                <path d="M 1 -16 L -2 -5" />
                <path className="runner-arm runner-arm-back" d="M 0 -14 L 7 -9 L 12 -14" />
                <path className="runner-leg runner-leg-back" d="M -2 -5 L -9 0 L -13 7" />
                <path className="runner-arm runner-arm-front" d="M 0 -14 L -7 -12 L -10 -17" />
                <path className="runner-leg runner-leg-front" d="M -2 -5 L 5 -1 L 9 7" />
              </g>
            </g>
          </svg>
          <div className="course-distance-badge"><span>Distance</span><strong>{displayDistance} <small>{unit}</small></strong></div>
        </div>

        <div className="simulation-controls">
          <div className="simulation-buttons">
            <button type="button" className="primary-button" onClick={() => setPlaying(value => !value)} disabled={elapsed >= targetTimeSeconds} aria-label={playing ? 'Pause simulation' : 'Play simulation'}>
              {playing ? <Pause size={17} /> : <Play size={17} />} {playing ? 'Pause' : elapsed ? 'Continue' : 'Start simulation'}
            </button>
            <button type="button" className="quiet-button" onClick={() => { setPlaying(false); seek(0); }} aria-label="Restart simulation"><RotateCcw size={16} /> Reset</button>
          </div>
          <div className="timeline-wrap">
            <div className="timeline-labels"><span>Start</span><span>{formatDuration(elapsed)} elapsed</span><span>Finish · {formatDuration(targetTimeSeconds)}</span></div>
            <input aria-label="Simulation progress" className="timeline-slider" type="range" min="0" max={targetTimeSeconds} step="any" value={elapsed} onChange={event => { setPlaying(false); seek(Number(event.target.value)); }} style={{ '--progress': `${progress}%` } as React.CSSProperties} />
          </div>
        </div>
      </div>

      <aside className="simulation-stats">
        <div className="simulation-live"><span className={playing ? 'live-dot is-live' : 'live-dot'} /> {raceState.finished ? 'FINISHED' : raceState.atAidStop ? 'AID STATION STOP' : playing ? 'SIMULATION RUNNING' : 'RACE PREVIEW'}</div>
        <div className="runner-stat-highlight"><span>Elapsed time</span><strong>{formatDuration(elapsed)}</strong><small>of {formatDuration(targetTimeSeconds)}</small></div>
        <div className="runner-stat-grid">
          <div><span>Current pace</span><strong>{raceState.finished ? 'Finished' : raceState.atAidStop ? 'Stopped' : formatPace(raceState.pace, units)}</strong></div>
          <div><span>Moving average</span><strong>{formatPace(movingPace, units)}</strong></div>
          <div><span>Elevation</span><strong>{formatElevation(raceState.point.ele, units)} {units === 'metric' ? 'm' : 'ft'}</strong></div>
          <div><span>Remaining</span><strong>{formatDuration(targetTimeSeconds - elapsed)}</strong></div>
          <div><span>Local grade</span><strong>{raceState.grade > 0 ? '+' : ''}{raceState.grade.toFixed(1)}%</strong></div>
          <div><span>Distance left</span><strong>{formatDistance(totalDistance - distance, units)} {unit}</strong></div>
        </div>
        <div className="simulation-completion"><span>{distanceProgress.toFixed(1)}% of course</span><progress aria-label="Course completed" max="100" value={distanceProgress} /></div>
        <div className="runner-next">
          <Timer size={17} />
          <div><span>{raceState.atAidStop ? 'Aid station stop' : nextSector ? 'Next split' : 'Finish line'}</span>
            <strong>{raceState.atAidStop ? 'Take a breather' : nextSector ? `${formatDistance(nextSector.endDist, units)} ${unit}` : 'You made it!'}</strong>
          </div>
        </div>
      </aside>
    </section>
  );
};

export default RaceSimulation;
