"use client";
import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { useLocale, useTranslations } from "next-intl";
import { db } from "@/lib/firebase";
import { useApp } from "@/providers/Providers";
import { nextToNotify } from "@/lib/vaccines";
import type { Reminder } from "@/lib/types";

/**
 * Keeps this parent's vaccination reminder pointed at the next moment: when to send it, and what it says.
 * The reminder server only compares the time, so it needs no schedule or translations of its own.
 */
export function VaccineSync() {
  const t = useTranslations("vaccines");
  const locale = useLocale();
  const { user, baby } = useApp();
  const uid = user?.uid;
  const babyId = baby?.id;
  const [rem, setRem] = useState<Reminder | null>(null);

  useEffect(() => {
    setRem(null);
    if (!uid || !babyId) return;
    return onSnapshot(
      doc(db, "reminders", `${uid}_${babyId}_vaccine`),
      (s) => setRem(s.exists() ? { id: s.id, ...(s.data() as Omit<Reminder, "id">) } : null),
      () => {},
    );
  }, [uid, babyId]);

  useEffect(() => {
    if (!rem?.enabled || !baby) return;
    const next = nextToNotify(baby, Date.now());
    const patch = next
      ? {
          notifyAt: next.at,
          title: t("pushTitle"),
          body: t("pushBody", {
            moment: t(`moment.${next.row.m.id}`),
            name: baby.name,
            vaccines: next.row.m.vaccines.map((c) => t(`v.${c}.name`)).join(", "),
            date: new Date(next.row.win.from).toLocaleDateString(locale, { day: "numeric", month: "long" }),
          }),
        }
      : { notifyAt: 0, title: "", body: "" };
    if (rem.notifyAt === patch.notifyAt && rem.title === patch.title && rem.body === patch.body) return;
    void setDoc(doc(db, "reminders", rem.id), patch, { merge: true }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rem, baby?.vaccines, baby?.birthDate, baby?.name, locale]);

  return null;
}
