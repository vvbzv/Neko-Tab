import { useState, useEffect, useCallback } from 'react';
import { STORAGE_KEYS } from '../../hooks/useLocalStorage';
import { getAuthToken, removeCachedAuthToken } from '../../utils/browser';

export interface CalendarEvent {
  id: string;
  summary: string;
  start: {
    dateTime?: string;
    date?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
  };
  htmlLink: string;
}

interface CalendarCache {
  event: CalendarEvent | null;
  fetchedAt: number;
}

const REFRESH_MS = 5 * 60 * 1000;

function readCache(): CalendarCache {
  try {
    const cached = localStorage.getItem(STORAGE_KEYS.CALENDAR_LAST_EVENT);
    if (!cached) return { event: null, fetchedAt: 0 };
    const parsed = JSON.parse(cached);
    if (parsed && typeof parsed === 'object' && 'event' in parsed) {
      return {
        event: parsed.event ?? null,
        fetchedAt: typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : 0,
      };
    }
    // Legacy payload stored the event directly
    return { event: parsed, fetchedAt: 0 };
  } catch {
    return { event: null, fetchedAt: 0 };
  }
}

export function useGoogleCalendar(fetchEnabled: boolean) {
  const [token, setToken] = useState<string | null>(null);
  const [event, setEvent] = useState<CalendarEvent | null>(() => readCache().event);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (localStorage.getItem(STORAGE_KEYS.CALENDAR_CONNECTED) !== 'true') return;
    let isMounted = true;
    getAuthToken(false).then((authToken) => {
      if (!isMounted) return;
      if (authToken) {
        setToken(authToken);
        localStorage.setItem(STORAGE_KEYS.CALENDAR_CONNECTED, 'true');
      }
    });
    return () => { isMounted = false; };
  }, []);

  const connect = useCallback(() => {
    getAuthToken(true).then((authToken) => {
      if (authToken) {
        setToken(authToken);
        localStorage.setItem(STORAGE_KEYS.CALENDAR_CONNECTED, 'true');
        setError(null);
      } else {
        setError('Auth failed');
      }
    });
  }, []);

  const disconnect = useCallback(() => {
    if (!token) return;
    removeCachedAuthToken(token).then(() => {
      setToken(null);
      setEvent(null);
      localStorage.setItem(STORAGE_KEYS.CALENDAR_CONNECTED, 'false');
      localStorage.removeItem(STORAGE_KEYS.CALENDAR_LAST_EVENT);
    });
  }, [token]);

  useEffect(() => {
    if (!fetchEnabled) {
      return;
    }

    if (!token) return;

    let isMounted = true;
    let timeoutId: number;

    const fetchEvent = async () => {
      const cache = readCache();
      if (document.hidden || (cache.fetchedAt > 0 && Date.now() - cache.fetchedAt < REFRESH_MS)) {
        if (isMounted) {
          timeoutId = window.setTimeout(fetchEvent, REFRESH_MS);
        }
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const timeMin = new Date().toISOString();
        const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(timeMin)}&maxResults=1&singleEvents=true&orderBy=startTime`;

        const response = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        if (response.status === 401) {
          removeCachedAuthToken(token).then(() => {
            if (!isMounted) return;
            setToken(null);
          });
          throw new Error('Unauthorized');
        }

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error?.message || `Failed to fetch events: ${response.status}`);
        }

        if (isMounted) {
          const newEvent = data.items?.[0] || null;
          setEvent(newEvent);
          localStorage.setItem(STORAGE_KEYS.CALENDAR_LAST_EVENT, JSON.stringify({ event: newEvent, fetchedAt: Date.now() }));
        }
      } catch (err: any) {
        if (isMounted) setError(err.message);
      } finally {
        if (isMounted) setLoading(false);
      }

      if (isMounted) {
        timeoutId = window.setTimeout(fetchEvent, REFRESH_MS);
      }
    };

    fetchEvent();

    return () => {
      isMounted = false;
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [token, fetchEnabled]);

  return {
    token,
    isConnected: !!token,
    connect,
    disconnect,
    event,
    loading,
    error
  };
}
