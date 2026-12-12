import {
  hydrateMapPackage,
  parseStoredMapSetup,
  type MapImage,
  type MapPackage,
} from "../shared/map-package.ts";
import type { MapImageRow } from "./types.ts";

const BIOMES = new Set<MapImage["biome"]>(["forest", "dungeon", "cave", "ruins", "swamp", "desert", "tundra", "volcanic", "coast"]);
const MOODS = new Set<MapImage["mood"]>(["daylight", "overcast", "moonlight", "torchlight"]);
const SOURCES = new Set<MapImage["sourceKind"]>(["built-in", "generated", "imported"]);

export function mapImageFromRow(row: MapImageRow): MapImage | null {
  const biome = row.biome as MapImage["biome"];
  const mood = row.mood as MapImage["mood"];
  const sourceKind = row.source_kind as MapImage["sourceKind"];
  if (!BIOMES.has(biome) || !MOODS.has(mood) || !SOURCES.has(sourceKind)) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    biome,
    mood,
    assetPath: row.asset_path,
    gridWidth: row.grid_width,
    gridHeight: row.grid_height,
    pixelWidth: row.pixel_width,
    pixelHeight: row.pixel_height,
    sourceKind,
    sourcePrompt: row.source_prompt,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    active: Boolean(row.is_active),
  };
}

export function hydrateStoredMap(imageRow: MapImageRow | null, setupJson: string | null): MapPackage | null {
  const image = imageRow ? mapImageFromRow(imageRow) : null;
  if (!image || !setupJson) return null;
  const setup = parseStoredMapSetup(setupJson, image.gridWidth, image.gridHeight);
  return setup ? hydrateMapPackage(image, setup) : null;
}

export const MAP_IMAGE_SELECT = `SELECT id, name, description, biome, mood, asset_path, grid_width, grid_height,
  pixel_width, pixel_height, source_kind, source_prompt, is_active, created_at, updated_at FROM map_images`;
