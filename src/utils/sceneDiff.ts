import type { Locale } from '../i18n/types';
import type { SceneObject } from '../types';

export interface SceneObjectDiff {
  added: string[];
  removed: string[];
  modified: string[];
  countDelta: number;
}

function sameVec3(
  a: [number, number, number],
  b: [number, number, number]
): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export function computeSceneObjectDiff(
  before: SceneObject[],
  after: SceneObject[]
): SceneObjectDiff {
  const beforeMap = new Map(before.map((obj) => [obj.id, obj]));
  const afterMap = new Map(after.map((obj) => [obj.id, obj]));

  const added: string[] = [];
  const removed: string[] = [];
  const modified: string[] = [];

  for (const obj of after) {
    const prev = beforeMap.get(obj.id);
    if (!prev) {
      added.push(obj.name);
    } else if (
      prev.name !== obj.name ||
      prev.material !== obj.material ||
      prev.energy !== obj.energy ||
      !sameVec3(prev.location, obj.location) ||
      !sameVec3(prev.dimensions, obj.dimensions) ||
      !sameVec3(prev.rotation, obj.rotation)
    ) {
      modified.push(obj.name);
    }
  }

  for (const obj of before) {
    if (!afterMap.has(obj.id)) {
      removed.push(obj.name);
    }
  }

  return {
    added,
    removed,
    modified,
    countDelta: after.length - before.length,
  };
}

export function formatDiffSummary(
  diff: SceneObjectDiff,
  locale: Locale = 'uk'
): string {
  const isEn = locale === 'en';
  const parts: string[] = [];
  if (diff.added.length > 0) {
    parts.push(`${isEn ? '+ Added:' : '+ Додано:'} ${diff.added.join(', ')}`);
  }
  if (diff.removed.length > 0) {
    parts.push(`${isEn ? '− Removed:' : '− Видалено:'} ${diff.removed.join(', ')}`);
  }
  if (diff.modified.length > 0) {
    parts.push(`${isEn ? 'Modified:' : 'Змінено:'} ${diff.modified.join(', ')}`);
  }
  return parts.length > 0
    ? parts.join(' · ')
    : isEn
      ? 'No geometry changes'
      : 'Без змін геометрії';
}

export function formatDiffSummaryUk(diff: SceneObjectDiff): string {
  return formatDiffSummary(diff, 'uk');
}
