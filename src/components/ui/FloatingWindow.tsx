import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { HudRect, WindowRect } from '../../types';

export const DECK_DEFAULT_WIDTH = 840;
export const DECK_DEFAULT_HEIGHT = 620;
const DECK_MIN_WIDTH = 600;
const DECK_MIN_HEIGHT = 440;

export const HUD_DEFAULT_WIDTH = 620;
const HUD_MIN_WIDTH = 420;
const HUD_MAX_WIDTH = 980;
const HUD_APPROX_HEIGHT = 60;

const EDGE_MARGIN = 8;

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const CURSOR_BY_DIR: Record<ResizeDir, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
};

export function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    target.closest(
      'button, input, textarea, select, a, [role="button"], [role="switch"], [role="tab"], [role="combobox"], [role="listbox"], [data-no-drag="true"]'
    ) !== null
  );
}

function getViewportSize(): { vw: number; vh: number } {
  if (typeof window === 'undefined') {
    return { vw: 1280, vh: 800 };
  }
  return { vw: window.innerWidth, vh: window.innerHeight };
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function clampDeckRect(raw?: WindowRect): WindowRect {
  const { vw, vh } = getViewportSize();
  const maxW = Math.max(320, vw - EDGE_MARGIN * 2);
  const maxH = Math.max(300, vh - EDGE_MARGIN * 2);
  const minW = Math.min(DECK_MIN_WIDTH, maxW);
  const minH = Math.min(DECK_MIN_HEIGHT, maxH);

  if (!raw) {
    const width = clamp(DECK_DEFAULT_WIDTH, minW, maxW);
    const height = clamp(DECK_DEFAULT_HEIGHT, minH, maxH);
    return {
      x: Math.max(EDGE_MARGIN, Math.round((vw - width) / 2)),
      y: Math.max(EDGE_MARGIN, Math.round((vh - height) / 2 - 12)),
      width,
      height,
    };
  }

  const width = Math.round(clamp(raw.width, minW, maxW));
  const height = Math.round(clamp(raw.height, minH, maxH));
  const x = Math.round(
    clamp(raw.x, EDGE_MARGIN, Math.max(EDGE_MARGIN, vw - width - EDGE_MARGIN))
  );
  const y = Math.round(
    clamp(raw.y, EDGE_MARGIN, Math.max(EDGE_MARGIN, vh - height - EDGE_MARGIN))
  );
  return { x, y, width, height };
}

function clampHudRect(raw?: HudRect): HudRect {
  const { vw, vh } = getViewportSize();
  const maxW = Math.max(320, Math.min(HUD_MAX_WIDTH, vw - EDGE_MARGIN * 2));
  const minW = Math.min(HUD_MIN_WIDTH, maxW);

  if (!raw) {
    const width = clamp(HUD_DEFAULT_WIDTH, minW, maxW);
    return {
      x: Math.max(EDGE_MARGIN, Math.round((vw - width) / 2)),
      y: Math.max(EDGE_MARGIN, Math.round((vh - HUD_APPROX_HEIGHT) / 2)),
      width,
    };
  }

  const width = Math.round(clamp(raw.width, minW, maxW));
  const x = Math.round(
    clamp(raw.x, EDGE_MARGIN, Math.max(EDGE_MARGIN, vw - width - EDGE_MARGIN))
  );
  const y = Math.round(
    clamp(
      raw.y,
      EDGE_MARGIN,
      Math.max(EDGE_MARGIN, vh - HUD_APPROX_HEIGHT - EDGE_MARGIN)
    )
  );
  return { x, y, width };
}

export interface FloatingWindowRenderControls {
  onDragStart: (event: React.PointerEvent<HTMLElement>) => void;
  onResetLayout: () => void;
  isDragging: boolean;
}

interface FloatingWindowProps {
  mode: 'deck' | 'hud';
  ariaLabel: string;
  resizeAriaLabel: string;
  savedDeckRect?: WindowRect;
  savedHudRect?: HudRect;
  onCommitDeckRect: (rect: WindowRect | undefined) => void;
  onCommitHudRect: (rect: HudRect | undefined) => void;
  children: (controls: FloatingWindowRenderControls) => React.ReactNode;
}

export const FloatingWindow: React.FC<FloatingWindowProps> = ({
  mode,
  ariaLabel,
  resizeAriaLabel,
  savedDeckRect,
  savedHudRect,
  onCommitDeckRect,
  onCommitHudRect,
  children,
}) => {
  const [deckRect, setDeckRect] = useState<WindowRect>(() =>
    clampDeckRect(savedDeckRect)
  );
  const [hudRect, setHudRect] = useState<HudRect>(() =>
    clampHudRect(savedHudRect)
  );
  const [interaction, setInteraction] = useState<'none' | 'drag' | 'resize'>(
    'none'
  );

  const deckRectRef = useRef<WindowRect>(deckRect);
  const hudRectRef = useRef<HudRect>(hudRect);
  const containerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    deckRectRef.current = deckRect;
  }, [deckRect]);

  useEffect(() => {
    hudRectRef.current = hudRect;
  }, [hudRect]);

  // Sync from hydrated / reset settings
  useEffect(() => {
    const next = clampDeckRect(savedDeckRect);
    deckRectRef.current = next;
    setDeckRect(next);
  }, [
    savedDeckRect?.x,
    savedDeckRect?.y,
    savedDeckRect?.width,
    savedDeckRect?.height,
    savedDeckRect === undefined,
  ]);

  useEffect(() => {
    const next = clampHudRect(savedHudRect);
    hudRectRef.current = next;
    setHudRect(next);
  }, [
    savedHudRect?.x,
    savedHudRect?.y,
    savedHudRect?.width,
    savedHudRect === undefined,
  ]);

  // Keep floating windows inside viewport bounds when browser window resizes
  useEffect(() => {
    const handleViewportResize = () => {
      setDeckRect((prev) => {
        const clamped = clampDeckRect(prev);
        deckRectRef.current = clamped;
        return clamped;
      });
      setHudRect((prev) => {
        const clamped = clampHudRect(prev);
        hudRectRef.current = clamped;
        return clamped;
      });
    };

    window.addEventListener('resize', handleViewportResize);
    return () => window.removeEventListener('resize', handleViewportResize);
  }, []);

  const handleResetLayout = useCallback(() => {
    if (mode === 'deck') {
      const centered = clampDeckRect(undefined);
      deckRectRef.current = centered;
      setDeckRect(centered);
      onCommitDeckRect(undefined);
    } else {
      const centered = clampHudRect(undefined);
      hudRectRef.current = centered;
      setHudRect(centered);
      onCommitHudRect(undefined);
    }
  }, [mode, onCommitDeckRect, onCommitHudRect]);

  const handleDragStart = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      if (isInteractiveTarget(event.target)) return;

      event.preventDefault();
      const startClientX = event.clientX;
      const startClientY = event.clientY;
      const { vw, vh } = getViewportSize();

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';
      setInteraction('drag');

      if (mode === 'deck') {
        const start = { ...deckRectRef.current };
        let moved = false;

        const onPointerMove = (moveEvent: PointerEvent) => {
          const dx = moveEvent.clientX - startClientX;
          const dy = moveEvent.clientY - startClientY;
          if (!moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
          moved = true;

          const nextX = Math.round(
            clamp(
              start.x + dx,
              EDGE_MARGIN,
              Math.max(EDGE_MARGIN, vw - start.width - EDGE_MARGIN)
            )
          );
          const nextY = Math.round(
            clamp(
              start.y + dy,
              EDGE_MARGIN,
              Math.max(EDGE_MARGIN, vh - start.height - EDGE_MARGIN)
            )
          );
          const nextRect: WindowRect = { ...start, x: nextX, y: nextY };
          deckRectRef.current = nextRect;
          setDeckRect(nextRect);
        };

        const cleanup = () => {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', cleanup);
          window.removeEventListener('pointercancel', cleanup);
          document.body.style.userSelect = prevUserSelect;
          document.body.style.cursor = prevCursor;
          setInteraction('none');
          if (moved) {
            onCommitDeckRect(deckRectRef.current);
          }
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', cleanup);
        window.addEventListener('pointercancel', cleanup);
      } else {
        const start = { ...hudRectRef.current };
        const hudHeight =
          containerRef.current?.getBoundingClientRect().height ??
          HUD_APPROX_HEIGHT;
        let moved = false;

        const onPointerMove = (moveEvent: PointerEvent) => {
          const dx = moveEvent.clientX - startClientX;
          const dy = moveEvent.clientY - startClientY;
          if (!moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
          moved = true;

          const nextX = Math.round(
            clamp(
              start.x + dx,
              EDGE_MARGIN,
              Math.max(EDGE_MARGIN, vw - start.width - EDGE_MARGIN)
            )
          );
          const nextY = Math.round(
            clamp(
              start.y + dy,
              EDGE_MARGIN,
              Math.max(EDGE_MARGIN, vh - hudHeight - EDGE_MARGIN)
            )
          );
          const nextRect: HudRect = { ...start, x: nextX, y: nextY };
          hudRectRef.current = nextRect;
          setHudRect(nextRect);
        };

        const cleanup = () => {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', cleanup);
          window.removeEventListener('pointercancel', cleanup);
          document.body.style.userSelect = prevUserSelect;
          document.body.style.cursor = prevCursor;
          setInteraction('none');
          if (moved) {
            onCommitHudRect(hudRectRef.current);
          }
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', cleanup);
        window.addEventListener('pointercancel', cleanup);
      }
    },
    [mode, onCommitDeckRect, onCommitHudRect]
  );

  const handleResizeStart = useCallback(
    (dir: ResizeDir) => (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const startClientX = event.clientX;
      const startClientY = event.clientY;
      const { vw, vh } = getViewportSize();

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = CURSOR_BY_DIR[dir];
      setInteraction('resize');

      if (mode === 'deck') {
        const start = { ...deckRectRef.current };
        const startRight = start.x + start.width;
        const startBottom = start.y + start.height;
        const maxW = Math.max(320, vw - EDGE_MARGIN * 2);
        const maxH = Math.max(300, vh - EDGE_MARGIN * 2);
        const minW = Math.min(DECK_MIN_WIDTH, maxW);
        const minH = Math.min(DECK_MIN_HEIGHT, maxH);

        const onPointerMove = (moveEvent: PointerEvent) => {
          const dx = moveEvent.clientX - startClientX;
          const dy = moveEvent.clientY - startClientY;

          let nextX = start.x;
          let nextY = start.y;
          let nextW = start.width;
          let nextH = start.height;

          if (dir.includes('e')) {
            const availW = Math.max(minW, vw - EDGE_MARGIN - start.x);
            nextW = Math.round(clamp(start.width + dx, minW, availW));
          }
          if (dir.includes('w')) {
            const availW = Math.max(minW, startRight - EDGE_MARGIN);
            nextW = Math.round(clamp(start.width - dx, minW, availW));
            nextX = startRight - nextW;
          }
          if (dir.includes('s')) {
            const availH = Math.max(minH, vh - EDGE_MARGIN - start.y);
            nextH = Math.round(clamp(start.height + dy, minH, availH));
          }
          if (dir.includes('n')) {
            const availH = Math.max(minH, startBottom - EDGE_MARGIN);
            nextH = Math.round(clamp(start.height - dy, minH, availH));
            nextY = startBottom - nextH;
          }

          const nextRect: WindowRect = {
            x: nextX,
            y: nextY,
            width: nextW,
            height: nextH,
          };
          deckRectRef.current = nextRect;
          setDeckRect(nextRect);
        };

        const cleanup = () => {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', cleanup);
          window.removeEventListener('pointercancel', cleanup);
          document.body.style.userSelect = prevUserSelect;
          document.body.style.cursor = prevCursor;
          setInteraction('none');
          onCommitDeckRect(deckRectRef.current);
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', cleanup);
        window.addEventListener('pointercancel', cleanup);
      } else {
        const start = { ...hudRectRef.current };
        const startRight = start.x + start.width;
        const maxW = Math.max(320, Math.min(HUD_MAX_WIDTH, vw - EDGE_MARGIN * 2));
        const minW = Math.min(HUD_MIN_WIDTH, maxW);

        const onPointerMove = (moveEvent: PointerEvent) => {
          const dx = moveEvent.clientX - startClientX;
          let nextX = start.x;
          let nextW = start.width;

          if (dir === 'e') {
            const availW = Math.max(
              minW,
              Math.min(maxW, vw - EDGE_MARGIN - start.x)
            );
            nextW = Math.round(clamp(start.width + dx, minW, availW));
          } else if (dir === 'w') {
            const availW = Math.max(
              minW,
              Math.min(maxW, startRight - EDGE_MARGIN)
            );
            nextW = Math.round(clamp(start.width - dx, minW, availW));
            nextX = startRight - nextW;
          }

          const nextRect: HudRect = {
            x: nextX,
            y: start.y,
            width: nextW,
          };
          hudRectRef.current = nextRect;
          setHudRect(nextRect);
        };

        const cleanup = () => {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', cleanup);
          window.removeEventListener('pointercancel', cleanup);
          document.body.style.userSelect = prevUserSelect;
          document.body.style.cursor = prevCursor;
          setInteraction('none');
          onCommitHudRect(hudRectRef.current);
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', cleanup);
        window.addEventListener('pointercancel', cleanup);
      }
    },
    [mode, onCommitDeckRect, onCommitHudRect]
  );

  const isDesktop =
    typeof window !== 'undefined' &&
    Boolean(window.blenderDeckDesktop?.isDesktopApp);

  if (isDesktop) {
    return (
      <section
        aria-label={ariaLabel}
        className="w-screen h-screen bg-[#13161D] border border-[#262C3A] flex flex-col overflow-hidden"
      >
        {children({
          onDragStart: () => {},
          onResetLayout: () => {
            void window.blenderDeckDesktop?.resetWindowBounds(mode);
          },
          isDragging: false,
        })}
      </section>
    );
  }

  if (mode === 'hud') {
    return (
      <section
        ref={containerRef}
        aria-label={ariaLabel}
        style={{
          left: `${hudRect.x}px`,
          top: `${hudRect.y}px`,
          width: `${hudRect.width}px`,
        }}
        className={`fixed z-20 rounded-xl shadow-[0_18px_48px_rgba(0,0,0,0.65)] ${
          interaction !== 'none'
            ? 'ring-1 ring-[#F5792A]/50'
            : ''
        }`}
      >
        {children({
          onDragStart: handleDragStart,
          onResetLayout: handleResetLayout,
          isDragging: interaction === 'drag',
        })}

        {/* Left & Right horizontal resize edges for Compact HUD */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={resizeAriaLabel}
          onPointerDown={handleResizeStart('w')}
          className="absolute -left-1 top-1.5 bottom-1.5 w-2 cursor-ew-resize z-30"
        />
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={resizeAriaLabel}
          onPointerDown={handleResizeStart('e')}
          className="absolute -right-1 top-1.5 bottom-1.5 w-2 cursor-ew-resize z-30"
        />
      </section>
    );
  }

  return (
    <section
      ref={containerRef}
      aria-label={ariaLabel}
      style={{
        left: `${deckRect.x}px`,
        top: `${deckRect.y}px`,
        width: `${deckRect.width}px`,
        height: `${deckRect.height}px`,
      }}
      className={`fixed z-20 rounded-xl bg-[#13161D] border shadow-[0_24px_64px_rgba(0,0,0,0.72)] flex flex-col ${
        interaction !== 'none'
          ? 'border-[#F5792A]/55'
          : 'border-[#262C3A]'
      }`}
    >
      {/* Clipped inner window frame */}
      <div className="flex-1 min-h-0 flex flex-col rounded-xl overflow-hidden">
        {children({
          onDragStart: handleDragStart,
          onResetLayout: handleResetLayout,
          isDragging: interaction === 'drag',
        })}
      </div>

      {/* 4 Edge resize handles */}
      <div
        aria-label={resizeAriaLabel}
        onPointerDown={handleResizeStart('n')}
        className="absolute -top-1 left-3 right-3 h-2 cursor-ns-resize z-30"
      />
      <div
        aria-label={resizeAriaLabel}
        onPointerDown={handleResizeStart('s')}
        className="absolute -bottom-1 left-3 right-3 h-2 cursor-ns-resize z-30"
      />
      <div
        aria-label={resizeAriaLabel}
        onPointerDown={handleResizeStart('w')}
        className="absolute -left-1 top-3 bottom-3 w-2 cursor-ew-resize z-30"
      />
      <div
        aria-label={resizeAriaLabel}
        onPointerDown={handleResizeStart('e')}
        className="absolute -right-1 top-3 bottom-3 w-2 cursor-ew-resize z-30"
      />

      {/* 4 Corner resize handles */}
      <div
        aria-label={resizeAriaLabel}
        onPointerDown={handleResizeStart('nw')}
        className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 cursor-nwse-resize z-40"
      />
      <div
        aria-label={resizeAriaLabel}
        onPointerDown={handleResizeStart('ne')}
        className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 cursor-nesw-resize z-40"
      />
      <div
        aria-label={resizeAriaLabel}
        onPointerDown={handleResizeStart('sw')}
        className="absolute -bottom-1.5 -left-1.5 w-3.5 h-3.5 cursor-nesw-resize z-40"
      />
      <div
        aria-label={resizeAriaLabel}
        onPointerDown={handleResizeStart('se')}
        className="absolute -bottom-1 -right-1 w-4 h-4 cursor-nwse-resize z-40 flex items-end justify-end p-1 group"
      >
        <svg
          width="8"
          height="8"
          viewBox="0 0 8 8"
          aria-hidden="true"
          className="text-[#4B5568] group-hover:text-[#F5792A] transition-colors pointer-events-none"
        >
          <path
            d="M7 1L1 7M7 4.5L4.5 7"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </section>
  );
};
