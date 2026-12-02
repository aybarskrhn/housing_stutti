import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownUp,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Maximize,
  SlidersHorizontal,
  TrainFront,
  Users,
  X,
} from 'lucide-react';
import { HBF } from './data';
import JourneyPlanner from './JourneyPlanner';
import type { Journey } from './services/types';
import {
  availableLabel,
  DEFAULT_FILTERS,
  distance,
  distanceLabel,
  euro,
  nearestStore,
} from './domain';
import { CHAINS, COMPOSITIONS, type Dataset, type Filters, type Listing } from './types';

export function Modal({
  title,
  eyebrow,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const el = panel.current!;
    const selectors =
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]';
    (
      el.querySelector<HTMLElement>('input, select, textarea') ??
      el.querySelector<HTMLElement>(selectors)
    )?.focus();
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current();
      if (event.key === 'Tab') {
        const nodes = [...el.querySelectorAll<HTMLElement>(selectors)].filter(
          (node) => node.getClientRects().length > 0,
        );
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        }
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('keydown', keydown);
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`modal${wide ? ' modal-wide' : ''}`}
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
      >
        <header className="modal-header">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2 id={id}>{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function RoomCard({
  room,
  data,
  selected,
  compared,
  compareFull,
  onSelect,
  onFavorite,
  onCompare,
}: {
  room: Listing;
  data: Dataset;
  selected: boolean;
  compared: boolean;
  compareFull: boolean;
  onSelect: () => void;
  onFavorite: () => void;
  onCompare: () => void;
}) {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  useEffect(() => {
    setFailedImages([]);
  }, [room.id, room.images]);
  const validImages = (room.images ?? []).filter((src) => !failedImages.includes(src));
  const coverImage = validImages[0];
  return (
    <article className={`room-card${selected ? ' active' : ''}`}>
      {coverImage && (
        <button
          className="card-photo"
          onClick={onSelect}
          aria-label={`View photo of ${room.title}`}
        >
          <img
            src={coverImage}
            alt={room.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() =>
              setFailedImages((prev) => (prev.includes(coverImage) ? prev : [...prev, coverImage]))
            }
          />
          {validImages.length > 1 && (
            <span className="card-photo-count">{validImages.length} photos</span>
          )}
        </button>
      )}
      <div className="card-top">
        <span
          className={`district-tag district-${room.neighborhood.toLowerCase().replace(/[^a-z]/g, '')}`}
        >
          <span />
          {room.neighborhood}
        </span>
        <button
          className={`favorite-button${room.favorite ? ' is-favorite' : ''}`}
          onClick={onFavorite}
          aria-label={`${room.favorite ? 'Unsave' : 'Save'} ${room.title}`}
          aria-pressed={room.favorite}
        >
          <Heart size={17} fill={room.favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      <button className="room-select" onClick={onSelect} aria-label={`View ${room.title}`}>
        <h3>{room.title}</h3>
        <div className="room-facts">
          <span>
            <Maximize size={13} />
            {room.size} m²
          </span>
          <span>
            <Users size={14} />
            {room.composition === 'Not provided' ? 'Household unknown' : `${room.composition} WG`}
          </span>
        </div>
      </button>
      <div className="card-distance">
        <MapPin size={13} />
        <strong>{distanceLabel(distance(room.location, data.reference))}</strong>
        <span>to your place</span>
        <span className="tiny-dot">·</span>
        <TrainFront size={13} />
        <span>{distanceLabel(distance(room.location, HBF))} Hbf</span>
      </div>
      <div className="card-bottom">
        <div className="rent">
          <strong>{euro(room.rent)}</strong>
          <span>/ month total</span>
        </div>
        <button
          className={`compare-toggle${compared ? ' checked' : ''}`}
          onClick={onCompare}
          disabled={compareFull && !compared}
          aria-pressed={compared}
          aria-label={`${compared ? 'Remove' : 'Compare'} ${room.title}`}
          title={
            compareFull && !compared
              ? 'Compare up to 3 rooms. Remove one first.'
              : 'Add to comparison'
          }
        >
          <span>{compared && <Check size={11} />}</span>Compare
        </button>
      </div>
    </article>
  );
}

export function FilterPanel({
  filters,
  onChange,
  onClose,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
  onClose: () => void;
}) {
  return (
    <div className="filter-panel">
      <div className="section-heading">
        <h3>
          <SlidersHorizontal size={15} /> Refine your search
        </h3>
        <button
          className="text-button"
          onClick={() => onChange({ ...DEFAULT_FILTERS, query: filters.query, sort: filters.sort })}
        >
          Reset
        </button>
      </div>
      <div className="form-grid">
        <label>
          Max. monthly total (€)
          <input
            type="number"
            min="1"
            placeholder="Any budget"
            value={filters.maxRent}
            onChange={(event) => onChange({ ...filters, maxRent: event.target.value })}
          />
        </label>
        <label>
          Min. room size (m²)
          <input
            type="number"
            min="1"
            placeholder="Any size"
            value={filters.minSize}
            onChange={(event) => onChange({ ...filters, minSize: event.target.value })}
          />
        </label>
      </div>
      <label>
        Household
        <select
          value={filters.composition}
          onChange={(event) =>
            onChange({ ...filters, composition: event.target.value as Filters['composition'] })
          }
        >
          <option value="">All households</option>
          {COMPOSITIONS.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <button className="button primary full-width" onClick={onClose}>
        Show matching rooms <ChevronRight size={15} />
      </button>
    </div>
  );
}

export function SortSelect({
  filters,
  onChange,
}: {
  filters: Filters;
  onChange: (value: Filters) => void;
}) {
  return (
    <label className="sort-select">
      <ArrowDownUp size={13} />
      <select
        aria-label="Sort rooms"
        value={filters.sort}
        onChange={(event) => onChange({ ...filters, sort: event.target.value as Filters['sort'] })}
      >
        <option value="reference">Closest to your place</option>
        <option value="rent">Lowest rent first</option>
        <option value="size">Largest room first</option>
        <option value="hbf">Closest to Hbf</option>
        <option value="grocery">Closest to groceries</option>
      </select>
    </label>
  );
}

export function RoomDetail({
  room,
  data,
  compared,
  compareFull,
  onClose,
  onFavorite,
  onCompare,
  onEdit,
  onRoute,
}: {
  room: Listing;
  data: Dataset;
  compared: boolean;
  compareFull: boolean;
  onClose: () => void;
  onFavorite: () => void;
  onCompare: () => void;
  onEdit: () => void;
  onRoute: (journey: Journey | null) => void;
}) {
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const validImages = (room.images ?? []).filter((src) => !failedImages.includes(src));
  const currentImage = validImages[activeIndex] ?? validImages[0];

  useEffect(() => {
    setFailedImages([]);
    setActiveIndex(0);
    closeButton.current?.focus({ preventScroll: true });
  }, [room.id]);

  useEffect(() => {
    setFailedImages([]);
    setActiveIndex(0);
  }, [room.images]);

  return (
    <aside className="detail-panel" aria-labelledby={titleId}>
      <div className="detail-sticky-actions">
        <button
          ref={closeButton}
          className="icon-button detail-close"
          onClick={onClose}
          aria-label="Close room details"
        >
          <X size={18} />
        </button>
      </div>
      <div className={`detail-illustration${currentImage ? ' has-photo' : ''}`}>
        {currentImage ? (
          <>
            <img
              className="detail-photo"
              src={currentImage}
              alt={`${room.title} (${Math.min(activeIndex + 1, validImages.length)} of ${validImages.length})`}
              referrerPolicy="no-referrer"
              onError={() => {
                setFailedImages((prev) =>
                  prev.includes(currentImage) ? prev : [...prev, currentImage],
                );
                setActiveIndex(0);
              }}
            />
            {validImages.length > 1 && (
              <div className="detail-photo-controls">
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Previous photo"
                  onClick={() =>
                    setActiveIndex((index) => (index - 1 + validImages.length) % validImages.length)
                  }
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="photo-counter">
                  {Math.min(activeIndex, validImages.length - 1) + 1} / {validImages.length}
                </span>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Next photo"
                  onClick={() => setActiveIndex((index) => (index + 1) % validImages.length)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="room-art">
              <div className="art-window">
                <i />
                <i />
                <i />
                <i />
              </div>
              <div className="art-print" />
              <div className="art-plant">
                <i />
                <i />
                <i />
              </div>
              <div className="art-table" />
              <div className="art-chair" />
            </div>
            <span className="art-label">
              {room.demo ? 'ILLUSTRATIVE DEMO ROOM' : 'YOUR NEXT CHAPTER'}
            </span>
          </>
        )}
      </div>
      <div className="detail-content">
        <div className="detail-district">
          <span className="eyebrow">{room.neighborhood || 'Neighborhood not provided'}</span>
          <button
            className={`favorite-button${room.favorite ? ' is-favorite' : ''}`}
            onClick={onFavorite}
            aria-label={room.favorite ? 'Unsave room' : 'Save room'}
            aria-pressed={room.favorite}
          >
            <Heart size={19} fill={room.favorite ? 'currentColor' : 'none'} />
          </button>
        </div>
        <h2 id={titleId}>{room.title}</h2>
        <p className="muted address">
          <MapPin size={13} />
          {room.address || 'Address not provided'}
        </p>
        <div className="detail-stats">
          <div>
            <strong>{euro(room.rent)}</strong>
            <span>monthly total</span>
          </div>
          <div>
            <strong>
              {room.size}
              <small> m²</small>
            </strong>
            <span>your room</span>
          </div>
          <div>
            <strong>{room.composition === 'Not provided' ? 'Unknown' : room.composition}</strong>
            <span>household</span>
          </div>
        </div>
        <section>
          <h3>The people & the place</h3>
          <p>{room.flatmates || 'Flatmate details not provided.'}</p>
          <p className="muted">{room.atmosphere || 'Household atmosphere not provided.'}</p>
        </section>
        <section>
          <div className="section-heading">
            <h3>Your daily orbit</h3>
            <span className="mini-label">STRAIGHT LINE</span>
          </div>
          <div className="distance-row">
            <span>
              <MapPin size={15} />
              {data.reference.name}
            </span>
            <strong>{distanceLabel(distance(room.location, data.reference))}</strong>
          </div>
          <div className="distance-row">
            <span>
              <TrainFront size={15} />
              Stuttgart Hbf
            </span>
            <strong>{distanceLabel(distance(room.location, HBF))}</strong>
          </div>
          {CHAINS.map((chain) => {
            const closest = nearestStore(room.location, data.groceryStores, chain);
            return (
              <div className="distance-row" key={chain}>
                <span>
                  <i className={`chain-dot ${chain.toLowerCase()}`} />
                  Nearest {chain}
                  {closest?.store.demo && <small>sample</small>}
                </span>
                <strong>{closest ? distanceLabel(closest.km) : 'Not provided'}</strong>
              </div>
            );
          })}
          <p className="fine-print">
            Distances are as the crow flies, not walking or transit routes.
          </p>
        </section>
        <JourneyPlanner rooms={[room]} reference={data.reference} onRoute={onRoute} />
        <section>
          <h3>The practical bits</h3>
          <dl className="practical">
            <div>
              <dt>Available from</dt>
              <dd>{availableLabel(room.availableFrom)}</dd>
            </div>
            {(['baseRent', 'utilities', 'deposit'] as const).map((key, i) => (
              <div key={key}>
                <dt>{['Base rent', 'Utilities / month', 'Deposit'][i]}</dt>
                <dd>{room[key] === undefined ? 'Not provided' : euro(room[key])}</dd>
              </div>
            ))}
          </dl>
          {room.notes && <p className="detail-notes">{room.notes}</p>}
          {room.sourceUrl && (
            <a
              className="source-link"
              href={room.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open original listing <ArrowUpRight size={15} />
            </a>
          )}
        </section>
        {room.demo && (
          <div className="demo-notice">A fictional listing for exploring the layout.</div>
        )}
        <div className="detail-actions">
          <button className="button secondary" onClick={onEdit}>
            Edit room
          </button>
          <button
            className="button primary"
            onClick={onCompare}
            disabled={compareFull && !compared}
          >
            {compared ? <Check size={16} /> : <ArrowDownUp size={16} />}
            {compared ? 'In comparison' : 'Compare room'}
          </button>
        </div>
      </div>
    </aside>
  );
}

export function Comparison({
  rooms,
  data,
  onRemove,
}: {
  rooms: Listing[];
  data: Dataset;
  onRemove: (id: string) => void;
}) {
  const rows: { label: string; value: (room: Listing) => ReactNode }[] = [
    {
      label: 'Monthly total rent',
      value: (room) => <strong className="table-price">{euro(room.rent)}</strong>,
    },
    { label: 'Room size', value: (room) => `${room.size} m²` },
    { label: 'Household', value: (room) => room.composition },
    { label: 'Flatmates', value: (room) => room.flatmates || 'Not provided' },
    { label: 'Atmosphere', value: (room) => room.atmosphere || 'Not provided' },
    { label: 'Available from', value: (room) => availableLabel(room.availableFrom) },
    {
      label: `Your place · ${data.reference.name}`,
      value: (room) => distanceLabel(distance(room.location, data.reference)),
    },
    { label: 'Stuttgart Hbf', value: (room) => distanceLabel(distance(room.location, HBF)) },
    ...CHAINS.map((chain) => ({
      label: `Nearest ${chain}`,
      value: (room: Listing) => {
        const nearest = nearestStore(room.location, data.groceryStores, chain);
        return nearest
          ? `${distanceLabel(nearest.km)}${nearest.store.demo ? ' · sample' : ''}`
          : 'Not provided';
      },
    })),
    {
      label: 'Deposit',
      value: (room) => (room.deposit === undefined ? 'Not provided' : euro(room.deposit)),
    },
    {
      label: 'Source',
      value: (room) =>
        room.sourceUrl ? (
          <a href={room.sourceUrl} target="_blank" rel="noopener noreferrer">
            Original listing ↗
          </a>
        ) : (
          'Not provided'
        ),
    },
  ];
  return (
    <>
      <JourneyPlanner rooms={rooms} reference={data.reference} />
      <p className="comparison-intro">
        A little perspective on your next place. Distances in the table are straight-line estimates;
        use the journey planner above for actual travel times.
      </p>
      <div className="comparison-scroll">
        <table className="comparison-table">
          <thead>
            <tr>
              <th scope="col">The details</th>
              {rooms.map((room) => (
                <th key={room.id} scope="col">
                  {room.images?.[0] && (
                    <img
                      className="compare-photo"
                      src={room.images[0]}
                      alt={room.title}
                      referrerPolicy="no-referrer"
                      onError={(event) => {
                        event.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  <span className="eyebrow">{room.neighborhood}</span>
                  <h3>{room.title}</h3>
                  <button className="text-button" onClick={() => onRemove(room.id)}>
                    Remove <X size={12} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {rooms.map((room) => (
                  <td key={room.id}>{row.value(room)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
