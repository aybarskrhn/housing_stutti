import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowDownUp,
  ArrowUpFromLine,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Heart,
  House,
  Layers,
  List,
  Map as MapIcon,
  MapPin,
  Plus,
  Search,
  Settings2,
  ShoppingBasket,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import MapView from './MapView';
import ListingImport from './ListingImport';
import type { Journey } from './services/types';
import { Comparison, FilterPanel, Modal, RoomCard, RoomDetail, SortSelect } from './components';
import {
  coordsToStrings,
  makeRoomDraft,
  ReferenceForm,
  RoomForm,
  type ReferenceDraft,
  type RoomDraft,
} from './forms';
import { DEFAULT_FILTERS, filterListings, toggleComparison } from './domain';
import { loadDataset, parseDataset, saveDataset } from './storage';
import { createDemoDataset } from './data';
import type { Coordinates, Dataset, Listing } from './types';

export default function App() {
  const [initial] = useState(() => {
    try {
      return loadDataset(window.localStorage);
    } catch {
      return {
        data: createDemoDataset(),
        error: 'Browser storage is unavailable. Export your changes before closing this tab.',
      };
    }
  });
  const [data, setData] = useState(initial.data);
  const preserveStoredData = useRef(Boolean(initial.error));
  const [storageError, setStorageError] = useState(initial.error);
  const [filters, setFilters] = useState({ ...DEFAULT_FILTERS });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [showStores, setShowStores] = useState(false);
  const [dataMenu, setDataMenu] = useState(false);
  const [listVisible, setListVisible] = useState(true);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('map');
  const [draft, setDraft] = useState<RoomDraft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [importNote, setImportNote] = useState('');
  const [activeRoute, setActiveRoute] = useState<Journey | null>(null);
  const [referenceDraft, setReferenceDraft] = useState<ReferenceDraft | null>(null);
  const [picking, setPicking] = useState<'room' | 'reference' | null>(null);
  const [pendingImport, setPendingImport] = useState<Dataset | null>(null);
  const [notification, setNotification] = useState<{ text: string; error?: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setActiveRoute(null);
  }, [data.reference]);

  useEffect(() => {
    if (preserveStoredData.current) return;
    try {
      setStorageError(saveDataset(window.localStorage, data));
    } catch {
      setStorageError(
        'Browser storage is unavailable. Export your changes before closing this tab.',
      );
    }
  }, [data]);
  useEffect(() => {
    if (!notification || notification.error) return;
    const timer = window.setTimeout(() => setNotification(null), 4200);
    return () => window.clearTimeout(timer);
  }, [notification]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (picking) setPicking(null);
      else if (dataMenu) setDataMenu(false);
      else if (!draft && !referenceDraft && !compareOpen && !pendingImport) setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picking, dataMenu, draft, referenceDraft, compareOpen, pendingImport]);

  const visibleRooms = useMemo(() => filterListings(data, filters), [data, filters]);
  const selected = visibleRooms.find((room) => room.id === selectedId);
  const comparedRooms = compareIds
    .map((id) => data.listings.find((room) => room.id === id))
    .filter((room): room is Listing => !!room);
  const favoriteCount = data.listings.filter((room) => room.favorite).length;
  const activeFilters = [filters.maxRent, filters.minSize, filters.composition].filter(
    Boolean,
  ).length;
  const demoCount = data.listings.filter((room) => room.demo).length;
  const modalOpen = Boolean(
    ((draft || referenceDraft) && !picking) || compareOpen || pendingImport,
  );

  function favorite(id: string) {
    setData((previous) => ({
      ...previous,
      listings: previous.listings.map((room) =>
        room.id === id ? { ...room, favorite: !room.favorite } : room,
      ),
    }));
  }
  function compare(id: string) {
    setCompareIds((previous) => toggleComparison(previous, id));
  }
  function edit(room?: Listing) {
    setFormError(null);
    setImportNote('');
    setDraft(makeRoomDraft(room));
    setDataMenu(false);
  }
  function saveRoom(room: Listing) {
    const exists = data.listings.some((item) => item.id === room.id);
    const next = {
      ...data,
      listings: exists
        ? data.listings.map((item) => (item.id === room.id ? room : item))
        : [...data.listings, room],
    };
    try {
      parseDataset(JSON.stringify(next));
    } catch (error) {
      setFormError((error as Error).message);
      return;
    }
    setData(next);
    setDraft(null);
    setSelectedId(room.id);
    setFilters({ ...DEFAULT_FILTERS });
    setNotification({
      text: exists
        ? 'Room updated. A little more clarity.'
        : 'A new possibility, added to your map.',
    });
  }
  function pick(point: Coordinates) {
    if (picking === 'room')
      setDraft((previous) => (previous ? { ...previous, ...coordsToStrings(point) } : null));
    if (picking === 'reference')
      setReferenceDraft((previous) =>
        previous ? { ...previous, ...coordsToStrings(point) } : null,
      );
    setPicking(null);
  }
  function exportData() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `zimmer-stuttgart-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDataMenu(false);
    setNotification({ text: 'Your shortlist has been exported.' });
  }
  async function importData(file?: File) {
    setDataMenu(false);
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024)
        throw new Error(
          'Choose a JSON file smaller than 5 MB. Your existing rooms have not changed.',
        );
      setPendingImport(parseDataset(await file.text()));
    } catch (error) {
      setNotification({ text: (error as Error).message, error: true });
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  }
  function confirmImport() {
    if (!pendingImport) return;
    preserveStoredData.current = false;
    setStorageError(undefined);
    setData(pendingImport);
    setPendingImport(null);
    setSelectedId(null);
    setActiveRoute(null);
    setCompareIds([]);
    setFilters({ ...DEFAULT_FILTERS });
    setNotification({ text: 'Your imported shortlist is ready to explore.' });
  }

  return (
    <main
      className={`app${picking ? ' is-picking' : ''}${selected ? ' has-detail' : ''} mobile-${mobileView}`}
    >
      <div className="app-content" inert={modalOpen} aria-hidden={modalOpen || undefined}>
        <MapView
          listings={visibleRooms}
          stores={data.groceryStores}
          reference={data.reference}
          selected={selected?.id ?? null}
          showStores={showStores}
          picking={!!picking}
          onSelect={setSelectedId}
          onPick={pick}
          route={activeRoute}
        />
        <div className="map-vignette" />
        {activeRoute && (
          <div className="active-route-chip" role="status">
            <span>
              {activeRoute.mode === 'walking' ? 'Walking route' : 'Transit journey'}
              {activeRoute.geometry?.length ? ' shown on map' : ' · path unavailable'}
            </span>
            <button
              className="icon-button"
              aria-label="Clear route from map"
              onClick={() => setActiveRoute(null)}
            >
              <X size={15} />
            </button>
          </div>
        )}
        <header className="app-header">
          <a
            className="brand"
            href="#"
            aria-label="zimmer home"
            onClick={(event) => {
              event.preventDefault();
              setFilters({ ...DEFAULT_FILTERS });
              setSelectedId(null);
            }}
          >
            <span className="brand-icon">
              <House size={23} strokeWidth={1.6} />
            </span>
            <span className="brand-word">
              zimmer<span>.</span>
            </span>
            <span className="brand-divider" />
            <span className="brand-caption">
              A PLACE IN
              <br />
              <strong>STUTTGART</strong>
            </span>
          </a>
          <div className="city-label">
            <span className="live-dot" />
            <span>Stuttgart, Germany</span>
            <span className="city-coordinates">48.78° N · 9.18° E</span>
          </div>
          <div className="header-actions">
            <span className="private-badge">
              <span />
              Your private shortlist
            </span>
            <div className="data-menu-wrap">
              <button
                className={`button data-button${dataMenu ? ' active' : ''}`}
                onClick={() => setDataMenu(!dataMenu)}
                aria-expanded={dataMenu}
                aria-controls="data-menu"
              >
                <Settings2 size={16} />
                <span>My data</span>
                <ChevronDown size={13} />
              </button>
              {dataMenu && (
                <>
                  <button
                    className="menu-dismiss"
                    aria-label="Close data menu"
                    onClick={() => setDataMenu(false)}
                  />
                  <div className="data-menu" id="data-menu">
                    <span className="eyebrow">YOURS TO KEEP</span>
                    <p>
                      Saved in this browser.
                      <br />
                      Export a backup to take it with you.
                    </p>
                    <button onClick={exportData}>
                      <ArrowDownToLine size={16} /> Export JSON
                    </button>
                    <button onClick={() => fileInput.current?.click()}>
                      <ArrowUpFromLine size={16} /> Import JSON
                    </button>
                  </div>
                </>
              )}
            </div>
            <button className="button primary add-room" onClick={() => edit()}>
              <Plus size={18} />
              <span>Add room</span>
            </button>
          </div>
        </header>

        <div className="reference-card">
          <div className="reference-symbol">
            <Target size={20} />
          </div>
          <div>
            <span className="eyebrow">YOUR PLACE TO BE</span>
            <strong>{data.reference.name}</strong>
            <span className="reference-hint">Every distance starts here.</span>
          </div>
          <button
            className="icon-button"
            title="Change your comparison location"
            aria-label="Change your comparison location"
            onClick={() =>
              setReferenceDraft({ name: data.reference.name, ...coordsToStrings(data.reference) })
            }
          >
            <ArrowUpRight size={20} />
          </button>
        </div>

        {!listVisible && (
          <button className="button reopen-list" onClick={() => setListVisible(true)}>
            <List size={17} /> Show {visibleRooms.length} rooms
          </button>
        )}
        <aside
          className={`shortlist-panel${listVisible ? '' : ' collapsed'}`}
          aria-label="Room shortlist"
        >
          <div className="shortlist-heading">
            <div className="heading-eyebrow">
              <span className="eyebrow">LESS SCROLLING. MORE BELONGING.</span>
              <button
                className="icon-button collapse-button"
                onClick={() => setListVisible(false)}
                aria-label="Collapse room list"
              >
                <Layers size={16} />
              </button>
            </div>
            <h1>
              Find your <em>place.</em>
            </h1>
            <p>A new city. A room that feels like you.</p>
            <div className="shortlist-tabs">
              <button
                className={!filters.favoritesOnly ? 'active' : ''}
                onClick={() => setFilters({ ...filters, favoritesOnly: false })}
              >
                All rooms <span>{data.listings.length}</span>
              </button>
              <button
                className={filters.favoritesOnly ? 'active' : ''}
                onClick={() => setFilters({ ...filters, favoritesOnly: true })}
              >
                <Heart size={13} /> Saved <span>{favoriteCount}</span>
              </button>
            </div>
            <div className="search-row">
              <div className="search-input">
                <Search size={16} />
                <input
                  type="search"
                  aria-label="Search rooms"
                  placeholder="Neighborhood, room, or a little detail…"
                  value={filters.query}
                  onChange={(event) => setFilters({ ...filters, query: event.target.value })}
                />
              </div>
              <button
                className={`filter-button${filtersOpen || activeFilters ? ' active' : ''}`}
                onClick={() => setFiltersOpen(!filtersOpen)}
                aria-label="Filter rooms"
                aria-expanded={filtersOpen}
              >
                <SlidersHorizontal size={18} />
                {activeFilters > 0 && <span>{activeFilters}</span>}
              </button>
            </div>
            {filtersOpen && (
              <FilterPanel
                filters={filters}
                onChange={setFilters}
                onClose={() => setFiltersOpen(false)}
              />
            )}
          </div>
          <div className="list-toolbar">
            <span>
              <strong>{visibleRooms.length}</strong>{' '}
              {visibleRooms.length === 1 ? 'possibility' : 'possibilities'}
            </span>
            <SortSelect filters={filters} onChange={setFilters} />
          </div>
          <div className="room-list">
            {visibleRooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                data={data}
                selected={room.id === selectedId}
                compared={compareIds.includes(room.id)}
                compareFull={compareIds.length >= 3}
                onSelect={() => setSelectedId(room.id)}
                onFavorite={() => favorite(room.id)}
                onCompare={() => compare(room.id)}
              />
            ))}
            {!visibleRooms.length && (
              <div className="empty-state">
                <Search size={28} />
                <h3>A little too specific?</h3>
                <p>
                  No rooms match these filters. There might be something lovely just outside them.
                </p>
                <button
                  className="button secondary"
                  onClick={() => setFilters({ ...DEFAULT_FILTERS })}
                >
                  Clear filters
                </button>
                <button className="text-button" onClick={() => edit()}>
                  Add your own room <Plus size={14} />
                </button>
              </div>
            )}
            <div className="list-end">
              <span />
              {demoCount
                ? 'Demo rooms. Real possibilities ahead.'
                : 'Your next chapter starts here.'}
              <span />
            </div>
          </div>
          <footer className="shortlist-footer">
            <span className="status-dot" />
            {demoCount
              ? `${demoCount} fictional rooms · explore the layout`
              : 'Your shortlist · stored on this device'}
            <span className="footer-mark">z.</span>
          </footer>
        </aside>

        {selected && !picking && (
          <RoomDetail
            room={selected}
            data={data}
            compared={compareIds.includes(selected.id)}
            compareFull={compareIds.length >= 3}
            onClose={() => setSelectedId(null)}
            onFavorite={() => favorite(selected.id)}
            onCompare={() => compare(selected.id)}
            onEdit={() => edit(selected)}
            onRoute={setActiveRoute}
          />
        )}

        <div className="map-bottom">
          <div className="map-legend">
            <span>
              <i className="legend-room" />A possible home
            </span>
            <span>
              <i className="legend-reference" />
              Your place
            </span>
          </div>
          <button
            className={`grocery-toggle${showStores ? ' active' : ''}`}
            onClick={() => setShowStores(!showStores)}
            aria-pressed={showStores}
          >
            <ShoppingBasket size={16} />
            <span>Groceries</span>
            <span className="toggle-track">
              <i />
            </span>
          </button>
        </div>
        {showStores && (
          <div className="grocery-note">
            Lidl · Aldi · REWE <span>Illustrative sample locations</span>
          </div>
        )}
        <div className="mobile-view-toggle">
          <button
            className={mobileView === 'map' ? 'active' : ''}
            onClick={() => setMobileView('map')}
          >
            <MapIcon size={15} /> Map
          </button>
          <button
            className={mobileView === 'list' ? 'active' : ''}
            onClick={() => {
              setMobileView('list');
              setListVisible(true);
            }}
          >
            <List size={15} /> Rooms <span>{visibleRooms.length}</span>
          </button>
        </div>

        {comparedRooms.length > 0 && !picking && (
          <div className="comparison-tray">
            <div className="compare-tray-icon">
              <ArrowDownUp size={18} />
            </div>
            <div>
              <strong>
                {comparedRooms.length} {comparedRooms.length === 1 ? 'room' : 'rooms'} to compare
              </strong>
              <span>
                {comparedRooms.length < 3
                  ? `Choose up to ${3 - comparedRooms.length} more`
                  : 'Your top three, side by side'}
              </span>
            </div>
            <button className="button primary" onClick={() => setCompareOpen(true)}>
              Compare <ChevronRight size={15} />
            </button>
            <button
              className="icon-button"
              aria-label="Clear comparison"
              onClick={() => setCompareIds([])}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {storageError && (
          <div className="storage-warning" role="alert">
            {storageError}
            <button className="text-button" onClick={exportData}>
              Export backup <ArrowDownToLine size={13} />
            </button>
          </div>
        )}
        {notification && (
          <div
            className={`toast${notification.error ? ' toast-error' : ''}`}
            role={notification.error ? 'alert' : 'status'}
          >
            {notification.error ? <MapPin size={17} /> : <Check size={17} />}
            <span>{notification.text}</span>
            <button
              className="icon-button"
              aria-label="Dismiss notification"
              onClick={() => setNotification(null)}
            >
              <X size={15} />
            </button>
          </div>
        )}
        {picking && (
          <div className="pick-banner">
            <Target size={20} />
            <div>
              <strong>Pick {picking === 'room' ? 'the room’s' : 'your place’s'} location</strong>
              <span>Click on the map. You can review it before saving.</span>
            </div>
            <button className="button secondary" onClick={() => setPicking(null)}>
              Cancel
            </button>
          </div>
        )}
      </div>

      {draft && !picking && (
        <Modal
          title={
            data.listings.some((room) => room.id === draft.id)
              ? 'Make it your own.'
              : 'A new possibility.'
          }
          eyebrow="YOUR ROOM SHORTLIST"
          onClose={() => setDraft(null)}
        >
          <ListingImport
            onApply={(fields, message) => {
              setDraft((previous) => (previous ? { ...previous, ...fields } : previous));
              setImportNote(message);
              setFormError(null);
            }}
          />
          {importNote && (
            <p className="import-review-note" role="status">
              {importNote}
            </p>
          )}
          <RoomForm
            draft={draft}
            onChange={setDraft}
            onSave={saveRoom}
            onCancel={() => setDraft(null)}
            onPick={() => setPicking('room')}
            error={formError}
          />
        </Modal>
      )}
      {referenceDraft && !picking && (
        <Modal
          title="Where’s your place?"
          eyebrow="A LITTLE CLOSER TO WHAT MATTERS"
          onClose={() => setReferenceDraft(null)}
        >
          <ReferenceForm
            draft={referenceDraft}
            onChange={setReferenceDraft}
            onCancel={() => setReferenceDraft(null)}
            onPick={() => setPicking('reference')}
            onSave={(place) => {
              setData((previous) => ({ ...previous, reference: place }));
              setReferenceDraft(null);
              setNotification({ text: 'Your place is set. All distances have been updated.' });
            }}
          />
        </Modal>
      )}
      {compareOpen && (
        <Modal
          title="Find your kind of home."
          eyebrow="SIDE BY SIDE"
          wide
          onClose={() => setCompareOpen(false)}
        >
          {comparedRooms.length ? (
            <Comparison rooms={comparedRooms} data={data} onRemove={compare} />
          ) : (
            <div className="empty-state">
              <Sparkles size={30} />
              <h3>A fresh perspective awaits.</h3>
              <p>Select up to three rooms from your shortlist to compare them here.</p>
              <button className="button primary" onClick={() => setCompareOpen(false)}>
                Explore rooms
              </button>
            </div>
          )}
        </Modal>
      )}
      {pendingImport && (
        <Modal
          title="Bring in your shortlist?"
          eyebrow="IMPORT JSON"
          onClose={() => setPendingImport(null)}
        >
          <div className="import-confirm">
            <p>
              This file contains <strong>{pendingImport.listings.length} rooms</strong>,{' '}
              {pendingImport.groceryStores.length} grocery locations, and the reference{' '}
              <strong>{pendingImport.reference.name}</strong>.
            </p>
            <p>
              Importing replaces your current rooms, favorites, and reference. Export a backup first
              if you want to keep them.
            </p>
            <button className="text-button" onClick={exportData}>
              Export current shortlist <ArrowDownToLine size={14} />
            </button>
            <div className="form-actions">
              <button className="button secondary" onClick={() => setPendingImport(null)}>
                Cancel
              </button>
              <button className="button primary" onClick={confirmImport}>
                Replace & import
              </button>
            </div>
          </div>
        </Modal>
      )}
      <input
        hidden
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        aria-label="Import shortlist JSON"
        onChange={(event) => void importData(event.target.files?.[0])}
      />
    </main>
  );
}
