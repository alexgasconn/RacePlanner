import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchRaceWeather } from './weatherService';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('optional forecast', () => {
  it('does not request past dates or dates outside the forecast window', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 27, 12));
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    expect(await fetchRaceWeather(41, 2, '2026-10-26')).toBeUndefined();
    expect(await fetchRaceWeather(41, 2, '2027-01-01')).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('accepts a complete forecast and rejects missing values', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 27, 12));
    const daily = { time: ['2026-10-28'], temperature_2m_max: [20], precipitation_probability_max: [10], wind_speed_10m_max: [15], weather_code: [1] };
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ daily }) }); vi.stubGlobal('fetch', fetch);
    expect((await fetchRaceWeather(41, 2, '2026-10-28'))?.temperatureMax).toBe(20);
    daily.temperature_2m_max[0] = NaN;
    expect(await fetchRaceWeather(41, 2, '2026-10-28')).toBeUndefined();
  });
  it('does not fail race planning when the provider fails', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 27, 12));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    expect(await fetchRaceWeather(41, 2, '2026-10-28')).toBeUndefined();
  });
});