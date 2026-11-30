import React, { useMemo } from 'react';
import { GripVertical, Minimize2, Pin, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { Locale, TranslationKey } from '../../i18n/types';
import type { BridgeMode, DeckTab } from '../../types';
import { BrandLogo } from '../ui/BrandLogo';
import { CustomSelect, type CustomSelectOption } from '../ui/CustomSelect';
import { isInteractiveTarget } from '../ui/FloatingWindow';

interface DeckHeaderProps {
  bridgeMode: BridgeMode;
  dryRun: boolean;
  alwaysOnTop: boolean;
  activeTab: DeckTab;
  isDragging?: boolean;
  onBridgeModeChange: (mode: BridgeMode) => void;
  onToggleDryRun: () => void;
  onTogglePin: () => void;
  onCollapseToHud: () => void;
  onTabChange: (tab: DeckTab) => void;
  onDragStart?: (event: React.PointerEvent<HTMLElement>) => void;
  onResetWindow?: () => void;
}

const TAB_KEYS: { id: DeckTab; labelKey: TranslationKey }[] = [
  { id: 'feed', labelKey: 'header.tabFeed' },
  { id: 'context', labelKey: 'header.tabContext' },
  { id: 'history', labelKey: 'header.tabHistory' },
  { id: 'macros', labelKey: 'header.tabMacros' },
  { id: 'analytics', labelKey: 'header.tabAnalytics' },
  { id: 'bridge', labelKey: 'header.tabBridge' },
];

const LOCALE_OPTIONS: { value: Locale; label: string }[] = [
  { value: 'uk', label: 'UA' },
  { value: 'en', label: 'EN' },
];

export const DeckHeader: React.FC<DeckHeaderProps> = ({
  bridgeMode,
  dryRun,
  alwaysOnTop,
  activeTab,
  isDragging = false,
  onBridgeModeChange,
  onToggleDryRun,
  onTogglePin,
  onCollapseToHud,
  onTabChange,
  onDragStart,
  onResetWindow,
}) => {
  const { locale, setLocale, t } = useI18n();

  const bridgeOptions = useMemo<CustomSelectOption<BridgeMode>[]>(
    () => [
      {
        value: 'mock',
        label: t('header.mockLabel'),
        description: t('header.mockDesc'),
      },
      {
        value: 'websocket',
        label: t('header.wsLabel'),
        description: t('header.wsDesc'),
      },
    ],
    [t]
  );

  return (
    <header className="bg-[#13161D] border-b border-[#262C3A] shrink-0">
      {/* Top utility bar (draggable window titlebar) */}
      <div
        onPointerDown={onDragStart}
        onDoubleClick={(event) => {
          if (!isInteractiveTarget(event.target)) {
            onResetWindow?.();
          }
        }}
        title={t('header.dragWindowTitle')}
        className={`app-drag-region px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* Brand */}
        <div className="flex items-center gap-2 shrink-0">
          <GripVertical
            className="w-3.5 h-3.5 text-[#4B5568] shrink-0"
            aria-hidden="true"
          />
          <BrandLogo className="w-6 h-6 shrink-0" />
          <h1 className="text-[15px] font-semibold tracking-tight text-[#F3F5F9] whitespace-nowrap">
            Blender AI Deck
          </h1>
        </div>

        {/* Right controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <CustomSelect<BridgeMode>
            value={bridgeMode}
            options={bridgeOptions}
            onChange={onBridgeModeChange}
            ariaLabel={t('header.bridgeAriaLabel')}
            className="w-[136px]"
          />

          {/* Dry Run toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={dryRun}
            onClick={onToggleDryRun}
            title={t('header.dryRunTitle')}
            className="inline-flex items-center gap-2 h-8 px-2 rounded-md hover:bg-[#1A1F29] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 whitespace-nowrap shrink-0"
          >
            <span
              className={`relative inline-flex w-8 h-4.5 items-center rounded-full transition-colors ${
                dryRun ? 'bg-[#F59E0B]' : 'bg-[#2A3142]'
              }`}
            >
              <span
                className={`inline-block w-3.5 h-3.5 rounded-full bg-white shadow-sm transform transition-transform duration-150 ${
                  dryRun ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </span>
            <span
              className={`text-xs font-medium ${
                dryRun ? 'text-[#FBBF24]' : 'text-[#CBD3E1]'
              }`}
            >
              {t('common.dryRun')}
            </span>
          </button>

          {/* Compact UA / EN segmented pill switcher */}
          <div
            role="group"
            aria-label={t('header.langSwitcherAria')}
            className="inline-flex items-center h-8 p-0.5 rounded-md bg-[#1A1F29] border border-[#262C3A] shrink-0"
          >
            {LOCALE_OPTIONS.map((item) => {
              const active = locale === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLocale(item.value)}
                  className={`h-6.5 px-2 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#262E3F] text-[#F5792A]'
                      : 'text-[#8C96AA] hover:text-[#E6EAF2]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Pin icon toggle button matching Compact HUD style */}
          <button
            type="button"
            onClick={onTogglePin}
            aria-pressed={alwaysOnTop}
            title={alwaysOnTop ? t('header.pinTitleOn') : t('header.pinTitleOff')}
            aria-label={t('header.pinAria')}
            className={`w-8 h-8 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70 ${
              alwaysOnTop
                ? 'bg-[#F5792A] border-[#F5792A] text-[#0B0D11] hover:bg-[#FF883E]'
                : 'bg-[#1A1F29] border-[#262C3A] text-[#CBD3E1] hover:text-white hover:bg-[#222836] hover:border-[#364055]'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-5 bg-[#262C3A]" aria-hidden="true" />

          <button
            type="button"
            onClick={onCollapseToHud}
            title={t('header.collapseHudTitle')}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#232938] hover:border-[#3A4459] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70"
          >
            <Minimize2 className="w-3.5 h-3.5 text-[#9EA8BC]" />
            <span>{t('header.collapseHud')}</span>
          </button>

          {typeof window !== 'undefined' && window.blenderDeckDesktop?.isDesktopApp && (
            <button
              type="button"
              onClick={() => void window.blenderDeckDesktop?.minimizeToTray()}
              title={locale === 'en' ? 'Hide to Tray' : 'Сховати в трей'}
              aria-label={locale === 'en' ? 'Hide to Tray' : 'Сховати в трей'}
              className="w-8 h-8 rounded-md bg-[#1A1F29] border border-[#262C3A] text-[#9EA8BC] hover:text-white hover:bg-[#222836] hover:border-[#364055] flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Navigation tabs */}
      <nav
        aria-label={t('header.navAriaLabel')}
        className="px-4 flex items-center gap-5 overflow-x-auto"
      >
        {TAB_KEYS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`relative py-2 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-white ${
                isActive
                  ? 'text-[#F5792A]'
                  : 'text-[#8C96AA] hover:text-[#D9DFE9]'
              }`}
            >
              {t(tab.labelKey)}
              {isActive && (
                <span
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#F5792A] rounded-t"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
