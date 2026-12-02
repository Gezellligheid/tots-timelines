"use client";
import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { useApp } from "@/providers/Providers";
import { BackButton, BabyAvatar, PhotoImage, Skeleton, useNow } from "@/components/ui";
import { Icon, type IconName } from "@/components/Icon";
import { CountUp, RevealText, WipeIn } from "@/components/motion";
import { Bars } from "@/components/charts";
import { useMomentTitle } from "@/components/MomentCard";
import { computeRecap } from "@/lib/recap";
import { fmtDur } from "@/lib/stats";
import { mlToOz } from "@/lib/units";
import { fmtTemp } from "@/lib/temp";

function Card({ title, tone, icon, children }: { title: string; tone: string; icon: IconName; children: React.ReactNode }) {
  return (
    <WipeIn>
      <div className="card p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className={`grid h-10 w-10 place-items-center rounded-full bg-${tone} text-${tone}-ink`}><Icon name={icon} size={20} /></span>
          <h2 className="text-lg font-extrabold">{title}</h2>
        </div>
        {children}
      </div>
    </WipeIn>
  );
}

function Big({ value, decimals = 0, suffix, label }: { value: number; decimals?: number; suffix?: string; label: string }) {
  return (
    <div className="rounded-[22px] bg-surface2 p-3">
      <p className="text-2xl font-extrabold tabular-nums"><CountUp value={value} decimals={decimals} />{suffix}</p>
      <p className="text-xs font-semibold text-soft">{label}</p>
    </div>
  );
}

export default function RecapPage() {
  const t = useTranslations("recap");
  const tl = useTranslations("log");
  const locale = useLocale();
  const router = useRouter();
  const momentTitle = useMomentTitle();
  const { baby, events, growth, moments, userDoc, eventsReady } = useApp();
  const now = useNow(true, 60000);
  const units = userDoc?.units ?? "metric";
  const imp = units === "imperial";
  const r = useMemo(() => computeRecap(events, growth, moments, now), [events, growth, moments, now]);
  // having looked at a recap counts as the one-time introduction
  useEffect(() => {
    if (!baby) return;
    try { localStorage.setItem(`tt-recap-intro-${baby.id}`, "1"); } catch {}
  }, [baby]);
  if (!baby) return null;

  const day = (k: number, long = false) => new Date(k).toLocaleDateString(locale, { weekday: long ? "long" : "short" });
  const dm = (k: number) => new Date(k).toLocaleDateString(locale, { day: "numeric", month: "short" });
  const delta = (cur: number, prev: number | undefined, fmt: (v: number) => string, min: number) => {
    if (prev == null) return null;
    const d = cur - prev;
    return Math.abs(d) < min ? t("same") : t(d > 0 ? "moreThan" : "lessThan", { v: fmt(Math.abs(d)) });
  };
  const hours = (h: number) => fmtDur(h * 3600000);
  const one = (v: number) => v.toFixed(1);
  const sleepDelta = delta(r.sleepPerDay, r.prev?.sleepPerDay, hours, 0.1);
  const feedDelta = delta(r.feedsPerDay, r.prev?.feedsPerDay, one, 0.2);
  const diaperDelta = delta(r.diapersPerDay, r.prev?.diapersPerDay, one, 0.2);
  const DeltaLine = ({ text }: { text: string | null }) => (text ? <p className="mb-4 text-sm font-semibold text-soft">{text}</p> : null);
  const hasData = r.entries >= 5;

  return (
    <div className="space-y-5 pt-2">
      <div className="flex items-center gap-3">
        <BackButton onClick={() => router.back()} />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-extrabold leading-tight"><RevealText text={t("title")} /></h1>
          <p className="text-sm font-medium text-soft">{t("range", { from: dm(r.from), to: dm(r.to - 1) })}</p>
        </div>
      </div>

      {!eventsReady ? (
        <Skeleton className="h-56" />
      ) : !hasData ? (
        <p className="card p-6 text-center text-soft">{t("empty")}</p>
      ) : (
        <>
          <WipeIn>
            <div className="relative overflow-hidden rounded-[32px] bg-accent p-6">
              <motion.div className="breathe absolute -right-10 -top-10 h-44 w-44 rounded-full bg-surface/50" />
              <div className="relative">
                <div className="flex items-center gap-3">
                  <BabyAvatar photoKey={baby.photoKey} color={baby.color} size={44} />
                  <p className="text-2xl font-extrabold leading-tight">{t("heroTitle", { name: baby.name })}</p>
                </div>
                <p className="mt-3 text-[15px] font-semibold text-ink/70">{t("heroSub", { n: r.entries, d: r.daysLogged })}</p>
                <div className="mt-4 flex justify-between gap-1">
                  {r.days.map((d) => (
                    <div key={d.k} className="flex flex-col items-center gap-1.5">
                      <span className={`grid h-9 w-9 place-items-center rounded-full ${d.entries ? "on-ink" : "bg-surface/50"}`}>{d.entries > 0 && <Icon name="check" size={16} strokeWidth={3} />}</span>
                      <span className="text-[10px] font-bold uppercase text-ink/60">{day(d.k).slice(0, 2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </WipeIn>

          <Card title={t("sleep")} tone="blush" icon="moon">
            <div className="mb-3 grid grid-cols-2 gap-2">
              <Big value={Math.floor(r.sleepPerDay)} suffix={`h ${String(Math.round((r.sleepPerDay % 1) * 60)).padStart(2, "0")}m`} label={t("avgSleep")} />
              <div className="rounded-[22px] bg-surface2 p-3">
                <p className="text-2xl font-extrabold tabular-nums">{r.longest ? fmtDur(r.longest.ms) : "–"}</p>
                <p className="text-xs font-semibold text-soft">{t("longest")}{r.longest ? ` · ${day(r.longest.start)}` : ""}</p>
              </div>
            </div>
            <DeltaLine text={sleepDelta} />
            <Bars unit="h" data={r.days.map((d) => ({ label: day(d.k).slice(0, 3), parts: [{ v: d.sleep, color: "var(--blush-ink)" }] }))} />
            {r.nightPct > 0 && <p className="mt-3 text-xs font-semibold text-soft">{t("night", { pct: r.nightPct })}</p>}
          </Card>

          <Card title={t("feeding")} tone="butter" icon="bottle">
            <div className="mb-3 grid grid-cols-2 gap-2">
              <Big value={r.feedsPerDay} decimals={1} label={t("feedsPerDay")} />
              {r.mlPerDay > 0 ? <Big value={imp ? mlToOz(r.mlPerDay) : r.mlPerDay} decimals={imp ? 1 : 0} suffix={imp ? " oz" : " ml"} label={t("milkPerDay")} /> : <Big value={r.feeds} label={t("feedsTotal")} />}
            </div>
            <DeltaLine text={feedDelta} />
            <Bars data={r.days.map((d) => ({ label: day(d.k).slice(0, 3), parts: [{ v: d.feeds, color: "var(--butter-ink)" }] }))} />
          </Card>

          <Card title={t("diapers")} tone="lavender" icon="diaper">
            <div className="mb-3 grid grid-cols-3 gap-2">
              <Big value={r.wet} label={tl("wet")} />
              <Big value={r.dirty} label={tl("dirty")} />
              <Big value={r.diapers} label={t("total")} />
            </div>
            <DeltaLine text={diaperDelta} />
            <Bars data={r.days.map((d) => ({ label: day(d.k).slice(0, 3), parts: [{ v: d.wet, color: "var(--sky-ink)" }, { v: d.dirty, color: "var(--peach-ink)" }] }))} />
          </Card>

          {(r.busiest || r.temps || r.growth.length > 0) && (
            <Card title={t("highlights")} tone="mint" icon="star">
              <ul className="space-y-2 text-[15px] font-semibold">
                {r.busiest && <li>{t("busiest", { day: day(r.busiest.k, true), n: r.busiest.entries })}</li>}
                {r.temps && <li>{t("temp", { n: r.temps.count, t: fmtTemp(r.temps.maxC, units) })}</li>}
                {r.growth.length > 0 && <li>{t("growth")}</li>}
              </ul>
            </Card>
          )}

          {r.moments.length > 0 && (
            <Card title={t("moments")} tone="sky" icon="heart">
              <div className="grid grid-cols-2 gap-3">
                {r.moments.slice(0, 4).map((m) => (
                  <Link key={m.id} href="/timeline" className="overflow-hidden rounded-[22px] bg-surface2">
                    {m.photoKey ? <PhotoImage photoKey={m.photoKey} className="aspect-square w-full" /> : <span className="grid aspect-square w-full place-items-center bg-sky text-sky-ink"><Icon name="star" size={32} /></span>}
                    <span className="block truncate p-2.5 text-sm font-bold">{momentTitle(m)}</span>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          <Link href="/insights" className="ghost-btn w-full">{t("more")}</Link>
        </>
      )}
    </div>
  );
}
