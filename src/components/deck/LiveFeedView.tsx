import React, { useMemo } from 'react';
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
import type {
  ActiveExecution,
  BridgeEvent,
  EventFilterType,
  PreviewSceneSnapshot,
  SceneDigestSummary,
} from '../../types';
import { CustomSelect, type CustomSelectOption } from '../ui/CustomSelect';

interface LiveFeedViewProps {
  events: BridgeEvent[];
  selectedEventId: string | null;
  filter: EventFilterType;
  activeExecution: ActiveExecution | null;
  dryRun: boolean;
  sceneDigest: SceneDigestSummary;
  previewExpanded: boolean;
  onSelectEvent: (id: string) => void;
  onFilterChange: (filter: EventFilterType) => void;
  onSimulateOk: () => void;
  onSimulateError: () => void;
  onRequestClearLogs: () => void;
  onCapturePreview: () => void;
  onTogglePreviewExpanded: () => void;
  onCopyCode: (event: BridgeEvent) => void;
  onCopyErrorForAi: (event: BridgeEvent) => void;
}

const FILTER_OPTIONS: CustomSelectOption<EventFilterType>[] = [
  { value: 'all', label: 'Усі події' },
  { value: 'ok', label: 'Успішні' },
  { value: 'error', label: 'Помилки' },
  { value: 'dry_run', label: 'Dry Run' },
];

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

const QuadPreviewSvg: React.FC<{ snapshot: PreviewSceneSnapshot }> = ({
  snapshot,
}) => {
  const accentStroke =
    snapshot.variant === 'lighting'
      ? '#F59E0B'
      : snapshot.variant === 'bevel'
        ? '#F5792A'
        : '#7DD3FC';

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {/* Quadrant 1: Perspective Solid */}
      <div className="rounded-md bg-[#161A23] border border-[#262C3A] p-1.5">
        <div className="flex items-center justify-between text-[10px] text-[#7E899E] mb-1">
          <span>Перспектива</span>
          <span className="font-mono text-[#64748B]">SOLID</span>
        </div>
        <svg viewBox="0 0 120 74" className="w-full h-[64px] block rounded bg-[#101319]">
          <path d="M10 56 L60 40 L110 56 L60 70 Z" fill="none" stroke="#232A38" strokeWidth="1" />
          {/* Desk top isometric */}
          <polygon points="60,20 96,33 60,46 24,33" fill="#464E5E" stroke="#9AA5B8" strokeWidth="1" />
          <polygon points="24,33 60,46 60,51 24,38" fill="#323947" stroke="#7A8599" strokeWidth="0.9" />
          <polygon points="96,33 60,46 60,51 96,38" fill="#272D38" stroke="#7A8599" strokeWidth="0.9" />
          {/* Legs */}
          <line x1="30" y1="40" x2="30" y2="62" stroke="#8C96AA" strokeWidth="1.4" />
          <line x1="90" y1="40" x2="90" y2="62" stroke="#8C96AA" strokeWidth="1.4" />
          <line x1="60" y1="51" x2="60" y2="66" stroke="#64748B" strokeWidth="1.2" />
          {/* Highlight cue */}
          <polygon points="60,20 96,33 60,46 24,33" fill="none" stroke={accentStroke} strokeWidth="0.8" strokeDasharray="3 2" />
        </svg>
      </div>

      {/* Quadrant 2: Top Orthographic Wireframe */}
      <div className="rounded-md bg-[#161A23] border border-[#262C3A] p-1.5">
        <div className="flex items-center justify-between text-[10px] text-[#7E899E] mb-1">
          <span>Зверху</span>
          <span className="font-mono text-[#64748B]">WIRE</span>
        </div>
        <svg viewBox="0 0 120 74" className="w-full h-[64px] block rounded bg-[#101319]">
          <line x1="0" y1="37" x2="120" y2="37" stroke="#22C55E" strokeOpacity="0.3" strokeWidth="1" />
          <line x1="60" y1="0" x2="60" y2="74" stroke="#EF4444" strokeOpacity="0.3" strokeWidth="1" />
          <rect x="24" y="18" width="72" height="38" rx="2" fill="none" stroke="#9AA5B8" strokeWidth="1.1" />
          <rect x="28" y="22" width="64" height="30" fill="none" stroke={accentStroke} strokeWidth="0.8" strokeDasharray="2 2" />
          <line x1="60" y1="18" x2="60" y2="56" stroke="#364055" strokeWidth="0.8" />
          <line x1="24" y1="37" x2="96" y2="37" stroke="#364055" strokeWidth="0.8" />
        </svg>
      </div>

      {/* Quadrant 3: Front Orthographic */}
      <div className="rounded-md bg-[#161A23] border border-[#262C3A] p-1.5">
        <div className="flex items-center justify-between text-[10px] text-[#7E899E] mb-1">
          <span>Спереду</span>
          <span className="font-mono text-[#64748B]">ORTHO</span>
        </div>
        <svg viewBox="0 0 120 74" className="w-full h-[64px] block rounded bg-[#101319]">
          <line x1="8" y1="62" x2="112" y2="62" stroke="#EF4444" strokeOpacity="0.35" strokeWidth="1" />
          <rect x="22" y="24" width="76" height="6" fill="#3C4454" stroke="#9AA5B8" strokeWidth="1" />
          <rect x="27" y="30" width="4" height="32" fill="#2A3140" stroke="#7A8599" strokeWidth="0.9" />
          <rect x="89" y="30" width="4" height="32" fill="#2A3140" stroke="#7A8599" strokeWidth="0.9" />
          {snapshot.variant === 'lighting' && (
            <>
              <circle cx="28" cy="12" r="3" fill="#F59E0B" />
              <line x1="30" y1="14" x2="56" y2="24" stroke="#F59E0B" strokeOpacity="0.5" strokeDasharray="2 2" />
            </>
          )}
        </svg>
      </div>

      {/* Quadrant 4: Right Orthographic */}
      <div className="rounded-md bg-[#161A23] border border-[#262C3A] p-1.5">
        <div className="flex items-center justify-between text-[10px] text-[#7E899E] mb-1">
          <span>Справа</span>
          <span className="font-mono text-[#64748B]">ORTHO</span>
        </div>
        <svg viewBox="0 0 120 74" className="w-full h-[64px] block rounded bg-[#101319]">
          <line x1="8" y1="62" x2="112" y2="62" stroke="#22C55E" strokeOpacity="0.35" strokeWidth="1" />
          <rect x="34" y="24" width="52" height="6" fill="#3C4454" stroke="#9AA5B8" strokeWidth="1" />
          <rect x="39" y="30" width="4" height="32" fill="#2A3140" stroke="#7A8599" strokeWidth="0.9" />
          <rect x="77" y="30" width="4" height="32" fill="#2A3140" stroke="#7A8599" strokeWidth="0.9" />
          <rect x="48" y="12" width="24" height="10" rx="1" fill="none" stroke={accentStroke} strokeWidth="0.9" />
        </svg>
      </div>
    </div>
  );
};

export const LiveFeedView: React.FC<LiveFeedViewProps> = ({
  events,
  selectedEventId,
  filter,
  activeExecution,
  dryRun,
  sceneDigest,
  previewExpanded,
  onSelectEvent,
  onFilterChange,
  onSimulateOk,
  onSimulateError,
  onRequestClearLogs,
  onCapturePreview,
  onTogglePreviewExpanded,
  onCopyCode,
  onCopyErrorForAi,
}) => {
  const isBusy = activeExecution !== null;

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
            Симуляція MCP
          </span>

          <button
            type="button"
            onClick={onSimulateOk}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#22C55E]/50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Play className="w-3 h-3 text-[#22C55E]" />
            <span>Тестовий крок (OK)</span>
          </button>

          <button
            type="button"
            onClick={onSimulateError}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#EF4444]/50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <AlertCircle className="w-3 h-3 text-[#EF4444]" />
            <span>Тестова помилка</span>
          </button>

          <button
            type="button"
            onClick={onRequestClearLogs}
            disabled={events.length === 0 || isBusy}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-transparent border border-[#262C3A] text-xs font-medium text-[#9EA8BC] hover:text-[#FCA5A5] hover:bg-[#EF4444]/10 hover:border-[#EF4444]/35 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3 h-3" />
            <span>Очистити лог</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <CustomSelect<EventFilterType>
            value={filter}
            options={FILTER_OPTIONS}
            onChange={onFilterChange}
            ariaLabel="Фільтр подій потоку"
            size="sm"
            className="w-[128px]"
          />
        </div>
      </div>

      {/* Main split-pane master-detail area */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Left pane: Live event feed list */}
        <div className="md:w-[325px] shrink-0 border-b md:border-b-0 md:border-r border-[#262C3A] bg-[#13161D] flex flex-col min-h-[180px] md:min-h-0">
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
                  Виконання...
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
                    ? 'Журнал подій порожній'
                    : 'Немає подій за обраним фільтром'}
                </p>
                <p className="mt-1 text-[11px] text-[#7E899E] leading-relaxed">
                  {events.length === 0
                    ? 'Запустіть тестовий крок або помилку на панелі симуляції MCP.'
                    : 'Оберіть інший фільтр, щоб побачити всі зафіксовані виклики.'}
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
                  {events.length === 0 ? 'Запустити тестовий крок' : 'Показати всі події'}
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
                              aria-label="Помилка"
                            />
                          ) : (
                            <Check
                              className="w-3 h-3 text-[#22C55E] shrink-0"
                              aria-label="Успішно"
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
                          {event.durationMs} мс
                        </span>
                        <span className="text-[#8C96AA]">
                          +{event.tokensDelta} tok
                        </span>
                      </div>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-[11px] text-[#9EA8BC] truncate">
                        {event.summary}
                      </p>
                      {event.dryRun && (
                        <span className="text-[10px] font-medium text-[#F59E0B] shrink-0">
                          Dry Run
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right pane: Detail inspector + non-overlapping collapsible 2x2 preview */}
        <div className="flex-1 min-w-0 flex flex-col bg-[#11141B] overflow-hidden">
          {selectedEvent ? (
            <>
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
                      {selectedEvent.status === 'error' ? 'Помилка' : 'Успішно'}
                    </span>
                    {selectedEvent.dryRun && (
                      <>
                        <span className="text-[#4B5568]" aria-hidden="true">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#F59E0B] font-medium">
                          <FlaskConical className="w-3 h-3" />
                          <span>Dry Run (без змін сцени)</span>
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-[#8C96AA]">
                    <span>{selectedEvent.timestamp}</span>
                    <span>{selectedEvent.durationMs} мс</span>
                    <span>+{selectedEvent.tokensDelta} tok</span>
                    <button
                      type="button"
                      onClick={() => onCopyCode(selectedEvent)}
                      className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-[#CBD3E1] hover:text-white transition-colors cursor-pointer"
                      title="Скопіювати Python-код"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Код</span>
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
                      {selectedEvent.code.split('\n').length} рядк.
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
                          Трейсбек Blender Python
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onCopyErrorForAi(selectedEvent)}
                        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-[#EF4444] text-white text-[11px] font-semibold hover:bg-[#DC2626] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCA5A5]"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Скопіювати помилку для AI</span>
                      </button>
                    </div>
                    <pre className="p-3 overflow-x-auto font-mono text-[11.5px] leading-relaxed text-[#FECACA] whitespace-pre-wrap break-words">
                      {selectedEvent.traceback}
                    </pre>
                  </div>
                )}
              </div>

              {/* Dedicated non-overlapping collapsible 2x2 preview panel */}
              <div className="border-t border-[#262C3A] bg-[#13161D] shrink-0">
                <div className="px-4 py-1.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={onTogglePreviewExpanded}
                    className="inline-flex items-center gap-2 text-xs font-medium text-[#CBD3E1] hover:text-white transition-colors cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 text-[#F5792A]" />
                    <span>2×2 Превʼю вʼюпорту</span>
                    {latestPreviewSnapshot && (
                      <span className="text-[11px] text-[#7E899E] font-normal hidden sm:inline">
                        · {latestPreviewSnapshot.activeObject} ({latestPreviewSnapshot.capturedAt})
                      </span>
                    )}
                    {previewExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#7E899E]" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-[#7E899E]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onCapturePreview}
                    disabled={isBusy}
                    className="h-6 px-2 rounded bg-[#1A1F29] border border-[#262C3A] text-[11px] font-medium text-[#CBD3E1] hover:text-white hover:border-[#3A4459] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45"
                  >
                    Оновити 2×2
                  </button>
                </div>

                {previewExpanded && (
                  <div className="px-4 pb-2.5 pt-1">
                    {latestPreviewSnapshot ? (
                      <QuadPreviewSvg snapshot={latestPreviewSnapshot} />
                    ) : (
                      <div className="rounded-md bg-[#101319] border border-[#222836] px-3 py-2 text-[11px] text-[#7E899E]">
                        Превʼю ще не захоплено. Натисніть «Оновити 2×2», щоб зняти 4 ракурси сцени.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10">
              <p className="text-xs font-medium text-[#CBD3E1]">
                Немає обраної події для інспекції
              </p>
              <p className="mt-1 text-[11px] text-[#7E899E] max-w-[300px] leading-relaxed">
                Оберіть рядок у потоці ліворуч або запустіть тестовий виклик MCP, щоб переглянути код Python і трейсбеки.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Bottom metrics strip matching visual mockup */}
      <footer className="px-4 py-2 bg-[#101319] border-t border-[#262C3A] flex flex-wrap items-center justify-between gap-2 text-[11.5px] shrink-0">
        <div className="flex items-center gap-2 text-[#9EA8BC] font-mono tabular-nums flex-wrap">
          <span className="font-sans font-medium text-[#E6EAF2]">Метрики</span>
          <span className="text-[#4B5568]" aria-hidden="true">
            ·
          </span>
          <span>
            Токени:{' '}
            <strong className="font-medium text-[#E6EAF2]">
              {metrics.totalTokens.toLocaleString('uk-UA')}
            </strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            Виклики:{' '}
            <strong className="font-medium text-[#E6EAF2]">
              {metrics.totalCalls}
            </strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            Затримка:{' '}
            <strong className="font-medium text-[#E6EAF2]">
              {metrics.avgLatency} мс
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#7E899E] font-mono tabular-nums">
          <span>
            Сцена: {sceneDigest.objectCount} обʼєкт. · рев. #{sceneDigest.revision}
          </span>
          {dryRun && (
            <>
              <span className="text-[#4B5568]" aria-hidden="true">
                ·
              </span>
              <span className="font-sans font-medium text-[#F59E0B]">
                Dry Run активний
              </span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
};
