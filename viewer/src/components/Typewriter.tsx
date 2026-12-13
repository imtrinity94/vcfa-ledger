import { useEffect, useRef, useState } from "react";

/**
 * Types each phrase, holds it, erases it and moves on. It goes through the list once
 * and comes to rest on the first phrase, so nothing keeps moving on the page.
 * With reduced motion on, the first phrase is shown straight away.
 */
export function Typewriter({ phrases, className }: { phrases: string[]; className?: string }) {
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [i, setI] = useState(0);
  const [n, setN] = useState(reduce ? phrases[0].length : 0);
  const [erasing, setErasing] = useState(false);
  const [done, setDone] = useState(!!reduce);
  const sessionDone = useRef(false);

  useEffect(() => {
    if (done) return;
    const full = phrases[i];
    let t: number;
    if (!erasing && n < full.length) t = window.setTimeout(() => setN(n + 1), 32);
    else if (!erasing && n === full.length) {
      // the last pass ends on the first phrase again and stops there
      if (i === 0 && phrases.length > 1 && sessionDone.current) { setDone(true); return; }
      t = window.setTimeout(() => setErasing(true), 1500);
    } else if (erasing && n > 0) t = window.setTimeout(() => setN(n - 1), 14);
    else {
      const next = (i + 1) % phrases.length;
      if (next === 0) sessionDone.current = true;
      t = window.setTimeout(() => { setErasing(false); setI(next); }, 200);
    }
    return () => window.clearTimeout(t);
  }, [n, erasing, i, done, phrases]);

  return (
    <span className={className}>
      <span className="sr-only">{phrases.join(". ")}</span>
      <span aria-hidden>
        {phrases[i].slice(0, n)}
        <span className={`tw-caret${done ? " rest" : ""}`} />
      </span>
    </span>
  );
}
