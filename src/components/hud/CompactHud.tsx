import React from 'react';
import { LayoutGrid, Maximize2, Pin, Undo2 } from 'lucide-react';
import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
} from '../../types';

interface CompactHudProps {
  status: BridgeConnectionStatus;
  activeExecution: ActiveExecution | null;
  lastEvent: BridgeEvent | null;
  totalTokens: number;
  alwaysOnTop: boolean;
  dryRun: boolean;
  isBusy: boolean;
  onUndo: () => void;
  onCapturePreview: () => void;
  onTogglePin: () => void;
  onExpand: () => void;
}

const STATUS_META: Record<
  BridgeConnectionStatus,
  { label: string; dotClass: string; textClass: string }
> = {
  idle: {
    label: 'Очікування',
    dotClass: 'bg-[#22C55E]',
    textClass: 'text-[#CBD3E1]',
  },
  running: {
    label: 'Виконання...',
    dotClass: 'bg-[#22C55E] animate-pulse',
    textClass: 'text-[#F1F4F9]',
  },
  error: {
    label: 'Помилка',
    dotClass: 'bg-[#EF4444]',
    textClass: 'text-[#FCA5A5]',
  },
  disconnected: {
    label: 'Відключено',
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
  onUndo,
  onCapturePreview,
  onTogglePin,
  onExpand,
}) => {
  const statusInfo = STATUS_META[status];
  const actionLabel = activeExecution
    ? `${activeExecution.tool}: ${activeExecution.label}`
    : lastEvent
      ? `${lastEvent.tool} — ${lastEvent.summary}`
      : 'Готово до команд MCP';

  return (
    <section
      aria-label="Компактна панель HUD"
      className="w-full max-w-[620px] min-h-[56px] rounded-xl bg-[#13161D] border border-[#262C3A] shadow-[0_18px_48px_rgba(0,0,0,0.65)] px-3.5 py-2 flex items-center justify-between gap-3 relative overflow-hidden"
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
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusInfo.dotClass}`}
          aria-hidden="true"
        />

        <div className="flex items-center gap-2 min-w-0 flex-1 text-xs">
          <span
            className={`font-semibold whitespace-nowrap shrink-0 ${statusInfo.textClass}`}
          >
            {statusInfo.label}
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
            title="Увімкнено режим Dry Run (без змін сцени)"
          >
            Dry Run
          </span>
        )}

        <span
          className="font-mono tabular-nums text-[11px] text-[#9EA8BC] bg-[#1A1F29] border border-[#262C3A] rounded-md px-2 py-0.5 whitespace-nowrap shrink-0"
          title="Активний бюджет токенів Scene Digest (оновлюється при передачі Scope у Міст)"
        >
          ~{totalTokens.toLocaleString('uk-UA')} tok
        </span>
      </div>

      {/* Right quick action icon buttons */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={isBusy}
          title="AI Undo — відкат останнього кроку (Alt+Z)"
          aria-label="AI Undo"
          className="w-8 h-8 rounded-lg bg-[#1A1F29] border border-[#262C3A] text-[#CBD3E1] hover:text-white hover:bg-[#232938] hover:border-[#364055] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Undo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onCapturePreview}
          disabled={isBusy}
          title="Захопити 2×2 превʼю сцени"
          aria-label="2×2 Превʼю"
          className="w-8 h-8 rounded-lg bg-[#1A1F29] border border-[#262C3A] text-[#CBD3E1] hover:text-white hover:bg-[#232938] hover:border-[#364055] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePin}
          aria-pressed={alwaysOnTop}
          title={
            alwaysOnTop
              ? 'Відкріпити вікно (Alt+P)'
              : 'Поверх усіх вікон (Alt+P)'
          }
          aria-label="Поверх усіх вікон"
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
          title="Розгорнути панель (Alt+H)"
          aria-label="Розгорнути"
          className="w-8 h-8 rounded-lg bg-[#1A1F29] border border-[#262C3A] text-[#CBD3E1] hover:text-white hover:bg-[#232938] hover:border-[#364055] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
};
