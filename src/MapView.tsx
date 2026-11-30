import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { HBF } from './data';
import { euro } from './domain';
import type { Coordinates, GroceryStore, Listing, Place } from './types';
import type { Journey } from './services/types';

type Props = {
  listings: Listing[];
  stores: GroceryStore[];
  reference: Place;
  selected: string | null;
  showStores: boolean;
  picking: boolean;
  route?: Journey | null;
  onSelect: (id: string) => void;
  onPick: (point: Coordinates) => void;
};

function labelNode(text: string) {
  const node = document.createElement('span');
  node.textContent = text;
  return node;
}

export default function MapView(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const roomLayer = useRef<L.LayerGroup | null>(null);
  const placeLayer = useRef<L.LayerGroup | null>(null);
  const routeLayer = useRef<L.LayerGroup | null>(null);
  const current = useRef(props);
  current.current = props;
  const [tileError, setTileError] = useState(false);

  function fit() {
    const activeMap = map.current;
    if (!activeMap) return;
    const points = [
      current.current.reference,
      ...current.current.listings.map((room) => room.location),
    ];
    const wide = activeMap.getSize().x > 800;
    activeMap.fitBounds(L.latLngBounds(points.map((point) => [point.lat, point.lng])), {
      paddingTopLeft: wide ? [440, 165] : [35, 155],
      paddingBottomRight: wide ? [110, 110] : [45, 130],
      maxZoom: 15,
    });
  }

  useEffect(() => {
    if (!host.current) return;
    const instance = L.map(host.current, {
      zoomControl: false,
      attributionControl: true,
      minZoom: 3,
    }).setView([48.7835, 9.182], 13);
    map.current = instance;
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(instance);
    let failed = false;
    const timeout = window.setTimeout(() => {
      if (!tiles.isLoading()) return;
      setTileError(true);
    }, 15000);
    tiles.on('tileerror', () => {
      failed = true;
      setTileError(true);
    });
    tiles.on('load', () => {
      if (!failed) setTileError(false);
      window.clearTimeout(timeout);
    });
    tiles.on('loading', () => {
      failed = false;
    });
    roomLayer.current = L.layerGroup().addTo(instance);
    placeLayer.current = L.layerGroup().addTo(instance);
    routeLayer.current = L.layerGroup().addTo(instance);
    instance.on('click', (event) => {
      if (current.current.picking)
        current.current.onPick({ lat: event.latlng.lat, lng: event.latlng.lng });
    });
    const resize = new ResizeObserver(() => instance.invalidateSize());
    resize.observe(host.current);
    fit();
    return () => {
      window.clearTimeout(timeout);
      resize.disconnect();
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = routeLayer.current;
    const instance = map.current;
    if (!layer || !instance) return;
    layer.clearLayers();
    if (!props.route?.geometry?.length) return;
    const line = L.polyline(
      props.route.geometry.map((point) => [point.lat, point.lng]),
      {
        color: props.route.mode === 'walking' ? '#315f4d' : '#9a753d',
        weight: 5,
        opacity: 0.85,
        dashArray: props.route.mode === 'walking' ? '8 7' : undefined,
      },
    ).addTo(layer);
    const width = instance.getSize().x;
    instance.fitBounds(line.getBounds(), {
      paddingTopLeft: width > 800 ? [410, 180] : [30, 170],
      paddingBottomRight: width > 1100 ? [390, 120] : [45, 130],
      maxZoom: 16,
    });
  }, [props.route]);

  useEffect(() => {
    const layer = roomLayer.current;
    if (!layer) return;
    layer.clearLayers();
    for (const room of props.listings) {
      const active = room.id === props.selected;
      const pin = document.createElement('div');
      pin.className = `price-pin${active ? ' selected' : ''}`;
      const dot = document.createElement('span');
      dot.className = `pin-dot${room.favorite ? ' saved' : ''}`;
      pin.append(dot, document.createTextNode(euro(room.rent)));
      const marker = L.marker([room.location.lat, room.location.lng], {
        icon: L.divIcon({
          html: pin,
          className: 'room-marker',
          iconSize: [88, 38],
          iconAnchor: [44, 44],
        }),
        title: `View ${room.title}, ${euro(room.rent)} per month`,
        zIndexOffset: active ? 1000 : 0,
        keyboard: !props.picking,
        interactive: !props.picking,
      });
      marker.on('click', () => current.current.onSelect(room.id));
      marker.addTo(layer);
    }
  }, [props.listings, props.selected, props.picking]);

  useEffect(() => {
    const layer = placeLayer.current;
    if (!layer) return;
    layer.clearLayers();
    const addPlace = (point: Place, kind: string, text: string) => {
      const node = document.createElement('div');
      node.className = `place-pin ${kind}`;
      node.textContent = text;
      L.marker([point.lat, point.lng], {
        icon: L.divIcon({
          html: node,
          className: 'place-marker',
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
        interactive: !props.picking,
        keyboard: !props.picking,
        title: point.name,
      })
        .bindTooltip(labelNode(point.name), { direction: 'top', offset: [0, -18] })
        .addTo(layer);
    };
    const atStation =
      Math.abs(props.reference.lat - HBF.lat) + Math.abs(props.reference.lng - HBF.lng) < 0.00001;
    if (!atStation) addPlace(HBF, 'station', 'H');
    if (props.showStores)
      props.stores.forEach((store) =>
        addPlace(
          store,
          `store chain-${store.chain.toLowerCase()}`,
          store.chain === 'REWE' ? 'R' : store.chain[0],
        ),
      );
    addPlace(props.reference, 'reference', '◎');
  }, [props.reference, props.stores, props.showStores, props.picking]);

  useEffect(() => {
    const room = props.listings.find((room) => room.id === props.selected);
    const instance = map.current;
    if (!room || !instance) return;
    const wide = instance.getSize().x > 1100;
    instance.panTo([room.location.lat, room.location.lng], { animate: true });
    if (wide) instance.panBy([-20, 0], { animate: true });
  }, [props.selected]);

  return (
    <>
      <div
        ref={host}
        className={`map-canvas${props.picking ? ' picking' : ''}`}
        role="region"
        aria-label="Interactive Stuttgart room map"
      />
      <div className="map-controls">
        <button onClick={fit} title="Fit all visible rooms" aria-label="Fit all visible rooms">
          <LocateFixed size={19} />
        </button>
        <div className="zoom-buttons">
          <button onClick={() => map.current?.zoomIn()} aria-label="Zoom in">
            <Plus size={19} />
          </button>
          <button onClick={() => map.current?.zoomOut()} aria-label="Zoom out">
            <Minus size={19} />
          </button>
        </div>
      </div>
      {tileError && (
        <div className="map-error" role="status">
          Map tiles couldn’t load. Your room list, saved data, and comparisons still work. Check
          your connection or reload.
        </div>
      )}
    </>
  );
}
