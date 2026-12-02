import { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, LoaderCircle, MapPin, MousePointer2, Search, Upload, X } from 'lucide-react';
import { requestGeocode } from './services/client';
import { validCoordinates, validImageUrl } from './storage';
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
  images: string[];
  favorite: boolean;
  demo: boolean;
};
export type ReferenceDraft = { name: string; address?: string; lat: string; lng: string };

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
    images: room?.images ? [...room.images] : [],
    favorite: room?.favorite ?? false,
    demo: room?.demo ?? false,
  };
}

export function draftToRoom(draft: RoomDraft): Listing {
  const optionalText = (value: string) => value.trim() || undefined;
  const optionalNumber = (value: string) => (value === '' ? undefined : Number(value));
  const images = draft.images.map((item) => item.trim()).filter(Boolean);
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
    ...(images.length ? { images } : {}),
    favorite: draft.favorite,
    demo: draft.demo,
  };
}

function hasValidCoordinates(lat: string, lng: string): boolean {
  return (
    lat.trim() !== '' &&
    lng.trim() !== '' &&
    validCoordinates({ lat: Number(lat), lng: Number(lng) })
  );
}

function isConfirmedAddress(address: string): boolean {
  const trimmed = address.trim();
  return trimmed.length > 0 && !trimmed.includes('· confirm location');
}

function LocationFields({
  address,
  onAddressChange,
  addressPlaceholder,
  value,
  onChange,
  onPick,
  onLookup,
  lookingUp,
  lookupNote,
}: {
  address: string;
  onAddressChange: (address: string) => void;
  addressPlaceholder: string;
  value: { lat: string; lng: string };
  onChange: (coords: { lat: string; lng: string }) => void;
  onPick: () => void;
  onLookup: () => void;
  lookingUp: boolean;
  lookupNote?: string | null;
}) {
  const addressId = useId();
  return (
    <fieldset className="coordinates-fields">
      <legend>
        <MapPin size={14} /> Location *
      </legend>
      <p className="fine-print">
        Enter the address of the house, pick a spot on the map, or enter coordinates.
      </p>
      <div className="address-field-group">
        <label htmlFor={addressId}>Address</label>
        <div className="address-lookup-row">
          <input
            id={addressId}
            placeholder={addressPlaceholder}
            value={address}
            onChange={(event) => onAddressChange(event.target.value)}
          />
          <button
            type="button"
            className="button secondary"
            disabled={lookingUp || !isConfirmedAddress(address)}
            onClick={onLookup}
          >
            {lookingUp ? <LoaderCircle size={14} className="spin" /> : <Search size={14} />}
            {lookingUp ? 'Finding…' : 'Find address'}
          </button>
        </div>
      </div>
      {lookupNote && (
        <p className="fine-print lookup-status" role="status">
          {lookupNote}
        </p>
      )}
      <div className="form-grid">
        <label>
          Latitude
          <input
            type="number"
            min="-90"
            max="90"
            step="any"
            value={value.lat}
            onChange={(event) => onChange({ ...value, lat: event.target.value })}
            placeholder="48.7841 (optional with address)"
          />
        </label>
        <label>
          Longitude
          <input
            type="number"
            min="-180"
            max="180"
            step="any"
            value={value.lng}
            onChange={(event) => onChange({ ...value, lng: event.target.value })}
            placeholder="9.1816 (optional with address)"
          />
        </label>
      </div>
      <button type="button" className="button secondary full-width" onClick={onPick}>
        <MousePointer2 size={15} /> Pick a location on the map
      </button>
    </fieldset>
  );
}

const MAX_IMAGE_FILE_BYTES = 15 * 1024 * 1024;
const DIRECT_DATA_URL_BYTES = 150 * 1024;
const SUPPORTED_RASTER_MIME = /^image\/(?:png|jpe?g|webp|gif|avif)$/i;

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read the image file.'));
    };
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(blob);
  });
}

async function readImageFile(file: File): Promise<string> {
  if (!SUPPORTED_RASTER_MIME.test(file.type)) {
    throw new Error(`Unsupported file type “${file.name || 'image'}”. Use PNG, JPG, WebP, or GIF.`);
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error(`“${file.name || 'Image'}” is larger than 15 MB.`);
  }
  const rawUrl = await readBlobAsDataUrl(file);
  if (file.size <= DIRECT_DATA_URL_BYTES) return rawUrl;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image data.'));
      el.src = rawUrl;
    });
    const maxEdge = 1200;
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawUrl;
    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', 0.82);
    return compressed.length < rawUrl.length ? compressed : rawUrl;
  } catch {
    return rawUrl;
  }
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
  const [lookingUp, setLookingUp] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [imageInput, setImageInput] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [draggingPhotos, setDraggingPhotos] = useState(false);
  const [failedThumbs, setFailedThumbs] = useState<string[]>([]);
  const photoInputId = useId();
  const photoFileInput = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const field = (key: keyof RoomDraft) => ({
    value: String(draft[key]),
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange({ ...draft, [key]: event.target.value }),
  });

  async function lookupAddress(sourceDraft: RoomDraft = draft): Promise<Coordinates | null> {
    const query = sourceDraft.address.trim();
    if (!isConfirmedAddress(query)) {
      setLocationError(
        'Enter the street address of the house, pick a location on the map, or enter coordinates.',
      );
      return null;
    }
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setLookingUp(true);
    setLocationError(null);
    setLookupNote(null);
    try {
      const result = await requestGeocode(query, active.signal);
      if (active.signal.aborted) return null;
      const next = { ...sourceDraft, ...coordsToStrings(result.location) };
      onChange(next);
      setLookupNote(
        result.displayName ? `Located: ${result.displayName}` : 'Address located on the map.',
      );
      return result.location;
    } catch (failure) {
      if (!active.signal.aborted) setLocationError((failure as Error).message);
      return null;
    } finally {
      if (!active.signal.aborted) setLookingUp(false);
    }
  }

  function commitPendingImageUrls(): string[] | null {
    const trimmed = imageInput.trim();
    if (!trimmed) return draft.images;
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const invalid = tokens.find((token) => !validImageUrl(token));
    if (invalid) {
      setImageError('Paste complete http/https image URLs or upload image files.');
      return null;
    }
    const merged = [...draft.images];
    for (const token of tokens) {
      if (!merged.includes(token)) merged.push(token);
    }
    onChange({ ...draft, images: merged });
    setImageInput('');
    setImageError(null);
    return merged;
  }

  async function addImageFiles(files: FileList | File[] | null | undefined) {
    if (!files || files.length === 0) return;
    setImageError(null);
    const added: string[] = [];
    for (const file of Array.from(files)) {
      try {
        const dataUrl = await readImageFile(file);
        if (validImageUrl(dataUrl)) added.push(dataUrl);
      } catch (failure) {
        setImageError((failure as Error).message);
      }
    }
    if (added.length > 0) {
      const merged = [...draft.images];
      for (const item of added) {
        if (!merged.includes(item)) merged.push(item);
      }
      onChange({ ...draft, images: merged });
    }
    if (photoFileInput.current) photoFileInput.current.value = '';
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.title.trim()) return;
    setLocationError(null);

    const images = commitPendingImageUrls();
    if (images === null) return;
    const activeDraft = images === draft.images ? draft : { ...draft, images };

    if (hasValidCoordinates(activeDraft.lat, activeDraft.lng)) {
      onSave(draftToRoom(activeDraft));
      return;
    }

    if (!isConfirmedAddress(activeDraft.address)) {
      setLocationError(
        'Enter the house address, pick a location on the map, or enter coordinates.',
      );
      return;
    }

    const resolved = await lookupAddress(activeDraft);
    if (resolved) {
      onSave(draftToRoom({ ...activeDraft, ...coordsToStrings(resolved) }));
    }
  }

  function addImageUrl() {
    commitPendingImageUrls();
  }

  const displayedError = locationError || error;

  return (
    <form className="edit-form" onSubmit={(event) => void handleSubmit(event)}>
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
      <LocationFields
        address={draft.address}
        addressPlaceholder="e.g. Rotebühlstraße 80, 70178 Stuttgart"
        onAddressChange={(address) => {
          setLocationError(null);
          setLookupNote(null);
          onChange({ ...draft, address });
        }}
        value={draft}
        onChange={(coords) => {
          setLocationError(null);
          onChange({ ...draft, ...coords });
        }}
        onPick={onPick}
        onLookup={() => void lookupAddress()}
        lookingUp={lookingUp}
        lookupNote={lookupNote}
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
      <div
        className={`form-images${draggingPhotos ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDraggingPhotos(true);
        }}
        onDragLeave={() => setDraggingPhotos(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDraggingPhotos(false);
          void addImageFiles(event.dataTransfer.files);
        }}
        onPaste={(event) => {
          const files = Array.from(event.clipboardData?.files ?? []).filter((file) =>
            file.type.startsWith('image/'),
          );
          if (files.length > 0) {
            event.preventDefault();
            void addImageFiles(files);
          }
        }}
      >
        <label htmlFor={photoInputId}>House & room photos</label>
        <div className="address-lookup-row">
          <input
            id={photoInputId}
            type="text"
            inputMode="url"
            placeholder="Paste image URL(s) or drop/upload photos…"
            value={imageInput}
            onChange={(event) => {
              setImageInput(event.target.value);
              setImageError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addImageUrl();
              }
            }}
          />
          <button type="button" className="button secondary" onClick={addImageUrl}>
            <ImagePlus size={14} /> Add photo
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => photoFileInput.current?.click()}
          >
            <Upload size={14} /> Upload
          </button>
          <input
            ref={photoFileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            multiple
            hidden
            aria-label="Upload room photos"
            onChange={(event) => void addImageFiles(event.target.files)}
          />
        </div>
        {imageError && (
          <p className="form-error" role="alert">
            {imageError}
          </p>
        )}
        {draft.images.length > 0 && (
          <div className="form-image-grid">
            {draft.images.map((src, index) => (
              <div className="form-image-thumb" key={`${src}-${index}`}>
                {failedThumbs.includes(src) ? (
                  <span className="form-image-fallback">No preview</span>
                ) : (
                  <img
                    src={src}
                    alt={`Listing photo ${index + 1}`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedThumbs((prev) => (prev.includes(src) ? prev : [...prev, src]))
                    }
                  />
                )}
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove photo ${index + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      images: draft.images.filter((_, itemIndex) => itemIndex !== index),
                    })
                  }
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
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
      {displayedError && (
        <p role="alert" className="form-error">
          {displayedError}
        </p>
      )}
      <div className="form-actions">
        <button className="button secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="button primary" type="submit" disabled={lookingUp}>
          {lookingUp ? 'Locating address…' : 'Save room'}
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
  const [lookingUp, setLookingUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookupNote, setLookupNote] = useState<string | null>(null);

  async function lookupReferenceAddress(): Promise<Coordinates | null> {
    const query = (draft.address ?? '').trim();
    if (!isConfirmedAddress(query)) {
      setError('Enter an address, pick a location on the map, or enter coordinates.');
      return null;
    }
    setLookingUp(true);
    setError(null);
    setLookupNote(null);
    try {
      const result = await requestGeocode(query);
      onChange({ ...draft, ...coordsToStrings(result.location) });
      setLookupNote(
        result.displayName ? `Located: ${result.displayName}` : 'Address located on the map.',
      );
      return result.location;
    } catch (failure) {
      setError((failure as Error).message);
      return null;
    } finally {
      setLookingUp(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.name.trim()) return;
    setError(null);
    if (hasValidCoordinates(draft.lat, draft.lng)) {
      onSave({ name: draft.name.trim(), lat: Number(draft.lat), lng: Number(draft.lng) });
      return;
    }
    if (!isConfirmedAddress(draft.address ?? '')) {
      setError('Enter an address, pick a location on the map, or enter coordinates.');
      return;
    }
    const resolved = await lookupReferenceAddress();
    if (resolved) {
      onSave({ name: draft.name.trim(), ...resolved });
    }
  }

  return (
    <form className="edit-form" onSubmit={(event) => void handleSubmit(event)}>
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
      <LocationFields
        address={draft.address ?? ''}
        addressPlaceholder="e.g. Keplerstraße 7, Stuttgart"
        onAddressChange={(address) => {
          setError(null);
          setLookupNote(null);
          onChange({ ...draft, address });
        }}
        value={draft}
        onChange={(coords) => {
          setError(null);
          onChange({ ...draft, ...coords });
        }}
        onPick={onPick}
        onLookup={() => void lookupReferenceAddress()}
        lookingUp={lookingUp}
        lookupNote={lookupNote}
      />
      <p className="fine-print">Stuttgart Hbf stays available as a separate distance comparison.</p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button primary" disabled={lookingUp}>
          {lookingUp ? 'Locating…' : 'Set your place'}
        </button>
      </div>
    </form>
  );
}

export function coordsToStrings(point: Coordinates) {
  return { lat: point.lat.toFixed(6), lng: point.lng.toFixed(6) };
}
