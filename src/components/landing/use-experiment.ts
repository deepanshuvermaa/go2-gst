"use client";

import { useCallback, useEffect, useState } from "react";
import { EXPERIMENTS, isVariantOf, type ExperimentKey } from "@/lib/experiments";

function send(experiment: string, variant: string, event: "view" | "refresh" | "cta") {
  fetch("/api/experiment", {
    method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ experiment, variant, event }),
  }).catch(() => undefined);
}

// Assigns a variant once per visitor (kept in localStorage and a cookie the
// sign-up route reads), reports the view, and lets the visitor cycle variants.
// Before assignment it shows the first variant, so the server render matches.
export function useExperiment(key: ExperimentKey) {
  const experiment = EXPERIMENTS[key];
  const [index, setIndex] = useState(0);
  const [assigned, setAssigned] = useState<string | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem(experiment.cookie);
    const id = isVariantOf(experiment, stored) ? stored! : experiment.variants[Math.floor(Math.random() * experiment.variants.length)].id;
    localStorage.setItem(experiment.cookie, id);
    document.cookie = `${experiment.cookie}=${id}; path=/; max-age=2592000; samesite=lax`;
    setIndex(experiment.variants.findIndex((v) => v.id === id));
    setAssigned(id);
    send(experiment.id, id, "view");
  }, [experiment]);

  const next = useCallback(() => {
    setIndex((i) => (i + 1) % experiment.variants.length);
    if (assigned) send(experiment.id, assigned, "refresh");
  }, [experiment, assigned]);

  const clicked = useCallback(() => { if (assigned) send(experiment.id, assigned, "cta"); }, [experiment, assigned]);

  return { variant: experiment.variants[index], ready: assigned !== null, next, clicked };
}
