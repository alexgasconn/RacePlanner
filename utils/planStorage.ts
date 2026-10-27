import { RaceConfiguration } from '../types';

export interface SavedRace {
  version: 1;
  name: string;
  gpx: string;
  config: RaceConfiguration;
}

const KEY = 'raceplanner.last-plan.v1';
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const decodeSavedRace = (text: string): SavedRace => {
  const saved = JSON.parse(text) as SavedRace;
  const config = saved?.config;
  if (saved?.version !== 1 || typeof saved.name !== 'string' || typeof saved.gpx !== 'string' ||
      saved.gpx.length > MAX_FILE_BYTES || !config || !Number.isFinite(config.totalSeconds) || config.totalSeconds <= 0 ||
      !Number.isFinite(config.sectorSize) || config.sectorSize < 100 ||
      !['metric', 'imperial'].includes(config.units) || typeof config.date !== 'string' ||
      (config.date !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(config.date)) || !Array.isArray(config.aidStations) ||
      config.aidStations.some(station => !station || typeof station.id !== 'string' ||
        !Number.isFinite(station.distanceFromStart) || station.distanceFromStart < 0 ||
        !Number.isFinite(station.penaltySeconds) || station.penaltySeconds < 0)) {
    throw new Error('Invalid or unsupported race plan file.');
  }
  return saved;
};

export const readSavedRace = (): SavedRace | null => {
  try { const text = localStorage.getItem(KEY); return text ? decodeSavedRace(text) : null; }
  catch { return null; }
};

export const saveRace = (saved: SavedRace): boolean => {
  try { localStorage.setItem(KEY, JSON.stringify(saved)); return true; }
  catch { return false; }
};

export const clearSavedRace = (): void => {
  try { localStorage.removeItem(KEY); } catch { return; }
};

export const downloadText = (name: string, text: string, type: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};