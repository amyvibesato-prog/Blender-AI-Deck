import type {
  ContextScopeConfig,
  SceneCollection,
  SceneObject,
  TokenEstimateStats,
} from '../types';

export const DEFAULT_CONTEXT_SCOPE_CONFIG: ContextScopeConfig = {
  mode: 'collections',
  enabledCollectionIds: ['col_hero', 'col_props', 'col_lights_cam'],
  excludedObjectIds: [],
  includeMaterials: true,
  includeDimensions: true,
  includeRotation: false,
};

function formatCoord(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Object.is(rounded, -0) || rounded === 0) return '0.0';
  return Number.isInteger(rounded) ? `${rounded}.0` : String(rounded);
}

function formatVec3(vec: [number, number, number]): string {
  return `${formatCoord(vec[0])},${formatCoord(vec[1])},${formatCoord(vec[2])}`;
}

/**
 * Resolves active scene objects based on the selected scope mode, enabled collections,
 * per-object exclusions, and optional search query.
 */
export function filterSceneObjects(
  collections: SceneCollection[],
  objects: SceneObject[],
  config: ContextScopeConfig,
  searchQuery: string = ''
): SceneObject[] {
  const validCollectionIds = new Set(collections.map((col) => col.id));
  const enabledCollections = new Set(config.enabledCollectionIds);
  const excludedObjects = new Set(config.excludedObjectIds);
  const normalizedQuery = searchQuery.trim().toLowerCase();

  return objects.filter((obj) => {
    if (!validCollectionIds.has(obj.collectionId)) return false;

    if (config.mode === 'collections' && !enabledCollections.has(obj.collectionId)) {
      return false;
    }

    if (config.mode === 'selected' && !obj.selectedInViewport) {
      return false;
    }

    if (excludedObjects.has(obj.id)) {
      return false;
    }

    if (normalizedQuery) {
      const colName =
        collections.find((c) => c.id === obj.collectionId)?.name.toLowerCase() ?? '';
      const haystack = `${obj.name} ${obj.type} ${obj.material ?? ''} ${colName}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Generates an ultra-compact plain-text Scene Digest (1 line per object)
 * optimized for minimal LLM context consumption.
 */
export function buildSceneDigest(
  collections: SceneCollection[],
  filteredObjects: SceneObject[],
  config: ContextScopeConfig
): string {
  if (filteredObjects.length === 0) {
    return '';
  }

  const collectionNameMap = new Map(collections.map((col) => [col.id, col.name]));
  const lines: string[] = [
    `# SCENE DIGEST | objects: ${filteredObjects.length} | scope: ${config.mode}`,
  ];

  for (const obj of filteredObjects) {
    const colName = collectionNameMap.get(obj.collectionId) ?? 'Scene';
    const segments: string[] = [
      `[${colName}] ${obj.name}`,
      obj.type,
    ];

    const transformParts: string[] = [`p(${formatVec3(obj.location)})`];

    if (config.includeRotation) {
      transformParts.push(`r(${formatVec3(obj.rotation)})`);
    }

    if (
      config.includeDimensions &&
      (obj.dimensions[0] > 0 || obj.dimensions[1] > 0 || obj.dimensions[2] > 0)
    ) {
      transformParts.push(`d(${formatVec3(obj.dimensions)})`);
    }

    if (obj.type === 'LIGHT' && typeof obj.energy === 'number') {
      transformParts.push(`e=${Math.round(obj.energy)}W`);
    } else if (config.includeMaterials && obj.material) {
      transformParts.push(`mat=${obj.material}`);
    }

    segments.push(transformParts.join(' '));
    lines.push(segments.join(' | '));
  }

  return lines.join('\n');
}

function estimateTokensFromText(text: string): number {
  if (!text) return 0;
  // Deterministic BPE-like approximation (~3.7 chars per token for mixed symbols/identifiers)
  return Math.max(1, Math.ceil(text.length / 3.7));
}

function buildVerboseRawBlenderJson(rawObjects: SceneObject[]): string {
  if (rawObjects.length === 0) return '';

  const payload = {
    blender_api_version: '4.2.3',
    scene: 'Scene',
    render_engine: 'BLENDER_EEVEE_NEXT',
    objects: rawObjects.map((obj) => {
      const [x, y, z] = obj.location;
      const [dx, dy, dz] = obj.dimensions;
      const hx = dx / 2;
      const hy = dy / 2;
      const hz = dz / 2;
      return {
        name: obj.name,
        data_block_name: `${obj.name}_Data`,
        object_type: obj.type,
        collection_id: obj.collectionId,
        selected_in_viewport: obj.selectedInViewport,
        hide_viewport: false,
        hide_render: false,
        location: { x, y, z },
        rotation_euler_deg: {
          x: obj.rotation[0],
          y: obj.rotation[1],
          z: obj.rotation[2],
        },
        scale: { x: 1.0, y: 1.0, z: 1.0 },
        dimensions: { x: dx, y: dy, z: dz },
        matrix_world: [
          [1.0, 0.0, 0.0, x],
          [0.0, 1.0, 0.0, y],
          [0.0, 0.0, 1.0, z],
          [0.0, 0.0, 0.0, 1.0],
        ],
        bound_box_local: [
          [-hx, -hy, -hz],
          [-hx, -hy, hz],
          [-hx, hy, hz],
          [-hx, hy, -hz],
          [hx, -hy, -hz],
          [hx, -hy, hz],
          [hx, hy, hz],
          [hx, hy, -hz],
        ],
        material_slots: obj.material
          ? [{ slot_index: 0, material_name: obj.material, link: 'DATA' }]
          : [],
        light_properties:
          obj.type === 'LIGHT'
            ? { energy_watts: obj.energy ?? 100, shadow_soft_size: 0.45, use_shadow: true }
            : null,
        modifiers:
          obj.type === 'MESH'
            ? [{ name: 'WeightedNormal', type: 'WEIGHTED_NORMAL', show_viewport: true }]
            : [],
      };
    }),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Computes deterministic token estimates for the compact Scene Digest
 * versus an equivalent verbose raw Blender JSON dump.
 */
export function estimateTokenStats(
  digestText: string,
  rawObjects: SceneObject[]
): TokenEstimateStats {
  if (!digestText || rawObjects.length === 0) {
    return {
      digestTokens: 0,
      rawJsonTokens: 0,
      savingsPercent: 0,
      digestChars: 0,
      digestLines: 0,
    };
  }

  const rawJson = buildVerboseRawBlenderJson(rawObjects);
  const digestTokens = estimateTokensFromText(digestText);
  const rawJsonTokens = Math.max(digestTokens + 1, estimateTokensFromText(rawJson));
  const savingsPercent = Math.max(
    0,
    Math.min(99, Math.round((1 - digestTokens / rawJsonTokens) * 100))
  );

  return {
    digestTokens,
    rawJsonTokens,
    savingsPercent,
    digestChars: digestText.length,
    digestLines: digestText.split('\n').length,
  };
}
