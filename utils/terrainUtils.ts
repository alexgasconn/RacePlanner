import { GPXPoint } from '../types';

const TERRAIN = [
  { label: 'Steep descent', color: '#0d9488' },
  { label: 'Descent', color: '#2dd4bf' },
  { label: 'Gentle descent', color: '#34d399' },
  { label: 'Flat', color: '#60a5fa' },
  { label: 'Gentle climb', color: '#fcd34d' },
  { label: 'Climb', color: '#fb923c' },
  { label: 'Steep climb', color: '#dc2626' },
];

export const getTerrainClass = (grade: number) => TERRAIN[
  grade < -10 ? 0 : grade < -5 ? 1 : grade < -1 ? 2 : grade <= 1 ? 3 : grade <= 5 ? 4 : grade <= 10 ? 5 : 6
];

export const getTerrainDistribution = (points: GPXPoint[]) => {
  const bins = TERRAIN.map(terrain => ({ ...terrain, distance: 0, percent: 0 }));
  let total = 0;
  for (let index = 1; index < points.length; index++) {
    const distance = points[index].distFromStart - points[index - 1].distFromStart;
    if (distance <= 0) continue;
    const terrain = getTerrainClass((points[index].ele - points[index - 1].ele) / distance * 100);
    bins[TERRAIN.indexOf(terrain)].distance += distance;
    total += distance;
  }
  return bins.map(bin => ({ ...bin, percent: total > 0 ? bin.distance / total * 100 : 0 }));
};