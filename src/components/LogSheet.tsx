"use client";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { motion, AnimatePresence } from "framer-motion";
import { Sheet, Chip, PhotoImage } from "./ui";
import { Icon } from "./Icon";
import { ChoiceCard, LengthInput, Stepper, WeightInput } from "./forms";
import { useApp } from "@/providers/Providers";
import { addEvent, removeEvent, updateEvent } from "@/lib/data";
import { queuePhotoForLater, uploadPhoto } from "@/lib/media";
import { isOnline } from "@/lib/net";
import { MILESTONES } from "@/lib/milestones";
import { TakePhotoButton } from "./CameraSheet";
import { TempWheel } from "./Wheel";
import { Toggle } from "./Toggle";
import { fmtTemp, tempStatus } from "@/lib/temp";
import { TYPE_META } from "@/lib/meta";
import { DateTimeField } from "./DatePicker";
import { MIN, fmtAgo } from "@/lib/stats";
import { mlToOz } from "@/lib/units";
import { loadGrowth, ageMonths, percentileOf, sexKey, zScore, type GrowthMetric } from "@/lib/growth";
import type { EventData, EventDoc, EventType } from "@/lib/types";

type Method = NonNullable<EventData["method"]>;

export function LogSheet({ type, origin, onClose }: { type: EventType | null; origin: { x: number; y: number } | null; onClose: () => void }) {
  // keep last type mounted while the closing mask animation plays
  const [shown, setShown] = useState<EventType>("feed");
  useEffect(() => {
    if (type) setShown(type);
  }, [type]);
  return (
    <Sheet open={!!type} onClose={onClose} origin={origin} title={shown}>
      {type && <Body key={type} type={type} onClose={onClose} />}
    </Sheet>
  );
}

/** The same form as logging, filled in with an existing entry. Saving replaces it. */
export function EditSheet({ event, onClose, onSaved }: { event: EventDoc | null; onClose: () => void; onSaved?: (e: EventDoc) => void }) {
  const [shown, setShown] = useState<EventDoc | null>(null);
  useEffect(() => {
    if (event) setShown(event);
  }, [event]);
  return (
    <Sheet open={!!event} onClose={onClose} title={shown?.type}>
      {event && <Body key={event.id} type={event.type} edit={event} onClose={onClose} onSaved={onSaved} />}
    </Sheet>
  );
}

function Body({ type, onClose, edit, onSaved }: { type: EventType; onClose: () => void; edit?: EventDoc; onSaved?: (e: EventDoc) => void }) {
  const t = useTranslations("log");
  const tc = useTranslations("common");
  const tm = useTranslations("moments");
  const { baby, userDoc, toast, moments, events } = useApp();
  const units = userDoc?.units ?? "metric";
  const meta = TYPE_META[type];
  const [when, setWhen] = useState(() => edit?.start ?? Date.now());
  const [touched, setTouched] = useState(false);
  const [quick, setQuick] = useState<number | null>(edit ? null : 0); // which time shortcut is selected (0 = now), null = custom time
  const [note, setNote] = useState(edit?.note ?? "");

  // "same as last time": the most recent bottle and diaper
  const lastBottle = useMemo(() => events.filter((e) => e.type === "feed" && e.data.method === "bottle" && e.data.ml).sort((a, b) => b.start - a.start)[0], [events]);
  const lastDiaper = useMemo(() => events.filter((e) => e.type === "diaper" && e.data.kind).sort((a, b) => b.start - a.start)[0], [events]);

  // feed
  const methods: Method[] = useMemo(() => {
    switch (baby?.feedingType) {
      case "breast": return ["breast", "pump", "bottle"];
      case "bottle": return ["bottle"];
      case "solids": return ["solid", "bottle", "breast"];
      default: return ["breast", "bottle", "pump"];
    }
  }, [baby?.feedingType]);
  const [method, setMethod] = useState<Method>(edit?.data.method ?? methods[0]);
  // breast: suggest the side opposite to the last one
  const lastSide = useMemo(
    () => events.filter((e) => e.type === "feed" && e.data.method === "breast" && (e.data.side === "left" || e.data.side === "right")).sort((a, b) => b.start - a.start)[0]?.data.side as "left" | "right" | undefined,
    [events],
  );
  const suggestedSide: "left" | "right" = lastSide === "left" ? "right" : "left";
  const [side, setSide] = useState<"left" | "right" | "both">(edit?.data.side ?? suggestedSide);
  const [ml, setMl] = useState(edit?.data.ml ?? lastBottle?.data.ml ?? 90);
  const [milk, setMilk] = useState<"breast" | "formula">(edit?.data.milk ?? lastBottle?.data.milk ?? (baby?.feedingType === "bottle" ? "formula" : "breast"));
  const [food, setFood] = useState(edit?.data.food ?? "");
  // a breast feed whose timer is still running keeps running; otherwise the duration can be changed
  const running = !!edit && edit.type === "feed" && edit.data.method === "breast" && edit.end == null;
  const [dur, setDur] = useState(edit?.end ? Math.min(90, Math.max(1, Math.round((edit.end - edit.start) / MIN))) : 15);

  // sleep
  const hour = new Date().getHours();
  const [kind, setKind] = useState<"nap" | "night">(edit?.data.kind === "nap" || edit?.data.kind === "night" ? edit.data.kind : hour >= 19 || hour < 6 ? "night" : "nap");
  const [sleepEnd, setSleepEnd] = useState<number | null>(edit?.end ?? null);

  // diaper
  const [dkind, setDkind] = useState<"wet" | "dirty" | "mixed" | null>((edit?.data.kind as "wet" | "dirty" | "mixed" | undefined) ?? null);
  const [stool, setStool] = useState<string | undefined>(edit?.data.color);

  // growth
  const [wG, setWG] = useState<number | undefined>(edit?.data.weightG);
  const [lCm, setLCm] = useState<number | undefined>(edit?.data.lengthCm);
  const [hCm, setHCm] = useState<number | undefined>(edit?.data.headCm);
  const [pcts, setPcts] = useState<Partial<Record<GrowthMetric, number>>>({});

  // temperature
  const [tempC, setTempC] = useState<number | undefined>(edit?.data.tempC);
  const [tempMethod, setTempMethod] = useState<"forehead" | "ear" | "armpit" | "rectal">(edit?.data.tempMethod ?? "forehead");

  // moment
  const [mmode, setMmode] = useState<"milestone" | "memory">(edit?.data.kind === "memory" ? "memory" : "milestone");
  const [msKey, setMsKey] = useState<string | null>(edit?.data.milestone ?? null);
  const [mTitle, setMTitle] = useState(edit?.data.title ?? "");
  const [showAll, setShowAll] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(!!edit?.data.shared);
  const [keepPhoto, setKeepPhoto] = useState(!!edit?.photoKey || !!edit?.photoPending); // the photo already on the entry
  const sorted = useMemo(() => {
    const done = new Set(moments.filter((m) => m.id !== edit?.id).map((m) => m.data.milestone).filter(Boolean));
    const age = baby ? ageMonths(baby.birthDate, Date.now(), baby.gestationWeeks) : 0;
    return MILESTONES.filter((m) => !done.has(m.key)).sort((a, b) => Math.abs(a.month - age) - Math.abs(b.month - age));
  }, [moments, baby, edit?.id]);
  const suggestions = showAll ? sorted : sorted.slice(0, 6);
  const pickPhoto = (f?: File | null) => {
    if (!f) return;
    setFile(f);
    setKeepPhoto(false);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(f);
    });
  };

  useEffect(() => {
    if (type !== "growth" || !baby) return;
    let live = true;
    loadGrowth().then((tbl) => {
      if (!live) return;
      const m = ageMonths(baby.birthDate, when, baby.gestationWeeks);
      const sx = sexKey(baby.sex);
      const out: Partial<Record<GrowthMetric, number>> = {};
      if (wG) out.weight = percentileOf(zScore(tbl.weight[sx], m, wG / 1000));
      if (lCm) out.length = percentileOf(zScore(tbl.length[sx], m, lCm));
      if (hCm) out.head = percentileOf(zScore(tbl.head[sx], m, hCm));
      setPcts(out);
    });
    return () => {
      live = false;
    };
  }, [type, baby, when, wG, lCm, hCm]);

  if (!baby) return null;
  const done = () => {
    toast(edit ? t("updated") : t("saved"));
    onClose();
  };
  /** Adds a new entry, or (when editing) replaces the one being edited. */
  const save = (ev: Parameters<typeof addEvent>[1]) => {
    if (!edit) return addEvent(baby.id, ev);
    const full = { ...ev, photoKey: ev.photoKey ?? (keepPhoto ? edit.photoKey : undefined), photoPending: ev.photoPending ?? (keepPhoto && !ev.photoKey ? edit.photoPending : undefined) };
    // "last fed" follows the newest bottle/breast feed, which may now be a different one
    let lastFeedAt: number | undefined;
    if (ev.type === "feed" && ev.data.method !== "pump") {
      const others = events.filter((x) => x.type === "feed" && x.data.method !== "pump" && x.id !== edit.id && x.start <= Date.now() + MIN).map((x) => x.end ?? x.start);
      lastFeedAt = Math.max(ev.end ?? ev.start, ...others);
    }
    updateEvent(baby.id, edit.id, full, lastFeedAt);
    onSaved?.({ ...edit, ...full, end: full.end ?? null, note: full.note, updatedAt: Date.now() });
    return edit.id;
  };
  const trimNote = note.trim() || undefined;

  const saveFeed = (timer: boolean) => {
    if (method === "breast") {
      if (timer) save({ type: "feed", start: Date.now(), end: null, data: { method, side }, note: trimNote });
      else save({ type: "feed", start: when, end: running ? null : when + dur * MIN, data: { method, side }, note: trimNote });
    } else if (method === "bottle") save({ type: "feed", start: when, end: when, data: { method, ml, milk }, note: trimNote });
    else if (method === "pump") save({ type: "feed", start: when, end: when, data: { method, ml, side }, note: trimNote });
    else save({ type: "feed", start: when, end: when, data: { method, food: food.trim() || undefined }, note: trimNote });
    done();
  };
  // one tap: log it again, right now, exactly as last time (with an undo)
  const repeat = (type: "feed" | "diaper") => {
    const now = Date.now();
    const id =
      type === "feed" && lastBottle
        ? addEvent(baby.id, { type: "feed", start: now, end: now, data: { method: "bottle", ml: lastBottle.data.ml, milk: lastBottle.data.milk } })
        : lastDiaper
          ? addEvent(baby.id, { type: "diaper", start: now, end: now, data: { kind: lastDiaper.data.kind } })
          : null;
    if (!id) return;
    toast(t("saved"), { label: tc("undo"), run: () => removeEvent(baby.id, id, type) });
    onClose();
  };
  const saveSleep = (timer: boolean) => {
    if (timer) save({ type: "sleep", start: Date.now(), end: null, data: { kind } , note: trimNote });
    else save({ type: "sleep", start: when, end: sleepEnd ?? null, data: { kind }, note: trimNote });
    done();
  };
  const saveDiaper = (k: "wet" | "dirty" | "mixed") => {
    save({ type: "diaper", start: when, end: when, data: { kind: k, color: k === "wet" ? undefined : stool }, note: trimNote });
    done();
  };
  const saveGrowth = () => {
    if (!wG && !lCm && !hCm) return toast(t("needOne"));
    save({ type: "growth", start: when, end: when, data: { weightG: wG, lengthCm: lCm, headCm: hCm }, note: trimNote });
    done();
  };

  const saveTemp = () => {
    if (tempC == null) return toast(t("tempNeed"));
    save({ type: "temperature", start: when, end: when, data: { tempC, tempMethod }, note: trimNote });
    done();
  };

  const saveMoment = async () => {
    const isMs = mmode === "milestone";
    const title = mTitle.trim();
    if (isMs ? !msKey && !title : !title && !note.trim() && !file && !keepPhoto) return toast(tm("need"));
    setBusy(true);
    try {
      let photoKey: string | undefined;
      let later = false; // no connection: keep the photo on the device and upload it afterwards
      if (file) {
        if (isOnline()) {
          try {
            photoKey = await uploadPhoto(file, baby.id);
          } catch {
            later = true;
          }
        } else later = true;
      }
      const eventId = save({
        type: "moment",
        start: when,
        end: when,
        data: { kind: mmode, ...(isMs && msKey ? { milestone: msKey } : {}), ...(title ? { title } : {}), ...(shared && baby.familyToken ? { shared: true } : {}) },
        note: trimNote,
        photoKey,
        ...(later ? { photoPending: true } : {}),
      });
      if (later && file) {
        await queuePhotoForLater(file, baby.id, eventId);
        toast(tm("photoQueued"));
        onClose();
      } else done();
    } catch {
      toast(tc("error"));
      setBusy(false);
    }
  };

  // bottle amounts move in 5 ml steps (half an ounce for imperial)
  const mlStep = units === "imperial" ? 29.5735 / 2 : 5;
  const mlFmt = (v: number) => (units === "imperial" ? `${mlToOz(v).toFixed(1)} oz` : `${Math.round(v)} ml`);

  const timePicker = (
    <div>
      <p className="mb-2 px-1 text-sm font-bold text-soft">{t("when")}</p>
      <DateTimeField value={when} max={Date.now() + MIN} onChange={(v) => { if (v) { setWhen(v); setTouched(true); setQuick(null); } }} />
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        <Chip active={quick === 0} onClick={() => { setWhen(Date.now()); setTouched(false); setQuick(0); }}>{tc("now")}</Chip>
        {[5, 15, 30, 60].map((m) => (
          <Chip key={m} active={quick === m} onClick={() => { setWhen(Date.now() - m * MIN); setTouched(true); setQuick(m); }}>{m === 60 ? "−1h" : `−${m}m`}</Chip>
        ))}
      </div>
    </div>
  );

  const noteField = (
    <input className="field !py-3 !text-base" placeholder={t("notePh")} value={note} onChange={(e) => setNote(e.target.value)} />
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span className={`grid h-12 w-12 place-items-center rounded-full bg-${meta.tone} text-${meta.tone}-ink`}>
          <Icon name={meta.icon} size={26} />
        </span>
        <h2 className="text-2xl font-extrabold">{t(type)}</h2>
      </div>

      {type === "feed" && (
        <>
          {lastBottle && !edit && (
            <button type="button" className="flex w-full items-center gap-3 rounded-[24px] bg-butter p-3 pr-4 text-left active:scale-[0.99]" onClick={() => repeat("feed")}>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface text-butter-ink"><Icon name="swap" size={22} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-extrabold">{t("repeat")}</span>
                <span className="block truncate text-xs font-semibold text-ink/65">{mlFmt(lastBottle.data.ml!)} · {lastBottle.data.milk === "formula" ? t("formula") : t("breastMilk")} · {t("repeatAgo", { ago: fmtAgo(Date.now() - lastBottle.start) })}</span>
              </span>
            </button>
          )}
          {methods.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {methods.map((m) => (
                <Chip key={m} active={method === m} onClick={() => setMethod(m)}>{t(m)}</Chip>
              ))}
            </div>
          )}
          {(method === "breast" || method === "pump") && (
            <div>
              <p className="mb-2 px-1 text-sm font-bold text-soft">{t("side")}</p>
              <div className="flex gap-2">
                {(["left", "right", "both"] as const).map((s) => (
                  <Chip key={s} active={side === s} onClick={() => setSide(s)}>{t(s)}</Chip>
                ))}
              </div>
              {method === "breast" && lastSide && <p className="mt-2 px-1 text-xs font-semibold text-soft">{t("sideHint", { last: t(lastSide), next: t(suggestedSide) })}</p>}
            </div>
          )}
          {(method === "bottle" || method === "pump") && (
            <div>
              <p className="mb-2 px-1 text-sm font-bold text-soft">{t("amount")}</p>
              <Stepper value={ml} min={5} max={400} step={mlStep} onChange={setMl} format={mlFmt} />
            </div>
          )}
          {method === "bottle" && (
            <div className="flex gap-2">
              <Chip active={milk === "breast"} onClick={() => setMilk("breast")}>{t("breastMilk")}</Chip>
              <Chip active={milk === "formula"} onClick={() => setMilk("formula")}>{t("formula")}</Chip>
            </div>
          )}
          {method === "solid" && <input className="field !py-3 !text-base" placeholder={t("foodPh")} value={food} onChange={(e) => setFood(e.target.value)} />}
          {method === "breast" && !edit && (
            <button className="pill-btn w-full" onClick={() => saveFeed(true)}>
              <Icon name="timeline" size={22} /> {t("startTimer")}
            </button>
          )}
          {method === "breast" && !edit && <p className="text-center text-sm font-semibold text-soft">{t("orManual")}</p>}
          {timePicker}
          {method === "breast" && !running && (
            <div>
              <p className="mb-2 px-1 text-sm font-bold text-soft">{t("duration")}</p>
              <Stepper value={dur} min={1} max={90} step={1} onChange={setDur} format={(v) => t("minutes", { m: v })} />
            </div>
          )}
          {noteField}
          <button className={method === "breast" && !edit ? "ghost-btn w-full" : "pill-btn w-full"} onClick={() => saveFeed(false)}>{tc("save")}</button>
        </>
      )}

      {type === "sleep" && (
        <>
          <div className="flex gap-2">
            <Chip active={kind === "nap"} onClick={() => setKind("nap")}>{t("nap")}</Chip>
            <Chip active={kind === "night"} onClick={() => setKind("night")}>{t("night")}</Chip>
          </div>
          {!edit && (
            <>
              <button className="pill-btn w-full" onClick={() => saveSleep(true)}>
                <Icon name="moon" size={22} /> {t("startSleep")}
              </button>
              <p className="text-center text-sm font-semibold text-soft">{t("orManual")}</p>
            </>
          )}
          {timePicker}
          <div>
            <p className="mb-2 px-1 text-sm font-bold text-soft">{t("to")}</p>
            <DateTimeField value={sleepEnd} clearable placeholder={t("ongoing")} onChange={setSleepEnd} />
          </div>
          {noteField}
          <button className={edit ? "pill-btn w-full" : "ghost-btn w-full"} disabled={!!sleepEnd && sleepEnd <= when} onClick={() => saveSleep(false)}>{tc("save")}</button>
        </>
      )}

      {type === "diaper" && (
        <>
          {lastDiaper && !edit && (
            <button type="button" className="flex w-full items-center gap-3 rounded-[24px] bg-lavender p-3 pr-4 text-left active:scale-[0.99]" onClick={() => repeat("diaper")}>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface text-lavender-ink"><Icon name="swap" size={22} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-extrabold">{t("repeat")}</span>
                <span className="block truncate text-xs font-semibold text-ink/65">{t(lastDiaper.data.kind!)} · {t("repeatAgo", { ago: fmtAgo(Date.now() - lastDiaper.start) })}</span>
              </span>
            </button>
          )}
          <div className="grid gap-3">
            {(["wet", "dirty", "mixed"] as const).map((k) => (
              <ChoiceCard
                key={k}
                selected={dkind === k}
                tone={k === "wet" ? "sky" : k === "dirty" ? "peach" : "lavender"}
                icon={k === "wet" ? "drop" : "diaper"}
                label={t(k)}
                onSelect={() => {
                  setDkind(k);
                }}
              />
            ))}
          </div>
          <AnimatePresence initial={false}>
            {(dkind === "dirty" || dkind === "mixed") && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <p className="mb-2 px-1 text-sm font-bold text-soft">{t("stoolColor")}</p>
                <div className="flex flex-wrap gap-2">
                  {["yellow", "green", "brown", "black", "red", "white"].map((c) => (
                    <Chip key={c} active={stool === c} onClick={() => setStool(stool === c ? undefined : c)}>{t(`color.${c}`)}</Chip>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {timePicker}
          {noteField}
          <button className="pill-btn w-full" disabled={!dkind} onClick={() => dkind && saveDiaper(dkind)}>{tc("save")}</button>
        </>
      )}

      {type === "growth" && (
        <>
          {([
            ["weight", <WeightInput key="w" units={units} valueG={edit?.data.weightG} onChange={setWG} />],
            ["length", <LengthInput key="l" units={units} kind="length" valueCm={edit?.data.lengthCm} onChange={setLCm} />],
            ["head", <LengthInput key="h" units={units} kind="head" valueCm={edit?.data.headCm} onChange={setHCm} />],
          ] as [GrowthMetric, React.ReactNode][]).map(([m, input]) => (
            <div key={m}>
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="text-sm font-bold text-soft">{t(m)}</p>
                {pcts[m] != null && <span className="rounded-full bg-mint px-3 py-1 text-xs font-bold text-mint-ink">{t("percentile", { n: Math.round(pcts[m]!) })}</span>}
              </div>
              {input}
            </div>
          ))}
          {timePicker}
          {noteField}
          <button className="pill-btn w-full" onClick={saveGrowth}>{tc("save")}</button>
        </>
      )}

      {type === "temperature" && (
        <>
          <TempWheel units={units} valueC={tempC} onChange={setTempC} />
          {tempC != null && <TempStatusNote c={tempC} units={units} />}
          <div>
            <p className="mb-2 px-1 text-sm font-bold text-soft">{t("tempMethod")}</p>
            <div className="flex flex-wrap gap-2">
              {(["forehead", "ear", "armpit", "rectal"] as const).map((m) => (
                <Chip key={m} active={tempMethod === m} onClick={() => setTempMethod(m)}>{t(`temp.${m}`)}</Chip>
              ))}
            </div>
          </div>
          {timePicker}
          {noteField}
          <button className="pill-btn w-full" disabled={tempC == null} onClick={saveTemp}>{tc("save")}</button>
        </>
      )}

      {type === "moment" && (
        <>
          <div className="flex gap-2">
            <Chip active={mmode === "milestone"} onClick={() => setMmode("milestone")}>{tm("milestone")}</Chip>
            <Chip active={mmode === "memory"} onClick={() => setMmode("memory")}>{tm("memory")}</Chip>
          </div>
          {mmode === "milestone" && (
            <>
              <p className="px-1 text-sm font-bold text-soft">{tm("pick")}</p>
              <div className="grid grid-cols-2 gap-2.5">
                {suggestions.map((m) => (
                  <ChoiceCard key={m.key} compact selected={msKey === m.key} tone="sky" icon="star" label={tm(`ms.${m.key}`)} onSelect={() => { setMsKey(msKey === m.key ? null : m.key); setMTitle(""); }} />
                ))}
              </div>
              {!showAll && sorted.length > suggestions.length && (
                <button type="button" className="w-full text-sm font-bold text-soft underline underline-offset-4" onClick={() => setShowAll(true)}>{tm("showAll")}</button>
              )}
            </>
          )}
          <input className="field !py-3 !text-base" placeholder={mmode === "milestone" ? tm("other") : tm("titlePh")} value={mTitle} onChange={(e) => { setMTitle(e.target.value); if (e.target.value) setMsKey(null); }} />
          <textarea className="field !py-3 !text-base min-h-[96px] resize-none" placeholder={tm("notePh")} value={note} onChange={(e) => setNote(e.target.value)} />
          <div>
            <p className="mb-2 px-1 text-sm font-bold text-soft">{tm("photo")}</p>
            {keepPhoto && !preview && edit?.photoKey && (
              <div className="relative mb-3 overflow-hidden rounded-[24px]">
                <PhotoImage photoKey={edit.photoKey} className="aspect-[4/3] w-full" />
                <button type="button" aria-label="Remove" className="glass-btn absolute right-3 top-3" onClick={() => setKeepPhoto(false)}><Icon name="close" size={18} /></button>
              </div>
            )}
            {preview && (
              <div className="relative mb-3 overflow-hidden rounded-[24px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt="" className="aspect-[4/3] w-full object-cover" />
                <button type="button" aria-label="Remove" className="glass-btn absolute right-3 top-3" onClick={() => { setFile(null); setPreview(null); }}><Icon name="close" size={18} /></button>
              </div>
            )}
            <div className="flex gap-2">
              <TakePhotoButton className="ghost-btn flex-1 !px-3" onCapture={pickPhoto} />
              <label className="ghost-btn flex-1 cursor-pointer !px-3"><Icon name="image" size={20} />{tc("add")}<input type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} /></label>
            </div>
          </div>
          {baby.familyToken && (
            <div className="flex items-center justify-between gap-3 rounded-[20px] bg-surface2 p-3 px-4">
              <span className="text-sm font-semibold">{t("sharedToggle")}</span>
              <Toggle on={shared} onChange={setShared} label={t("sharedToggle")} />
            </div>
          )}
          {timePicker}
          <button className="pill-btn w-full" disabled={busy} onClick={saveMoment}>{busy ? tm("saving") : tc("save")}</button>
        </>
      )}
    </div>
  );
}

/** Plain-language read of a reading, with the standard guidance for a fever. Guidance only, not a diagnosis. */
function TempStatusNote({ c, units }: { c: number; units: "metric" | "imperial" }) {
  const t = useTranslations("log");
  const st = tempStatus(c);
  const tone = { fever: "blush", raised: "butter", normal: "mint", low: "sky" }[st];
  return (
    <div className={`rounded-[20px] bg-${tone} p-3.5 px-4`}>
      <p className={`flex items-center gap-2 text-sm font-extrabold text-${tone}-ink`}>
        <Icon name="thermo" size={16} /> {t(`temp.${st}`)} · {fmtTemp(c, units)}
      </p>
      {st === "fever" && <p className="mt-1 text-sm font-medium">{t("tempFeverTip", { t: fmtTemp(38, units) })}</p>}
      {st === "low" && <p className="mt-1 text-sm font-medium">{t("tempLowTip", { t: fmtTemp(36, units) })}</p>}
    </div>
  );
}
