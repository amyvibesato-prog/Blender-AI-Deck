import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  GitCommitHorizontal,
  Plus,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { TranslationKey } from '../../i18n/types';
import type { CheckpointSource, SceneCheckpoint } from '../../types';
import { computeSceneObjectDiff } from '../../utils/sceneDiff';
import { CustomSelect, type CustomSelectOption } from '../ui/CustomSelect';
import { PreviewGrid2x2 } from './PreviewGrid2x2';

interface HistoryViewProps {
  checkpoints: SceneCheckpoint[];
  activeCheckpointId: string | null;
  dryRun: boolean;
  isBusy: boolean;
  onCreateManualCheckpoint: (title: string) => void;
  onRequestRollback: (checkpoint: SceneCheckpoint) => void;
}

type HistoryViewMode = 'inspect' | 'compare';
type CompareLayoutMode = 'slider' | 'side_by_side';

const SOURCE_META: Record<
  CheckpointSource,
  { labelKey: TranslationKey; textClass: string }
> = {
  auto: { labelKey: 'history.sourceAuto', textClass: 'text-[#7DD3FC]' },
  manual: { labelKey: 'history.sourceManual', textClass: 'text-[#F59E0B]' },
  rollback: { labelKey: 'history.sourceRollback', textClass: 'text-[#C4B5FD]' },
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  checkpoints,
  activeCheckpointId,
  dryRun,
  isBusy,
  onCreateManualCheckpoint,
  onRequestRollback,
}) => {
  const { t } = useI18n();
  // Reverse-chronological order (newest revision at top)
  const orderedDesc = useMemo(
    () => [...checkpoints].sort((a, b) => b.revision - a.revision),
    [checkpoints]
  );

  // Chronological ascending order for finding previous revisions cleanly
  const orderedAsc = useMemo(
    () => [...checkpoints].sort((a, b) => a.revision - b.revision),
    [checkpoints]
  );

  const [selectedId, setSelectedId] = useState<string | null>(
    activeCheckpointId ?? orderedDesc[0]?.id ?? null
  );
  const [viewMode, setViewMode] = useState<HistoryViewMode>('inspect');
  const [compareLayout, setCompareLayout] = useState<CompareLayoutMode>('slider');
  const [manualTitle, setManualTitle] = useState('');
  const [beforeId, setBeforeId] = useState<string>('');
  const [afterId, setAfterId] = useState<string>('');
  const [sliderPos, setSliderPos] = useState<number>(50);
  const sliderBoxRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);

  const canCompare = orderedDesc.length >= 2;

  const activeCheckpoint = useMemo(
    () =>
      orderedDesc.find((cp) => cp.id === activeCheckpointId) ??
      orderedDesc[0] ??
      null,
    [orderedDesc, activeCheckpointId]
  );

  // Keep selectedId valid when checkpoints change
  useEffect(() => {
    if (orderedDesc.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !orderedDesc.some((cp) => cp.id === selectedId)) {
      setSelectedId(activeCheckpointId ?? orderedDesc[0].id);
    }
  }, [orderedDesc, selectedId, activeCheckpointId]);

  const selectedCheckpoint = useMemo(
    () =>
      orderedDesc.find((cp) => cp.id === selectedId) ??
      activeCheckpoint ??
      null,
    [orderedDesc, selectedId, activeCheckpoint]
  );

  // Sync default Before / After selections whenever checkpoints or selectedCheckpoint changes
  useEffect(() => {
    if (!canCompare) {
      if (viewMode === 'compare') {
        setViewMode('inspect');
      }
      return;
    }

    const latestId = selectedCheckpoint?.id ?? orderedDesc[0].id;
    const validAfter = orderedDesc.some((cp) => cp.id === afterId)
      ? afterId
      : latestId;

    const afterIdxAsc = orderedAsc.findIndex((cp) => cp.id === validAfter);
    const defaultBefore =
      afterIdxAsc > 0 ? orderedAsc[afterIdxAsc - 1].id : orderedAsc[0].id;
    const validBefore =
      beforeId && orderedDesc.some((cp) => cp.id === beforeId)
        ? beforeId
        : defaultBefore;

    if (validAfter !== afterId) setAfterId(validAfter);
    if (validBefore !== beforeId) setBeforeId(validBefore);
  }, [canCompare, orderedDesc, orderedAsc, selectedCheckpoint, afterId, beforeId, viewMode]);

  const precedingForSelected = useMemo(() => {
    if (!selectedCheckpoint) return null;
    const idx = orderedAsc.findIndex((cp) => cp.id === selectedCheckpoint.id);
    return idx > 0 ? orderedAsc[idx - 1] : null;
  }, [orderedAsc, selectedCheckpoint]);

  const inspectDiff = useMemo(() => {
    if (!selectedCheckpoint) return null;
    return computeSceneObjectDiff(
      precedingForSelected?.objectsSnapshot ?? [],
      selectedCheckpoint.objectsSnapshot
    );
  }, [selectedCheckpoint, precedingForSelected]);

  const beforeCheckpoint = useMemo(
    () =>
      orderedDesc.find((cp) => cp.id === beforeId) ??
      orderedAsc[0] ??
      null,
    [orderedDesc, orderedAsc, beforeId]
  );

  const afterCheckpoint = useMemo(
    () =>
      orderedDesc.find((cp) => cp.id === afterId) ??
      orderedDesc[0] ??
      null,
    [orderedDesc, afterId]
  );

  const compareDiff = useMemo(() => {
    if (!beforeCheckpoint || !afterCheckpoint) return null;
    return computeSceneObjectDiff(
      beforeCheckpoint.objectsSnapshot,
      afterCheckpoint.objectsSnapshot
    );
  }, [beforeCheckpoint, afterCheckpoint]);

  const checkpointSelectOptions = useMemo<CustomSelectOption<string>[]>(
    () =>
      orderedDesc.map((cp) => ({
        value: cp.id,
        label: `#${cp.revision} · ${cp.title}`,
        description: `${cp.timestamp} · ${cp.objectsSnapshot.length} ${t('common.objectsShort')}`,
      })),
    [orderedDesc, t]
  );

  const handleSubmitManualCheckpoint = (event: React.FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    onCreateManualCheckpoint(manualTitle);
    setManualTitle('');
  };

  const handleSelectTimelineItem = (cp: SceneCheckpoint) => {
    setSelectedId(cp.id);
    if (viewMode === 'compare' && canCompare) {
      setAfterId(cp.id);
      const idxAsc = orderedAsc.findIndex((item) => item.id === cp.id);
      if (idxAsc > 0) {
        setBeforeId(orderedAsc[idxAsc - 1].id);
      }
    }
  };

  const updateSliderFromClientX = (clientX: number) => {
    const rect = sliderBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.max(0, Math.min(100, Math.round(raw))));
  };

  const isSelectedActive =
    selectedCheckpoint !== null &&
    selectedCheckpoint.id === activeCheckpoint?.id;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Top Action Bar */}
      <div className="px-4 py-2 bg-[#101319] border-b border-[#262C3A] flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Active revision status */}
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#CBD3E1] whitespace-nowrap">
          <span className="font-sans text-[11px] text-[#7E899E]">
            {t('history.activeRevision')}
          </span>
          <span className="font-semibold text-[#F5792A]">
            #{activeCheckpoint?.revision ?? 0}
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span className="text-[#9EA8BC]">
            {activeCheckpoint?.objectsSnapshot.length ?? 0} {t('common.objectsShort')}
          </span>
        </div>

        {/* Inline manual checkpoint creator */}
        <form
          onSubmit={handleSubmitManualCheckpoint}
          className="flex items-center gap-1.5 flex-1 sm:flex-initial justify-center min-w-[220px]"
        >
          <input
            type="text"
            value={manualTitle}
            onChange={(event) => setManualTitle(event.target.value)}
            placeholder={t('history.titlePlaceholder')}
            aria-label={t('history.titleAria')}
            maxLength={60}
            className="h-7 w-full sm:w-[175px] px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs text-[#E6EAF2] placeholder:text-[#6E788C] focus:outline-none focus:border-[#F5792A]/70 transition-colors"
          />
          <button
            type="submit"
            disabled={isBusy}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#F5792A]/60 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5 text-[#F5792A]" />
            <span>{t('history.addCheckpoint')}</span>
          </button>
        </form>

        {/* View mode segmented toggle */}
        <div
          role="group"
          aria-label={t('history.modeAria')}
          className="inline-flex items-center p-0.5 rounded-md bg-[#161A23] border border-[#262C3A] shrink-0"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'inspect'}
            onClick={() => setViewMode('inspect')}
            className={`h-6 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'inspect'
                ? 'bg-[#232A38] text-[#F5792A]'
                : 'text-[#8C96AA] hover:text-[#E6EAF2]'
            }`}
          >
            {t('history.modeInspect')}
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'compare'}
            disabled={!canCompare}
            title={
              canCompare
                ? t('history.modeCompareTitle')
                : t('history.modeCompareDisabled')
            }
            onClick={() => setViewMode('compare')}
            className={`h-6 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              viewMode === 'compare'
                ? 'bg-[#232A38] text-[#F5792A]'
                : 'text-[#8C96AA] hover:text-[#E6EAF2]'
            }`}
          >
            {t('history.modeCompare')}
          </button>
        </div>
      </div>

      {/* Main Two-Column Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Left Pane: Checkpoint Timeline */}
        <div className="md:w-[295px] shrink-0 border-b md:border-b-0 md:border-r border-[#262C3A] bg-[#13161D] flex flex-col min-h-[180px] md:min-h-0">
          <div className="px-3 py-2 border-b border-[#1E2330] flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-medium text-[#CBD3E1]">
              {t('history.timelineTitle')}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-[#7E899E]">
              {t('history.revsShort', { count: orderedDesc.length })}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-2.5">
            {orderedDesc.length === 0 ? (
              <div className="h-full min-h-[150px] flex flex-col items-center justify-center text-center px-4">
                <p className="text-xs font-medium text-[#CBD3E1]">
                  {t('history.emptyTimelineTitle')}
                </p>
                <p className="mt-1 text-[11px] text-[#7E899E]">
                  {t('history.emptyTimelineDesc')}
                </p>
              </div>
            ) : (
              <div className="relative pl-4 space-y-1.5">
                {/* Vertical timeline connector */}
                <div
                  className="absolute left-[5px] top-3 bottom-3 w-px bg-[#262C3A]"
                  aria-hidden="true"
                />

                {orderedDesc.map((cp) => {
                  const isSelected = selectedCheckpoint?.id === cp.id;
                  const isActive = activeCheckpoint?.id === cp.id;
                  const sourceMeta = SOURCE_META[cp.source];

                  return (
                    <div key={cp.id} className="relative">
                      {/* Timeline node dot */}
                      <span
                        className={`absolute -left-[15px] top-3.5 w-2.5 h-2.5 rounded-full border-2 ${
                          isActive
                            ? 'bg-[#F5792A] border-[#13161D]'
                            : isSelected
                              ? 'bg-[#E6EAF2] border-[#13161D]'
                              : 'bg-[#2A3142] border-[#13161D]'
                        }`}
                        aria-hidden="true"
                      />

                      <button
                        type="button"
                        onClick={() => handleSelectTimelineItem(cp)}
                        className={`w-full text-left rounded-lg px-2.5 py-2 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 ${
                          isSelected
                            ? 'bg-[#1A1F29] border-[#374156]'
                            : 'bg-transparent border-transparent hover:bg-[#161B25] hover:border-[#222836]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono tabular-nums font-semibold text-[#F1F4F9]">
                              #{cp.revision}
                            </span>
                            <span className="text-[#4B5568]" aria-hidden="true">
                              ·
                            </span>
                            <span className={`font-medium ${sourceMeta.textClass}`}>
                              {t(sourceMeta.labelKey)}
                            </span>
                            {isActive && (
                              <>
                                <span className="text-[#4B5568]" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-semibold text-[#F5792A]">
                                  {t('history.activeBadge')}
                                </span>
                              </>
                            )}
                          </div>
                          <span className="font-mono tabular-nums text-[#788399] shrink-0">
                            {cp.timestamp}
                          </span>
                        </div>

                        <div className="mt-1 text-xs font-medium text-[#DCE2EE] truncate">
                          {cp.title}
                        </div>

                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px] text-[#7E899E]">
                          <span className="truncate">{cp.deltaSummary}</span>
                          <span className="font-mono tabular-nums shrink-0">
                            {cp.objectsSnapshot.length} {t('common.objectsShort')}
                          </span>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Step Inspector OR Before/After Comparison */}
        <div className="flex-1 min-w-0 flex flex-col bg-[#11141B] overflow-hidden">
          {viewMode === 'inspect' ? (
            selectedCheckpoint ? (
              <>
                {/* Inspector Header */}
                <div className="px-4 py-2.5 border-b border-[#262C3A] bg-[#13161D]/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <GitCommitHorizontal className="w-3.5 h-3.5 text-[#F5792A] shrink-0" />
                      <span className="font-mono font-semibold text-[#F1F4F9]">
                        {t('history.revPrefix', { rev: selectedCheckpoint.revision })}
                      </span>
                      <span className="text-[#4B5568]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-[#E6EAF2] truncate">
                        {selectedCheckpoint.title}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#8C96AA] font-mono tabular-nums">
                      <span>{selectedCheckpoint.timestamp}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">
                        {t(SOURCE_META[selectedCheckpoint.source].labelKey)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {selectedCheckpoint.objectsSnapshot.length} {t('common.objectsShort')}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isSelectedActive || isBusy}
                    onClick={() => onRequestRollback(selectedCheckpoint)}
                    title={
                      isSelectedActive
                        ? t('history.rollbackBtnTitleActive')
                        : t('history.rollbackBtnTitle', {
                            rev: selectedCheckpoint.revision,
                          })
                    }
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
                      isSelectedActive
                        ? 'bg-[#1A1F29] border border-[#262C3A] text-[#6E788C]'
                        : 'bg-[#F5792A] text-[#0B0D11] hover:bg-[#FF883E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {isSelectedActive
                        ? t('history.activeRevBtn', { rev: selectedCheckpoint.revision })
                        : t('history.rollbackToRev', { rev: selectedCheckpoint.revision })}
                    </span>
                  </button>
                </div>

                {/* Scrollable 2x2 preview + diff strip */}
                <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
                  <PreviewGrid2x2
                    objects={selectedCheckpoint.objectsSnapshot}
                    label={t('history.snapshotLabel', {
                      rev: selectedCheckpoint.revision,
                      title: selectedCheckpoint.title,
                    })}
                  />

                  {/* Compact diff strip compared to preceding revision */}
                  <div className="rounded-lg bg-[#13161D] border border-[#262C3A] px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#7E899E] mb-1.5">
                      <span>
                        {precedingForSelected
                          ? t('history.changesSince', {
                              rev: precedingForSelected.revision,
                              title: precedingForSelected.title,
                            })
                          : t('history.initialRevision')}
                      </span>
                      {inspectDiff && (
                        <span className="font-mono tabular-nums text-[#CBD3E1]">
                          {t('history.deltaLabel')}{' '}
                          {inspectDiff.countDelta > 0
                            ? `+${inspectDiff.countDelta}`
                            : inspectDiff.countDelta}{' '}
                          {t('common.objectsShort')}
                        </span>
                      )}
                    </div>

                    {inspectDiff &&
                    (inspectDiff.added.length > 0 ||
                      inspectDiff.removed.length > 0 ||
                      inspectDiff.modified.length > 0) ? (
                      <div className="space-y-1 font-mono text-[11px]">
                        {inspectDiff.added.length > 0 && (
                          <div className="text-[#22C55E]">
                            {t('history.diffAdded')} {inspectDiff.added.join(', ')}
                          </div>
                        )}
                        {inspectDiff.removed.length > 0 && (
                          <div className="text-[#EF4444]">
                            {t('history.diffRemoved')} {inspectDiff.removed.join(', ')}
                          </div>
                        )}
                        {inspectDiff.modified.length > 0 && (
                          <div className="text-[#F59E0B]">
                            {t('history.diffModified')} {inspectDiff.modified.join(', ')}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#8C96AA]">
                        {t('history.noGeomChanges')}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center p-6 text-xs text-[#7E899E]">
                {t('history.selectLeftPrompt')}
              </div>
            )
          ) : !canCompare || !beforeCheckpoint || !afterCheckpoint ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10">
              <p className="text-xs font-medium text-[#CBD3E1]">
                {t('history.notEnoughTitle')}
              </p>
              <p className="mt-1 text-[11px] text-[#7E899E] max-w-[320px] leading-relaxed">
                {t('history.notEnoughDesc')}
              </p>
            </div>
          ) : (
            /* Mode B — Before / After Comparison */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Comparison pickers & layout sub-toggle */}
              <div className="px-4 py-2 border-b border-[#262C3A] bg-[#13161D]/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[#7E899E]">
                      {t('history.beforeLabel')}
                    </span>
                    <CustomSelect<string>
                      value={beforeCheckpoint.id}
                      options={checkpointSelectOptions}
                      onChange={setBeforeId}
                      ariaLabel={t('history.selectBeforeAria')}
                      size="sm"
                      className="w-[148px]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[#7E899E]">
                      {t('history.afterLabel')}
                    </span>
                    <CustomSelect<string>
                      value={afterCheckpoint.id}
                      options={checkpointSelectOptions}
                      onChange={setAfterId}
                      ariaLabel={t('history.selectAfterAria')}
                      size="sm"
                      className="w-[148px]"
                    />
                  </div>
                </div>

                {/* Sub-toggle: Slider | Side by Side */}
                <div
                  role="group"
                  aria-label={t('history.compareLayoutAria')}
                  className="inline-flex items-center p-0.5 rounded-md bg-[#161A23] border border-[#262C3A]"
                >
                  <button
                    type="button"
                    aria-pressed={compareLayout === 'slider'}
                    onClick={() => setCompareLayout('slider')}
                    className={`inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      compareLayout === 'slider'
                        ? 'bg-[#232A38] text-[#F5792A]'
                        : 'text-[#8C96AA] hover:text-[#E6EAF2]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>{t('history.layoutSlider')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={compareLayout === 'side_by_side'}
                    onClick={() => setCompareLayout('side_by_side')}
                    className={`inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      compareLayout === 'side_by_side'
                        ? 'bg-[#232A38] text-[#F5792A]'
                        : 'text-[#8C96AA] hover:text-[#E6EAF2]'
                    }`}
                  >
                    <Columns2 className="w-3 h-3" />
                    <span>{t('history.layoutSideBySide')}</span>
                  </button>
                </div>
              </div>

              {/* Comparison canvas + diff summary */}
              <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
                {compareLayout === 'slider' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8C96AA]">
                      <span>
                        {t('history.beforeLabel')} #{beforeCheckpoint.revision} (
                        {beforeCheckpoint.objectsSnapshot.length} {t('common.objectsShort')})
                      </span>
                      <span className="text-[#F5792A]">{sliderPos}%</span>
                      <span>
                        {t('history.afterLabel')} #{afterCheckpoint.revision} (
                        {afterCheckpoint.objectsSnapshot.length} {t('common.objectsShort')})
                      </span>
                    </div>

                    {/* Interactive split-slider overlay */}
                    <div
                      ref={sliderBoxRef}
                      onPointerDown={(event) => {
                        isDraggingRef.current = true;
                        event.currentTarget.setPointerCapture(event.pointerId);
                        updateSliderFromClientX(event.clientX);
                      }}
                      onPointerMove={(event) => {
                        if (!isDraggingRef.current) return;
                        updateSliderFromClientX(event.clientX);
                      }}
                      onPointerUp={() => {
                        isDraggingRef.current = false;
                      }}
                      onPointerCancel={() => {
                        isDraggingRef.current = false;
                      }}
                      className="relative select-none cursor-ew-resize rounded-lg overflow-hidden"
                    >
                      {/* Base layer: After */}
                      <div className="w-full">
                        <PreviewGrid2x2 objects={afterCheckpoint.objectsSnapshot} />
                      </div>

                      {/* Overlay layer: Before (clipped to left sliderPos%) */}
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          clipPath: `inset(0 ${100 - sliderPos}% 0 0)`,
                        }}
                      >
                        <PreviewGrid2x2 objects={beforeCheckpoint.objectsSnapshot} />
                      </div>

                      {/* Split divider handle */}
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#F5792A] pointer-events-none shadow-[0_0_10px_rgba(245,121,42,0.75)]"
                        style={{ left: `${sliderPos}%` }}
                        aria-hidden="true"
                      >
                        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-[#F5792A] text-[#0B0D11] flex items-center justify-center shadow-md">
                          <SlidersHorizontal className="w-3 h-3" />
                        </div>
                      </div>

                      {/* Corner badges */}
                      <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-[#0B0D11]/85 border border-[#262C3A] font-mono text-[10px] text-[#CBD3E1] pointer-events-none">
                        {t('history.beforeLabel').replace(/:$/, '')} #{beforeCheckpoint.revision}
                      </span>
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-[#0B0D11]/85 border border-[#F5792A]/50 font-mono text-[10px] text-[#F5792A] pointer-events-none">
                        {t('history.afterLabel').replace(/:$/, '')} #{afterCheckpoint.revision}
                      </span>
                    </div>

                    {/* Accessible range slider control synced with drag */}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPos}
                      onChange={(event) => setSliderPos(Number(event.target.value))}
                      aria-label={t('history.sliderAria')}
                      className="w-full accent-[#F5792A] cursor-pointer h-1.5"
                    />
                  </div>
                ) : (
                  /* Side-by-side layout */
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-lg bg-[#13161D] border border-[#262C3A] p-2">
                      <PreviewGrid2x2
                        objects={beforeCheckpoint.objectsSnapshot}
                        label={t('history.sideBeforeLabel', {
                          rev: beforeCheckpoint.revision,
                          title: beforeCheckpoint.title,
                        })}
                        compact
                      />
                    </div>
                    <div className="rounded-lg bg-[#13161D] border border-[#F5792A]/40 p-2">
                      <PreviewGrid2x2
                        objects={afterCheckpoint.objectsSnapshot}
                        label={t('history.sideAfterLabel', {
                          rev: afterCheckpoint.revision,
                          title: afterCheckpoint.title,
                        })}
                        compact
                      />
                    </div>
                  </div>
                )}

                {/* Compact object diff summary */}
                {compareDiff && (
                  <div className="rounded-lg bg-[#13161D] border border-[#262C3A] px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#7E899E] mb-1.5">
                      <span>
                        {t('history.diffBetween', {
                          before: beforeCheckpoint.revision,
                          after: afterCheckpoint.revision,
                        })}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          compareDiff.countDelta > 0
                            ? 'text-[#22C55E]'
                            : compareDiff.countDelta < 0
                              ? 'text-[#EF4444]'
                              : 'text-[#8C96AA]'
                        }`}
                      >
                        {t('history.objectDelta')}{' '}
                        {compareDiff.countDelta > 0
                          ? `+${compareDiff.countDelta}`
                          : compareDiff.countDelta}
                      </span>
                    </div>

                    {compareDiff.added.length === 0 &&
                    compareDiff.removed.length === 0 &&
                    compareDiff.modified.length === 0 ? (
                      <div className="text-[11px] text-[#8C96AA]">
                        {t('history.identicalGeom')}
                      </div>
                    ) : (
                      <div className="space-y-1 font-mono text-[11px]">
                        {compareDiff.added.length > 0 && (
                          <div className="text-[#22C55E]">
                            {t('history.diffAdded')} ({compareDiff.added.length}):{' '}
                            {compareDiff.added.join(', ')}
                          </div>
                        )}
                        {compareDiff.removed.length > 0 && (
                          <div className="text-[#EF4444]">
                            {t('history.diffRemoved')} ({compareDiff.removed.length}):{' '}
                            {compareDiff.removed.join(', ')}
                          </div>
                        )}
                        {compareDiff.modified.length > 0 && (
                          <div className="text-[#F59E0B]">
                            {t('history.diffModified')} ({compareDiff.modified.length}):{' '}
                            {compareDiff.modified.join(', ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Metrics Strip matching LiveFeedView & ContextView */}
      <footer className="px-4 py-2 bg-[#101319] border-t border-[#262C3A] flex flex-wrap items-center justify-between gap-2 text-[11.5px] shrink-0">
        <div className="flex items-center gap-2 text-[#9EA8BC] font-mono tabular-nums flex-wrap">
          <span className="font-sans font-medium text-[#E6EAF2]">
            {t('history.footerLabel')}
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            ·
          </span>
          <span>
            {t('history.footerCount')}{' '}
            <strong className="font-medium text-[#E6EAF2]">
              {orderedDesc.length}
            </strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('history.footerActive')}{' '}
            <strong className="font-medium text-[#F5792A]">
              #{activeCheckpoint?.revision ?? 0}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#7E899E]">
          <span>{t('history.footerQuickUndo')}</span>
          {dryRun && (
            <>
              <span className="text-[#4B5568]" aria-hidden="true">
                ·
              </span>
              <span className="font-medium text-[#F59E0B]">
                {t('common.dryRunActive')}
              </span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
};
