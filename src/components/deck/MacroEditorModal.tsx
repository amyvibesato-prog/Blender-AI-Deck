import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Terminal, X } from 'lucide-react';
import type { DeckMacro, MacroCategory } from '../../types';
import { CustomSelect, type CustomSelectOption } from '../ui/CustomSelect';

export interface MacroFormPayload {
  id?: string;
  name: string;
  description: string;
  category: MacroCategory;
  estimatedSavedTokens: number;
  code: string;
}

interface MacroEditorModalProps {
  isOpen: boolean;
  initialMacro: DeckMacro | null;
  onSave: (payload: MacroFormPayload) => void;
  onCancel: () => void;
}

const CATEGORY_OPTIONS: CustomSelectOption<MacroCategory>[] = [
  { value: 'custom', label: 'Власні' },
  { value: 'lighting', label: 'Світло' },
  { value: 'geometry', label: 'Геометрія' },
  { value: 'scene', label: 'Сцена' },
  { value: 'render', label: 'Рендер' },
];

export const MacroEditorModal: React.FC<MacroEditorModalProps> = ({
  isOpen,
  initialMacro,
  onSave,
  onCancel,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<MacroCategory>('custom');
  const [description, setDescription] = useState('');
  const [savedTokens, setSavedTokens] = useState('150');
  const [code, setCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialMacro) {
      setName(initialMacro.name);
      setCategory(initialMacro.category);
      setDescription(initialMacro.description);
      setSavedTokens(String(initialMacro.estimatedSavedTokens));
      setCode(initialMacro.code);
    } else {
      setName('');
      setCategory('custom');
      setDescription('');
      setSavedTokens('150');
      setCode(
        `from blender_mcp import bl_kit\n\n# Короткий Python-скрипт для Blender 4.2+\n`
      );
    }
    setErrorMessage(null);
  }, [isOpen, initialMacro]);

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

  const isEditing = Boolean(initialMacro && !initialMacro.isBuiltIn);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedCode = code.trim();
    const parsedTokens = Math.max(0, Math.min(5000, Math.round(Number(savedTokens) || 0)));

    if (!trimmedName) {
      setErrorMessage('Вкажіть назву макроса.');
      return;
    }
    if (!trimmedCode) {
      setErrorMessage('Додайте Python-код (bl_kit / bpy) для виконання.');
      return;
    }

    onSave({
      id: isEditing ? initialMacro?.id : undefined,
      name: trimmedName,
      description:
        description.trim() || 'Користувацький макрос для швидкої дії у Blender.',
      category,
      estimatedSavedTokens: parsedTokens || 120,
      code: trimmedCode,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="macro-editor-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-[520px] rounded-xl bg-[#13161D] border border-[#2A3142] shadow-[0_24px_60px_rgba(0,0,0,0.75)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#262C3A]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#F5792A]/15 text-[#F5792A] flex items-center justify-center shrink-0">
              <Terminal className="w-4 h-4" />
            </div>
            <h2
              id="macro-editor-title"
              className="text-sm font-semibold text-[#F1F4F9] truncate"
            >
              {isEditing ? 'Редагувати макрос' : 'Новий власний макрос'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Закрити редактор"
            className="p-1 rounded-md text-[#7E899E] hover:text-[#E6EAF2] hover:bg-[#1A1F29] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="p-4 space-y-3 max-h-[72vh] overflow-y-auto">
            {errorMessage && (
              <div className="rounded-md bg-[#EF4444]/12 border border-[#EF4444]/35 px-3 py-2 text-xs text-[#FCA5A5]">
                {errorMessage}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="macro-name-input"
                  className="block text-[11px] font-medium text-[#9EA8BC] mb-1"
                >
                  Назва
                </label>
                <input
                  id="macro-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setErrorMessage(null);
                  }}
                  placeholder="Напр., Швидкий рендер-пресет AgX"
                  maxLength={70}
                  className="w-full h-8 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs text-[#E6EAF2] placeholder:text-[#667085] focus:outline-none focus:border-[#F5792A]/70"
                />
              </div>

              <div>
                <span className="block text-[11px] font-medium text-[#9EA8BC] mb-1">
                  Категорія
                </span>
                <CustomSelect<MacroCategory>
                  value={category}
                  options={CATEGORY_OPTIONS}
                  onChange={setCategory}
                  ariaLabel="Категорія макроса"
                  className="w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="macro-desc-input"
                  className="block text-[11px] font-medium text-[#9EA8BC] mb-1"
                >
                  Короткий опис
                </label>
                <input
                  id="macro-desc-input"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Що саме виконує макрос у сцені Blender..."
                  maxLength={140}
                  className="w-full h-8 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs text-[#E6EAF2] placeholder:text-[#667085] focus:outline-none focus:border-[#F5792A]/70"
                />
              </div>

              <div>
                <label
                  htmlFor="macro-tokens-input"
                  className="block text-[11px] font-medium text-[#9EA8BC] mb-1"
                >
                  Економія (tok)
                </label>
                <input
                  id="macro-tokens-input"
                  type="number"
                  min={0}
                  max={5000}
                  step={10}
                  value={savedTokens}
                  onChange={(e) => setSavedTokens(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] font-mono tabular-nums text-xs text-[#E6EAF2] focus:outline-none focus:border-[#F5792A]/70"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="macro-code-textarea"
                  className="text-[11px] font-medium text-[#9EA8BC]"
                >
                  Код Python (bl_kit / bpy)
                </label>
                <span className="font-mono text-[10.5px] text-[#6E788C]">
                  0 LLM tok при запуску
                </span>
              </div>
              <textarea
                id="macro-code-textarea"
                rows={7}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setErrorMessage(null);
                }}
                spellCheck={false}
                placeholder="from blender_mcp import bl_kit&#10;..."
                className="w-full p-2.5 rounded-md bg-[#0D1016] border border-[#262C3A] font-mono text-xs leading-relaxed text-[#DCE2EE] placeholder:text-[#5B657A] focus:outline-none focus:border-[#F5792A]/70 resize-y"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 px-4 py-3 bg-[#101319] border-t border-[#262C3A]">
            <button
              type="button"
              onClick={onCancel}
              className="h-8 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#CBD3E1] hover:bg-[#222836] hover:text-white transition-colors cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              className="h-8 px-3.5 rounded-md bg-[#F5792A] text-[#0B0D11] text-xs font-semibold hover:bg-[#FF883E] transition-colors cursor-pointer"
            >
              {isEditing ? 'Зберегти зміни' : 'Створити макрос'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
