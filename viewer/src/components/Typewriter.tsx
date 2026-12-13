import { useEffect, useState } from "react";

// Same typed line as vRO Peekage: a fixed "Your VCFA " prefix, then each role typed and erased in turn.
const ROLES = [
  "point-in-time record",
  "catalog form viewer",
  "solution link map",
  "template YAML reader",
  "Git-friendly snapshot",
  "policy and sharing viewer",
  "Word LLD generator",
  "handover document",
];

export function TypeCycle() {
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const [del, setDel] = useState(false);
  useEffect(() => {
    const word = ROLES[i];
    let t: ReturnType<typeof setTimeout>;
    if (!del && n < word.length) t = setTimeout(() => setN(n + 1), 120);
    else if (!del) t = setTimeout(() => setDel(true), 1800);
    else if (n > 0) t = setTimeout(() => setN(n - 1), 55);
    else t = setTimeout(() => { setDel(false); setI((i + 1) % ROLES.length); }, 400);
    return () => clearTimeout(t);
  }, [i, n, del]);
  return (
    <p className="lp-type" aria-label={`Your VCFA ${ROLES.join(", ")}`}>
      <span aria-hidden>Your VCFA </span>
      <span className="lp-type-word" aria-hidden>{ROLES[i].slice(0, n)}</span>
      <span className="lp-type-caret" aria-hidden />
    </p>
  );
}
