"use client";

import { useEffect, useState } from "react";
import { api, type S } from "@/src/lib/api";

/**
 * How much of each chapter's notes the student has opened, by chapter id. Empty until it loads and when it
 * cannot be had (offline, an error): the screen then simply shows no progress bars.
 */
export function useCoverage(): Record<string, S["ChapterCoverage"]> {
  const [by, setBy] = useState<Record<string, S["ChapterCoverage"]>>({});
  useEffect(() => {
    let live = true;
    api
      .behaviourCoverage()
      .then((r) => live && setBy(Object.fromEntries(r.chapters.map((c) => [c.chapter_id, c]))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return by;
}
