"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { Icon } from "./Icon";
import { EASE } from "./motion";
import { useNow } from "./ui";
import { useApp } from "@/providers/Providers";
import { DAY, dayKey, startOfDay } from "@/lib/stats";
import { attention } from "@/lib/vaccines";

/** Remembers a dismissal for today in this browser. */
function useDismissed(key: string) {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    if (!key) return;
    try { setHidden(localStorage.getItem(key) === "1"); } catch { setHidden(false); }
  }, [key]);
  const hide = () => {
    setHidden(true);
    try { localStorage.setItem(key, "1"); } catch {}
  };
  return [hidden, hide] as const;
}

function CardShell({ href, tone, icon, title, sub, onClose, onOpen }: { href: string; tone: "blush" | "butter" | "sky" | "mint"; icon: "heart" | "chart"; title: string; sub?: string; onClose: () => void; onOpen?: () => void }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="relative">
      <Link href={href} onClick={onOpen} className={`flex items-center gap-3 rounded-[24px] bg-${tone} p-3 pr-11`}>
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface text-${tone}-ink`}><Icon name={icon} size={24} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold leading-snug">{title}</span>
          {sub && <span className="block text-xs font-semibold text-ink/65">{sub}</span>}
        </span>
      </Link>
      <button aria-label="Close" className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full text-ink/60" onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
    </motion.div>
  );
}

/** A vaccination that is due, overdue or about to open. Goes away once it is marked as given. */
export function VaccineCard() {
  const t = useTranslations("vaccines");
  const locale = useLocale();
  const { baby } = useApp();
  const now = useNow(true, 3600000);
  const at = useMemo(() => (baby ? attention(baby, now) : null), [baby, now]);
  const [hidden, hide] = useDismissed(baby && at ? `tt-vacc-${baby.id}-${at.m.id}-${dayKey(now)}` : "");
  if (!baby || !at || hidden) return null;

  const vaccines = at.m.vaccines.map((c) => t(`v.${c}.name`)).join(", ");
  const moment = t(`moment.${at.m.id}`);
  const from = new Date(at.win.from).toLocaleDateString(locale, { day: "numeric", month: "long" });
  return (
    <CardShell
      href="/vaccines"
      tone={at.status === "overdue" ? "blush" : at.status === "due" ? "butter" : "sky"}
      icon="heart"
      title={t(`card.${at.status === "overdue" ? "overdue" : at.status === "due" ? "due" : "soon"}`, { moment })}
      sub={at.status === "soon" ? t("card.soonSub", { date: from, vaccines }) : vaccines}
      onClose={hide}
    />
  );
}

/**
 * Sunday and Monday: the last seven days are ready to look at.
 * Also once, on any day, for everyone who has already been logging: so there is something to see the first time.
 */
export function RecapCard() {
  const t = useTranslations("recap");
  const { baby, events } = useApp();
  const now = useNow(true, 3600000);
  const weekday = new Date(now).getDay();
  const monday = startOfDay(now) - ((weekday + 6) % 7) * DAY;
  const [weekHidden, hideWeek] = useDismissed(baby ? `tt-recap-${baby.id}-${dayKey(monday)}` : "");
  const [introHidden, hideIntro] = useDismissed(baby ? `tt-recap-intro-${baby.id}` : "");
  const enough = useMemo(() => events.filter((e) => e.start >= now - 7 * DAY).length >= 10, [events, now]);
  const weekly = (weekday === 0 || weekday === 1) && !weekHidden;
  if (!baby || !enough || !(weekly || !introHidden)) return null;
  const done = () => {
    hideWeek();
    hideIntro();
  };
  return <CardShell href="/recap" tone="mint" icon="chart" title={t("cardTitle", { name: baby.name })} sub={t("cardSub")} onClose={done} onOpen={done} />;
}
