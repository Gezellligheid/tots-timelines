"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

const ROW = 44;
const LOOP_ROWS = 180; // minimum spare rows on each side of a looping wheel, more than one fling travels

/**
 * iOS-style snapping wheel. `onChange` fires only for user-driven changes (not the initial positioning).
 * With `loop` it scrolls endlessly: the items are repeated, and whenever the wheel comes to rest it jumps back
 * to the identical row in the middle copy, so the ends are never reached.
 */
export function WheelColumn({ items, index, onChange, dim, loop }: { items: string[]; index: number; onChange: (i: number) => void; dim?: boolean; loop?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touching = useRef(false);
  const ready = useRef(false);
  const len = items.length;
  const side = loop ? Math.ceil(LOOP_ROWS / len) : 0; // copies before and after the middle one
  const home = side * len; // first row of the middle copy

  // Moving the scroll position under a finger would fight the gesture, so wait until it is lifted and momentum ends.
  const recenter = () => {
    clearTimeout(idle.current);
    if (!loop) return;
    idle.current = setTimeout(() => {
      const el = ref.current;
      if (!el || touching.current) return;
      const row = Math.round(el.scrollTop / ROW);
      const target = home + (row % len);
      if (row !== target) el.scrollTop = target * ROW;
    }, 160);
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = (home + index) * ROW;
    const id = setTimeout(() => (ready.current = true), 250);
    return () => {
      clearTimeout(id);
      clearTimeout(idle.current);
      cancelAnimationFrame(raf.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative h-[176px] flex-1">
      <div className={`pointer-events-none absolute inset-x-0 top-[66px] h-11 rounded-full transition-colors duration-500 ${dim ? "bg-line" : "bg-accent"}`} />
      <div
        ref={ref}
        className="relative h-full snap-y snap-mandatory overflow-y-auto overscroll-contain py-[66px]"
        style={{ maskImage: "linear-gradient(transparent, #000 32%, #000 68%, transparent)", WebkitMaskImage: "linear-gradient(transparent, #000 32%, #000 68%, transparent)" }}
        onTouchStart={() => { touching.current = true; clearTimeout(idle.current); }}
        onTouchEnd={() => { touching.current = false; recenter(); }}
        onTouchCancel={() => { touching.current = false; recenter(); }}
        onScroll={(e) => {
          recenter();
          if (!ready.current) return;
          const el = e.currentTarget;
          cancelAnimationFrame(raf.current);
          raf.current = requestAnimationFrame(() => {
            const row = Math.max(0, Math.round(el.scrollTop / ROW));
            const i = loop ? row % len : Math.min(len - 1, row);
            if (i !== index) onChange(i);
          });
        }}
      >
        {Array.from({ length: len * (side * 2 + 1) }, (_, row) => {
          const i = row % len;
          const repeat = row < home || row >= home + len; // repeats are hidden from keyboard and screen readers
          return (
            <button
              key={row}
              type="button"
              tabIndex={repeat ? -1 : undefined}
              aria-hidden={repeat || undefined}
              onClick={() => {
                ready.current = true;
                ref.current?.scrollTo({ top: row * ROW, behavior: "smooth" });
                onChange(i);
              }}
              className={`block h-11 w-full snap-center text-xl font-extrabold tabular-nums transition-opacity ${i === index && !dim ? "" : "opacity-40"}`}
            >
              {items[i]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const RANGE = {
  length: { metric: [30, 100, 50], imperial: [12, 40, 20] },
  head: { metric: [25, 55, 35], imperial: [10, 22, 14] },
} as const;

/** Whole units + tenths wheels (cm or in). Value stays undefined until the user scrolls. */
export function MeasureWheel({ valueCm, onChange, units, kind }: { valueCm?: number; onChange: (cm?: number) => void; units: "metric" | "imperial"; kind: "length" | "head" }) {
  const tc = useTranslations("common");
  const [min, max, def] = RANGE[kind][units];
  const imp = units === "imperial";
  const startVal = valueCm != null ? (imp ? valueCm / 2.54 : valueCm) : def;
  const startInt = Math.min(max, Math.max(min, Math.floor(startVal + 1e-6)));
  const [whole, setWhole] = useState(startInt - min);
  const [tenth, setTenth] = useState(valueCm != null ? Math.min(9, Math.round((startVal - Math.floor(startVal + 1e-6)) * 10)) : 0);
  const [touched, setTouched] = useState(valueCm != null);

  const emit = (w: number, t: number) => {
    const v = min + w + t / 10;
    onChange(imp ? Math.round(v * 2.54 * 10) / 10 : Math.round(v * 10) / 10);
  };
  const ints = Array.from({ length: max - min + 1 }, (_, i) => String(min + i));
  const tenths = Array.from({ length: 10 }, (_, i) => String(i));

  return (
    <div>
      <div className={`flex items-center gap-1 rounded-[28px] bg-surface p-2 shadow-[var(--shadow)] transition-opacity duration-500 ${touched ? "" : "opacity-70"}`}>
        <WheelColumn items={ints} index={whole} dim={!touched} onChange={(i) => { setWhole(i); setTouched(true); emit(i, tenth); }} />
        <span className="pb-1 text-2xl font-extrabold">.</span>
        <WheelColumn items={tenths} index={tenth} dim={!touched} onChange={(i) => { setTenth(i); setTouched(true); emit(whole, i); }} />
        <span className="w-12 text-center text-lg font-bold text-soft">{imp ? "in" : "cm"}</span>
      </div>
      <div className="mt-2 flex h-8 items-center justify-center">
        {touched ? (
          <button type="button" className="text-sm font-bold text-soft underline underline-offset-4" onClick={() => { setTouched(false); onChange(undefined); }}>{tc("clear")}</button>
        ) : (
          <span className="text-sm font-semibold text-soft">{tc("scrollToSet")}</span>
        )}
      </div>
    </div>
  );
}

const TEMP_RANGE = { metric: [34, 42, 37, 0], imperial: [93, 108, 98, 6] } as const; // min, max, default whole, default tenth

/** Whole degrees + tenths wheels (°C or °F). The value is reported in °C, and stays undefined until the user scrolls. */
export function TempWheel({ valueC, onChange, units }: { valueC?: number; onChange: (c?: number) => void; units: "metric" | "imperial" }) {
  const tc = useTranslations("common");
  const [min, max, defWhole, defTenth] = TEMP_RANGE[units];
  const imp = units === "imperial";
  const start = valueC != null ? (imp ? (valueC * 9) / 5 + 32 : valueC) : null;
  const startWhole = start != null ? Math.min(max, Math.max(min, Math.floor(start + 1e-6))) : defWhole;
  const [whole, setWhole] = useState(startWhole - min);
  const [tenth, setTenth] = useState(start != null ? Math.min(9, Math.round((start - Math.floor(start + 1e-6)) * 10)) : defTenth);
  const [touched, setTouched] = useState(valueC != null);

  const emit = (w: number, t: number) => {
    const v = min + w + t / 10;
    const c = imp ? ((v - 32) * 5) / 9 : v;
    onChange(Math.round(c * 10) / 10);
  };
  const ints = Array.from({ length: max - min + 1 }, (_, i) => String(min + i));
  const tenths = Array.from({ length: 10 }, (_, i) => String(i));

  return (
    <div>
      <div className={`flex items-center gap-1 rounded-[28px] bg-surface p-2 shadow-[var(--shadow)] transition-opacity duration-500 ${touched ? "" : "opacity-70"}`}>
        <WheelColumn items={ints} index={whole} dim={!touched} onChange={(i) => { setWhole(i); setTouched(true); emit(i, tenth); }} />
        <span className="pb-1 text-2xl font-extrabold">.</span>
        <WheelColumn items={tenths} index={tenth} dim={!touched} onChange={(i) => { setTenth(i); setTouched(true); emit(whole, i); }} />
        <span className="w-12 text-center text-lg font-bold text-soft">{imp ? "°F" : "°C"}</span>
      </div>
      <div className="mt-2 flex h-8 items-center justify-center">
        {touched ? (
          <button type="button" className="text-sm font-bold text-soft underline underline-offset-4" onClick={() => { setTouched(false); onChange(undefined); }}>{tc("clear")}</button>
        ) : (
          <span className="text-sm font-semibold text-soft">{tc("scrollToSet")}</span>
        )}
      </div>
    </div>
  );
}
