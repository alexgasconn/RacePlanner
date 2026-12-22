import { AidStation, GPXPoint, PlannedSector, UnitSystem } from '../types';
import { getMetabolicCost } from './geoUtils';
import { convertDistanceInputToMeters } from './unitUtils';

export const SIMULATION_WIDTH = 900;
export const SIMULATION_HEIGHT = 400;
export const SIMULATION_PADDING = 42;

const interpolate = (before: GPXPoint, after: GPXPoint, fraction: number): GPXPoint => ({
  lat: before.lat + (after.lat - before.lat) * fraction,
  lon: before.lon + (after.lon - before.lon) * fraction,
  ele: before.ele + (after.ele - before.ele) * fraction,
  distFromStart: before.distFromStart + (after.distFromStart - before.distFromStart) * fraction,
});

const pointAtDistance = (points: GPXPoint[], distance: number): GPXPoint => {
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
  return {
    ...interpolate(before, after, span > 0 ? Math.max(0, Math.min(1, (distance - before.distFromStart) / span)) : 0),
    distFromStart: Math.max(points[0].distFromStart, Math.min(distance, points[points.length - 1].distFromStart)),
  };
};

export const projectSimulationRoute = (points: GPXPoint[]) => {
  const longitudeFactor = Math.max(1e-6, Math.cos(points[0].lat * Math.PI / 180));
  const projected = points.map(point => ({
    x: (point.lon - points[0].lon) * longitudeFactor,
    y: point.lat - points[0].lat,
  }));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const point of projected) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  const scale = Math.min(
    (SIMULATION_WIDTH - SIMULATION_PADDING * 2) / Math.max(width, 1e-9),
    (SIMULATION_HEIGHT - SIMULATION_PADDING * 2) / Math.max(height, 1e-9),
  );
  const offsetX = (SIMULATION_WIDTH - width * scale) / 2;
  const offsetY = (SIMULATION_HEIGHT - height * scale) / 2;
  const xy = (point: GPXPoint) => ({
    x: offsetX + ((point.lon - points[0].lon) * longitudeFactor - minX) * scale,
    y: SIMULATION_HEIGHT - offsetY - (point.lat - points[0].lat - minY) * scale,
  });
  const path = points.map((point, index) => {
    const position = xy(point);
    return `${index ? 'L' : 'M'} ${position.x.toFixed(2)} ${position.y.toFixed(2)}`;
  }).join(' ');
  return { path, xy };
};

interface SimulationInterval {
  startTime: number;
  endTime: number;
  before: GPXPoint;
  after: GPXPoint;
  stoppedBefore: number;
  atAidStop: boolean;
}

export const buildSimulationTimeline = (sectors: PlannedSector[], aidStations: AidStation[], units: UnitSystem): SimulationInterval[] => {
  const timeline: SimulationInterval[] = [];
  const totalDistance = sectors[sectors.length - 1].endDist;
  const stations = aidStations.map(station => ({
    distance: Math.min(totalDistance, convertDistanceInputToMeters(station.distanceFromStart, units)),
    seconds: station.penaltySeconds,
  })).sort((a, b) => a.distance - b.distance);
  let stationIndex = 0;
  let elapsed = 0;
  let stopped = 0;
  const append = (before: GPXPoint, after: GPXPoint, duration: number, atAidStop: boolean) => {
    if (duration <= 0) return;
    timeline.push({ startTime: elapsed, endTime: elapsed + duration, before, after, stoppedBefore: stopped, atAidStop });
    elapsed += duration;
    if (atAidStop) stopped += duration;
  };
  for (const sector of sectors) {
    const localStations: typeof stations = [];
    while (stationIndex < stations.length && stations[stationIndex].distance <= sector.endDist) {
      localStations.push(stations[stationIndex++]);
    }
    const nodes = [...sector.points, ...localStations.map(station => pointAtDistance(sector.points, station.distance))]
      .sort((a, b) => a.distFromStart - b.distFromStart)
      .filter((point, index, list) => index === 0 || point.distFromStart > list[index - 1].distFromStart);
    const weights = nodes.map((point, index) => {
      if (!index) return 0;
      const previous = nodes[index - 1];
      const length = point.distFromStart - previous.distFromStart;
      return length * getMetabolicCost((point.ele - previous.ele) / length);
    });
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    const movingTime = sector.targetDurationSeconds - (sector.stopDurationSeconds ?? 0);
    let localStationIndex = 0;
    for (let index = 0; index < nodes.length; index++) {
      if (index) append(nodes[index - 1], nodes[index], movingTime * weights[index] / totalWeight, false);
      while (localStationIndex < localStations.length && localStations[localStationIndex].distance <= nodes[index].distFromStart) {
        append(nodes[index], nodes[index], localStations[localStationIndex++].seconds, true);
      }
    }
    // Avoid accumulating rounding drift across split boundaries.
    timeline[timeline.length - 1].endTime = sector.accumulatedTimeSeconds;
    elapsed = sector.accumulatedTimeSeconds;
  }
  return timeline;
};

export const getSimulationFrame = (timeline: SimulationInterval[], elapsed: number) => {
  const last = timeline[timeline.length - 1];
  const finished = elapsed >= last.endTime;
  const time = Math.max(0, Math.min(elapsed, last.endTime));
  let low = 0;
  let high = timeline.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (timeline[middle].endTime <= time) low = middle + 1;
    else high = middle;
  }
  const interval = timeline[low];
  const duration = interval.endTime - interval.startTime;
  const fraction = Math.max(0, Math.min(1, (time - interval.startTime) / duration));
  const point = interpolate(interval.before, interval.after, fraction);
  const distance = interval.after.distFromStart - interval.before.distFromStart;
  const stoppedSeconds = interval.stoppedBefore + (interval.atAidStop ? time - interval.startTime : 0);
  const pace = distance > 0 ? duration / (distance / 1000) : 0;
  return {
    point,
    pace: finished ? 0 : pace,
    grade: distance > 0 ? (interval.after.ele - interval.before.ele) / distance * 100 : 0,
    movingSeconds: time - stoppedSeconds,
    atAidStop: !finished && interval.atAidStop,
    finished,
  };
};
