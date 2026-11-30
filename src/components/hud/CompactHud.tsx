import React from 'react';
import { GripVertical, LayoutGrid, Maximize2, Pin, Undo2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { TranslationKey } from '../../i18n/types';
import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
} from '../../types';
import { isInteractiveTarget } from '../ui/FloatingWindow';

interface CompactHudProps {
  status: BridgeConnectionStatus;
  activeExecution: ActiveExecution | null;
  lastEvent: BridgeEvent | null;
  totalTokens: number;
  alwaysOnTop: boolean;
  dryRun: boolean;
  isBusy: boolean;
  isDragging?: boolean;
  onUndo: () => void;
  onCapturePreview: () => void;
  onTogglePin: () => void;
  onExpand: () => void;
  onDragStart?: (event: React.PointerEvent<HTMLElement>) => void;
  onResetWindow?: () => void;
}

const STATUS_META: Record<
  BridgeConnectionStatus,
  { labelKey: TranslationKey; dotClass: string; textClass: string }
> = {
  idle: {
    labelKey: 'hud.statusIdle',
    dotClass: 'bg-[#22C55E]',
    textClass: 'text-[#CBD3E1]',
  },
  running: {
    labelKey: 'hud.statusRunning',
    dotClass: 'bg-[#22C55E] animate-pulse',
    textClass: 'text-[#F1F4F9]',
  },
  error: {
    labelKey: 'hud.statusError',
    dotClass: 'bg-[#EF4444]',
    textClass: 'text-[#FCA5A5]',
  },
  disconnected: {
    labelKey: 'hud.statusDisconnected',
    dotClass: 'bg-[#64748B]',
    textClass: 'text-[#94A3B8]',
  },
};

export const CompactHud: React.FC<CompactHudProps> = ({
  status,
  activeExecution,
  lastEvent,
  totalTokens,
  alwaysOnTop,
  dryRun,
  isBusy,
  isDragging = false,
  onUndo,
  onCapturePreview,
  onTogglePin,
  onExpand,
  onDragStart,
  onResetWindow,
}) => {
  const { locale, t } = useI18n();
  const statusInfo = STATUS_META[status];
  const actionLabel = activeExecution
    ? `${activeExecution.tool}: ${activeExecution.label}`
    : lastEvent
      ? `${lastEvent.tool} — ${lastEvent.summary}`
      : t('hud.readyForMcp');
  const numberLocale = locale === 'en' ? 'en-US' : 'uk-UA';

  return (
    <div
      onPointerDown={onDragStart}
      onDoubleClick={(event) => {
        if (!isInteractiveTarget(event.target)) {
          onResetWindow?.();
        }
      }}
      title={t('hud.dragHudTitle')}
      className={`app-drag-region w-full min-h-[56px] rounded-xl bg-[#13161D] border border-[#262C3A] px-3 py-2 flex items-center justify-between gap-2.5 relative overflow-hidden select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Subtle running progress indicator along top edge */}
      {status === 'running' && (
        <div
          className="absolute top-0 left-0 right-0 h-[2px] bg-[#1E2432] overflow-hidden"
          aria-hidden="true"
        >
          <div className="h-full w-1/3 bg-[#F5792A] animate-deck-progress" />
        </div>
      )}

      {/* Left status + current/last action + token readout */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <GripVertical
          className="w-3.5 h-3.5 text-[#4B5568] shrink-0"
          aria-hidden="true"
        />
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusInfo.dotClass}`}
          aria-hidden="true"
        />

        <div className="flex items-center gap-2 min-w-0 flex-1 text-xs">
          <span
            className={`font-semibold whitespace-nowrap shrink-0 ${statusInfo.textClass}`}
          >
            {t(statusInfo.labelKey)}
          </span>
          <span className="text-[#4B5568] shrink-0" aria-hidden="true">
            ·
          </span>
          <span
            className="truncate text-[#9EA8BC]"
            title={actionLabel}
          >
            {actionLabel}
          </span>
        </div>

        {dryRun && (
          <span
            className="text-[11px] font-medium text-[#F59E0B] whitespace-nowrap shrink-0"
            title={t('hud.dryRunTitle')}
          >
            {t('common.dryRun')}
          </span>
        )}

        <span
          className="font-mono tabular-nums text-[11px] text-[#9EA8BC] bg-[#1A1F29] border border-[#262C3A] rounded-md px-2 py-0.5 whitespace-nowrap shrink-0"
          title={t('hud.tokensBudgetTitle')}
        >
          ~{totalTokens.toLocaleString(numberLocale)} {t('common.tok')}
        </span>
      </div>

      {/* Right quick action icon buttons */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={isBusy}
          title={t('hud.undoTitle')}
          aria-label={t('hud.undoAria')}
          className="w-8 h-8 rounded-lg bg-[#1A1F29] border border-[#262C3A] text-[#CBD3E1] hover:text-white hover:bg-[#232938] hover:border-[#364055] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Undo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onCapturePreview}
          disabled={isBusy}
          title={t('hud.previewTitle')}
          aria-label={t('hud.previewAria')}
          className="w-8 h-8 rounded-lg bg-[#1A1F29] border border-[#262C3A] text-[#CBD3E1] hover:text-white hover:bg-[#232938] hover:border-[#364055] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePin}
          aria-pressed={alwaysOnTop}
          title={alwaysOnTop ? t('hud.pinTitleOn') : t('hud.pinTitleOff')}
          aria-label={t('hud.pinAria')}
          className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 ${
            alwaysOnTop
              ? 'bg-[#F5792A] border-[#F5792A] text-[#0B0D11] hover:bg-[#FF883E]'
              : 'bg-[#1A1F29] border-[#262C3A] text-[#CBD3E1] hover:text-white hover:bg-[#232938] hover:border-[#364055]'
          }`}
        >
          <Pin className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-[#262C3A] mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={onExpand}
          title={t('hud.expandTitle')}
          aria-label={t('hud.expandAria')}
          className="w-8 h-8 rounded-lg bg-[#1A1F29] border border-[#262C3A] text-[#CBD3E1] hover:text-white hover:bg-[#232938] hover:border-[#364055] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
