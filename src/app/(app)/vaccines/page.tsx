"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { deleteField, doc, updateDoc } from "firebase/firestore";
import { useLocale, useTranslations } from "next-intl";
import { db } from "@/lib/firebase";
import { useApp } from "@/providers/Providers";
import { BackButton, Sheet, useNow } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { RevealText, WipeIn } from "@/components/motion";
import { DateField, parseYmd, toYmd } from "@/components/DatePicker";
import { rowsFor, type Row, type VStatus, type Win } from "@/lib/vaccines";

const TONE: Record<VStatus, string> = { done: "mint", due: "butter", soon: "sky", overdue: "blush", past: "surface2", later: "surface2" };

export default function VaccinesPage() {
  const t = useTranslations("vaccines");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const { baby, toast } = useApp();
  const now = useNow(true, 3600000);
  const [pick, setPick] = useState<Row | null>(null);
  const [date, setDate] = useState(toYmd(new Date()));
  const last = useRef<Row | null>(null); // keeps the sheet's content while it closes
  if (pick) last.current = pick;
  const shown = pick ?? last.current;
  const rows = useMemo(() => (baby ? rowsFor(baby, now) : []), [baby, now]);
  if (!baby) return null;

  const year = new Date(now).getFullYear();
  const fmt = (ts: number, withYear: boolean) => new Date(ts).toLocaleDateString(locale, { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
  const range = (w: Win) => {
    const y = new Date(w.from).getFullYear() !== year;
    const a = fmt(w.from, y), b = fmt(w.to, y);
    return a === b ? a : `${a} – ${b}`;
  };
  const doneCount = rows.filter((r) => r.doneAt).length;

  const open = (r: Row) => {
    setDate(toYmd(new Date(r.doneAt ?? Date.now())));
    setPick(r);
  };
  const save = () => {
    if (!pick) return;
    const d = parseYmd(date);
    d.setHours(12, 0, 0, 0);
    void updateDoc(doc(db, "babies", baby.id), { [`vaccines.${pick.m.id}`]: d.getTime() }).catch(() => toast(tc("error")));
    toast(t("saved"));
    setPick(null);
  };
  const clear = () => {
    if (!pick) return;
    void updateDoc(doc(db, "babies", baby.id), { [`vaccines.${pick.m.id}`]: deleteField() }).catch(() => toast(tc("error")));
    setPick(null);
  };

  return (
    <div className="space-y-5 pt-2">
      <div className="flex items-center gap-3">
        <BackButton onClick={() => router.back()} />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-extrabold leading-tight"><RevealText text={t("title")} /></h1>
          <p className="text-sm font-medium text-soft">{t("progress", { done: doneCount, total: rows.length })}</p>
        </div>
      </div>
      <p className="px-1 text-sm font-medium text-soft">{t("sub", { name: baby.name })}</p>

      {rows.map((r) => (
        <WipeIn key={r.m.id}>
          <div className={`card p-4 ${r.status === "past" ? "opacity-80" : ""}`}>
            <div className="flex items-start gap-3">
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${r.doneAt ? "bg-mint text-mint-ink" : `bg-${TONE[r.status]} text-ink/70`}`}>
                <Icon name={r.doneAt ? "check" : "heart"} size={22} strokeWidth={r.doneAt ? 3 : 2} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-lg font-extrabold leading-tight">{t(`moment.${r.m.id}`)}</p>
                  <span className={`rounded-full bg-${TONE[r.status]} px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${r.status === "done" ? "text-mint-ink" : r.status === "overdue" ? "text-blush-ink" : "text-ink/70"}`}>{t(`status.${r.status}`)}</span>
                </div>
                <p className="text-sm font-semibold text-soft">{range(r.win)}</p>
              </div>
            </div>
            <ul className="mt-3 space-y-1.5">
              {r.m.vaccines.map((c) => (
                <li key={c} className="flex items-baseline gap-2 text-sm">
                  <span className="shrink-0 rounded-full bg-surface2 px-2.5 py-0.5 text-xs font-extrabold">{t(`v.${c}.name`)}</span>
                  <span className="text-soft">{t(`v.${c}.desc`)}</span>
                </li>
              ))}
            </ul>
            {r.m.note && <p className="mt-2 text-xs font-medium text-soft">{t(`note.${r.m.note}`)}</p>}
            <div className="mt-3">
              {r.doneAt ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-bold text-mint-ink">{t("givenOn", { date: fmt(r.doneAt, true) })}</span>
                  <button className="text-sm font-bold text-soft underline underline-offset-4" onClick={() => open(r)}>{t("change")}</button>
                </div>
              ) : (
                <button className="ghost-btn !h-11 w-full" onClick={() => open(r)}>{t("markGiven")}</button>
              )}
            </div>
          </div>
        </WipeIn>
      ))}

      <p className="px-1 text-xs leading-relaxed text-soft">
        {t("disclaimer")}{" "}
        <a className="font-bold underline underline-offset-4" href="https://rijksvaccinatieprogramma.nl/vaccinaties/vaccinatieschema" target="_blank" rel="noreferrer">{t("official")}</a>
      </p>

      <Sheet open={!!pick} onClose={() => setPick(null)}>
        {shown && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-extrabold">{t(`moment.${shown.m.id}`)}</h2>
              <p className="text-sm font-medium text-soft">{shown.m.vaccines.map((c) => t(`v.${c}.name`)).join(", ")}</p>
            </div>
            <div>
              <p className="mb-2 px-1 text-sm font-bold text-soft">{t("whenGiven")}</p>
              <DateField value={date} max={toYmd(new Date())} onChange={setDate} />
            </div>
            <button className="pill-btn w-full" onClick={save}>{tc("save")}</button>
            {shown.doneAt && <button className="ghost-btn w-full" onClick={clear}>{t("notGiven")}</button>}
          </div>
        )}
      </Sheet>
    </div>
  );
}
