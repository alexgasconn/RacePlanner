// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { calculateRacePlan, formatDuration, generateSectors, parseGPXRaw, selectSectorSize } from './geoUtils';
import { GPXPoint } from '../types';

const route = (elevations = [0, 0, 0, 0]): GPXPoint[] => elevations.map((ele, index) => ({
  lat: 41 + index / 1000, lon: 2, ele, distFromStart: index * 100,
}));
const xml = (body: string) => `<gpx><trk><trkseg>${body}</trkseg></trk></gpx>`;
const point = (lat: string, ele = '10') => `<trkpt lat="${lat}" lon="2"><ele>${ele}</ele></trkpt>`;

describe('GPX validation', () => {
  it('rejects broken XML, invalid positions, missing heights and stationary tracks', async () => {
    for (const text of ['<gpx>', '<html/>', xml(point('bad') + point('41')), xml(point('91') + point('41')),
      xml(point('41', '') + point('41.1')), xml(point('41') + point('41'))]) {
      await expect(parseGPXRaw(text)).rejects.toThrow();
    }
  });
  it('supports namespace-prefixed routes and negative elevation', async () => {
    const parsed = await parseGPXRaw('<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:rte><g:rtept lat="41" lon="2"><g:ele>-20</g:ele></g:rtept><g:rtept lat="41.001" lon="2"><g:ele>-10</g:ele></g:rtept></g:rte></g:gpx>');
    expect(parsed.stats.minElevation).toBe(-20);
    expect(parsed.stats.totalDistance).toBeGreaterThan(100);
  });
  it('rejects disconnected segments instead of inventing connecting mileage', async () => {
    await expect(parseGPXRaw(`<gpx><trk><trkseg>${point('41')}</trkseg><trkseg>${point('42')}</trkseg></trk></gpx>`)).rejects.toThrow(/segments/);
  });
});

describe('sector and time conservation', () => {
  it.each([
    [300, 500], [5000, 500], [15000, 500], [15001, 1000],
    [30000, 1000], [30001, 2000], [42195, 2000], [100000, 5000], [200000, 10000],
  ])('automatically selects round splits for %s meters', (distance, expectedSize) => {
    expect(selectSectorSize(distance)).toBe(expectedSize);
    expect(Math.ceil(distance / selectSectorSize(distance))).toBeLessThanOrEqual(30);
  });
  it('rejects invalid distances for automatic splits', () => {
    for (const distance of [0, -1, NaN, Infinity]) expect(() => selectSectorSize(distance)).toThrow();
  });
  it('preserves distance, ascent and descent at interpolated boundaries', () => {
    const sectors = generateSectors(route([0, 10, 0, 20]), 75);
    expect(sectors.reduce((sum, sector) => sum + sector.endDist - sector.startDist, 0)).toBe(300);
    expect(sectors.reduce((sum, sector) => sum + sector.elevationGain, 0)).toBeCloseTo(30);
    expect(sectors.reduce((sum, sector) => sum + sector.elevationLoss, 0)).toBeCloseTo(10);
    expect(() => generateSectors(route(), 0)).toThrow();
    expect(generateSectors([], 100)).toEqual([]);
  });
  it.each([70, 100, 299.8, 1000])('finishes at the exact goal with split size %s', size => {
    const sectors = generateSectors(route([0, 40, -10, 70]), size);
    const plan = calculateRacePlan(sectors, 1200, [
      { id: 'start', distanceFromStart: 0, penaltySeconds: 10 },
      { id: 'end', distanceFromStart: 0.3, penaltySeconds: 30 },
    ]);
    expect(plan.at(-1)?.accumulatedTimeSeconds).toBe(1200);
    expect(plan.reduce((sum, sector) => sum + (sector.stopDurationSeconds ?? 0), 0)).toBe(40);
    expect(plan.reduce((sum, sector) => sum + sector.targetPaceSeconds * (sector.endDist - sector.startDist) / 1000, 0)).toBeCloseTo(1160);
    expect(plan.every(sector => Number.isFinite(sector.targetPaceSeconds) && sector.targetPaceSeconds > 0)).toBe(true);
  });
  it('does not erase hills that cancel out within a sector', () => {
    const plan = calculateRacePlan(generateSectors(route([0, 20, 0, 0, 0]), 200), 1200);
    expect(plan[0].targetDurationSeconds).toBeGreaterThan(plan[1].targetDurationSeconds);
  });
  it('rejects impossible stop budgets and invalid station positions', () => {
    const sectors = generateSectors(route(), 100);
    expect(() => calculateRacePlan(sectors, 30, [{ id: 'a', distanceFromStart: 0.1, penaltySeconds: 30 }])).toThrow();
    expect(() => calculateRacePlan(sectors, NaN)).toThrow();
    expect(() => calculateRacePlan(sectors, 100, [{ id: 'a', distanceFromStart: 5, penaltySeconds: 0 }])).toThrow();
  });
  it('converts imperial aid-station distances', () => {
    const plan = calculateRacePlan(generateSectors(route(), 100), 200,
      [{ id: 'a', distanceFromStart: 0.0621371, penaltySeconds: 20 }], 'imperial');
    expect(plan[0].stopDurationSeconds).toBe(20);
  });
  it('formats rounded seconds without 60-second overflow', () => {
    expect(formatDuration(59.9)).toBe('1:00');
    expect(formatDuration(NaN)).toBe('0:00');
  });
});

describe('bundled routes', () => {
  for (const file of readdirSync('public/data').filter(name => name.endsWith('.gpx'))) {
    it(`parses and plans ${file}`, async () => {
      const { points, stats } = await parseGPXRaw(readFileSync(`public/data/${file}`, 'utf8'));
      const sectors = generateSectors(points, 500);
      const plan = calculateRacePlan(sectors, 7200);
      expect(stats.totalDistance).toBeGreaterThan(1000);
      expect(plan.at(-1)?.accumulatedTimeSeconds).toBe(7200);
      expect(sectors.reduce((sum, sector) => sum + sector.elevationGain, 0)).toBeCloseTo(stats.totalElevationGain, 4);
    }, 30000);
  }
});