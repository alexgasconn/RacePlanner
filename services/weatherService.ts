import { WeatherData } from '../types';

export const fetchRaceWeather = async (lat: number, lon: number, dateStr: string): Promise<WeatherData | undefined> => {
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
    const now = new Date();
    const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 15);
    const dateKey = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    if (dateStr < dateKey(now) || dateStr > dateKey(last)) return undefined;
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({ latitude: String(lat), longitude: String(lon),
      daily: 'weather_code,temperature_2m_max,precipitation_probability_max,wind_speed_10m_max',
      start_date: dateStr, end_date: dateStr, forecast_days: '16', timezone: 'auto' }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return undefined;
    
    const data = await response.json();
    
    if (!data.daily || data.daily.time?.[0] !== dateStr ||
        !['temperature_2m_max', 'precipitation_probability_max', 'wind_speed_10m_max', 'weather_code']
          .every(key => typeof data.daily[key]?.[0] === 'number' && Number.isFinite(data.daily[key][0]))) {
        return undefined;
    }

    return {
      temperatureMax: data.daily.temperature_2m_max[0],
      precipitationProb: data.daily.precipitation_probability_max[0],
      windSpeed: data.daily.wind_speed_10m_max[0],
      conditionCode: data.daily.weather_code[0]
    };
  } catch (error) {
    console.error("Weather fetch failed:", error);
    return undefined;
  }
};

export const getWeatherIcon = (code: number): string => {
  // WMO Weather interpretation codes (http://www.wmo.int/pages/prog/www/IMOP/publications/CIMO-Guide/CIMO_Guide-7th_Edition-2008/Part-I/Chapter-14.pdf)
  if (code === 0) return '☀️'; // Clear sky
  if (code === 1 || code === 2 || code === 3) return '☁️'; // Mainly clear, partly cloudy, and overcast
  if (code >= 45 && code <= 48) return '🌫️'; // Fog
  if (code >= 51 && code <= 67) return '🌧️'; // Drizzle / Rain
  if (code >= 71 && code <= 77) return '❄️'; // Snow
  if (code >= 80 && code <= 82) return '🌦️'; // Rain showers
  if (code >= 95) return '⛈️'; // Thunderstorm
  return '🌡️';
};

export const getWeatherDescription = (code: number): string => {
    if (code === 0) return 'Clear Sky';
    if (code <= 3) return 'Cloudy';
    if (code <= 48) return 'Foggy';
    if (code <= 67) return 'Rainy';
    if (code <= 77) return 'Snowy';
    if (code >= 95) return 'Thunderstorms';
    return 'Variable';
};