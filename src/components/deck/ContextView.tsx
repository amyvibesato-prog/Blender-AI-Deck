import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Loader2,
  Minus,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { TranslationKey } from '../../i18n/types';
import type {
  ContextScopeConfig,
  ContextScopeMode,
  SceneCollection,
  SceneObject,
  SceneObjectType,
  SceneSnapshot,
} from '../../types';
import {
  buildSceneDigest,
  estimateTokenStats,
  filterSceneObjects,
} from '../../utils/sceneDigest';

interface ContextViewProps {
  snapshot: SceneSnapshot;
  config: ContextScopeConfig;
  dryRun: boolean;
  isBusy: boolean;
  onChangeConfig: (next: ContextScopeConfig) => void;
  onRefreshScene: () => void;
  onToggleViewportSelection: (objectId: string) => void;
  onCopyDigest: (digestText: string) => void;
  onApplyScope: (
    config: ContextScopeConfig,
    digestText: string,
    tokenStats: ReturnType<typeof estimateTokenStats>
  ) => void;
}

const SCOPE_MODE_KEYS: { value: ContextScopeMode; labelKey: TranslationKey }[] = [
  { value: 'all', labelKey: 'context.modeAll' },
  { value: 'collections', labelKey: 'context.modeCollections' },
  { value: 'selected', labelKey: 'context.modeSelected' },
];

const COLLECTION_DOT_CLASS: Record<SceneCollection['colorTag'], string> = {
  emerald: 'bg-[#22C55E]',
  amber: 'bg-[#F5792A]',
  sky: 'bg-[#38BDF8]',
  violet: 'bg-[#A78BFA]',
};

const TYPE_LABEL_MAP: Record<SceneObjectType, { text: string; className: string }> = {
  MESH: { text: 'MESH', className: 'text-[#93C5FD]' },
  LIGHT: { text: 'LIGHT', className: 'text-[#FCD34D]' },
  CAMERA: { text: 'CAM', className: 'text-[#C4B5FD]' },
  EMPTY: { text: 'EMPTY', className: 'text-[#94A3B8]' },
};

function renderDigestLine(line: string, index: number): React.ReactNode {
  if (line.startsWith('#')) {
    return (
      <div key={index} className="text-[#7E899E]">
        {line}
      </div>
    );
  }

  const parts = line.split(' | ');
  if (parts.length < 3) {
    return (
      <div key={index} className="text-[#DCE2EE]">
        {line}
      </div>
    );
  }

  const [namePart, typePart, ...rest] = parts;
  const colMatch = namePart.match(/^(\[[^\]]+\])\s*(.*)$/);

  return (
    <div key={index} className="whitespace-pre">
      {colMatch ? (
        <>
          <span className="text-[#F5792A]">{colMatch[1]}</span>{' '}
          <span className="text-[#F1F4F9] font-medium">{colMatch[2]}</span>
        </>
      ) : (
        <span className="text-[#F1F4F9]">{namePart}</span>
      )}
      <span className="text-[#4B5568]"> | </span>
      <span className="text-[#7DD3FC]">{typePart}</span>
      <span className="text-[#4B5568]"> | </span>
      <span className="text-[#CBD3E1]">{rest.join(' | ')}</span>
    </div>
  );
}

export const ContextView: React.FC<ContextViewProps> = ({
  snapshot,
  config,
  dryRun,
  isBusy,
  onChangeConfig,
  onRefreshScene,
  onToggleViewportSelection,
  onCopyDigest,
  onApplyScope,
}) => {
  const { locale, t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedCollectionIds, setCollapsedCollectionIds] = useState<string[]>([]);
  const numberLocale = locale === 'en' ? 'en-US' : 'uk-UA';

  const filteredObjects = useMemo(
    () =>
      filterSceneObjects(
        snapshot.collections,
        snapshot.objects,
        config,
        searchQuery
      ),
    [snapshot.collections, snapshot.objects, config, searchQuery]
  );

  const activeObjectIdSet = useMemo(
    () => new Set(filteredObjects.map((obj) => obj.id)),
    [filteredObjects]
  );

  const digestText = useMemo(
    () => buildSceneDigest(snapshot.collections, filteredObjects, config),
    [snapshot.collections, filteredObjects, config]
  );

  const tokenStats = useMemo(
    () => estimateTokenStats(digestText, filteredObjects),
    [digestText, filteredObjects]
  );

  const visibleTreeByCollection = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return snapshot.collections.map((collection) => {
      const collectionObjects = snapshot.objects.filter(
        (obj) => obj.collectionId === collection.id
      );
      const matchingObjects = query
        ? collectionObjects.filter((obj) => {
            const haystack =
              `${obj.name} ${obj.type} ${obj.material ?? ''} ${collection.name}`.toLowerCase();
            return haystack.includes(query);
          })
        : collectionObjects;

      return {
        collection,
        allObjects: collectionObjects,
        visibleObjects: matchingObjects,
      };
    });
  }, [snapshot.collections, snapshot.objects, searchQuery]);

  const isObjectIncluded = (obj: SceneObject): boolean => {
    if (config.excludedObjectIds.includes(obj.id)) return false;
    if (config.mode === 'collections') {
      return config.enabledCollectionIds.includes(obj.collectionId);
    }
    if (config.mode === 'selected') {
      return obj.selectedInViewport;
    }
    return true;
  };

  const toggleCollapseCollection = (collectionId: string) => {
    setCollapsedCollectionIds((prev) =>
      prev.includes(collectionId)
        ? prev.filter((id) => id !== collectionId)
        : [...prev, collectionId]
    );
  };

  const handleToggleCollection = (
    collectionId: string,
    collectionObjects: SceneObject[]
  ) => {
    const eligibleObjects =
      config.mode === 'selected'
        ? collectionObjects.filter((obj) => obj.selectedInViewport)
        : collectionObjects;

    const includedCount = eligibleObjects.filter((obj) =>
      isObjectIncluded(obj)
    ).length;
    const shouldEnable = includedCount < eligibleObjects.length;

    if (config.mode === 'collections') {
      const nextEnabledCollections = shouldEnable
        ? Array.from(new Set([...config.enabledCollectionIds, collectionId]))
        : config.enabledCollectionIds.filter((id) => id !== collectionId);

      const objectIdsInCollection = new Set(collectionObjects.map((o) => o.id));
      const nextExcluded = shouldEnable
        ? config.excludedObjectIds.filter((id) => !objectIdsInCollection.has(id))
        : config.excludedObjectIds;

      onChangeConfig({
        ...config,
        enabledCollectionIds: nextEnabledCollections,
        excludedObjectIds: nextExcluded,
      });
      return;
    }

    const eligibleIds = new Set(eligibleObjects.map((o) => o.id));
    const nextExcluded = shouldEnable
      ? config.excludedObjectIds.filter((id) => !eligibleIds.has(id))
      : Array.from(new Set([...config.excludedObjectIds, ...eligibleIds]));

    onChangeConfig({
      ...config,
      excludedObjectIds: nextExcluded,
    });
  };

  const handleToggleObject = (obj: SceneObject) => {
    const currentlyIncluded = isObjectIncluded(obj);

    if (config.mode === 'selected' && !obj.selectedInViewport) {
      // Allow testing in "Тільки виділене" mode by selecting object in mock viewport too
      onToggleViewportSelection(obj.id);
      if (config.excludedObjectIds.includes(obj.id)) {
        onChangeConfig({
          ...config,
          excludedObjectIds: config.excludedObjectIds.filter((id) => id !== obj.id),
        });
      }
      return;
    }

    if (config.mode === 'collections' && !config.enabledCollectionIds.includes(obj.collectionId)) {
      // Turn collection on, exclude siblings so only the clicked object becomes active
      const siblingsToExclude = snapshot.objects
        .filter((item) => item.collectionId === obj.collectionId && item.id !== obj.id)
        .map((item) => item.id);

      onChangeConfig({
        ...config,
        enabledCollectionIds: [...config.enabledCollectionIds, obj.collectionId],
        excludedObjectIds: Array.from(
          new Set([
            ...config.excludedObjectIds.filter((id) => id !== obj.id),
            ...siblingsToExclude,
          ])
        ),
      });
      return;
    }

    const nextExcluded = currentlyIncluded
      ? Array.from(new Set([...config.excludedObjectIds, obj.id]))
      : config.excludedObjectIds.filter((id) => id !== obj.id);

    onChangeConfig({
      ...config,
      excludedObjectIds: nextExcluded,
    });
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    onChangeConfig({
      ...config,
      mode: 'all',
      enabledCollectionIds: snapshot.collections.map((c) => c.id),
      excludedObjectIds: [],
    });
  };

  const digestBarPercent =
    tokenStats.rawJsonTokens > 0
      ? Math.max(
          5,
          Math.min(
            100,
            Math.round((tokenStats.digestTokens / tokenStats.rawJsonTokens) * 100)
          )
        )
      : 0;

  const hasDigest = filteredObjects.length > 0 && digestText.length > 0;
  const totalViewportSelected = snapshot.objects.filter(
    (obj) => obj.selectedInViewport
  ).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Top Scope Bar */}
      <div className="px-4 py-2 bg-[#101319] border-b border-[#262C3A] flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Segmented scope mode switcher */}
        <div
          role="group"
          aria-label={t('context.scopeAria')}
          className="inline-flex items-center p-0.5 rounded-md bg-[#161A23] border border-[#262C3A]"
        >
          {SCOPE_MODE_KEYS.map((item) => {
            const active = config.mode === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeConfig({ ...config, mode: item.value })}
                className={`h-6 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#232A38] text-[#F5792A]'
                    : 'text-[#8C96AA] hover:text-[#E6EAF2]'
                }`}
              >
                {t(item.labelKey)}
              </button>
            );
          })}
        </div>

        {/* Search input + Refresh from scene */}
        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end min-w-[220px]">
          <div className="relative flex-1 sm:w-[190px] sm:flex-initial">
            <Search
              className="w-3.5 h-3.5 text-[#6E788C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={t('context.searchPlaceholder')}
              aria-label={t('context.searchAria')}
              className="w-full h-7 pl-8 pr-7 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs text-[#E6EAF2] placeholder:text-[#6E788C] focus:outline-none focus:border-[#F5792A]/70 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('context.clearSearchAria')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-[#7E899E] hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onRefreshScene}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#3A4459] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45"
            title={t('context.refreshSceneTitle')}
          >
            <RefreshCw className="w-3 h-3 text-[#9EA8BC]" />
            <span>{t('context.refreshScene')}</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Left Pane: Scene Tree (Collections & objects) */}
        <div className="md:w-[325px] shrink-0 border-b md:border-b-0 md:border-r border-[#262C3A] bg-[#13161D] flex flex-col min-h-[190px] md:min-h-0">
          <div className="px-3 py-2 border-b border-[#1E2330] flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-medium text-[#CBD3E1]">
              {t('context.treeTitle')}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-[#7E899E]">
              {filteredObjects.length} / {snapshot.objects.length}
            </span>
          </div>

          {config.mode === 'selected' && (
            <div className="px-3 py-1.5 bg-[#171C27] border-b border-[#1E2330] flex items-center justify-between gap-2 text-[11px] text-[#9EA8BC] shrink-0">
              <span>
                {t('context.viewportSelected', { count: totalViewportSelected })}
              </span>
              <span className="text-[#F5792A]">{t('context.crosshairHint')}</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto py-1">
            {snapshot.objects.length === 0 ? (
              <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-5 py-6">
                <p className="text-xs font-medium text-[#CBD3E1]">
                  {t('context.emptySceneTitle')}
                </p>
                <p className="mt-1 text-[11px] text-[#7E899E] leading-relaxed">
                  {t('context.emptySceneDesc')}
                </p>
              </div>
            ) : (
              visibleTreeByCollection.map(
                ({ collection, allObjects, visibleObjects }) => {
                  if (searchQuery.trim() && visibleObjects.length === 0) {
                    return null;
                  }

                  const isCollapsed = collapsedCollectionIds.includes(collection.id);
                  const eligibleObjects =
                    config.mode === 'selected'
                      ? allObjects.filter((obj) => obj.selectedInViewport)
                      : allObjects;
                  const includedInCollection = eligibleObjects.filter((obj) =>
                    isObjectIncluded(obj)
                  ).length;

                  const checkState: 'checked' | 'indeterminate' | 'unchecked' =
                    eligibleObjects.length === 0 || includedInCollection === 0
                      ? 'unchecked'
                      : includedInCollection === eligibleObjects.length
                        ? 'checked'
                        : 'indeterminate';

                  return (
                    <div key={collection.id} className="select-none">
                      {/* Collection group header */}
                      <div className="px-2.5 py-1.5 flex items-center gap-1.5 hover:bg-[#171C27] transition-colors">
                        <button
                          type="button"
                          onClick={() => toggleCollapseCollection(collection.id)}
                          aria-label={
                            isCollapsed
                              ? t('context.expandCollectionAria', { name: collection.name })
                              : t('context.collapseCollectionAria', { name: collection.name })
                          }
                          className="p-0.5 text-[#7E899E] hover:text-white cursor-pointer"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={
                            checkState === 'indeterminate'
                              ? 'mixed'
                              : checkState === 'checked'
                          }
                          aria-label={t('context.collectionAria', { name: collection.name })}
                          onClick={() =>
                            handleToggleCollection(collection.id, allObjects)
                          }
                          disabled={
                            config.mode === 'selected' && eligibleObjects.length === 0
                          }
                          className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            checkState !== 'unchecked'
                              ? 'bg-[#F5792A] border-[#F5792A] text-[#0B0D11]'
                              : 'bg-[#1A1F29] border-[#384154] hover:border-[#56637D]'
                          }`}
                        >
                          {checkState === 'checked' && (
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          )}
                          {checkState === 'indeterminate' && (
                            <Minus className="w-2.5 h-2.5 stroke-[3]" />
                          )}
                        </button>

                        <span
                          className={`w-2 h-2 rounded-xs shrink-0 ml-0.5 ${COLLECTION_DOT_CLASS[collection.colorTag]}`}
                          aria-hidden="true"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            handleToggleCollection(collection.id, allObjects)
                          }
                          disabled={
                            config.mode === 'selected' && eligibleObjects.length === 0
                          }
                          title={t('context.collectionAria', { name: collection.name })}
                          className="flex-1 min-w-0 text-left text-xs font-semibold text-[#E6EAF2] hover:text-[#F5792A] transition-colors truncate cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {collection.name}
                        </button>

                        <span className="font-mono tabular-nums text-[10.5px] text-[#7E899E] shrink-0">
                          {includedInCollection}/{allObjects.length}
                        </span>
                      </div>

                      {/* Objects inside collection */}
                      {!isCollapsed && (
                        <div className="pl-6 pr-2.5 pb-1 space-y-0.5">
                          {visibleObjects.map((obj) => {
                            const included = isObjectIncluded(obj);
                            const inActiveDigest = activeObjectIdSet.has(obj.id);
                            const typeMeta = TYPE_LABEL_MAP[obj.type];
                            const hintText =
                              obj.type === 'LIGHT' && typeof obj.energy === 'number'
                                ? `${Math.round(obj.energy)}W`
                                : obj.material ?? null;

                            const highlightSelectedMode =
                              config.mode === 'selected' && obj.selectedInViewport;

                            return (
                              <div
                                key={obj.id}
                                className={`group rounded-md px-2 py-1.5 flex items-center gap-2 transition-colors ${
                                  highlightSelectedMode
                                    ? 'bg-[#F5792A]/10'
                                    : inActiveDigest
                                      ? 'hover:bg-[#1A1F29]'
                                      : 'opacity-65 hover:opacity-100 hover:bg-[#161B24]'
                                }`}
                              >
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={included}
                                  aria-label={t('context.includeObjectAria', { name: obj.name })}
                                  onClick={() => handleToggleObject(obj)}
                                  className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                                    included
                                      ? 'bg-[#F5792A] border-[#F5792A] text-[#0B0D11]'
                                      : 'bg-[#1A1F29] border-[#384154] hover:border-[#56637D]'
                                  }`}
                                >
                                  {included && (
                                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                                  )}
                                </button>

                                <span
                                  className={`font-mono text-[10px] font-semibold w-[34px] shrink-0 ${typeMeta.className}`}
                                >
                                  {typeMeta.text}
                                </span>

                                <div className="min-w-0 flex-1">
                                  <div className="text-xs text-[#DCE2EE] truncate leading-tight">
                                    {obj.name}
                                  </div>
                                  {hintText && (
                                    <div className="text-[10.5px] font-mono text-[#788399] truncate leading-tight mt-0.5">
                                      {hintText}
                                    </div>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => onToggleViewportSelection(obj.id)}
                                  title={
                                    obj.selectedInViewport
                                      ? t('context.crosshairSelectedTitle')
                                      : t('context.crosshairUnselectedTitle')
                                  }
                                  aria-label={t('context.crosshairAria', { name: obj.name })}
                                  aria-pressed={obj.selectedInViewport}
                                  className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                                    obj.selectedInViewport
                                      ? 'text-[#F5792A] hover:bg-[#F5792A]/15'
                                      : 'text-[#495367] hover:text-[#9EA8BC] hover:bg-[#232A38]'
                                  }`}
                                >
                                  <Crosshair className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }
              )
            )}
          </div>
        </div>

        {/* Right Pane: Live Scene Digest & Token Meter */}
        <div className="flex-1 min-w-0 flex flex-col bg-[#11141B] overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
            {/* Token Meter Card */}
            <div className="rounded-lg bg-[#13161D] border border-[#262C3A] p-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-3 font-mono tabular-nums text-xs">
                  <span className="text-[#E6EAF2]">
                    Digest:{' '}
                    <strong className="text-[#F5792A] font-semibold">
                      ~{tokenStats.digestTokens.toLocaleString(numberLocale)} {t('common.tok')}
                    </strong>
                  </span>
                  <span className="text-[#4B5568]" aria-hidden="true">
                    vs
                  </span>
                  <span className="text-[#8C96AA]">
                    {t('context.rawJson')} ~{tokenStats.rawJsonTokens.toLocaleString(numberLocale)} {t('common.tok')}
                  </span>
                </div>

                <span
                  className={`font-mono tabular-nums text-xs font-semibold ${
                    tokenStats.savingsPercent > 0
                      ? 'text-[#22C55E]'
                      : 'text-[#7E899E]'
                  }`}
                >
                  {tokenStats.savingsPercent > 0
                    ? t('context.savingsPrefix', { percent: tokenStats.savingsPercent })
                    : t('context.savingsZero')}
                </span>
              </div>

              {/* Compact horizontal comparison bar */}
              <div className="mt-2.5 space-y-1">
                <div
                  className="h-2 w-full rounded-full bg-[#232A38] overflow-hidden"
                  role="img"
                  aria-label={t('context.tokenBarAria', { percent: digestBarPercent })}
                >
                  <div
                    className="h-full rounded-full bg-[#22C55E] transition-all duration-200"
                    style={{ width: `${digestBarPercent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10.5px] text-[#7E899E] font-mono tabular-nums">
                  <span>
                    {t('context.compactDigestLabel', { percent: digestBarPercent })}
                  </span>
                  <span>{t('context.fullDumpLabel')}</span>
                </div>
              </div>
            </div>

            {/* Format Toggles */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-[#7E899E] mr-1">
                {t('context.fieldsLabel')}
              </span>
              {(
                [
                  { key: 'includeMaterials', labelKey: 'context.fieldMaterials' as TranslationKey },
                  { key: 'includeDimensions', labelKey: 'context.fieldDimensions' as TranslationKey },
                  { key: 'includeRotation', labelKey: 'context.fieldRotation' as TranslationKey },
                ] as const
              ).map((toggle) => {
                const enabled = config[toggle.key];
                return (
                  <button
                    key={toggle.key}
                    type="button"
                    role="checkbox"
                    aria-checked={enabled}
                    onClick={() =>
                      onChangeConfig({
                        ...config,
                        [toggle.key]: !enabled,
                      })
                    }
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      enabled
                        ? 'bg-[#1A1F29] border-[#F5792A]/60 text-[#F1F4F9]'
                        : 'bg-[#13161D] border-[#262C3A] text-[#7E899E] hover:text-[#CBD3E1]'
                    }`}
                  >
                    <span
                      className={`w-3 h-3 rounded-[2px] border flex items-center justify-center ${
                        enabled
                          ? 'bg-[#F5792A] border-[#F5792A] text-[#0B0D11]'
                          : 'border-[#4B5568]'
                      }`}
                    >
                      {enabled && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                    <span>{t(toggle.labelKey)}</span>
                  </button>
                );
              })}
            </div>

            {/* Monospace Digest Preview or Empty State */}
            {hasDigest ? (
              <div className="rounded-lg bg-[#0D1016] border border-[#222836] overflow-hidden flex flex-col">
                <div className="px-3 py-1.5 border-b border-[#1E2432] flex items-center justify-between text-[11px] text-[#7E899E]">
                  <span>{t('context.digestHeader')}</span>
                  <span className="font-mono tabular-nums">
                    {tokenStats.digestLines} {t('common.linesShort')} ·{' '}
                    {tokenStats.digestChars} {t('common.charsShort')}
                  </span>
                </div>
                <pre className="p-3 overflow-x-auto max-h-[215px] overflow-y-auto font-mono text-[11.5px] leading-[1.65] tabular-nums">
                  <code>
                    {digestText
                      .split('\n')
                      .map((line, index) => renderDigestLine(line, index))}
                  </code>
                </pre>
              </div>
            ) : (
              <div className="rounded-lg bg-[#0D1016] border border-[#222836] px-5 py-8 text-center">
                <p className="text-xs font-medium text-[#CBD3E1]">
                  {t('context.emptyDigestTitle')}
                </p>
                <p className="mt-1 text-[11px] text-[#7E899E] max-w-[340px] mx-auto leading-relaxed">
                  {searchQuery.trim()
                    ? t('context.emptyDigestSearch')
                    : config.mode === 'selected'
                      ? t('context.emptyDigestSelected')
                      : t('context.emptyDigestDefault')}
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-3 h-7 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#F5792A] hover:bg-[#222938] transition-colors cursor-pointer"
                >
                  {t('context.enableAllScene')}
                </button>
              </div>
            )}
          </div>

          {/* Right Pane Action Bar */}
          <div className="px-4 py-2.5 border-t border-[#262C3A] bg-[#13161D] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] text-[#7E899E]">
              {dryRun ? t('context.dryRunActionHint') : t('context.liveActionHint')}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onCopyDigest(digestText)}
                disabled={!hasDigest}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#3A4459] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Copy className="w-3.5 h-3.5 text-[#9EA8BC]" />
                <span>{t('context.copyDigest')}</span>
              </button>

              <button
                type="button"
                onClick={() => onApplyScope(config, digestText, tokenStats)}
                disabled={!hasDigest || isBusy}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-[#F5792A] text-[#0B0D11] text-xs font-semibold hover:bg-[#FF883E] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70"
              >
                {isBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{t('context.applyScope')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Metrics Strip matching LiveFeedView */}
      <footer className="px-4 py-2 bg-[#101319] border-t border-[#262C3A] flex flex-wrap items-center justify-between gap-2 text-[11.5px] shrink-0">
        <div className="flex items-center gap-2 text-[#9EA8BC] font-mono tabular-nums flex-wrap">
          <span className="font-sans font-medium text-[#E6EAF2]">
            {t('context.footerLabel')}
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            ·
          </span>
          <span>
            {t('context.footerInDigest')}{' '}
            <strong className="font-medium text-[#E6EAF2]">
              {filteredObjects.length} / {snapshot.objects.length} {t('common.objectsShort')}
            </strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('context.footerTokens')}{' '}
            <strong className="font-medium text-[#E6EAF2]">
              ~{tokenStats.digestTokens}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#7E899E] font-mono tabular-nums">
          <span>
            {t('context.footerBlender', {
              version: snapshot.blenderVersion,
              rev: snapshot.revision,
            })}
          </span>
          {dryRun && (
            <>
              <span className="text-[#4B5568]" aria-hidden="true">
                ·
              </span>
              <span className="font-sans font-medium text-[#F59E0B]">
                {t('common.dryRunActive')}
              </span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
};
