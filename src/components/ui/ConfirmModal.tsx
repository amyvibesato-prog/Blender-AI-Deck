import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = true,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();
  const resolvedCancelLabel = cancelLabel ?? t('common.cancel');

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-[390px] rounded-xl bg-[#13161D] border border-[#2A3142] shadow-[0_24px_60px_rgba(0,0,0,0.72)] overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 border-b border-[#262C3A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                danger
                  ? 'bg-[#EF4444]/15 text-[#EF4444]'
                  : 'bg-[#F5792A]/15 text-[#F5792A]'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h2
              id="confirm-modal-title"
              className="text-sm font-semibold text-[#F1F4F9] truncate"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('common.closeWindow')}
            className="p-1 rounded-md text-[#7E899E] hover:text-[#E6EAF2] hover:bg-[#1A1F29] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3.5 text-xs leading-relaxed text-[#A7B1C4]">
          {description}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 bg-[#101319] border-t border-[#262C3A]">
          <button
            type="button"
            onClick={onCancel}
            className="h-8 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#CBD3E1] hover:bg-[#222836] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {resolvedCancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`h-8 px-3.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              danger
                ? 'bg-[#EF4444] text-white hover:bg-[#DC2626]'
                : 'bg-[#F5792A] text-[#0B0D11] hover:bg-[#FF883E]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
