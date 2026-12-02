"use client";
import { useEffect, useState } from "react";
import { FACE } from "@/lib/faceArt";
import { useApp } from "@/providers/Providers";

const MIN_MS = 2000; // long enough to see the face wake up and blink
const MAX_MS = 4500; // never hold the app back longer than this

/** Plays once per launch over the app: the baby face on the brand colours. The page's CSS starts it before any script has run. */
export function Splash() {
  const { authReady } = useApp();
  const [phase, setPhase] = useState<"show" | "out" | "gone">("show");
  const [minDone, setMinDone] = useState(false);
  const [maxDone, setMaxDone] = useState(false);

  useEffect(() => {
    if (document.documentElement.dataset.splash === "skip") return setPhase("gone");
    try {
      sessionStorage.setItem("tt-splash", "1");
    } catch {}
    const a = setTimeout(() => setMinDone(true), MIN_MS);
    const b = setTimeout(() => setMaxDone(true), MAX_MS);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);

  useEffect(() => {
    if (phase === "show" && minDone && (authReady || maxDone)) setPhase("out");
  }, [phase, minDone, authReady, maxDone]);

  if (phase === "gone") return null;
  return (
    <div id="tt-splash" data-phase={phase} aria-hidden="true" onAnimationEnd={(e) => e.target === e.currentTarget && phase === "out" && setPhase("gone")}>
      <span className="tt-blob tt-blush" />
      <span className="tt-blob tt-mint" />
      <svg className="tt-face" viewBox="96 96 320 320">
        <g dangerouslySetInnerHTML={{ __html: FACE }} />
      </svg>
      <p className="tt-word">Tots &amp; Timelines</p>
    </div>
  );
}
