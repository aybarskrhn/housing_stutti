import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, FileText, Link as LinkIcon, LoaderCircle } from 'lucide-react';
import type { RoomDraft } from './forms';
import { requestListing } from './services/client';
import { extractListingText } from './services/listingText';
import { validSourceUrl } from './storage';
import type { ListingPreview } from './services/types';

export default function ListingImport({
  onApply,
}: {
  onApply: (fields: Partial<RoomDraft>, message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  function apply(preview: ListingPreview) {
    const fields: Partial<RoomDraft> = {};
    for (const [key, value] of Object.entries(preview.fields)) {
      if (key === 'location' && typeof value === 'object' && value && !Array.isArray(value)) {
        fields.lat = value.lat.toFixed(6);
        fields.lng = value.lng.toFixed(6);
      } else if (key === 'images' && Array.isArray(value)) {
        fields.images = value;
      } else if (value !== undefined) Object.assign(fields, { [key]: String(value) });
    }
    onApply(fields, preview.warnings.join(' '));
    setMessage(`Details filled from ${preview.provider}. Review the form below before saving.`);
    setError('');
  }

  async function readLink() {
    if (!validSourceUrl(url.trim())) {
      setError('Paste a complete listing URL first.');
      return;
    }
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const preview = await requestListing(url.trim(), active.signal);
      if (!active.signal.aborted) apply(preview);
    } catch (failure) {
      if (!active.signal.aborted) setError((failure as Error).message);
    } finally {
      if (!active.signal.aborted) setBusy(false);
    }
  }

  return (
    <div className="listing-import">
      <button
        className="import-disclosure"
        aria-expanded={open}
        aria-controls="listing-import-fields"
        onClick={() => setOpen(!open)}
      >
        <span>
          <LinkIcon size={16} />
          <strong>Start from a listing</strong>
        </span>
        <span>{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div id="listing-import-fields" className="import-fields">
          <p>
            Read a public flatsforfriendz or WG-Gesucht offer, or paste text from a listing you’ve
            opened. Everything stays editable.
          </p>
          <label>
            Listing URL
            <input
              type="url"
              placeholder="https://www.wg-gesucht.de/… or https://flatsforfriendz.com/listing/offer/…"
              value={url}
              onChange={(event) => {
                controller.current?.abort();
                setBusy(false);
                setUrl(event.target.value);
                setError('');
                setMessage('');
              }}
            />
          </label>
          <div className="import-link-actions">
            <button className="button secondary" onClick={() => void readLink()} disabled={busy}>
              {busy ? <LoaderCircle size={14} className="spin" /> : <ArrowDownToLine size={14} />}
              {busy ? 'Reading…' : 'Read listing'}
            </button>
            <button
              className="text-button"
              onClick={() => {
                if (!validSourceUrl(url.trim())) {
                  setError('Paste a complete http or https URL first.');
                  return;
                }
                onApply(
                  { sourceUrl: url.trim() },
                  'Link saved in the draft. Enter the room details and choose its location before saving.',
                );
                setMessage('Source link added to the draft.');
              }}
            >
              Use link & fill manually
            </button>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <label>
            Or paste the listing text
            <textarea
              rows={5}
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={20000}
              placeholder={
                'Title: A sunny room\nWarmmiete: 590 €\nRoom size: 20 m²\nNeighborhood: Stuttgart-West\n…'
              }
            />
          </label>
          <button
            className="button secondary full-width"
            disabled={!text.trim()}
            onClick={() =>
              apply(extractListingText(text, validSourceUrl(url.trim()) ? url.trim() : undefined))
            }
          >
            <FileText size={14} />
            Fill from pasted text
          </button>
          {message && (
            <p className="import-success" role="status">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
