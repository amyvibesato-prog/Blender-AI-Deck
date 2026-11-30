import React from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { ToastItem, ToastVariant } from '../../types';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const VARIANT_STYLES: Record<
  ToastVariant,
  { icon: React.ReactNode; border: string; iconColor: string }
> = {
  success: {
    icon: <CheckCircle2 className="w-4 h-4" />,
    border: 'border-[#22C55E]/35',
    iconColor: 'text-[#22C55E]',
  },
  error: {
    icon: <AlertCircle className="w-4 h-4" />,
    border: 'border-[#EF4444]/40',
    iconColor: 'text-[#EF4444]',
  },
  warning: {
    icon: <TriangleAlert className="w-4 h-4" />,
    border: 'border-[#F59E0B]/40',
    iconColor: 'text-[#F59E0B]',
  },
  info: {
    icon: <Info className="w-4 h-4" />,
    border: 'border-[#262C3A]',
    iconColor: 'text-[#F5792A]',
  },
};

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  const { t } = useI18n();

  if (toasts.length === 0) return null;

  return createPortal(
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[330px] max-w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant];
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-lg bg-[#161A23] border ${style.border} px-3 py-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.55)]`}
          >
            <span className={`mt-0.5 shrink-0 ${style.iconColor}`}>
              {style.icon}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[#F1F4F9] leading-snug">
                {toast.title}
              </div>
              {toast.description && (
                <div className="mt-0.5 text-[11px] text-[#8F9BB0] leading-snug">
                  {toast.description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label={t('common.closeNotification')}
              className="p-0.5 rounded text-[#758096] hover:text-[#E6EAF2] transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>,
    document.body
  );
};
