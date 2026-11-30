import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FlaskConical,
  LayoutGrid,
  Loader2,
  Play,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type {
  ActiveExecution,
  BridgeEvent,
  EventFilterType,
  PreviewSceneSnapshot,
  SceneDigestSummary,
  SceneObject,
} from '../../types';
import { CustomSelect, type CustomSelectOption } from '../ui/CustomSelect';
import { PreviewGrid2x2 } from './PreviewGrid2x2';

export const DEFAULT_FEED_LEFT_WIDTH = 325;
export const DEFAULT_FEED_PREVIEW_HEIGHT = 196;
const FEED_MIN_LEFT_WIDTH = 200;
const FEED_MIN_RIGHT_WIDTH = 260;
const FEED_MIN_PREVIEW_HEIGHT = 112;
const FEED_MIN_INSPECTOR_HEIGHT = 118;

interface LiveFeedViewProps {
  events: BridgeEvent[];
  selectedEventId: string | null;
  filter: EventFilterType;
  activeExecution: ActiveExecution | null;
  dryRun: boolean;
  sceneDigest: SceneDigestSummary;
  currentSceneObjects: SceneObject[];
  previewExpanded: boolean;
  leftPaneWidth: number;
  previewPaneHeight: number;
  onSelectEvent: (id: string) => void;
  onFilterChange: (filter: EventFilterType) => void;
  onSimulateOk: () => void;
  onSimulateError: () => void;
  onRequestClearLogs: () => void;
  onCapturePreview: () => void;
  onTogglePreviewExpanded: () => void;
  onSetPreviewExpanded: (expanded: boolean) => void;
  onLeftPaneWidthChange: (width: number) => void;
  onPreviewPaneHeightChange: (height: number) => void;
  onCopyCode: (event: BridgeEvent) => void;
  onCopyErrorForAi: (event: BridgeEvent) => void;
}


const PYTHON_KEYWORDS = new Set([
  'import',
  'from',
  'as',
  'def',
  'return',
  'if',
  'else',
  'for',
  'in',
  'True',
  'False',
  'None',
  'print',
]);

function renderHighlightedPythonLine(line: string): React.ReactNode {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) {
    return <span className="text-[#6E7A90] italic">{line}</span>;
  }

  const tokenRegex =
    /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('"') || token.startsWith("'")) {
      parts.push(
        <span key={match.index} className="text-[#E5B567]">
          {token}
        </span>
      );
    } else if (/^\d/.test(token)) {
      parts.push(
        <span key={match.index} className="text-[#B48EAD]">
          {token}
        </span>
      );
    } else if (PYTHON_KEYWORDS.has(token)) {
      parts.push(
        <span key={match.index} className="text-[#E06C75]">
          {token}
        </span>
      );
    } else if (token === 'bl_kit' || token === 'bpy') {
      parts.push(
        <span key={match.index} className="text-[#61AFEF]">
          {token}
        </span>
      );
    } else {
      const nextChar = line[match.index + token.length];
      if (nextChar === '(') {
        parts.push(
          <span key={match.index} className="text-[#88C0D0]">
            {token}
          </span>
        );
      } else {
        parts.push(
          <span key={match.index} className="text-[#DCE2EE]">
            {token}
          </span>
        );
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }

  return parts.length > 0 ? parts : ' ';
}

export const LiveFeedView: React.FC<LiveFeedViewProps> = ({
  events,
  selectedEventId,
  filter,
  activeExecution,
  dryRun,
  sceneDigest,
  currentSceneObjects,
  previewExpanded,
  leftPaneWidth,
  previewPaneHeight,
  onSelectEvent,
  onFilterChange,
  onSimulateOk,
  onSimulateError,
  onRequestClearLogs,
  onCapturePreview,
  onTogglePreviewExpanded,
  onSetPreviewExpanded,
  onLeftPaneWidthChange,
  onPreviewPaneHeightChange,
  onCopyCode,
  onCopyErrorForAi,
}) => {
  const { locale, t } = useI18n();
  const isBusy = activeExecution !== null;
  const numberLocale = locale === 'en' ? 'en-US' : 'uk-UA';

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(840);
  const [rightPaneHeight, setRightPaneHeight] = useState<number>(450);
  const [liveLeftWidth, setLiveLeftWidth] = useState<number>(leftPaneWidth);
  const [livePreviewHeight, setLivePreviewHeight] =
    useState<number>(previewPaneHeight);
  const [resizingAxis, setResizingAxis] = useState<'none' | 'x' | 'y'>('none');

  const liveLeftWidthRef = useRef(liveLeftWidth);
  const livePreviewHeightRef = useRef(livePreviewHeight);

  useEffect(() => {
    setLiveLeftWidth(leftPaneWidth);
    liveLeftWidthRef.current = leftPaneWidth;
  }, [leftPaneWidth]);

  useEffect(() => {
    setLivePreviewHeight(previewPaneHeight);
    livePreviewHeightRef.current = previewPaneHeight;
  }, [previewPaneHeight]);

  // Measure split container & right pane dynamically when the parent window resizes
  useEffect(() => {
    const splitEl = splitContainerRef.current;
    const rightEl = rightPaneRef.current;
    if (!splitEl && !rightEl) return;

    const updateMeasurements = () => {
      if (splitEl) {
        const w = splitEl.getBoundingClientRect().width;
        if (w > 0) setContainerWidth(w);
      }
      if (rightEl) {
        const h = rightEl.getBoundingClientRect().height;
        if (h > 0) setRightPaneHeight(h);
      }
    };

    updateMeasurements();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateMeasurements);
    if (splitEl) observer.observe(splitEl);
    if (rightEl) observer.observe(rightEl);
    return () => observer.disconnect();
  }, []);

  const maxLeftWidth = Math.max(
    FEED_MIN_LEFT_WIDTH,
    Math.round(containerWidth - FEED_MIN_RIGHT_WIDTH)
  );
  const clampedLeftWidth = Math.min(
    Math.max(Math.round(liveLeftWidth), FEED_MIN_LEFT_WIDTH),
    maxLeftWidth
  );

  const maxPreviewHeight = Math.max(
    FEED_MIN_PREVIEW_HEIGHT,
    Math.round(rightPaneHeight - FEED_MIN_INSPECTOR_HEIGHT)
  );
  const clampedPreviewHeight = Math.min(
    Math.max(Math.round(livePreviewHeight), FEED_MIN_PREVIEW_HEIGHT),
    maxPreviewHeight
  );

  const handleLeftResizeStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const startX = event.clientX;
      const startWidth = clampedLeftWidth;
      const containerW =
        splitContainerRef.current?.getBoundingClientRect().width ??
        containerWidth;
      const currentMaxLeft = Math.max(
        FEED_MIN_LEFT_WIDTH,
        Math.round(containerW - FEED_MIN_RIGHT_WIDTH)
      );

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      setResizingAxis('x');

      const onPointerMove = (moveEvent: PointerEvent) => {
        const nextWidth = Math.round(
          Math.min(
            Math.max(startWidth + (moveEvent.clientX - startX), FEED_MIN_LEFT_WIDTH),
            currentMaxLeft
          )
        );
        liveLeftWidthRef.current = nextWidth;
        setLiveLeftWidth(nextWidth);
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('pointercancel', cleanup);
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
        setResizingAxis('none');
        onLeftPaneWidthChange(liveLeftWidthRef.current);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
    },
    [clampedLeftWidth, containerWidth, onLeftPaneWidthChange]
  );

  const handleRightVerticalResizeStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const startY = event.clientY;
      const wasExpanded = previewExpanded;
      const startHeight = wasExpanded ? clampedPreviewHeight : 36;
      const rightH =
        rightPaneRef.current?.getBoundingClientRect().height ?? rightPaneHeight;
      const currentMaxPreview = Math.max(
        FEED_MIN_PREVIEW_HEIGHT,
        Math.round(rightH - FEED_MIN_INSPECTOR_HEIGHT)
      );

      let expandedNow = wasExpanded;

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'row-resize';
      setResizingAxis('y');

      const onPointerMove = (moveEvent: PointerEvent) => {
        const deltaUp = startY - moveEvent.clientY;
        if (!expandedNow) {
          if (deltaUp >= 10) {
            expandedNow = true;
            onSetPreviewExpanded(true);
          } else {
            return;
          }
        }

        const nextHeight = Math.round(
          Math.min(
            Math.max(startHeight + deltaUp, FEED_MIN_PREVIEW_HEIGHT),
            currentMaxPreview
          )
        );
        livePreviewHeightRef.current = nextHeight;
        setLivePreviewHeight(nextHeight);
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('pointercancel', cleanup);
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
        setResizingAxis('none');
        if (expandedNow) {
          onPreviewPaneHeightChange(livePreviewHeightRef.current);
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
    },
    [
      clampedPreviewHeight,
      onPreviewPaneHeightChange,
      onSetPreviewExpanded,
      previewExpanded,
      rightPaneHeight,
    ]
  );

  const handleResetLeftWidth = useCallback(() => {
    liveLeftWidthRef.current = DEFAULT_FEED_LEFT_WIDTH;
    setLiveLeftWidth(DEFAULT_FEED_LEFT_WIDTH);
    onLeftPaneWidthChange(DEFAULT_FEED_LEFT_WIDTH);
  }, [onLeftPaneWidthChange]);

  const handleResetPreviewHeight = useCallback(() => {
    if (!previewExpanded) {
      onSetPreviewExpanded(true);
    }
    livePreviewHeightRef.current = DEFAULT_FEED_PREVIEW_HEIGHT;
    setLivePreviewHeight(DEFAULT_FEED_PREVIEW_HEIGHT);
    onPreviewPaneHeightChange(DEFAULT_FEED_PREVIEW_HEIGHT);
  }, [onPreviewPaneHeightChange, onSetPreviewExpanded, previewExpanded]);

  const handleLeftSplitterKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        const next = Math.max(FEED_MIN_LEFT_WIDTH, clampedLeftWidth - 16);
        setLiveLeftWidth(next);
        liveLeftWidthRef.current = next;
        onLeftPaneWidthChange(next);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        const next = Math.min(maxLeftWidth, clampedLeftWidth + 16);
        setLiveLeftWidth(next);
        liveLeftWidthRef.current = next;
        onLeftPaneWidthChange(next);
      }
    },
    [clampedLeftWidth, maxLeftWidth, onLeftPaneWidthChange]
  );

  const handlePreviewSplitterKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (!previewExpanded) onSetPreviewExpanded(true);
        const next = Math.min(maxPreviewHeight, clampedPreviewHeight + 16);
        setLivePreviewHeight(next);
        livePreviewHeightRef.current = next;
        onPreviewPaneHeightChange(next);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!previewExpanded) return;
        const next = Math.max(FEED_MIN_PREVIEW_HEIGHT, clampedPreviewHeight - 16);
        setLivePreviewHeight(next);
        livePreviewHeightRef.current = next;
        onPreviewPaneHeightChange(next);
      }
    },
    [
      clampedPreviewHeight,
      maxPreviewHeight,
      onPreviewPaneHeightChange,
      onSetPreviewExpanded,
      previewExpanded,
    ]
  );

  const filterOptions = useMemo<CustomSelectOption<EventFilterType>[]>(
    () => [
      { value: 'all', label: t('feed.filterAll') },
      { value: 'ok', label: t('feed.filterOk') },
      { value: 'error', label: t('feed.filterError') },
      { value: 'dry_run', label: t('feed.filterDryRun') },
    ],
    [t]
  );

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      if (filter === 'ok') return event.status === 'ok';
      if (filter === 'error') return event.status === 'error';
      if (filter === 'dry_run') return event.dryRun;
      return true;
    });
  }, [events, filter]);

  const selectedEvent = useMemo(() => {
    if (filteredEvents.length === 0) return null;
    return (
      filteredEvents.find((event) => event.id === selectedEventId) ??
      filteredEvents[0]
    );
  }, [filteredEvents, selectedEventId]);

  const latestPreviewSnapshot = useMemo<PreviewSceneSnapshot | null>(() => {
    if (selectedEvent?.preview) return selectedEvent.preview;
    const withPreview = events.find((item) => item.preview);
    return withPreview?.preview ?? null;
  }, [selectedEvent, events]);

  const metrics = useMemo(() => {
    const totalTokens = events.reduce((acc, item) => acc + item.tokensDelta, 0);
    const totalCalls = events.length;
    const avgLatency =
      totalCalls > 0
        ? Math.round(
            events.reduce((acc, item) => acc + item.durationMs, 0) / totalCalls
          )
        : 0;
    return { totalTokens, totalCalls, avgLatency };
  }, [events]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Simulation toolbar + event filter */}
      <div className="px-4 py-2 bg-[#101319] border-b border-[#262C3A] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-medium text-[#7E899E] whitespace-nowrap mr-0.5">
            {t('feed.simLabel')}
          </span>

          <button
            type="button"
            onClick={onSimulateOk}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#22C55E]/50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Play className="w-3 h-3 text-[#22C55E]" />
            <span>{t('feed.testStepOk')}</span>
          </button>

          <button
            type="button"
            onClick={onSimulateError}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#EF4444]/50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <AlertCircle className="w-3 h-3 text-[#EF4444]" />
            <span>{t('feed.testError')}</span>
          </button>

          <button
            type="button"
            onClick={onRequestClearLogs}
            disabled={events.length === 0 || isBusy}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-transparent border border-[#262C3A] text-xs font-medium text-[#9EA8BC] hover:text-[#FCA5A5] hover:bg-[#EF4444]/10 hover:border-[#EF4444]/35 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3 h-3" />
            <span>{t('feed.clearLog')}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <CustomSelect<EventFilterType>
            value={filter}
            options={filterOptions}
            onChange={onFilterChange}
            ariaLabel={t('feed.filterAria')}
            size="sm"
            className="w-[128px]"
          />
        </div>
      </div>

      {/* Main split-pane master-detail area */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex flex-row overflow-hidden"
      >
        {/* Left pane: Live event feed list */}
        <div
          style={{ width: `${clampedLeftWidth}px` }}
          className="shrink-0 bg-[#13161D] flex flex-col min-h-0 min-w-0 overflow-hidden"
        >
          {/* Active execution indicator */}
          {activeExecution && (
            <div className="px-3 py-2.5 bg-[#171C27] border-b border-[#262C3A] shrink-0">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="w-3.5 h-3.5 text-[#F5792A] animate-spin shrink-0" />
                  <span className="font-mono font-medium text-[#F1F4F9]">
                    {activeExecution.tool}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-[#F5792A] whitespace-nowrap">
                  {t('feed.runningStatus')}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#9EA8BC] truncate">
                {activeExecution.label}
              </p>
              <div className="mt-2 h-1 w-full rounded-full bg-[#232A38] overflow-hidden">
                <div className="h-full w-1/3 bg-[#F5792A] animate-deck-progress" />
              </div>
            </div>
          )}

          {/* Event rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#1E2330]">
            {filteredEvents.length === 0 ? (
              <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-5 py-8">
                <p className="text-xs font-medium text-[#CBD3E1]">
                  {events.length === 0
                    ? t('feed.emptyTitle')
                    : t('feed.emptyFilteredTitle')}
                </p>
                <p className="mt-1 text-[11px] text-[#7E899E] leading-relaxed">
                  {events.length === 0
                    ? t('feed.emptyDesc')
                    : t('feed.emptyFilteredDesc')}
                </p>
                <button
                  type="button"
                  onClick={
                    events.length === 0
                      ? onSimulateOk
                      : () => onFilterChange('all')
                  }
                  disabled={isBusy}
                  className="mt-3 h-7 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#F5792A] hover:bg-[#222938] transition-colors cursor-pointer disabled:opacity-45"
                >
                  {events.length === 0
                    ? t('feed.emptyAction')
                    : t('feed.emptyFilteredAction')}
                </button>
              </div>
            ) : (
              filteredEvents.map((event) => {
                const isSelected = selectedEvent?.id === event.id;
                const isError = event.status === 'error';
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => onSelectEvent(event.id)}
                    className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-[#1E2534] ${
                      isSelected
                        ? 'bg-[#1A1F29]'
                        : 'bg-transparent hover:bg-[#161B25]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[11px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[#788399] shrink-0">
                          {event.timestamp}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium truncate ${
                            isSelected ? 'text-white' : 'text-[#DCE2EE]'
                          }`}
                        >
                          {isError ? (
                            <XCircle
                              className="w-3 h-3 text-[#EF4444] shrink-0"
                              aria-label={t('feed.statusError')}
                            />
                          ) : (
                            <Check
                              className="w-3 h-3 text-[#22C55E] shrink-0"
                              aria-label={t('feed.statusOk')}
                            />
                          )}
                          <span>{event.tool}</span>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={
                            isError
                              ? 'text-[#EF4444]'
                              : event.dryRun
                                ? 'text-[#F59E0B]'
                                : 'text-[#22C55E]'
                          }
                        >
                          {event.durationMs} {t('common.ms')}
                        </span>
                        <span className="text-[#8C96AA]">
                          +{event.tokensDelta} {t('common.tok')}
                        </span>
                      </div>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-[11px] text-[#9EA8BC] truncate">
                        {event.summary}
                      </p>
                      {event.dryRun && (
                        <span className="text-[10px] font-medium text-[#F59E0B] shrink-0">
                          {t('feed.dryRunBadge')}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Vertical Splitter Handle (resizes Left Event Feed width) */}
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={t('feed.resizeLeftPaneAria')}
          aria-valuenow={clampedLeftWidth}
          aria-valuemin={FEED_MIN_LEFT_WIDTH}
          aria-valuemax={maxLeftWidth}
          title={t('feed.resizeLeftPaneTitle')}
          onPointerDown={handleLeftResizeStart}
          onDoubleClick={handleResetLeftWidth}
          onKeyDown={handleLeftSplitterKeyDown}
          className="w-1.5 -mx-[2px] relative z-10 shrink-0 cursor-col-resize group flex items-center justify-center focus-visible:outline-none select-none"
        >
          <span
            aria-hidden="true"
            className={`w-[1px] h-full transition-colors ${
              resizingAxis === 'x'
                ? 'bg-[#F5792A]'
                : 'bg-[#262C3A] group-hover:bg-[#F5792A]/80 group-focus-visible:bg-[#F5792A]'
            }`}
          />
          <span
            aria-hidden="true"
            className={`absolute w-[3px] h-8 rounded-full transition-colors ${
              resizingAxis === 'x'
                ? 'bg-[#F5792A]'
                : 'bg-[#364055] opacity-70 group-hover:opacity-100 group-hover:bg-[#F5792A]'
            }`}
          />
        </div>

        {/* Right pane: Detail inspector + horizontal splitter + resizable 2x2 preview */}
        <div
          ref={rightPaneRef}
          className="flex-1 min-w-0 flex flex-col bg-[#11141B] overflow-hidden"
        >
          {selectedEvent ? (
            <>
              {/* Top right panel: Inspector header + scrollable code & traceback */}
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Inspector header */}
              <div className="px-4 py-2.5 border-b border-[#262C3A] bg-[#13161D]/70 shrink-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <span className="font-mono font-semibold text-[#F1F4F9]">
                      {selectedEvent.tool}
                    </span>
                    <span className="text-[#4B5568]" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`font-medium ${
                        selectedEvent.status === 'error'
                          ? 'text-[#EF4444]'
                          : 'text-[#22C55E]'
                      }`}
                    >
                      {selectedEvent.status === 'error'
                        ? t('feed.statusError')
                        : t('feed.statusOk')}
                    </span>
                    {selectedEvent.dryRun && (
                      <>
                        <span className="text-[#4B5568]" aria-hidden="true">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#F59E0B] font-medium">
                          <FlaskConical className="w-3 h-3" />
                          <span>{t('common.dryRunNoSceneChange')}</span>
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-[#8C96AA]">
                    <span>{selectedEvent.timestamp}</span>
                    <span>
                      {selectedEvent.durationMs} {t('common.ms')}
                    </span>
                    <span>
                      +{selectedEvent.tokensDelta} {t('common.tok')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCopyCode(selectedEvent)}
                      className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-[#CBD3E1] hover:text-white transition-colors cursor-pointer"
                      title={t('feed.copyCodeTitle')}
                    >
                      <Copy className="w-3 h-3" />
                      <span>{t('common.code')}</span>
                    </button>
                  </div>
                </div>
                <p className="mt-1 text-xs text-[#A9B3C7] leading-snug">
                  {selectedEvent.summary}
                </p>
              </div>

              {/* Scrollable inspector body: Python code + optional traceback */}
              <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
                {/* Formatted Python snippet */}
                <div className="rounded-lg bg-[#0D1016] border border-[#222836] overflow-hidden">
                  <div className="px-3 py-1.5 border-b border-[#1E2432] flex items-center justify-between text-[11px] text-[#7E899E]">
                    <span>Python · bl_kit / bpy</span>
                    <span className="font-mono tabular-nums">
                      {selectedEvent.code.split('\n').length} {t('common.linesShort')}
                    </span>
                  </div>
                  <pre className="p-3 overflow-x-auto font-mono text-[12px] leading-[1.6] tabular-nums">
                    <code>
                      {selectedEvent.code.split('\n').map((line, index) => (
                        <div key={index} className="flex">
                          <span className="w-7 pr-3 text-right select-none text-[#4A5468] shrink-0">
                            {index + 1}
                          </span>
                          <span className="flex-1 whitespace-pre">
                            {renderHighlightedPythonLine(line)}
                          </span>
                        </div>
                      ))}
                    </code>
                  </pre>
                </div>

                {/* Error traceback block with 1-click Copy Error for AI */}
                {selectedEvent.status === 'error' && selectedEvent.traceback && (
                  <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/35 overflow-hidden">
                    <div className="px-3 py-2 border-b border-[#EF4444]/25 flex flex-wrap items-center justify-between gap-2 bg-[#EF4444]/10">
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                        <span className="text-xs font-semibold text-[#FCA5A5] truncate">
                          {t('feed.tracebackTitle')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onCopyErrorForAi(selectedEvent)}
                        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-[#EF4444] text-white text-[11px] font-semibold hover:bg-[#DC2626] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCA5A5]"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{t('feed.copyErrorForAi')}</span>
                      </button>
                    </div>
                    <pre className="p-3 overflow-x-auto font-mono text-[11.5px] leading-relaxed text-[#FECACA] whitespace-pre-wrap break-words">
                      {selectedEvent.traceback}
                    </pre>
                  </div>
                )}
              </div>
              </div>

              {/* Horizontal Splitter Handle (resizes Top Inspector vs Bottom 2x2 Preview) */}
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="horizontal"
                aria-label={t('feed.resizeRightPanelsAria')}
                aria-valuenow={previewExpanded ? clampedPreviewHeight : 0}
                aria-valuemin={FEED_MIN_PREVIEW_HEIGHT}
                aria-valuemax={maxPreviewHeight}
                title={t('feed.resizeRightPanelsTitle')}
                onPointerDown={handleRightVerticalResizeStart}
                onDoubleClick={handleResetPreviewHeight}
                onKeyDown={handlePreviewSplitterKeyDown}
                className="h-2 -my-[3px] relative z-10 shrink-0 cursor-row-resize group flex items-center justify-center focus-visible:outline-none select-none"
              >
                <span
                  aria-hidden="true"
                  className={`h-[1px] w-full transition-colors ${
                    resizingAxis === 'y'
                      ? 'bg-[#F5792A]'
                      : 'bg-[#262C3A] group-hover:bg-[#F5792A]/80 group-focus-visible:bg-[#F5792A]'
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`absolute h-[3px] w-9 rounded-full transition-colors ${
                    resizingAxis === 'y'
                      ? 'bg-[#F5792A]'
                      : 'bg-[#364055] opacity-70 group-hover:opacity-100 group-hover:bg-[#F5792A]'
                  }`}
                />
              </div>

              {/* Bottom right panel: Dedicated resizable collapsible 2x2 preview */}
              <div
                style={
                  previewExpanded
                    ? { height: `${clampedPreviewHeight}px` }
                    : undefined
                }
                className="bg-[#13161D] shrink-0 flex flex-col overflow-hidden"
              >
                <div className="px-4 py-1.5 flex items-center justify-between gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onTogglePreviewExpanded}
                    className="inline-flex items-center gap-2 text-xs font-medium text-[#CBD3E1] hover:text-white transition-colors cursor-pointer min-w-0"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 text-[#F5792A] shrink-0" />
                    <span className="whitespace-nowrap">{t('feed.previewTitle')}</span>
                    {latestPreviewSnapshot && (
                      <span className="text-[11px] text-[#7E899E] font-normal truncate hidden sm:inline">
                        · {latestPreviewSnapshot.activeObject} ({latestPreviewSnapshot.capturedAt})
                      </span>
                    )}
                    {previewExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#7E899E] shrink-0" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-[#7E899E] shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onCapturePreview}
                    disabled={isBusy}
                    className="h-6 px-2 rounded bg-[#1A1F29] border border-[#262C3A] text-[11px] font-medium text-[#CBD3E1] hover:text-white hover:border-[#3A4459] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45"
                  >
                    {t('feed.refreshPreview')}
                  </button>
                </div>

                {previewExpanded && (
                  <div className="flex-1 min-h-0 px-4 pb-2.5 pt-0.5 overflow-hidden">
                    {latestPreviewSnapshot ? (
                      <PreviewGrid2x2
                        objects={
                          latestPreviewSnapshot.objectsSnapshot ??
                          currentSceneObjects
                        }
                        compact
                        fillHeight
                      />
                    ) : (
                      <div className="rounded-md bg-[#101319] border border-[#222836] px-3 py-2 text-[11px] text-[#7E899E]">
                        {t('feed.noPreviewYet')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10">
              <p className="text-xs font-medium text-[#CBD3E1]">
                {t('feed.noSelectedTitle')}
              </p>
              <p className="mt-1 text-[11px] text-[#7E899E] max-w-[300px] leading-relaxed">
                {t('feed.noSelectedDesc')}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Bottom metrics strip matching visual mockup */}
      <footer className="px-4 py-2 bg-[#101319] border-t border-[#262C3A] flex flex-wrap items-center justify-between gap-2 text-[11.5px] shrink-0">
        <div className="flex items-center gap-2 text-[#9EA8BC] font-mono tabular-nums flex-wrap">
          <span className="font-sans font-medium text-[#E6EAF2]">
            {t('feed.metricsLabel')}
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            ·
          </span>
          <span>
            {t('feed.metricsTokens')}{' '}
            <strong className="font-medium text-[#E6EAF2]">
              {metrics.totalTokens.toLocaleString(numberLocale)}
            </strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('feed.metricsCalls')}{' '}
            <strong className="font-medium text-[#E6EAF2]">
              {metrics.totalCalls}
            </strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('feed.metricsLatency')}{' '}
            <strong className="font-medium text-[#E6EAF2]">
              {metrics.avgLatency} {t('common.ms')}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#7E899E] font-mono tabular-nums">
          <span>
            {t('feed.sceneStatus', {
              count: sceneDigest.objectCount,
              rev: sceneDigest.revision,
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
