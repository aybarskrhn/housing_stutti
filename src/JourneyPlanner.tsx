import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Footprints, LoaderCircle, Route, TrainFront } from 'lucide-react';
import { HBF } from './data';
import { distanceLabel } from './domain';
import type { Listing, Place } from './types';
import { requestJourney } from './services/client';
import {
  durationLabel,
  googleDirectionsUrl,
  stuttgartClock,
  stuttgartTimeToISO,
} from './services/journeys';
import type { Journey, RouteRequest, TravelMode } from './services/types';

const cache = new Map<string, { expires: number; value: Journey }>();
type Result = { journey?: Journey; error?: string };

export default function JourneyPlanner({
  rooms,
  reference,
  onRoute,
}: {
  rooms: Listing[];
  reference: Place;
  onRoute?: (journey: Journey | null) => void;
}) {
  const [mode, setMode] = useState<TravelMode>('walking');
  const [target, setTarget] = useState<'hbf' | 'reference'>('hbf');
  const [timeKind, setTimeKind] = useState<'now' | 'depart' | 'arrive'>('now');
  const [localTime, setLocalTime] = useState('');
  const [results, setResults] = useState<Record<string, Result>>({});
  const [busy, setBusy] = useState(false);
  const [inputError, setInputError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const latestOnRoute = useRef(onRoute);
  latestOnRoute.current = onRoute;
  const destination = target === 'hbf' ? HBF : reference;
  const fingerprint = JSON.stringify([
    rooms.map((room) => [room.id, room.location]),
    target,
    destination,
    mode,
    timeKind,
    localTime,
  ]);

  useEffect(() => {
    controller.current?.abort();
    setResults({});
    setInputError('');
    setBusy(false);
    latestOnRoute.current?.(null);
    return () => {
      controller.current?.abort();
    };
  }, [fingerprint]);

  function queryFor(room: Listing, includeTime = true): RouteRequest {
    return {
      origin: room.location,
      destination,
      mode,
      ...(includeTime && mode === 'transit' && timeKind !== 'now'
        ? { time: { kind: timeKind, at: stuttgartTimeToISO(localTime) } }
        : {}),
    };
  }

  async function calculate() {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setResults({});
    setInputError('');
    latestOnRoute.current?.(null);
    let queries: { room: Listing; query: RouteRequest }[];
    try {
      const now = new Date().toISOString();
      queries = rooms.map((room) => ({
        room,
        query: {
          ...queryFor(room),
          ...(mode === 'transit' && timeKind === 'now'
            ? { time: { kind: 'depart' as const, at: now } }
            : {}),
        },
      }));
    } catch (error) {
      setInputError((error as Error).message);
      return;
    }
    setBusy(true);
    // Sequential requests keep provider traffic modest and use the exact same selected time.
    for (const { room, query } of queries) {
      if (active.signal.aborted) break;
      try {
        const key = JSON.stringify(query);
        const saved = cache.get(key);
        const journey =
          saved && saved.expires > Date.now()
            ? saved.value
            : await requestJourney(query, active.signal);
        if (active.signal.aborted) break;
        if (cache.size > 100) cache.clear();
        cache.set(key, {
          value: journey,
          expires: Date.now() + (mode === 'walking' ? 900000 : 30000),
        });
        setResults((previous) => ({ ...previous, [room.id]: { journey } }));
        if (rooms.length === 1) latestOnRoute.current?.(journey);
      } catch (error) {
        if (active.signal.aborted) break;
        setResults((previous) => ({ ...previous, [room.id]: { error: (error as Error).message } }));
      }
    }
    if (!active.signal.aborted) setBusy(false);
  }

  return (
    <section
      className={`journey-planner${rooms.length > 1 ? ' journey-comparison' : ''}`}
      aria-label="Journey planner"
    >
      <div className="section-heading">
        <h3>
          <Route size={15} />
          {rooms.length > 1 ? 'Compare your commute' : 'Plan your daily journey'}
        </h3>
        <span className="mini-label">REAL ROUTES</span>
      </div>
      <div className="travel-mode" role="group" aria-label="Travel mode">
        <button
          aria-pressed={mode === 'walking'}
          className={mode === 'walking' ? 'active' : ''}
          onClick={() => setMode('walking')}
        >
          <Footprints size={15} />
          Walking
        </button>
        <button
          aria-pressed={mode === 'transit'}
          className={mode === 'transit' ? 'active' : ''}
          onClick={() => setMode('transit')}
        >
          <TrainFront size={15} />
          Public transport
        </button>
      </div>
      <label>
        Destination
        <select value={target} onChange={(event) => setTarget(event.target.value as typeof target)}>
          <option value="hbf">Stuttgart Hbf</option>
          <option value="reference">Your place · {reference.name}</option>
        </select>
      </label>
      {mode === 'transit' && (
        <div className="journey-time">
          <label>
            When?
            <select
              value={timeKind}
              onChange={(event) => setTimeKind(event.target.value as typeof timeKind)}
            >
              <option value="now">Leave now</option>
              <option value="depart">Depart at</option>
              <option value="arrive">Arrive by</option>
            </select>
          </label>
          {timeKind !== 'now' && (
            <label>
              Date & time in Stuttgart
              <input
                aria-label="Journey date and time in Stuttgart"
                required
                type="datetime-local"
                value={localTime}
                onChange={(event) => setLocalTime(event.target.value)}
              />
            </label>
          )}
        </div>
      )}
      {inputError && (
        <p className="form-error" role="alert">
          {inputError}
        </p>
      )}
      <button
        className="button primary full-width"
        onClick={() => void calculate()}
        disabled={busy}
      >
        {busy ? <LoaderCircle className="spin" size={15} /> : <Route size={15} />}
        {busy
          ? 'Finding your way…'
          : rooms.length > 1
            ? 'Compare journey times'
            : `Calculate ${mode === 'walking' ? 'walking route' : 'transit journey'}`}
      </button>
      <div className="journey-results">
        {rooms.map((room) => {
          const result = results[room.id];
          return (
            <div key={room.id} className="journey-result">
              {rooms.length > 1 && <h4>{room.title}</h4>}
              {result?.error && (
                <p className="journey-error" role="status">
                  {result.error}
                </p>
              )}
              {result?.journey && <JourneyResult journey={result.journey} />}
              <a
                className="source-link maps-link"
                href={googleDirectionsUrl(queryFor(room, false))}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open {mode === 'walking' ? 'walking' : 'transit'} directions in Google Maps{' '}
                <ArrowUpRight size={13} />
              </a>
            </div>
          );
        })}
      </div>
      <p className="fine-print">
        {mode === 'walking'
          ? 'Walking times use actual pedestrian routes when the routing service is connected.'
          : 'Transit times depend on the date, departure, transfers, and available operator updates.'}{' '}
        Google Maps opens separately; choose your date and time there.
        {rooms.some((room) => room.demo) ? ' These room pins are demo locations.' : ''}
      </p>
    </section>
  );
}

function JourneyResult({ journey }: { journey: Journey }) {
  return (
    <div className="journey-answer">
      <div className="journey-duration">
        <strong>{durationLabel(journey.durationSeconds)}</strong>
        <span>
          {journey.distanceMeters !== undefined
            ? distanceLabel(journey.distanceMeters / 1000)
            : `${journey.transfers ?? 0} ${(journey.transfers ?? 0) === 1 ? 'transfer' : 'transfers'}`}
        </span>
      </div>
      {journey.departure && journey.arrival && (
        <p className="journey-clock">
          {stuttgartClock(journey.departure)} → {stuttgartClock(journey.arrival)}{' '}
          <span>Stuttgart time</span>
        </p>
      )}
      <ol className="journey-legs">
        {journey.legs.map((leg, index) => (
          <li key={index}>
            {leg.mode === 'walk' ? <Footprints size={13} /> : <TrainFront size={13} />}
            <div>
              <strong>{leg.label}</strong>
              {(leg.from || leg.to) && (
                <span>{[leg.from, leg.to].filter(Boolean).join(' → ')}</span>
              )}
            </div>
            {leg.durationSeconds !== undefined && (
              <small>{durationLabel(leg.durationSeconds)}</small>
            )}
          </li>
        ))}
      </ol>
      {journey.warnings.map((warning, index) => (
        <p key={index} className="fine-print">
          {warning}
        </p>
      ))}
      <p className="journey-attribution">
        {journey.attribution}
        <br />
        Checked {stuttgartClock(journey.fetchedAt)} · Europe/Berlin
      </p>
    </div>
  );
}
