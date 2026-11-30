import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  CopyPlus,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  BL_KIT_CHEATSHEET_TOKENS,
  BL_KIT_SIGNATURES,
  BL_KIT_SYSTEM_CHEATSHEET,
} from '../../data/blKitCatalog';
import { useI18n } from '../../i18n/I18nContext';
import type { TranslationKey } from '../../i18n/types';
import type { DeckMacro, MacroCategory } from '../../types';
import { CustomSelect, type CustomSelectOption } from '../ui/CustomSelect';

type MacrosSubView = 'macros' | 'cheatsheet';
type MacroCategoryFilter = 'all' | MacroCategory;

interface MacrosViewProps {
  macros: DeckMacro[];
  totalSavedTokens: number;
  runningMacroId: string | null;
  dryRun: boolean;
  isBusy: boolean;
  onRunMacro: (macro: DeckMacro) => void;
  onOpenNewMacro: () => void;
  onEditMacro: (macro: DeckMacro) => void;
  onDuplicateMacro: (macro: DeckMacro) => void;
  onRequestDeleteMacro: (macro: DeckMacro) => void;
  onCopyText: (text: string, title: string, description?: string) => void;
}

const CATEGORY_META: Record<
  MacroCategory,
  { labelKey: TranslationKey; textClass: string }
> = {
  lighting: { labelKey: 'macros.catLighting', textClass: 'text-[#FCD34D]' },
  geometry: { labelKey: 'macros.catGeometry', textClass: 'text-[#7DD3FC]' },
  scene: { labelKey: 'macros.catScene', textClass: 'text-[#6EE7B7]' },
  render: { labelKey: 'macros.catRender', textClass: 'text-[#C4B5FD]' },
  custom: { labelKey: 'macros.catCustomBadge', textClass: 'text-[#F5792A]' },
};

const BL_KIT_SIG_DESC_KEYS: Record<string, TranslationKey> = {
  clear_col: 'blKitSigs.clear_col',
  make_mat: 'blKitSigs.make_mat',
  add_mesh: 'blKitSigs.add_mesh',
  bevel_smooth: 'blKitSigs.bevel_smooth',
  setup_three_point: 'blKitSigs.setup_three_point',
  set_cam: 'blKitSigs.set_cam',
  scene_digest: 'blKitSigs.scene_digest',
  preview_2x2: 'blKitSigs.preview_2x2',
};

export const MacrosView: React.FC<MacrosViewProps> = ({
  macros,
  totalSavedTokens,
  runningMacroId,
  dryRun,
  isBusy,
  onRunMacro,
  onOpenNewMacro,
  onEditMacro,
  onDuplicateMacro,
  onRequestDeleteMacro,
  onCopyText,
}) => {
  const { locale, t } = useI18n();
  const [subView, setSubView] = useState<MacrosSubView>('macros');
  const [categoryFilter, setCategoryFilter] =
    useState<MacroCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCodeIds, setExpandedCodeIds] = useState<string[]>([]);
  const [cheatsheetPreviewOpen, setCheatsheetPreviewOpen] = useState(false);
  const numberLocale = locale === 'en' ? 'en-US' : 'uk-UA';

  const categoryFilterOptions = useMemo<CustomSelectOption<MacroCategoryFilter>[]>(
    () => [
      { value: 'all', label: t('macros.catAll') },
      { value: 'lighting', label: t('macros.catLighting') },
      { value: 'geometry', label: t('macros.catGeometry') },
      { value: 'scene', label: t('macros.catScene') },
      { value: 'render', label: t('macros.catRender') },
      { value: 'custom', label: t('macros.catCustom') },
    ],
    [t]
  );

  const filteredMacros = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return macros.filter((macro) => {
      if (categoryFilter === 'custom') {
        if (macro.isBuiltIn && macro.category !== 'custom') return false;
      } else if (categoryFilter !== 'all' && macro.category !== categoryFilter) {
        return false;
      }

      if (!query) return true;
      const haystack = `${macro.name} ${macro.description} ${macro.code}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [macros, categoryFilter, searchQuery]);

  const customCount = useMemo(
    () => macros.filter((m) => !m.isBuiltIn).length,
    [macros]
  );

  const toggleCodePreview = (id: string) => {
    setExpandedCodeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Top Sub-View Bar */}
      <div className="px-4 py-2 bg-[#101319] border-b border-[#262C3A] flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Segmented switcher: Quick Macros | bl_kit Cheatsheet */}
        <div
          role="group"
          aria-label={t('macros.subViewAria')}
          className="inline-flex items-center p-0.5 rounded-md bg-[#161A23] border border-[#262C3A]"
        >
          <button
            type="button"
            aria-pressed={subView === 'macros'}
            onClick={() => setSubView('macros')}
            className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'macros'
                ? 'bg-[#232A38] text-[#F5792A]'
                : 'text-[#8C96AA] hover:text-[#E6EAF2]'
            }`}
          >
            <Zap className="w-3 h-3" />
            <span>{t('macros.subMacros')}</span>
          </button>

          <button
            type="button"
            aria-pressed={subView === 'cheatsheet'}
            onClick={() => setSubView('cheatsheet')}
            className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'cheatsheet'
                ? 'bg-[#232A38] text-[#F5792A]'
                : 'text-[#8C96AA] hover:text-[#E6EAF2]'
            }`}
          >
            <BookOpen className="w-3 h-3" />
            <span>{t('macros.subCheatsheet')}</span>
          </button>
        </div>

        {/* Cumulative zero-token savings status */}
        <div className="flex items-center gap-2 font-mono tabular-nums text-[11.5px]">
          <span className="text-[#22C55E] font-medium">
            {t('macros.savingsHeader', {
              tokens: totalSavedTokens.toLocaleString(numberLocale),
            })}
          </span>
        </div>
      </div>

      {subView === 'macros' ? (
        <div className="flex-1 min-h-0 flex flex-col bg-[#11141B] overflow-hidden">
          {/* Sub-view A Toolbar */}
          <div className="px-4 py-2 border-b border-[#222836] bg-[#13161D]/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[220px]">
              <CustomSelect<MacroCategoryFilter>
                value={categoryFilter}
                options={categoryFilterOptions}
                onChange={setCategoryFilter}
                ariaLabel={t('macros.catFilterAria')}
                size="sm"
                className="w-[140px]"
              />

              <div className="relative flex-1 max-w-[230px] min-w-[140px]">
                <Search
                  className="w-3.5 h-3.5 text-[#6E788C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={t('macros.searchPlaceholder')}
                  aria-label={t('macros.searchAria')}
                  className="w-full h-7 pl-8 pr-7 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs text-[#E6EAF2] placeholder:text-[#6E788C] focus:outline-none focus:border-[#F5792A]/70 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('macros.clearSearchAria')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-[#7E899E] hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenNewMacro}
              className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-[#F5792A] text-[#0B0D11] text-xs font-semibold hover:bg-[#FF883E] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('macros.newMacro')}</span>
            </button>
          </div>

          {/* Macro Cards Grid (2 columns on desktop, responsive) */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4">
            {filteredMacros.length === 0 ? (
              <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-6 py-8">
                <p className="text-xs font-medium text-[#CBD3E1]">
                  {t('macros.emptyTitle')}
                </p>
                <p className="mt-1 text-[11px] text-[#7E899E] max-w-[320px] leading-relaxed">
                  {t('macros.emptyDesc')}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter('all');
                      setSearchQuery('');
                    }}
                    className="h-7 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#CBD3E1] hover:text-white transition-colors cursor-pointer"
                  >
                    {t('macros.resetFilters')}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenNewMacro}
                    className="h-7 px-3 rounded-md bg-[#F5792A] text-[#0B0D11] text-xs font-semibold hover:bg-[#FF883E] transition-colors cursor-pointer"
                  >
                    + {t('macros.newMacro')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredMacros.map((macro) => {
                  const categoryMeta = CATEGORY_META[macro.category];
                  const isCodeExpanded = expandedCodeIds.includes(macro.id);
                  const isRunningThis = runningMacroId === macro.id;

                  return (
                    <article
                      key={macro.id}
                      className="rounded-lg bg-[#13161D] border border-[#262C3A] hover:border-[#343D50] transition-colors flex flex-col justify-between overflow-hidden"
                    >
                      <div className="p-3">
                        {/* Header row */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-[13px] font-semibold text-[#F1F4F9] leading-snug truncate">
                              {macro.name}
                            </h3>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                              <span className={`font-medium ${categoryMeta.textClass}`}>
                                {t(categoryMeta.labelKey)}
                              </span>
                              <span className="text-[#4B5568]" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[#7E899E]">
                                {macro.isBuiltIn
                                  ? t('macros.builtInBadge')
                                  : t('macros.customBadge')}
                              </span>
                            </div>
                          </div>

                          <div className="text-right font-mono tabular-nums text-[10.5px] shrink-0">
                            <div className="text-[#22C55E] font-semibold">
                              0 {t('common.tok')}
                            </div>
                            <div className="text-[#788399]">
                              {t('macros.tokSaved', {
                                tokens: macro.estimatedSavedTokens,
                              })}
                            </div>
                          </div>
                        </div>

                        <p className="mt-2 text-xs text-[#9EA8BC] leading-relaxed">
                          {macro.description}
                        </p>

                        {/* Collapsible code preview */}
                        {isCodeExpanded && (
                          <pre className="mt-2.5 p-2.5 rounded-md bg-[#0D1016] border border-[#222836] font-mono text-[11px] leading-relaxed text-[#CBD3E1] overflow-x-auto max-h-[140px]">
                            <code>{macro.code}</code>
                          </pre>
                        )}
                      </div>

                      {/* Card footer actions */}
                      <div className="px-3 py-2 bg-[#101319] border-t border-[#222836] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleCodePreview(macro.id)}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded text-[11px] font-medium text-[#8C96AA] hover:text-[#E6EAF2] hover:bg-[#1A1F29] transition-colors cursor-pointer"
                            title={
                              isCodeExpanded
                                ? t('macros.hideCodeTitle')
                                : t('macros.showCodeTitle')
                            }
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            <span>
                              {isCodeExpanded ? t('common.hide') : t('common.code')}
                            </span>
                          </button>

                          {macro.isBuiltIn ? (
                            <button
                              type="button"
                              onClick={() => onDuplicateMacro(macro)}
                              title={t('macros.duplicateTitle')}
                              aria-label={t('macros.duplicateAria', {
                                name: macro.name,
                              })}
                              className="w-7 h-7 rounded flex items-center justify-center text-[#8C96AA] hover:text-[#E6EAF2] hover:bg-[#1A1F29] transition-colors cursor-pointer"
                            >
                              <CopyPlus className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditMacro(macro)}
                                title={t('macros.editTitle')}
                                aria-label={t('macros.editAria', {
                                  name: macro.name,
                                })}
                                className="w-7 h-7 rounded flex items-center justify-center text-[#8C96AA] hover:text-[#E6EAF2] hover:bg-[#1A1F29] transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRequestDeleteMacro(macro)}
                                title={t('macros.deleteTitle')}
                                aria-label={t('macros.deleteAria', {
                                  name: macro.name,
                                })}
                                className="w-7 h-7 rounded flex items-center justify-center text-[#8C96AA] hover:text-[#FCA5A5] hover:bg-[#EF4444]/10 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRunMacro(macro)}
                          title={
                            dryRun
                              ? t('macros.runDryTitle')
                              : t('macros.runLiveTitle')
                          }
                          className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                            dryRun
                              ? 'bg-[#1A1F29] border border-[#F59E0B]/55 text-[#FBBF24] hover:bg-[#232938]'
                              : 'bg-[#1A1F29] border border-[#262C3A] text-[#F1F4F9] hover:border-[#F5792A]/70 hover:bg-[#232A38]'
                          }`}
                        >
                          {isRunningThis ? (
                            <Loader2 className="w-3 h-3 text-[#F5792A] animate-spin" />
                          ) : (
                            <Play className="w-3 h-3 text-[#F5792A]" />
                          )}
                          <span>
                            {isRunningThis
                              ? t('macros.runningBtn')
                              : dryRun
                                ? t('macros.runDryBtn')
                                : t('macros.runBtn')}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Sub-view B — bl_kit Cheatsheet */
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#11141B] p-4 space-y-3">
          {/* Top Cheatsheet Banner */}
          <div className="rounded-lg bg-[#13161D] border border-[#262C3A] p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs">
                  <Sparkles className="w-3.5 h-3.5 text-[#F5792A] shrink-0" />
                  <h2 className="font-semibold text-[#F1F4F9]">
                    {t('macros.cheatsheetTitle')}
                  </h2>
                  <span className="font-mono tabular-nums text-[11px] text-[#22C55E]">
                    ~{BL_KIT_CHEATSHEET_TOKENS} {t('common.tok')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#9EA8BC] leading-relaxed">
                  {t('macros.cheatsheetDescPrefix')}{' '}
                  <code className="font-mono text-[#CBD3E1]">bpy</code>{' '}
                  {t('macros.cheatsheetDescMid')}{' '}
                  <code className="font-mono text-[#CBD3E1]">bl_kit</code>,{' '}
                  <strong className="text-[#E6EAF2] font-medium">60–70%</strong>{' '}
                  {t('macros.cheatsheetDescSuffix')}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCheatsheetPreviewOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#CBD3E1] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>
                    {cheatsheetPreviewOpen
                      ? t('macros.hideText')
                      : t('macros.previewText')}
                  </span>
                  {cheatsheetPreviewOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onCopyText(
                      BL_KIT_SYSTEM_CHEATSHEET,
                      t('macros.copyCheatsheetToast'),
                      t('macros.copyCheatsheetToastDesc', {
                        tokens: BL_KIT_CHEATSHEET_TOKENS,
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-[#F5792A] text-[#0B0D11] text-xs font-semibold hover:bg-[#FF883E] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5792A]/70"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t('macros.copyCheatsheet')}</span>
                </button>
              </div>
            </div>

            {cheatsheetPreviewOpen && (
              <div className="mt-3 rounded-md bg-[#0D1016] border border-[#222836] overflow-hidden">
                <div className="px-3 py-1.5 border-b border-[#1E2432] flex items-center justify-between text-[11px] text-[#7E899E] font-mono tabular-nums">
                  <span>system_prompt_bl_kit.md</span>
                  <span>
                    {BL_KIT_SYSTEM_CHEATSHEET.split('\n').length}{' '}
                    {t('common.linesShort')} · {BL_KIT_SYSTEM_CHEATSHEET.length}{' '}
                    {t('common.charsShort')} · ~{BL_KIT_CHEATSHEET_TOKENS}{' '}
                    {t('common.tok')}
                  </span>
                </div>
                <pre className="p-3 font-mono text-[11px] leading-relaxed text-[#DCE2EE] overflow-x-auto max-h-[210px] whitespace-pre-wrap">
                  {BL_KIT_SYSTEM_CHEATSHEET}
                </pre>
              </div>
            )}
          </div>

          {/* Structured Reference List of BL_KIT_SIGNATURES */}
          <div className="rounded-lg bg-[#13161D] border border-[#262C3A] overflow-hidden">
            <div className="px-3.5 py-2 border-b border-[#222836] flex items-center justify-between text-xs">
              <span className="font-medium text-[#E6EAF2]">
                {t('macros.referenceTitle')}
              </span>
              <span className="font-mono tabular-nums text-[11px] text-[#7E899E]">
                {t('macros.helpersCount', { count: BL_KIT_SIGNATURES.length })}
              </span>
            </div>

            <div className="divide-y divide-[#1E2330]">
              {BL_KIT_SIGNATURES.map((sig) => {
                const descKey = BL_KIT_SIG_DESC_KEYS[sig.name];
                return (
                  <div
                    key={sig.name}
                    className="px-3.5 py-2.5 hover:bg-[#161B25] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <code className="font-mono text-[11.5px] font-medium text-[#7DD3FC] break-all">
                        {sig.signature}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          onCopyText(
                            sig.example,
                            t('macros.copyExampleToast', { name: sig.name }),
                            sig.example
                          )
                        }
                        title={t('macros.copyExampleTitle', { name: sig.name })}
                        aria-label={t('macros.copyExampleTitle', { name: sig.name })}
                        className="p-1 rounded text-[#7E899E] hover:text-white hover:bg-[#232A38] transition-colors shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-[#9EA8BC] leading-snug">
                      {descKey ? t(descKey) : sig.description}
                    </p>
                    <div className="mt-1.5 px-2.5 py-1 rounded bg-[#0D1016] border border-[#1E2432] font-mono text-[11px] text-[#E5B567] overflow-x-auto whitespace-nowrap">
                      {sig.example}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Metrics Strip */}
      <footer className="px-4 py-2 bg-[#101319] border-t border-[#262C3A] flex flex-wrap items-center justify-between gap-2 text-[11.5px] shrink-0">
        <div className="flex items-center gap-2 text-[#9EA8BC] font-mono tabular-nums flex-wrap">
          <span className="font-sans font-medium text-[#E6EAF2]">
            {t('macros.footerLabel')}
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            ·
          </span>
          <span>
            {t('macros.footerTotal')}{' '}
            <strong className="font-medium text-[#E6EAF2]">{macros.length}</strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('macros.footerCustom')}{' '}
            <strong className="font-medium text-[#E6EAF2]">{customCount}</strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('macros.footerSaved')}{' '}
            <strong className="font-medium text-[#22C55E]">
              ~{totalSavedTokens.toLocaleString(numberLocale)} {t('common.tok')}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#7E899E]">
          <span>{t('macros.footerZeroCost')}</span>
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
