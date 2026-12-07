import { gzip } from 'pako';
import type { AppManifest } from '../src/types.js';
import { MAX_SELECTED_TOOLS } from '../src/configuration.js';
import { resolveAppDependencies } from '../src/generator/dependencies.js';
import { generateRunner } from '../src/generator/runner.js';

export const stressFeatures = {
  mapHostDownloads: true, hostDownloadsWrite: true, dnsRecovery: true, disableSmartAppControl: true,
};

export function resolveSelection(apps: AppManifest[], ids: string[]): AppManifest[] {
  const catalog = new Map(apps.map(app => [app.id, structuredClone(app)]));
  return resolveAppDependencies(ids, catalog).map(id => catalog.get(id)!);
}

// Heuristic only: gzip sharing and selection order mean that singleton costs
// cannot prove an exhaustive maximum. Exercise multiple legitimate 20-tool builds.
export function catalogStressSelections(apps: AppManifest[]): string[][] {
  const selectable = apps.filter(app => !app.ui?.dependencyOnly).map(app => app.id).sort();
  const limit = MAX_SELECTED_TOOLS;
  const ranked = selectable.map(id => ({
    id, bytes: gzip(new TextEncoder().encode(generateRunner(resolveSelection(apps, [id]), stressFeatures)), { level: 9 }).length,
  })).sort((a,b) => b.bytes - a.bytes || a.id.localeCompare(b.id)).map(x => x.id);
  const heavy = ranked.slice(0, limit);
  const selections: string[][] = [heavy, [...heavy].reverse(), [...heavy].sort()];
  for (let i = 0; i <= Math.max(0, selectable.length - limit); i++) {
    selections.push(selectable.slice(i, i + limit));
  }
  // Reproducible shuffles stress tool order and combinations without claiming
  // exhaustive coverage of every possible subset.
  let seed = 0x4b4d5331;
  for (let i = 0; i < 24; i++) {
    const shuffled = [...selectable];
    for (let j = shuffled.length - 1; j > 0; j--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const k = seed % (j + 1);
      [shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]];
    }
    selections.push(shuffled.slice(0, limit));
  }
  return selections;
}
