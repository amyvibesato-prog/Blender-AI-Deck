import React from 'react';
import { History, Layers, Network, Terminal } from 'lucide-react';
import type { DeckTab } from '../../types';

interface PlaceholderViewProps {
  tab: Exclude<DeckTab, 'feed'>;
}

interface StageSpec {
  stageLabel: string;
  title: string;
  summary: string;
  icon: React.ReactNode;
  plannedItems: string[];
}

const STAGE_SPECS: Record<Exclude<DeckTab, 'feed'>, StageSpec> = {
  context: {
    stageLabel: 'Етап 2',
    title: 'Контекст сцени',
    summary:
      'Компактний зріз активної сцени Blender для швидкої передачі в LLM без зайвих токенів.',
    icon: <Layers className="w-5 h-5 text-[#F5792A]" />,
    plannedItems: [
      'Дерево обʼєктів і колекцій із габаритами (bounding boxes) та активними матеріалами.',
      'Калькулятор токенів дайджесту та швидке копіювання контексту для промпту.',
      'Вибіркові фільтри: лише виділені обʼєкти, камери або джерела світла.',
    ],
  },
  history: {
    stageLabel: 'Етап 3',
    title: 'Історія та контрольні точки',
    summary:
      'Часова шкала кроків AI із безпечним відкатом і порівнянням змін у сцені.',
    icon: <History className="w-5 h-5 text-[#F5792A]" />,
    plannedItems: [
      'Іменовані знімки (checkpoints) перед кожним пакетом змін від LLM.',
      'Вибірковий відкат до будь-якої ревізії сцени та повторне виконання кроку.',
      'Перегляд дифу: які обʼєкти та модифікатори було додано чи змінено.',
    ],
  },
  macros: {
    stageLabel: 'Етап 4',
    title: 'Макроси та шаблони bl_kit',
    summary:
      'Бібліотека перевірених одно-клікових Python-дій для типових операцій у Blender.',
    icon: <Terminal className="w-5 h-5 text-[#F5792A]" />,
    plannedItems: [
      'Швидкі пресети: 3-точкове світло, чисті фаски Bevel, базові PBR-матеріали.',
      'Збереження вдалих кроків із «Потоку» у власну локальну бібліотеку макросів.',
      'Параметризація та запуск із підтримкою режиму Dry Run.',
    ],
  },
  bridge: {
    stageLabel: 'Етап 5',
    title: 'Міст MCP та WebSocket',
    summary:
      'Налаштування реального локального зʼєднання з аддоном Blender через ws://127.0.0.1:8765.',
    icon: <Network className="w-5 h-5 text-[#F5792A]" />,
    plannedItems: [
      'Конфігурація адреси WebSocket, інтервалу автоперепідключення та таймаутів виконання.',
      'Перевірка сумісності версії Blender API та діагностика каналу звʼязку.',
      'Підготовка до пакування в Electron-утиліту поверх вікон Windows.',
    ],
  },
};

export const PlaceholderView: React.FC<PlaceholderViewProps> = ({ tab }) => {
  const spec = STAGE_SPECS[tab];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-6 flex items-center justify-center bg-[#11141B]">
      <div className="w-full max-w-[540px] rounded-xl bg-[#13161D] border border-[#262C3A] p-6">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-[#1A1F29] border border-[#262C3A] flex items-center justify-center shrink-0">
            {spec.icon}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#F5792A]">
              {spec.stageLabel} · Заплановано
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-[#F1F4F9]">
              {spec.title}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9EA8BC]">
              {spec.summary}
            </p>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-[#262C3A]">
          <div className="text-xs font-medium text-[#CBD3E1] mb-2.5">
            Що зʼявиться на цьому етапі:
          </div>
          <ul className="space-y-2 text-xs text-[#9EA8BC]">
            {spec.plannedItems.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                <span className="font-mono text-[#F5792A] shrink-0">
                  0{idx + 1}.
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
