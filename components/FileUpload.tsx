import React, { useEffect, useRef, useState } from 'react';
import { Upload, ArrowRight, Route } from 'lucide-react';

interface Props { onFileSelect: (file: File) => void; isProcessing: boolean; }

const FileUpload: React.FC<Props> = ({ onFileSelect, isProcessing }) => {
  const [files, setFiles] = useState<string[]>([]);
  const [sample, setSample] = useState('');
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = loading || isProcessing;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/index.json`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Route library is unavailable. You can still import a GPX.'); return response.json(); })
      .then((list: unknown) => {
        if (!Array.isArray(list)) throw new Error('Invalid route library.');
        setFiles(list.filter((file): file is string => typeof file === 'string' && !file.includes('/') && !file.includes('\\') && /\.gpx$/i.test(file)));
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Route library unavailable.'); });
    return () => controller.abort();
  }, []);

  const selectFile = (file?: File) => {
    if (!file || busy) return;
    if (!/\.gpx$/i.test(file.name)) { setError('Choose a .gpx file.'); return; }
    setError(''); onFileSelect(file);
  };

  const loadSample = async () => {
    if (!sample || busy) return;
    setLoading(true); setError('');
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}data/${encodeURIComponent(sample)}`, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('Could not load this route. Please try again.');
      onFileSelect(new File([await response.blob()], sample, { type: 'application/gpx+xml' }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load route.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="w-full max-w-2xl">
      <div className={`upload-zone ${dragging ? 'is-dragging' : ''}`}
        onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); selectFile(event.dataTransfer.files[0]); }}>
        <Upload className="text-emerald-400 mb-5" size={32} strokeWidth={1.5} />
        <h3 className="text-xl font-semibold">Your route. Your race.</h3>
        <button type="button" className="primary-button mt-6" onClick={() => inputRef.current?.click()} disabled={busy}>
          <Upload size={17} /> {busy ? 'Reading route...' : 'Import GPX'}
        </button>
        <input ref={inputRef} type="file" aria-label="Import GPX file" accept=".gpx" className="sr-only" disabled={busy} onChange={event => { selectFile(event.target.files?.[0]); event.target.value = ''; }} />
      </div>
      <div className="mt-8">
        <label htmlFor="sample-route" className="field-label flex gap-2 items-center"><Route size={16} /> Route library</label>
        <div className="flex gap-3">
          <select id="sample-route" value={sample} onChange={event => setSample(event.target.value)} disabled={busy} className="min-w-0 flex-1">
            <option value="">Select a route</option>
            {files.map(file => <option key={file} value={file}>{file.replace(/\.gpx$/i, '')}</option>)}
          </select>
          <button type="button" className="icon-button" title="Load route" aria-label="Load route" disabled={!sample || busy} onClick={loadSample}><ArrowRight size={20} /></button>
        </div>
      </div>
      {error && <p role="alert" className="error-message mt-4">{error}</p>}
    </div>
  );
};

export default FileUpload;