import React, { useId, useMemo, useState } from 'react';
import { BarChart3, Layers, TrendingDown, Zap } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { BridgeEvent, BridgeToolName } from '../../types';

interface TokenAnalyticsViewProps {
  events: BridgeEvent[];
  macroSavings: number;
  dryRun: boolean;
}

interface ChartPoint {
  index: number;
  id: string;
  label: string;
  timestamp: string;
  tool: BridgeToolName | 'baseline';
  summary: string;
  stepSpent: number;
  stepSaved: number;
  cumulativeSpent: number;
  cumulativeSaved: number;
  dryRun: boolean;
}

interface ToolBreakdownRow {
  tool: BridgeToolName;
  calls: number;
  spentTokens: number;
  savedTokens: number;
}

const SVG_WIDTH = 720;
const SVG_HEIGHT = 204;
const PAD_LEFT = 46;
const PAD_RIGHT = 18;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;
const PLOT_WIDTH = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

function extractSavedTokensFromEvent(event: BridgeEvent): number {
  if (event.tool !== 'run_macro' || event.dryRun) {
    return 0;
  }
  const match = event.summary.match(/(?:saved|зекономлено)\s*~(\d+)/i);
  if (!match) return 0;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function buildPolylinePoints(coords: Array<{ x: number; y: number }>): string {
  return coords.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
}

function buildAreaPath(
  coords: Array<{ x: number; y: number }>,
  baselineY: number
): string {
  if (coords.length === 0) return '';
  const first = coords[0];
  const last = coords[coords.length - 1];
  const segments = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  return `${segments} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

export const TokenAnalyticsView: React.FC<TokenAnalyticsViewProps> = ({
  events,
  macroSavings,
  dryRun,
}) => {
  const { locale, t } = useI18n();
  const numberLocale = locale === 'en' ? 'en-US' : 'uk-UA';
  const uid = useId().replace(/:/g, '');
  const savedGradId = `saved_grad_${uid}`;
  const spentGradId = `spent_grad_${uid}`;

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const {
    chartPoints,
    totalSpentTokens,
    macroRunsCount,
    avgSavedPerMacro,
    savingsSharePercent,
    toolBreakdown,
    maxToolVolume,
  } = useMemo(() => {
    const chronological = [...events].sort((a, b) => a.createdAt - b.createdAt);

    let eventSavedSum = 0;
    let totalSpent = 0;
    let macroRuns = 0;
    const toolMap = new Map<BridgeToolName, ToolBreakdownRow>();

    const perEventSaved = chronological.map((evt) => {
      const saved = extractSavedTokensFromEvent(evt);
      eventSavedSum += saved;
      totalSpent += evt.tokensDelta;
      if (evt.tool === 'run_macro' && !evt.dryRun) {
        macroRuns += 1;
      }

      const existing = toolMap.get(evt.tool) ?? {
        tool: evt.tool,
        calls: 0,
        spentTokens: 0,
        savedTokens: 0,
      };
      existing.calls += 1;
      existing.spentTokens += evt.tokensDelta;
      existing.savedTokens += saved;
      toolMap.set(evt.tool, existing);

      return saved;
    });

    const baselineSaved = Math.max(0, macroSavings - eventSavedSum);
    const points: ChartPoint[] = [];

    if (chronological.length > 0 || macroSavings > 0) {
      points.push({
        index: 0,
        id: 'baseline',
        label: t('analytics.baselineLabel'),
        timestamp: chronological[0]?.timestamp ?? '00:00:00',
        tool: 'baseline',
        summary: '',
        stepSpent: 0,
        stepSaved: baselineSaved,
        cumulativeSpent: 0,
        cumulativeSaved: baselineSaved,
        dryRun: false,
      });
    }

    let runningSpent = 0;
    let runningSaved = baselineSaved;

    chronological.forEach((evt, idx) => {
      const stepSaved = perEventSaved[idx];
      runningSpent += evt.tokensDelta;
      runningSaved += stepSaved;
      points.push({
        index: idx + 1,
        id: evt.id,
        label: `#${idx + 1}`,
        timestamp: evt.timestamp,
        tool: evt.tool,
        summary: evt.summary,
        stepSpent: evt.tokensDelta,
        stepSaved,
        cumulativeSpent: runningSpent,
        cumulativeSaved: runningSaved,
        dryRun: evt.dryRun,
      });
    });

    const totalVolume = macroSavings + totalSpent;
    const sharePercent =
      totalVolume > 0 ? Math.round((macroSavings / totalVolume) * 100) : 0;
    const avgPerMacro =
      macroRuns > 0 ? Math.round(eventSavedSum / macroRuns) : macroSavings;

    const breakdown = Array.from(toolMap.values()).sort(
      (a, b) =>
        b.spentTokens + b.savedTokens - (a.spentTokens + a.savedTokens) ||
        b.calls - a.calls
    );
    const maxVol = breakdown.reduce(
      (max, row) => Math.max(max, row.spentTokens + row.savedTokens),
      1
    );

    return {
      chartPoints: points,
      totalSpentTokens: totalSpent,
      macroRunsCount: macroRuns,
      avgSavedPerMacro: avgPerMacro,
      savingsSharePercent: sharePercent,
      toolBreakdown: breakdown,
      maxToolVolume: maxVol,
    };
  }, [events, macroSavings, t]);

  const yMax = useMemo(() => {
    const rawMax = chartPoints.reduce(
      (max, pt) => Math.max(max, pt.cumulativeSaved, pt.cumulativeSpent),
      0
    );
    if (rawMax <= 0) return 100;
    const step = rawMax <= 200 ? 50 : rawMax <= 800 ? 100 : 250;
    return Math.ceil(rawMax / step) * step;
  }, [chartPoints]);

  const yTicks = useMemo(
    () => [0, 0.33, 0.66, 1].map((ratio) => Math.round(yMax * ratio)),
    [yMax]
  );

  const plotData = useMemo(() => {
    if (chartPoints.length === 0) {
      return {
        savedCoords: [] as Array<{ x: number; y: number; point: ChartPoint }>,
        spentCoords: [] as Array<{ x: number; y: number; point: ChartPoint }>,
      };
    }

    const denom = Math.max(1, chartPoints.length - 1);
    const savedCoords = chartPoints.map((pt, idx) => {
      const x = PAD_LEFT + (idx / denom) * PLOT_WIDTH;
      const y = PAD_TOP + PLOT_HEIGHT - (pt.cumulativeSaved / yMax) * PLOT_HEIGHT;
      return { x, y, point: pt };
    });

    const spentCoords = chartPoints.map((pt, idx) => {
      const x = PAD_LEFT + (idx / denom) * PLOT_WIDTH;
      const y = PAD_TOP + PLOT_HEIGHT - (pt.cumulativeSpent / yMax) * PLOT_HEIGHT;
      return { x, y, point: pt };
    });

    return { savedCoords, spentCoords };
  }, [chartPoints, yMax]);

  const xLabelIndices = useMemo(() => {
    const count = chartPoints.length;
    if (count === 0) return new Set<number>();
    if (count <= 7) {
      return new Set(chartPoints.map((_, i) => i));
    }
    const stride = Math.ceil((count - 1) / 5);
    const indices = new Set<number>([0, count - 1]);
    for (let i = stride; i < count - 1; i += stride) {
      indices.add(i);
    }
    return indices;
  }, [chartPoints]);

  const activePoint =
    hoveredIndex !== null && chartPoints[hoveredIndex]
      ? chartPoints[hoveredIndex]
      : chartPoints.length > 0
        ? chartPoints[chartPoints.length - 1]
        : null;

  const baselineY = PAD_TOP + PLOT_HEIGHT;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#11141B]">
      {/* Main Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5">
        {/* Top KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg bg-[#13161D] border border-[#262C3A] px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] text-[#8C96AA]">
              <span>{t('analytics.kpiSavedLabel')}</span>
              <Zap className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
            </div>
            <div className="mt-1 font-mono tabular-nums text-[17px] font-semibold text-[#22C55E]">
              ~{macroSavings.toLocaleString(numberLocale)} {t('common.tok')}
            </div>
            <div className="mt-0.5 text-[10.5px] text-[#6E788C] truncate">
              {t('analytics.kpiSavedHint')}
            </div>
          </div>

          <div className="rounded-lg bg-[#13161D] border border-[#262C3A] px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] text-[#8C96AA]">
              <span>{t('analytics.kpiSpentLabel')}</span>
              <BarChart3 className="w-3.5 h-3.5 text-[#F5792A]" aria-hidden="true" />
            </div>
            <div className="mt-1 font-mono tabular-nums text-[17px] font-semibold text-[#F5792A]">
              {totalSpentTokens.toLocaleString(numberLocale)} {t('common.tok')}
            </div>
            <div className="mt-0.5 text-[10.5px] text-[#6E788C] truncate">
              {t('analytics.kpiSpentHint', { count: events.length })}
            </div>
          </div>

          <div className="rounded-lg bg-[#13161D] border border-[#262C3A] px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] text-[#8C96AA]">
              <span>{t('analytics.kpiRatioLabel')}</span>
              <TrendingDown className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
            </div>
            <div className="mt-1 font-mono tabular-nums text-[17px] font-semibold text-[#E6EAF2]">
              {savingsSharePercent}%
            </div>
            <div className="mt-0.5 text-[10.5px] text-[#6E788C] truncate">
              {t('analytics.kpiRatioHint')}
            </div>
          </div>

          <div className="rounded-lg bg-[#13161D] border border-[#262C3A] px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] text-[#8C96AA]">
              <span>{t('analytics.kpiMacrosLabel')}</span>
              <Layers className="w-3.5 h-3.5 text-[#A78BFA]" aria-hidden="true" />
            </div>
            <div className="mt-1 font-mono tabular-nums text-[17px] font-semibold text-[#E6EAF2]">
              {macroRunsCount}
            </div>
            <div className="mt-0.5 text-[10.5px] text-[#6E788C] truncate">
              {t('analytics.kpiMacrosHint', {
                avg: avgSavedPerMacro.toLocaleString(numberLocale),
              })}
            </div>
          </div>
        </div>

        {/* Lightweight SVG Cumulative Chart Card */}
        <section className="rounded-lg bg-[#13161D] border border-[#262C3A] overflow-hidden">
          <div className="px-3.5 py-2 border-b border-[#222836] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#E6EAF2]">
              <span>{t('analytics.chartTitle')}</span>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-[#9EA8BC]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm bg-[#22C55E]"
                  aria-hidden="true"
                />
                <span>{t('analytics.legendSaved')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm bg-[#F5792A]"
                  aria-hidden="true"
                />
                <span>{t('analytics.legendSpent')}</span>
              </span>
            </div>
          </div>

          {chartPoints.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-xs font-medium text-[#CBD3E1]">
                {t('analytics.emptyTitle')}
              </p>
              <p className="mt-1 text-[11px] text-[#7E899E] max-w-[380px] mx-auto leading-relaxed">
                {t('analytics.emptyDesc')}
              </p>
            </div>
          ) : (
            <div className="p-3 bg-[#0D1016]">
              {/* Active / Hovered Point Readout Strip */}
              {activePoint && (
                <div className="mb-2 px-2.5 py-1.5 rounded bg-[#13161D] border border-[#222836] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[#E6EAF2] font-semibold">
                      {activePoint.tool === 'baseline'
                        ? t('analytics.baselineLabel')
                        : t('analytics.stepLabel', { index: activePoint.index })}
                    </span>
                    <span className="text-[#6E788C]">{activePoint.timestamp}</span>
                    {activePoint.tool !== 'baseline' && (
                      <span className="px-1.5 py-0.5 rounded bg-[#1A1F29] border border-[#262C3A] text-[#7DD3FC]">
                        {activePoint.tool}
                      </span>
                    )}
                    {activePoint.dryRun && (
                      <span className="text-[#FBBF24]">{t('common.dryRun')}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[#22C55E]">
                      {t('analytics.stepSaved')}{' '}
                      <strong>
                        ~{activePoint.cumulativeSaved.toLocaleString(numberLocale)}{' '}
                        {t('common.tok')}
                      </strong>
                      {activePoint.stepSaved > 0 && (
                        <span className="text-[#6EE7B7]">
                          {' '}
                          (+{activePoint.stepSaved})
                        </span>
                      )}
                    </span>
                    <span className="text-[#F5792A]">
                      {t('analytics.stepDelta')}{' '}
                      <strong>
                        {activePoint.cumulativeSpent.toLocaleString(numberLocale)}{' '}
                        {t('common.tok')}
                      </strong>
                      {activePoint.stepSpent > 0 && (
                        <span className="text-[#FDBA74]">
                          {' '}
                          (+{activePoint.stepSpent})
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              )}

              <svg
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                role="img"
                aria-label={t('analytics.chartAria')}
                className="w-full h-auto block select-none"
                onMouseLeave={() => setHoveredIndex(null)}
              >
                <defs>
                  <linearGradient id={savedGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22C55E" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#22C55E" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id={spentGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F5792A" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#F5792A" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {/* Horizontal Grid Lines & Y-Axis Labels */}
                {yTicks.map((val, idx) => {
                  const y = PAD_TOP + PLOT_HEIGHT - (val / yMax) * PLOT_HEIGHT;
                  return (
                    <g key={`${val}_${idx}`}>
                      <line
                        x1={PAD_LEFT}
                        y1={y}
                        x2={SVG_WIDTH - PAD_RIGHT}
                        y2={y}
                        stroke={idx === 0 ? '#2C3445' : '#1E2432'}
                        strokeWidth={1}
                        strokeDasharray={idx === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={PAD_LEFT - 7}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="#6E788C"
                        fontSize="10"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Area Fills */}
                <path
                  d={buildAreaPath(plotData.spentCoords, baselineY)}
                  fill={`url(#${spentGradId})`}
                />
                <path
                  d={buildAreaPath(plotData.savedCoords, baselineY)}
                  fill={`url(#${savedGradId})`}
                />

                {/* Series Lines */}
                <polyline
                  fill="none"
                  stroke="#F5792A"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={buildPolylinePoints(plotData.spentCoords)}
                />
                <polyline
                  fill="none"
                  stroke="#22C55E"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={buildPolylinePoints(plotData.savedCoords)}
                />

                {/* Active Hover Guide Line */}
                {hoveredIndex !== null && plotData.savedCoords[hoveredIndex] && (
                  <line
                    x1={plotData.savedCoords[hoveredIndex].x}
                    y1={PAD_TOP}
                    x2={plotData.savedCoords[hoveredIndex].x}
                    y2={baselineY}
                    stroke="#3B455B"
                    strokeWidth={1}
                    strokeDasharray="2 2"
                  />
                )}

                {/* X-Axis Labels */}
                {plotData.savedCoords.map((coord, idx) =>
                  xLabelIndices.has(idx) ? (
                    <text
                      key={`xlab_${coord.point.id}`}
                      x={coord.x}
                      y={SVG_HEIGHT - 8}
                      textAnchor="middle"
                      fill="#6E788C"
                      fontSize="10"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {coord.point.label}
                    </text>
                  ) : null
                )}

                {/* Interactive Data Points */}
                {plotData.savedCoords.map((savedPt, idx) => {
                  const spentPt = plotData.spentCoords[idx];
                  const isActive = activePoint?.index === savedPt.point.index;
                  return (
                    <g
                      key={savedPt.point.id}
                      tabIndex={0}
                      role="button"
                      aria-label={`${savedPt.point.label} · ${savedPt.point.tool} · ${savedPt.point.cumulativeSaved} ${t('common.tok')}`}
                      className="cursor-pointer focus:outline-none"
                      onMouseEnter={() => setHoveredIndex(idx)}
                      onFocus={() => setHoveredIndex(idx)}
                    >
                      <rect
                        x={savedPt.x - 10}
                        y={PAD_TOP}
                        width={20}
                        height={PLOT_HEIGHT}
                        fill="transparent"
                      />
                      <circle
                        cx={spentPt.x}
                        cy={spentPt.y}
                        r={isActive ? 4 : 2.5}
                        fill="#F5792A"
                        stroke="#0D1016"
                        strokeWidth={1.5}
                      />
                      <circle
                        cx={savedPt.x}
                        cy={savedPt.y}
                        r={isActive ? 4.5 : 3}
                        fill="#22C55E"
                        stroke="#0D1016"
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </section>

        {/* Compact Breakdown by BridgeEvent Tool */}
        <section className="rounded-lg bg-[#13161D] border border-[#262C3A] overflow-hidden">
          <div className="px-3.5 py-2 border-b border-[#222836] flex items-center justify-between text-xs">
            <span className="font-medium text-[#E6EAF2]">
              {t('analytics.breakdownTitle')}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-[#7E899E]">
              {events.length}
            </span>
          </div>

          {toolBreakdown.length === 0 ? (
            <div className="px-3.5 py-4 text-xs text-[#7E899E]">
              {t('analytics.breakdownEmpty')}
            </div>
          ) : (
            <div className="divide-y divide-[#1E2330]">
              {toolBreakdown.map((row) => {
                const spentWidth = Math.round(
                  (row.spentTokens / maxToolVolume) * 100
                );
                const savedWidth = Math.round(
                  (row.savedTokens / maxToolVolume) * 100
                );
                return (
                  <div
                    key={row.tool}
                    className="px-3.5 py-2 flex items-center gap-3 text-xs"
                  >
                    <div className="w-[100px] shrink-0 font-mono text-[11.5px] font-medium text-[#7DD3FC] truncate">
                      {row.tool}
                    </div>

                    <div className="w-[68px] shrink-0 font-mono tabular-nums text-[11px] text-[#8C96AA]">
                      {t('analytics.breakdownCalls', { count: row.calls })}
                    </div>

                    <svg
                      viewBox="0 0 100 8"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      className="flex-1 h-2 rounded-full bg-[#0D1016] border border-[#1E2432] overflow-hidden"
                    >
                      {savedWidth > 0 && (
                        <rect
                          x={0}
                          y={0}
                          width={savedWidth}
                          height={8}
                          fill="#22C55E"
                        />
                      )}
                      {spentWidth > 0 && (
                        <rect
                          x={savedWidth}
                          y={0}
                          width={spentWidth}
                          height={8}
                          fill="#F5792A"
                        />
                      )}
                    </svg>

                    <div className="w-[156px] shrink-0 text-right font-mono tabular-nums text-[11px]">
                      {row.savedTokens > 0 && (
                        <span className="text-[#22C55E] mr-2">
                          +{row.savedTokens.toLocaleString(numberLocale)}{' '}
                          {t('common.tok')}
                        </span>
                      )}
                      <span className="text-[#CBD3E1]">
                        {row.spentTokens.toLocaleString(numberLocale)}{' '}
                        {t('common.tok')}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Metrics Strip */}
      <footer className="px-4 py-2 bg-[#101319] border-t border-[#262C3A] flex flex-wrap items-center justify-between gap-2 text-[11.5px] shrink-0">
        <div className="flex items-center gap-2 text-[#9EA8BC] font-mono tabular-nums flex-wrap">
          <span className="font-sans font-medium text-[#E6EAF2]">
            {t('analytics.footerLabel')}
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            ·
          </span>
          <span>
            {t('analytics.footerSaved')}{' '}
            <strong className="font-medium text-[#22C55E]">
              ~{macroSavings.toLocaleString(numberLocale)} {t('common.tok')}
            </strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('analytics.footerSpent')}{' '}
            <strong className="font-medium text-[#F5792A]">
              {totalSpentTokens.toLocaleString(numberLocale)} {t('common.tok')}
            </strong>
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('analytics.footerEvents')}{' '}
            <strong className="font-medium text-[#E6EAF2]">{events.length}</strong>
          </span>
        </div>

        {dryRun && (
          <div className="text-[11px] font-medium text-[#F59E0B]">
            {t('common.dryRunActive')}
          </div>
        )}
      </footer>
    </div>
  );
};
