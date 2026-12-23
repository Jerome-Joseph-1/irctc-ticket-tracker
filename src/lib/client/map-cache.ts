import type { AddProtocolAction } from "maplibre-gl";
import type { Point } from "@/lib/journey";

/** The background map: free, without a key (https://openfreemap.org). */
export const MAP_HOST = "https://tiles.openfreemap.org";
export const MAP_STYLE = `${MAP_HOST}/styles/positron`;
const TILES = `${MAP_HOST}/planet`;

/** Cache Storage name of the saved background map. */
export const MAP_CACHE = "map";
const SAVED_AT = "saved-at";
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** Tile addresses carry the map's release date. Saved without it, a tile outlives its release. */
const keyOf = (url: string) => url.replace(/\/planet\/[^/]+\//, "/planet/");

/**
 * A file of the background map, downloaded once and kept on this device. Asked for again after a
 * month, and the saved copy still serves when that fails. The tile index is always asked for: its
 * addresses must be of a release the map host still has.
 */
export async function mapFile(url: string): Promise<Response> {
  const file = downloads.get(url) ?? load(url).finally(() => downloads.delete(url));
  downloads.set(url, file);
  return (await file).clone();
}

/** Files on their way, so the map and `saveMapAlong` never download the same one twice. */
const downloads = new Map<string, Promise<Response>>();

async function load(url: string): Promise<Response> {
  const cache = await caches.open(MAP_CACHE);
  const key = keyOf(url);
  const saved = await cache.match(key);
  if (saved && url !== TILES && Date.now() - Number(saved.headers.get(SAVED_AT)) < MONTH_MS) return saved;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Map host answered ${res.status}`);
    const file = new Response(await res.arrayBuffer(), { headers: { [SAVED_AT]: String(Date.now()) } });
    await cache.put(key, file.clone()).catch(() => {}); // a full device still shows the map
    return file;
  } catch (error) {
    if (saved) return saved;
    throw error;
  }
}

/** Serves MapLibre's `saved://<url>` requests from `mapFile`. */
export const savedProtocol: AddProtocolAction = async ({ url, type }) => {
  const address = url.replace("saved://", "");
  try {
    const file = await mapFile(address);
    return { data: type === "json" ? await file.json() : await file.arrayBuffer() };
  } catch (error) {
    // Letters that were never downloaded: an empty set, so the rest of the tile still shows.
    if (address.includes("/fonts/")) return { data: new ArrayBuffer(0) };
    throw error;
  }
};

/** The tiles that a path crosses at one zoom level, as `z/x/y`. */
function tilesAlong(path: Point[], zoom: number) {
  const n = 2 ** zoom;
  return new Set(
    path.map(([lng, lat]) => {
      const y = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
      return `${zoom}/${Math.floor(((lng + 180) / 360) * n)}/${Math.floor(y * n)}`;
    }),
  );
}

/** Saves the map along a path from the whole country down to single towns: about 4 MB for 1,400 km. */
export async function saveMapAlong(path: Point[]) {
  const { tiles } = await (await mapFile(TILES)).json();
  const wanted = [4, 5, 6, 7, 8, 9].flatMap((zoom) => [...tilesAlong(path, zoom)]);
  const next = async (): Promise<void> => {
    const tile = wanted.shift();
    if (!tile) return;
    await mapFile(tiles[0].replace("{z}/{x}/{y}", tile));
    return next();
  };
  await Promise.all(Array.from({ length: 4 }, next));
}
