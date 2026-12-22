import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, ChartNoAxesCombined, CloudSun, Download, Flag, FolderOpen, Gauge, Layers, List, Map as MapIcon, Mountain, RotateCcw, Settings2, Trash2 } from 'lucide-react';
import FileUpload from './components/FileUpload';
import TimeSelection from './components/TimeSelection';
import RouteInsights from './components/RouteInsights';
import { calculateRacePlan, formatDuration, generateSectors, parseGPXRaw, selectSectorSize } from './utils/geoUtils';
import { formatDistance, formatElevation, formatPace } from './utils/unitUtils';
import { clearSavedRace, decodeSavedRace, downloadText, MAX_FILE_BYTES, readSavedRace, SavedRace, saveRace } from './utils/planStorage';
import { fetchRaceWeather, getWeatherDescription } from './services/weatherService';
import { AidStation, AnalysisResult, AnalysisStatus, MapMetric, RaceConfiguration, SmoothingLevel, UnitSystem } from './types';

const MapVisualizer = lazy(() => import('./components/MapVisualizer'));
const SectorList = lazy(() => import('./components/SectorList'));
const ElevationProfile = lazy(() => import('./components/Charts').then(module => ({ default: module.ElevationProfile })));
const PaceStrategyChart = lazy(() => import('./components/Charts').then(module => ({ default: module.PaceStrategyChart })));
const GradientDistributionChart = lazy(() => import('./components/Charts').then(module => ({ default: module.GradientDistributionChart })));
const PaceVarianceChart = lazy(() => import('./components/Charts').then(module => ({ default: module.PaceVarianceChart })));
const TimeBankChart = lazy(() => import('./components/Charts').then(module => ({ default: module.TimeBankChart })));
const RaceSimulation = lazy(() => import('./components/RaceSimulation'));

const App: React.FC = () => {
  const [status, setStatus] = useState(AnalysisStatus.IDLE);
  const [data, setData] = useState<AnalysisResult | null>(null);
  const [source, setSource] = useState({ name: '', gpx: '' });
  const [config, setConfig] = useState<RaceConfiguration>();
  const [saved, setSaved] = useState(readSavedRace);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState('route');
  const [hoveredDist, setHoveredDist] = useState<number | null>(null);
  const [mapMetric, setMapMetric] = useState<MapMetric>('gradient');
  const [smoothing, setSmoothing] = useState<SmoothingLevel>('raw');
  const generation = useRef(0);
  const backupInput = useRef<HTMLInputElement>(null);
  const busy = status === AnalysisStatus.PARSING || status === AnalysisStatus.ANALYZING;
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [status]);

  const handleFileSelect = async (file: File) => {
    const request = ++generation.current;
    setError(''); setNotice(''); setStatus(AnalysisStatus.PARSING);
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('GPX files must be smaller than 20 MB.');
      const gpx = await file.text();
      const parsed = await parseGPXRaw(gpx);
      if (request !== generation.current) return;
      setSource({ name: file.name, gpx });
      setData({ rawPoints: parsed.points, stats: parsed.stats, sectors: [], units: 'metric' });
      setConfig(undefined); setHoveredDist(null); setView('route');
      setStatus(AnalysisStatus.TIME_SELECTION);
    } catch (reason) {
      if (request !== generation.current) return;
      setError(reason instanceof Error ? reason.message : 'Could not read the GPX.');
      setStatus(AnalysisStatus.IDLE);
    }
  };

  const buildPlan = async (base: AnalysisResult, next: RaceConfiguration, original: typeof source) => {
    const request = ++generation.current;
    setStatus(AnalysisStatus.ANALYZING); setError(''); setNotice('');
    try {
      next = { ...next, sectorSize: selectSectorSize(base.stats.totalDistance) };
      const sectors = generateSectors(base.rawPoints, next.sectorSize);
      const plan = calculateRacePlan(sectors, next.totalSeconds, next.aidStations, next.units);
      const weather = next.date ? await fetchRaceWeather(base.rawPoints[0].lat, base.rawPoints[0].lon, next.date) : undefined;
      if (request !== generation.current) return;
      setData({ ...base, sectors, plan, targetTimeSeconds: next.totalSeconds, units: next.units,
        weather, aidStations: next.aidStations, raceDate: next.date, sectorSize: next.sectorSize });
      setConfig(next); setHoveredDist(null);
      const backup: SavedRace = { version: 1, ...original, config: next };
      const stored = saveRace(backup);
      if (stored) setSaved(backup);
      setNotice(stored ? 'Saved on this device' : 'Device storage unavailable. Export a plan file to keep this race.');
      setStatus(AnalysisStatus.COMPLETE);
    } catch (reason) {
      if (request !== generation.current) return;
      setError(reason instanceof Error ? reason.message : 'Could not build the plan.');
      setStatus(AnalysisStatus.TIME_SELECTION);
    }
  };

  const restore = async (backup: SavedRace) => {
    const request = ++generation.current;
    setStatus(AnalysisStatus.PARSING); setError('');
    try {
      const parsed = await parseGPXRaw(backup.gpx);
      if (request !== generation.current) return;
      setSource({ name: backup.name, gpx: backup.gpx }); setView('route');
      const base = { rawPoints: parsed.points, stats: parsed.stats, sectors: [], units: backup.config.units };
      setData(base); setConfig(backup.config);
      await buildPlan(base, backup.config, { name: backup.name, gpx: backup.gpx });
    } catch (reason) {
      if (request !== generation.current) return;
      setError(reason instanceof Error ? reason.message : 'Could not restore this plan.');
      setStatus(AnalysisStatus.IDLE);
    }
  };

  const reset = () => {
    ++generation.current;
    setData(null); setSource({ name: '', gpx: '' }); setConfig(undefined);
    setError(''); setNotice(''); setHoveredDist(null); setView('route'); setStatus(AnalysisStatus.IDLE);
  };
  const confirm = (totalSeconds: number, units: UnitSystem, date: string, aidStations: AidStation[]) => {
    if (data) void buildPlan(data, { totalSeconds, sectorSize: selectSectorSize(data.stats.totalDistance), units, date, aidStations }, source);
  };
  const stopped = data?.plan?.reduce((sum, sector) => sum + (sector.stopDurationSeconds ?? 0), 0) ?? 0;
  const elapsedPace = data?.targetTimeSeconds ? data.targetTimeSeconds / (data.stats.totalDistance / 1000) : 0;
  const movingPace = data?.targetTimeSeconds ? (data.targetTimeSeconds - stopped) / (data.stats.totalDistance / 1000) : 0;
  const configuring = data && (status === AnalysisStatus.TIME_SELECTION || status === AnalysisStatus.ANALYZING);

  return (
    <div className="app-shell">
      <header className="app-header"><div className="app-header-inner">
        <div className="flex items-center gap-3 min-w-0"><Activity size={25} className="text-emerald-300 shrink-0" /><h1 className="text-lg font-semibold">Race Planner</h1><span className="hidden sm:inline text-xs text-slate-500 border-l border-slate-700 pl-3">Course & pacing studio</span></div>
        {data && <button className="quiet-button" onClick={reset} disabled={busy}><RotateCcw size={15} /><span>New race</span></button>}
      </div></header>
      <main className="app-main">
        {error && !configuring && <p role="alert" className="error-message mb-5">{error}</p>}
        {!data && <section className="max-w-2xl mx-auto py-6 sm:py-12">
          <p className="eyebrow mb-3">01 / Select a course</p>
          <h2 className="text-3xl font-semibold mb-8">Race Planner</h2>
          <FileUpload onFileSelect={handleFileSelect} isProcessing={busy} />
          <div className="flex flex-wrap gap-3 mt-6">
            <button type="button" className="quiet-button" onClick={() => backupInput.current?.click()} disabled={busy}><FolderOpen size={16} /> Open plan</button>
            {saved && <><button type="button" className="quiet-button" disabled={busy} onClick={() => void restore(saved)}><ArrowRight size={16} /> Resume last plan</button>
              <button type="button" className="icon-button" title="Forget saved plan" aria-label="Forget saved plan" disabled={busy} onClick={() => { clearSavedRace(); setSaved(null); }}><Trash2 size={16} /></button></>}
          </div>
        </section>}
        <input ref={backupInput} type="file" accept=".json" aria-label="Open race plan file" className="sr-only" onChange={async event => {
          const file = event.target.files?.[0]; event.target.value = '';
          if (!file) return;
          try { if (file.size > MAX_FILE_BYTES * 2) throw new Error('Plan file is too large.'); await restore(decodeSavedRace(await file.text())); }
          catch (reason) { setError(reason instanceof Error ? reason.message : 'Invalid plan file.'); }
        }} />
        {configuring && <TimeSelection defaultDistanceKm={data.stats.totalDistance / 1000} initialConfig={config} busy={busy} error={error} onConfirm={confirm}
          onBack={() => { setError(''); if (data.plan) setStatus(AnalysisStatus.COMPLETE); else reset(); }} />}
        {data?.plan && status === AnalysisStatus.COMPLETE && <Suspense fallback={<p role="status" className="py-10 text-slate-400">Loading workspace...</p>}><>
          <div className="workspace-titlebar">
            <div className="min-w-0"><p className="eyebrow mb-2">YOUR RACE WORKSPACE</p><h2 className="text-3xl font-semibold">{data.stats.name || source.name}</h2><p role="status" className="text-xs text-slate-400 mt-2">{notice}</p></div>
            <div className="flex gap-2"><button className="quiet-button" onClick={() => { setError(''); setStatus(AnalysisStatus.TIME_SELECTION); }}><Settings2 size={16} /> Edit plan</button>
              <button className="quiet-button" onClick={() => config && downloadText('race-plan.json', JSON.stringify({ version: 1, ...source, config }), 'application/json')}><Download size={16} /> Plan file</button></div>
          </div>
          <section aria-label="Race summary" className="summary-strip">
            <div className="summary-card"><div className="summary-icon"><MapIcon size={18} /></div><p className="eyebrow">Distance</p><div className="summary-value">{formatDistance(data.stats.totalDistance, data.units)} <small>{data.units === 'metric' ? 'km' : 'mi'}</small></div><p className="summary-footnote">{data.plan.length} planned splits</p></div>
            <div className="summary-card"><div className="summary-icon"><Flag size={18} /></div><p className="eyebrow">Finish target</p><div className="summary-value">{formatDuration(data.targetTimeSeconds ?? 0)}</div><p className="summary-footnote">{formatDuration(stopped)} planned at aid stations</p></div>
            <div className="summary-card"><div className="summary-icon elevation-icon"><Mountain size={18} /></div><p className="eyebrow">Elevation gain</p><div className="summary-value text-orange-300">+{formatElevation(data.stats.totalElevationGain, data.units)} <small>{data.units === 'metric' ? 'm' : 'ft'}</small></div><p className="summary-footnote">Descent {formatElevation(data.stats.totalElevationLoss, data.units)} {data.units === 'metric' ? 'm' : 'ft'}</p></div>
            <div className="summary-card"><div className="summary-icon pace-icon"><Gauge size={18} /></div><p className="eyebrow">Moving pace</p><div className="summary-value text-emerald-300">{formatPace(movingPace, data.units)}</div><p className="summary-footnote">Elapsed {formatPace(elapsedPace, data.units)}</p></div>
          </section>
          {data.raceDate && <div className="flex flex-wrap items-center gap-3 py-4 border-b border-slate-700 text-sm text-slate-300"><CloudSun size={18} /><span>{data.raceDate}</span>
            {data.weather ? <span>{getWeatherDescription(data.weather.conditionCode)} / {data.weather.temperatureMax} C / wind {data.weather.windSpeed} km/h / rain {data.weather.precipitationProb}%</span> : <span className="text-slate-400">Forecast unavailable for this date. Plan is unchanged.</span>}</div>}
          <div className="workspace-layout">
          <nav aria-label="Analysis views" className="workspace-sidebar">
            <p className="sidebar-label">WORKSPACE</p>
            {[
              { value: 'route', label: 'Course', icon: MapIcon, detail: 'Map & elevation' },
              { value: 'splits', label: 'Splits', icon: List, detail: `${data.plan.length} segments` },
              { value: 'strategy', label: 'Strategy', icon: ChartNoAxesCombined, detail: 'Pacing insights' },
              { value: 'simulation', label: 'Race simulation', icon: Activity, detail: 'Preview your race' }
            ].map(({ value, label, icon: Icon, detail }) => <button key={value} type="button" aria-label={label} aria-current={view === value ? 'page' : undefined} onClick={() => { setView(value); setHoveredDist(null); }}>
              <Icon size={18} /><span><strong>{label}</strong><small>{detail}</small></span><ArrowRight size={14} className="sidebar-arrow" />
            </button>)}
            <div className="sidebar-tip"><span className="live-dot" /><span>Plan saved on this device</span></div>
          </nav>
          <div className="workspace-content">
          {view === 'route' && <>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <section className="min-w-0 dashboard-card"><div className="panel-heading"><div><p className="eyebrow">TERRAIN & ALTITUDE</p><h3 className="flex items-center gap-2 text-sm font-medium"><Mountain size={17} /> Elevation profile</h3></div>
                <select aria-label="Profile smoothing" value={smoothing} onChange={event => setSmoothing(event.target.value as SmoothingLevel)} className="!w-auto !py-1 !text-xs"><option value="raw">Analysis heights</option><option value="soft">Light smoothing</option><option value="strong">Strong smoothing</option></select></div>
                <div className="h-[380px] sm:h-[440px]"><ElevationProfile rawData={data.rawPoints} units={data.units} onHover={setHoveredDist} hoveredDist={hoveredDist} smoothing={smoothing} aidStations={data.aidStations} /></div>
              </section>
              <section className="min-w-0 dashboard-card"><div className="panel-heading"><div><p className="eyebrow">ROUTE EXPLORER</p><h3 className="flex items-center gap-2 text-sm font-medium"><MapIcon size={17} /> Course map</h3></div>
                <label className="flex items-center gap-2"><Layers size={15} /><select aria-label="Map overlay" value={mapMetric} onChange={event => setMapMetric(event.target.value as MapMetric)} className="!w-auto !py-1 !text-xs"><option value="gradient">Gradient</option><option value="pace">Moving pace</option><option value="bank">Time bank</option><option value="fatigue">Effort progress</option></select></label></div>
                <div className="h-[380px] sm:h-[440px] overflow-hidden rounded-lg"><MapVisualizer sectors={data.plan} activeMetric={mapMetric} avgPaceSeconds={mapMetric === 'bank' ? elapsedPace : movingPace} units={data.units} hoveredDist={hoveredDist} onHover={setHoveredDist} aidStations={data.aidStations} /></div>
              </section>
            </div>
            <div className="analysis-band mt-8 dashboard-card"><RouteInsights stats={data.stats} sectors={data.plan} units={data.units} targetTimeSeconds={data.targetTimeSeconds ?? 0} aidStations={data.aidStations} /></div>
          </>}
          {view === 'splits' && <section className="dashboard-card"><div className="panel-heading"><div><p className="eyebrow">YOUR PACING PLAN</p><h3>Split-by-split breakdown</h3></div><span className="panel-pill">{data.plan.length} splits</span></div><SectorList sectors={data.plan} units={data.units} /></section>}
          {view === 'strategy' && <div className="strategy-grid">
            <section className="dashboard-card min-w-0"><div className="panel-heading"><div><p className="eyebrow">PACE ALLOCATION</p><h3>Moving pace by sector</h3></div></div><div className="h-[340px]"><PaceStrategyChart sectors={data.plan} units={data.units} /></div></section>
            <section className="dashboard-card min-w-0"><div className="panel-heading"><div><p className="eyebrow">TERRAIN BREAKDOWN</p><h3>Gradient distribution</h3></div></div><div className="h-[340px]"><GradientDistributionChart rawData={data.rawPoints} units={data.units} /></div></section>
            <section className="dashboard-card min-w-0"><div className="panel-heading"><div><p className="eyebrow">PACE COMPARISON</p><h3>Variance from average · seconds/{data.units === 'metric' ? 'km' : 'mi'}</h3></div></div><div className="h-[340px]"><PaceVarianceChart sectors={data.plan} avgPaceSeconds={movingPace} units={data.units} /></div></section>
            <section className="dashboard-card min-w-0"><div className="panel-heading"><div><p className="eyebrow">TIME MANAGEMENT</p><h3>Time bank vs. even pace</h3></div></div><div className="h-[340px]"><TimeBankChart sectors={data.plan} avgPaceSeconds={elapsedPace} units={data.units} /></div></section>
          </div>}
          {view === 'simulation' && <RaceSimulation points={data.rawPoints} sectors={data.plan} units={data.units} aidStations={data.aidStations} targetTimeSeconds={data.targetTimeSeconds ?? 0} />}
          </div>
          </div>
          <footer className="border-t border-slate-700 mt-10 pt-5 text-xs text-slate-500 flex flex-wrap gap-x-6 gap-y-2"><span>{data.stats.pointCount.toLocaleString()} analysis points / {data.plan.length} sectors</span><span>Terrain-based estimate, not a performance prediction.</span></footer>
        </></Suspense>}
      </main>
    </div>
  );
};

export default App;