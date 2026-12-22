import { describe, expect, it } from 'vitest';
import { AidStation, GPXPoint } from '../types';
import { calculateRacePlan, generateSectors } from './geoUtils';
import { buildSimulationTimeline, getSimulationFrame, projectSimulationRoute, SIMULATION_HEIGHT, SIMULATION_PADDING, SIMULATION_WIDTH } from './simulationUtils';
import { KM_TO_MILES } from './unitUtils';

const points: GPXPoint[] = [
  { lat: 41, lon: 2, ele: 0, distFromStart: 0 },
  { lat: 41.001, lon: 2, ele: 10, distFromStart: 100 },
  { lat: 41.001, lon: 2.001, ele: 10, distFromStart: 200 },
  { lat: 41.002, lon: 2.001, ele: 5, distFromStart: 300 },
  { lat: 41.002, lon: 2.002, ele: 0, distFromStart: 400 },
];

describe('simulation route projection', () => {
  it.each([
    { route: points },
    { route: points.map(point => ({ ...point, lat: 41 })) },
    { route: points.map(point => ({ ...point, lon: 2 })) },
  ])('fits the actual geographic extents inside the drawing without collapsing the route', ({ route }) => {
    const projection = projectSimulationRoute(route);
    const positions = route.map(projection.xy);
    for (const position of positions) {
      expect(position.x).toBeGreaterThanOrEqual(SIMULATION_PADDING - 1e-6);
      expect(position.x).toBeLessThanOrEqual(SIMULATION_WIDTH - SIMULATION_PADDING + 1e-6);
      expect(position.y).toBeGreaterThanOrEqual(SIMULATION_PADDING - 1e-6);
      expect(position.y).toBeLessThanOrEqual(SIMULATION_HEIGHT - SIMULATION_PADDING + 1e-6);
    }
    const width = Math.max(...positions.map(point => point.x)) - Math.min(...positions.map(point => point.x));
    const height = Math.max(...positions.map(point => point.y)) - Math.min(...positions.map(point => point.y));
    expect(Math.max(width, height)).toBeGreaterThanOrEqual(SIMULATION_HEIGHT - SIMULATION_PADDING * 2 - 1e-6);
  });
});

describe('continuous GPX playback', () => {
  it('interpolates within GPS edges with local terrain pace and preserves planned times', () => {
    const plan = calculateRacePlan(generateSectors(points, 200), 240);
    const timeline = buildSimulationTimeline(plan, [], 'metric');
    const first = timeline[0];
    const quarter = getSimulationFrame(timeline, first.endTime * 0.25);
    const half = getSimulationFrame(timeline, first.endTime * 0.5);
    expect(quarter.point.distFromStart).toBeCloseTo(25);
    expect(half.point.distFromStart).toBeCloseTo(50);
    expect(half.point.lat).toBeCloseTo(41.0005);
    expect(half.point.ele).toBeCloseTo(5);
    expect(half.pace).toBeGreaterThan(getSimulationFrame(timeline, (timeline[1].startTime + timeline[1].endTime) / 2).pace);
    for (const sector of plan) {
      expect(getSimulationFrame(timeline, sector.accumulatedTimeSeconds).point.distFromStart).toBeCloseTo(sector.endDist);
    }
    for (let time = 0.25; time < 240; time += 0.25) {
      const current = getSimulationFrame(timeline, time);
      const previous = getSimulationFrame(timeline, time - 0.25);
      expect(current.point.distFromStart - previous.point.distFromStart).toBeGreaterThan(0);
      expect(current.point.distFromStart - previous.point.distFromStart).toBeLessThan(5);
    }
    const end = getSimulationFrame(timeline, 240);
    expect(end.finished).toBe(true);
    expect(end.point).toEqual(points[points.length - 1]);
    expect(end.movingSeconds).toBeCloseTo(240);
    expect(getSimulationFrame(timeline, 999).point).toEqual(end.point);
  });

  it.each(['metric', 'imperial'] as const)('stops at exact aid locations including start, boundaries and finish (%s)', units => {
    const stations: AidStation[] = [0, 50, 50, 200, 400].map((distance, index) => ({
      id: String(index),
      distanceFromStart: distance / 1000 * (units === 'metric' ? 1 : KM_TO_MILES),
      penaltySeconds: 10,
    }));
    const plan = calculateRacePlan(generateSectors(points, 200), 240, stations, units);
    const timeline = buildSimulationTimeline(plan, stations, units);
    const stops = timeline.filter(interval => interval.atAidStop);
    expect(stops).toHaveLength(stations.length);
    expect(stops.map(interval => interval.before.distFromStart)).toEqual([0, 50, 50, 200, 400]);
    for (const stop of stops) {
      const frame = getSimulationFrame(timeline, stop.startTime + 5);
      expect(frame.atAidStop).toBe(true);
      expect(frame.pace).toBe(0);
      expect(frame.point.distFromStart).toBe(stop.before.distFromStart);
      expect(getSimulationFrame(timeline, stop.startTime + 7).movingSeconds).toBeCloseTo(frame.movingSeconds);
    }
    expect(getSimulationFrame(timeline, 240).movingSeconds).toBeCloseTo(190);
    expect(getSimulationFrame(timeline, 240).atAidStop).toBe(false);
  });
});
