"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { lessonHref, rootCheckHref } from "@/src/lib/assess";
import { Card, ErrorBox, MainButton, SecondaryButton } from "./ui";

/**
 * The prerequisite walk (GET /diagnosis/root-cause/{id}): where a repeated mistake may start.
 * While earlier topics still need a check, it offers the short checks (the root-check run).
 * Once complete, the student chooses: fix the earlier topic now, or carry on.
 */
export function WalkCard({ conceptId, walk }: { conceptId: string; walk: S["WalkView"] }) {
  const [view, setView] = useState<S["WalkView"]>();
  const [err, setErr] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const v = view ?? walk;
  const choose = async (choice: S["ChoiceIn"]["choice"]) => {
    setBusy(true);
    setErr(undefined);
    try {
      setView(await api.chooseRootCause(conceptId, choice));
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <p className="font-body text-sm leading-5 text-title">{v.message}</p>
      {v.chain.length > 0 && <p className="mt-2 font-body text-xs text-muted">Path: {v.chain.map((x) => x.name).join(" → ")}</p>}
      {!v.complete && v.pending.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          <p className="font-body text-xs text-muted">
            {v.pending.length === 1 ? "1 earlier topic needs" : `${v.pending.length} earlier topics need`} a short check: {v.pending.map((p) => p.name).join(", ")}.
          </p>
          <MainButton href={rootCheckHref(conceptId)}>Start the short checks</MainButton>
        </div>
      )}
      {v.root && (
        <Link href={lessonHref(v.root.concept_id)} className="mt-2 inline-flex min-h-11 items-center font-display text-sm font-medium text-brand underline">
          Where it may start: {v.root.name}
        </Link>
      )}
      {v.complete && v.root && !v.choice && (
        <div className="mt-3 flex flex-col gap-2">
          <MainButton disabled={busy} onClick={() => choose("fix_root_now")}>Fix {v.root.name} first</MainButton>
          <SecondaryButton disabled={busy} onClick={() => choose("carry_on")}>Carry on with this topic</SecondaryButton>
        </div>
      )}
      {v.choice && (
        <p role="status" className="mt-2 font-body text-sm text-title">
          {v.choice === "fix_root_now" ? "Okay, start with the earlier topic." : "Okay, carry on. You can come back to this any time."}
        </p>
      )}
      {err && (
        <div className="mt-2">
          <ErrorBox error={err} />
        </div>
      )}
    </Card>
  );
}
