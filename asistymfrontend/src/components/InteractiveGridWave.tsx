import { useEffect, useRef } from "react";

type PointerState = {
  active: boolean;
  locked: boolean;
  x: number;
  y: number;
};

const GREEN = "rgba(165, 237, 143, 0.28)";
const CUBE_SIZE = 7;
const CUBE_GAP = 3;
const ROW_SPREAD = 4.8;
const CONTENT_GAP_CELLS = 4;
const MAX_REACH_RATIO = 0.7;
const PEAK_REACH_RATIO = 0.68;

function scheduleIdle(callback: () => void): () => void {
  const idleWindow = window as Window & {
    requestIdleCallback?: (task: () => void, options?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };

  if (idleWindow.requestIdleCallback) {
    const handle = idleWindow.requestIdleCallback(callback, { timeout: 900 });
    return () => idleWindow.cancelIdleCallback?.(handle);
  }

  const handle = window.setTimeout(callback, 0);
  return () => window.clearTimeout(handle);
}

function roundedSquare(context: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const radius = Math.max(2, size * 0.18);
  context.beginPath();
  context.roundRect(x, y, size, size, radius);
  context.fill();
}

export default function InteractiveGridWave() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const card = element?.parentElement;
    if (!element || !card) return;

    const context = element.getContext("2d");
    if (!context) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const pointer: PointerState = { active: false, locked: false, x: 0, y: 0 };
    let width = 0;
    let height = 0;
    let rows = 0;
    let columns = 0;
    let offsetY = 0;
    let time = 0;
    let animationFrame = 0;
    let rowLengths: number[] = [];
    let stopped = false;

    const step = CUBE_SIZE + CUBE_GAP;

    const contentRightEdge = () => {
      const cardRect = card.getBoundingClientRect();
      const contentSelectors = [
        ".hero-wordmark",
        ".slogan",
        ".hero-actions > .button",
        ".discovery-slot > .text-link",
        ".enterprise-button",
        ".hero-caption",
      ];
      return contentSelectors.reduce((rightEdge, selector) => {
        const content = card.querySelector<HTMLElement>(selector);
        if (!content) return rightEdge;
        return Math.max(rightEdge, content.getBoundingClientRect().right - cardRect.left);
      }, 0);
    };

    const resize = () => {
      const rect = card.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const devicePixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      element.width = Math.floor(width * devicePixelRatio);
      element.height = Math.floor(height * devicePixelRatio);
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);

      rows = Math.max(1, Math.floor((height - CUBE_GAP) / step));
      columns = Math.ceil(width / step);
      offsetY = Math.round((height - (rows * step - CUBE_GAP)) / 2);
      rowLengths = Array.from({ length: rows }, (_, index) => rowLengths[index] || 0);
    };

    const setPointer = (event: PointerEvent) => {
      const rect = card.getBoundingClientRect();
      pointer.x = Math.max(0, Math.min(width, event.clientX - rect.left));
      pointer.y = Math.max(0, Math.min(height, event.clientY - rect.top));
      pointer.active = true;
    };

    const clearPointer = () => {
      pointer.active = false;
    };

    const toggleWave = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("a, button, input, textarea, select")) return;
      pointer.locked = !pointer.locked;
    };

    const draw = () => {
      if (stopped) return;
      time += 0.022;
      const minimumGridX = Math.min(width, contentRightEdge() + CONTENT_GAP_CELLS * step);
      const rightPadding = CUBE_GAP * 2;
      const availableColumns = Math.max(0, Math.floor((width - rightPadding - minimumGridX) / step));
      const maximumColumns = availableColumns === 0 ? 0 : Math.max(1, Math.floor(availableColumns * MAX_REACH_RATIO));
      const peakColumns = maximumColumns * PEAK_REACH_RATIO;
      const cursorRow = (pointer.y - offsetY) / step - 0.5;
      const twoSigmaSquared = 2 * ROW_SPREAD * ROW_SPREAD;

      for (let row = 0; row < rows; row++) {
        const distance = row - cursorRow;
        const gaussian = Math.exp(-(distance * distance) / twoSigmaSquared);
        const cursorTarget = pointer.active && !pointer.locked
          ? Math.min(peakColumns, Math.max(0, (width - pointer.x) / step)) * gaussian
          : 0;
        const rowRatio = row / Math.max(1, rows - 1);
        const waveA = Math.sin(time * 1.4 + rowRatio * Math.PI * 3) * 0.5 + 0.5;
        const waveB = Math.sin(time * 0.7 - rowRatio * Math.PI * 2) * 0.5 + 0.5;
        const idleTarget = peakColumns * (0.18 + 0.56 * Math.pow(waveA * 0.65 + waveB * 0.35, 1.35));
        const target = reducedMotion
          ? peakColumns * 0.2
          : (pointer.active && !pointer.locked ? cursorTarget : idleTarget);
        const difference = target - rowLengths[row];
        rowLengths[row] += difference * (difference > 0 ? 0.24 : 0.12);
      }

      context.clearRect(0, 0, width, height);
      context.fillStyle = GREEN;
      for (let row = 0; row < rows; row++) {
        const y = offsetY + row * step;
        const activeCount = Math.min(maximumColumns, Math.round(rowLengths[row]));
        for (let column = 0; column < activeCount; column++) {
          const x = width - rightPadding - (column + 1) * step + CUBE_GAP;
          if (x < minimumGridX) break;
          roundedSquare(context, x, y, CUBE_SIZE);
        }
      }

      if (!reducedMotion) animationFrame = window.requestAnimationFrame(draw);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(card);
    card.addEventListener("pointermove", setPointer, { passive: true });
    card.addEventListener("pointerleave", clearPointer, { passive: true });
    card.addEventListener("click", toggleWave);

    const cancelIdle = scheduleIdle(() => {
      resize();
      draw();
    });

    return () => {
      stopped = true;
      cancelIdle();
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      card.removeEventListener("pointermove", setPointer);
      card.removeEventListener("pointerleave", clearPointer);
      card.removeEventListener("click", toggleWave);
    };
  }, []);

  return <canvas ref={canvas} className="home-hero-grid-wave" aria-hidden="true" />;
}
