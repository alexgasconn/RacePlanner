// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSavedRace, decodeSavedRace, readSavedRace, SavedRace, saveRace } from './planStorage';
import { getTerrainDistribution } from './terrainUtils';
import { formatPace } from './unitUtils';

const backup: SavedRace = { version: 1, name: 'route.gpx', gpx: '<gpx/>',
  config: { totalSeconds: 1000, sectorSize: 500, units: 'metric', date: '', aidStations: [] } };

beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

describe('portable and local plans', () => {
  it('round-trips the original GPX and configuration', () => {
    expect(decodeSavedRace(JSON.stringify(backup))).toEqual(backup);
    expect(saveRace(backup)).toBe(true);
    expect(readSavedRace()).toEqual(backup);
    clearSavedRace();
    expect(readSavedRace()).toBeNull();
  });
  it('rejects invalid schemas and unsafe sector sizes', () => {
    for (const value of [null, {}, { ...backup, version: 2 }, { ...backup, config: { ...backup.config, sectorSize: 0.001 } },
      { ...backup, config: { ...backup.config, aidStations: [null] } }]) {
      expect(() => decodeSavedRace(JSON.stringify(value))).toThrow();
    }
  });
  it('degrades gracefully when storage is denied or full', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(saveRace(backup)).toBe(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(readSavedRace()).toBeNull();
  });
});

describe('display metrics', () => {
  it('includes an entirely flat route and its short final segment', () => {
    const bins = getTerrainDistribution([0, 100, 110].map(distFromStart => ({ lat: 41, lon: 2, ele: 10, distFromStart })));
    expect(bins.find(bin => bin.label === 'Flat')?.percent).toBe(100);
    expect(bins.reduce((sum, bin) => sum + bin.distance, 0)).toBe(110);
  });
  it('weights gradients by distance rather than point count', () => {
    const bins = getTerrainDistribution([
      { lat: 41, lon: 2, ele: 0, distFromStart: 0 },
      { lat: 41, lon: 2, ele: 10, distFromStart: 10 },
      { lat: 41, lon: 2, ele: 10, distFromStart: 100 },
    ]);
    expect(bins.find(bin => bin.label === 'Flat')?.percent).toBe(90);
    expect(bins.reduce((sum, bin) => sum + bin.percent, 0)).toBe(100);
  });
  it('rounds pace and converts seconds per mile', () => {
    expect(formatPace(299.8, 'metric')).toBe('5:00/km');
    expect(formatPace(300, 'imperial')).toBe('8:03/mi');
    expect(formatPace(NaN, 'metric')).toBe('--:--/km');
  });
});