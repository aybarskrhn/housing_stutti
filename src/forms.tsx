import { MapPin, MousePointer2 } from 'lucide-react';
import { COMPOSITIONS, type Coordinates, type Listing, type Place } from './types';

export type RoomDraft = {
  id: string;
  title: string;
  neighborhood: string;
  address: string;
  lat: string;
  lng: string;
  rent: string;
  size: string;
  baseRent: string;
  utilities: string;
  deposit: string;
  composition: Listing['composition'];
  flatmates: string;
  atmosphere: string;
  availableFrom: string;
  notes: string;
  sourceUrl: string;
  favorite: boolean;
  demo: boolean;
};
export type ReferenceDraft = { name: string; lat: string; lng: string };

export function makeRoomDraft(room?: Listing): RoomDraft {
  return {
    id: room?.id ?? crypto.randomUUID(),
    title: room?.title ?? '',
    neighborhood: room?.neighborhood ?? '',
    address: room?.address ?? '',
    lat: room?.location.lat.toString() ?? '',
    lng: room?.location.lng.toString() ?? '',
    rent: room?.rent.toString() ?? '',
    size: room?.size.toString() ?? '',
    baseRent: room?.baseRent?.toString() ?? '',
    utilities: room?.utilities?.toString() ?? '',
    deposit: room?.deposit?.toString() ?? '',
    composition: room?.composition ?? 'Not provided',
    flatmates: room?.flatmates ?? '',
    atmosphere: room?.atmosphere ?? '',
    availableFrom: room?.availableFrom ?? '',
    notes: room?.notes ?? '',
    sourceUrl: room?.sourceUrl ?? '',
    favorite: room?.favorite ?? false,
    demo: room?.demo ?? false,
  };
}

export function draftToRoom(draft: RoomDraft): Listing {
  const optionalText = (value: string) => value.trim() || undefined;
  const optionalNumber = (value: string) => (value === '' ? undefined : Number(value));
  return {
    id: draft.id,
    title: draft.title.trim(),
    neighborhood: draft.neighborhood.trim(),
    address: optionalText(draft.address),
    location: { lat: Number(draft.lat), lng: Number(draft.lng) },
    rent: Number(draft.rent),
    size: Number(draft.size),
    baseRent: optionalNumber(draft.baseRent),
    utilities: optionalNumber(draft.utilities),
    deposit: optionalNumber(draft.deposit),
    composition: draft.composition,
    flatmates: optionalText(draft.flatmates),
    atmosphere: optionalText(draft.atmosphere),
    availableFrom: optionalText(draft.availableFrom),
    notes: optionalText(draft.notes),
    sourceUrl: optionalText(draft.sourceUrl),
    favorite: draft.favorite,
    demo: draft.demo,
  };
}

function CoordinatesFields({
  value,
  onChange,
  onPick,
}: {
  value: { lat: string; lng: string };
  onChange: (coords: { lat: string; lng: string }) => void;
  onPick: () => void;
}) {
  return (
    <fieldset className="coordinates-fields">
      <legend>
        <MapPin size={14} /> Location on the map *
      </legend>
      <p className="fine-print">Pick an approximate location or enter decimal coordinates.</p>
      <div className="form-grid">
        <label>
          Latitude
          <input
            required
            type="number"
            min="-90"
            max="90"
            step="any"
            value={value.lat}
            onChange={(event) => onChange({ ...value, lat: event.target.value })}
            placeholder="48.7841"
          />
        </label>
        <label>
          Longitude
          <input
            required
            type="number"
            min="-180"
            max="180"
            step="any"
            value={value.lng}
            onChange={(event) => onChange({ ...value, lng: event.target.value })}
            placeholder="9.1816"
          />
        </label>
      </div>
      <button type="button" className="button secondary full-width" onClick={onPick}>
        <MousePointer2 size={15} /> Pick a location on the map
      </button>
    </fieldset>
  );
}

export function RoomForm({
  draft,
  onChange,
  onSave,
  onCancel,
  onPick,
  error,
}: {
  draft: RoomDraft;
  onChange: (draft: RoomDraft) => void;
  onSave: (room: Listing) => void;
  onCancel: () => void;
  onPick: () => void;
  error: string | null;
}) {
  const field = (key: keyof RoomDraft) => ({
    value: String(draft[key]),
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange({ ...draft, [key]: event.target.value }),
  });
  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!draft.title.trim()) return;
        onSave(draftToRoom(draft));
      }}
    >
      <p className="form-intro">Bring a room into your shortlist. Fields marked * are required.</p>
      <label>
        Room title *
        <input
          required
          maxLength={150}
          placeholder="e.g. Bright room near Marienplatz"
          {...field('title')}
        />
      </label>
      <div className="form-grid">
        <label>
          Monthly total rent (€) *
          <input
            type="number"
            required
            min="0.01"
            step="0.01"
            placeholder="590"
            {...field('rent')}
          />
        </label>
        <label>
          Room size (m²) *
          <input type="number" required min="0.1" step="0.1" placeholder="20" {...field('size')} />
        </label>
      </div>
      <div className="form-grid">
        <label>
          Neighborhood
          <input placeholder="Stuttgart-West" {...field('neighborhood')} />
        </label>
        <label>
          Available from
          <input type="date" {...field('availableFrom')} />
        </label>
      </div>
      <label>
        Address or location note
        <input placeholder="Street, or an approximate area" {...field('address')} />
      </label>
      <CoordinatesFields
        value={draft}
        onChange={(coords) => onChange({ ...draft, ...coords })}
        onPick={onPick}
      />
      <div className="form-divider">The household</div>
      <label>
        Reported household composition
        <select
          value={draft.composition}
          onChange={(event) =>
            onChange({ ...draft, composition: event.target.value as Listing['composition'] })
          }
        >
          {COMPOSITIONS.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <label>
        Who lives there?
        <textarea
          rows={2}
          placeholder="Flatmate count, ages, jobs — only what the listing says"
          {...field('flatmates')}
        />
      </label>
      <label>
        What’s the atmosphere?
        <textarea
          rows={2}
          placeholder="Quiet, sociable, shared dinners…"
          {...field('atmosphere')}
        />
      </label>
      <div className="form-divider">A few more details</div>
      <div className="form-grid three-columns">
        <label>
          Base rent (€)
          <input type="number" min="0" step="0.01" {...field('baseRent')} />
        </label>
        <label>
          Utilities (€ / mo.)
          <input type="number" min="0" step="0.01" {...field('utilities')} />
        </label>
        <label>
          Deposit (€)
          <input type="number" min="0" step="0.01" {...field('deposit')} />
        </label>
      </div>
      <label>
        Original listing URL
        <input type="url" placeholder="https://www.wg-gesucht.de/…" {...field('sourceUrl')} />
      </label>
      <label>
        Your notes
        <textarea
          rows={3}
          placeholder="What stood out? What would you like to ask?"
          {...field('notes')}
        />
      </label>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={draft.demo}
          onChange={(event) => onChange({ ...draft, demo: event.target.checked })}
        />
        This is fictional demo data
      </label>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button className="button secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="button primary" type="submit">
          Save room
        </button>
      </div>
    </form>
  );
}

export function ReferenceForm({
  draft,
  onChange,
  onSave,
  onCancel,
  onPick,
}: {
  draft: ReferenceDraft;
  onChange: (draft: ReferenceDraft) => void;
  onSave: (place: Place) => void;
  onCancel: () => void;
  onPick: () => void;
}) {
  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.name.trim())
          onSave({ name: draft.name.trim(), lat: Number(draft.lat), lng: Number(draft.lng) });
      }}
    >
      <p className="form-intro">
        Your office, campus, or favorite corner of Stuttgart. Every room will be compared to this
        place.
      </p>
      <label>
        Place name *
        <input
          autoComplete="off"
          required
          maxLength={100}
          value={draft.name}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
          placeholder="e.g. My office"
        />
      </label>
      <CoordinatesFields
        value={draft}
        onChange={(coords) => onChange({ ...draft, ...coords })}
        onPick={onPick}
      />
      <p className="fine-print">Stuttgart Hbf stays available as a separate distance comparison.</p>
      <div className="form-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
        <button className="button primary" type="submit">
          Set your place
        </button>
      </div>
    </form>
  );
}

export function coordsToStrings(point: Coordinates) {
  return { lat: point.lat.toFixed(6), lng: point.lng.toFixed(6) };
}
