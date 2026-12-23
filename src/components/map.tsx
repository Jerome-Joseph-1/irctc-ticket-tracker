"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  addProtocol, type GeoJSONSourceSpecification, type LayerSpecification, LngLatBounds, Map as MapView, Marker, NavigationControl, Popup, setWorkerUrl, type StyleSpecification,
} from "maplibre-gl";
import { useEffect, useRef } from "react";
import { MAP_HOST, MAP_STYLE, mapFile, savedProtocol, saveMapAlong } from "@/lib/client/map-cache";
import { placeName } from "@/lib/client/format";
import type { PlacedStop, Point } from "@/lib/journey";

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
addProtocol("saved", savedProtocol);

const GREEN = "#1fa34a";
const GREY = "#8e8e93";

const line = (path: Point[]): GeoJSONSourceSpecification => ({
  type: "geojson",
  tolerance: 0.05, // keeps the curves of the track when zoomed out
  data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: path } },
});

/** Place names in Latin letters only, and no country borders: this map takes no side on disputed ones. */
function plain(layer: LayerSpecification): LayerSpecification[] {
  if (layer.id === "boundary_2" || layer.id === "boundary_disputed") return [];
  if (layer.type !== "symbol" || !JSON.stringify(layer.layout?.["text-field"] ?? "").includes("name:latin")) return [layer];
  return [{ ...layer, layout: { ...layer.layout, "text-field": ["coalesce", ["get", "name_en"], ["get", "name:latin"]] } }];
}

/** The background map with the route on top. Only the route when the background was never downloaded. */
async function styleOf(path: Point[], stops: PlacedStop[], yours: [number, number] | null): Promise<StyleSpecification> {
  const base: StyleSpecification = await mapFile(MAP_STYLE)
    .then((file) => file.json())
    .catch(() => ({ version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#f2f2f7" } }] }));
  const inTrip = (at: number) => !yours || (at >= yours[0] && at <= yours[1]);
  const ends = yours ?? [stops[0]?.at, stops[stops.length - 1]?.at];
  const track = { type: "line", layout: { "line-join": "round", "line-cap": "round" } } as const;
  return {
    ...base,
    sources: {
      ...base.sources,
      route: line(path),
      yours: line(yours ? path.slice(yours[0], yours[1] + 1) : path),
      stops: {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: stops.map(({ stop, point, at }, i) => ({
            type: "Feature",
            properties: { i, name: placeName(stop.place), color: inTrip(at) ? GREEN : GREY, end: ends.includes(at) },
            geometry: { type: "Point", coordinates: point },
          })),
        },
      },
    },
    layers: [
      ...base.layers.flatMap(plain),
      { ...track, id: "route", source: "route", paint: { "line-color": GREY, "line-width": 3 } },
      { ...track, id: "yours", source: "yours", paint: { "line-color": GREEN, "line-width": 4.5 } },
      {
        id: "stops",
        type: "circle",
        source: "stops",
        paint: { "circle-radius": ["case", ["get", "end"], 7, 5], "circle-color": "#fff", "circle-stroke-color": ["get", "color"], "circle-stroke-width": 3 },
      },
      ...(base.glyphs
        ? [
            {
              id: "stop-names",
              type: "symbol",
              source: "stops",
              layout: {
                "text-field": ["get", "name"],
                "text-font": ["Noto Sans Bold"],
                "text-size": 13,
                // Always right of its own dot: beside two close dots, a name must not read as the other's.
                "text-anchor": "left",
                "text-offset": [0.9, 0],
                "symbol-sort-key": ["case", ["get", "end"], 0, 1],
              },
              paint: { "text-color": "#1c1c1e", "text-halo-color": "#fff", "text-halo-width": 2 },
            } satisfies LayerSpecification,
          ]
        : []),
    ],
  };
}

/** What a tap on a stop shows. Built as nodes, so a name is never read as HTML. */
function stopCard({ stop }: PlacedStop) {
  const card = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = placeName(stop.place);
  const times = document.createElement("div");
  times.textContent = [stop.arrival && `Arrives ${stop.arrival}`, stop.departure && `Departs ${stop.departure}`].filter(Boolean).join(" · ");
  card.append(name, times);
  return card;
}

/** The route on a map to pan and zoom. `yours` is the traveller's part, as indexes in `path`; `trains` glow. */
export default function RouteMapView({ path, stops, yours, trains }: { path: Point[]; stops: PlacedStop[]; yours: [number, number] | null; trains: Point[] }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapView>(null);
  const dots = useRef<Marker[]>([]);

  useEffect(() => {
    let closed = false;
    const view = new MapView({
      container: container.current!,
      bounds: path.reduce((bounds, point) => bounds.extend(point), new LngLatBounds()),
      fitBoundsOptions: { padding: { top: 32, bottom: 48, left: 32, right: 112 } }, // room for names on the right
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      transformRequest: (url) => ({ url: url.startsWith(MAP_HOST) ? `saved://${url}` : url }),
    });
    map.current = view;
    view.touchZoomRotate.disableRotation();
    view.addControl(new NavigationControl({ showCompass: false }));
    view.on("click", (e) => {
      const near: [[number, number], [number, number]] = [[e.point.x - 12, e.point.y - 12], [e.point.x + 12, e.point.y + 12]];
      const [hit] = view.getLayer("stops") ? view.queryRenderedFeatures(near, { layers: ["stops"] }) : [];
      const placed = hit && stops[hit.properties.i];
      if (placed) new Popup({ closeButton: false, offset: 12 }).setLngLat(placed.point).setDOMContent(stopCard(placed)).addTo(view);
    });
    styleOf(path, stops, yours).then((style) => !closed && view.setStyle(style));
    saveMapAlong(path).catch(() => {}); // offline: what is saved already has to do
    return () => {
      closed = true;
      view.remove();
    };
  }, [path, stops, yours]);

  useEffect(() => {
    dots.current = trains.map((point) => {
      const dot = document.createElement("div");
      dot.className = "train-dot";
      dot.role = "img";
      dot.ariaLabel = "Estimated position of the train";
      return new Marker({ element: dot }).setLngLat(point).addTo(map.current!);
    });
    return () => dots.current.forEach((dot) => dot.remove());
  }, [trains, path, stops, yours]);

  return <div ref={container} className="size-full" />;
}
