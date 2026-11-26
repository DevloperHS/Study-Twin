"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { RunPlayer } from "@/components/RunPlayer";
import { Screen } from "@/components/Screen";
import { StartNotice } from "@/components/StartNotice";
import { ApiFailure, apiFetch } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { useOnline } from "@/lib/online";
import { useStartRun } from "@/lib/start-run";

type Walk = components["schemas"]["WalkView"];
const walkPath = (concept: string) => `/api/v1/diagnosis/root-cause/${concept}`;

function WalkResult({ conceptId }: { conceptId: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const walk = useQuery({ queryKey: ["walk-result", conceptId], queryFn: () => apiFetch<Walk>(walkPath(conceptId)), staleTime: 0, gcTime: 0 });
  const [saved, setSaved] = useState<"fix_root_now" | "carry_on" | null>(null);
  const choose = useMutation({
    mutationFn: (choice: "fix_root_now" | "carry_on") => apiFetch<Walk>(`${walkPath(conceptId)}/choose`, { method: "POST", body: { choice } }),
    onSuccess: (w, choice) => {
      setSaved(choice);
      qc.setQueryData(["walk-result", conceptId], w);
      if (choice === "fix_root_now" && w.root) router.push(`/lesson?c=${w.root.concept_id}`);
    },
  });
  return (
    <QueryGate query={walk} what="the result">
      {(w) => {
        const choice = saved ?? w.choice;
        return (
          <>
            <h2 className="m-0 mb-2 text-xl font-semibold">What the checks may show</h2>
            <p className="mt-0 text-muted">{w.message}</p>
            <section data-testid="walk" aria-label="The chain that was checked" className="mb-6">
              <p className="m-0 text-sm text-muted">Chain checked</p>
              <ol className="m-0 mb-3 list-none p-0">
                {w.chain.map((c, i) => (
                  <li key={c.concept_id} className="border-t border-line py-2">
                    {i === 0 ? "" : "builds on: "}
                    {c.name}
                  </li>
                ))}
              </ol>
              {w.root ? (
                <p data-testid="likely-root" className="m-0 rounded-lg border border-line p-4">
                  The likely root may be <strong>{w.root.name}</strong>. This is a hypothesis from your answers, not a fact.
                </p>
              ) : (
                <p data-testid="likely-root" className="m-0 rounded-lg border border-line p-4">
                  The checks did not find a clear root. What you build on may be fine.
                </p>
              )}
            </section>
            {choice ? (
              <p data-testid="choice-saved" role="status" className="mt-0">
                {choice === "carry_on" ? "You chose to carry on. You can come back to this any time." : "You chose to fix the root first."}
              </p>
            ) : null}
            {choose.error ? <p role="alert">{choose.error.message}</p> : null}
            {w.root && !choice ? (
              <>
                <div className="mb-4">
                  <button type="button" className="min-h-11 rounded-lg border border-black bg-white px-4 font-semibold" disabled={choose.isPending} onClick={() => choose.mutate("carry_on")}>
                    Carry on for now
                  </button>
                </div>
                <MainButton onClick={() => choose.mutate("fix_root_now")} busy={choose.isPending}>
                  Fix the root now: {w.root.name}
                </MainButton>
              </>
            ) : (
              <MainButton href="/">Back to Today</MainButton>
            )}
          </>
        );
      }}
    </QueryGate>
  );
}

function Intro({ conceptId }: { conceptId: string }) {
  const router = useRouter();
  const online = useOnline();
  const walk = useQuery({
    queryKey: ["walk", conceptId],
    queryFn: () => apiFetch<Walk>(walkPath(conceptId)),
    retry: false,
    staleTime: 0,
  });
  const [go, setGo] = useState(false);
  const start = useStartRun("root_check", go ? { concept_id: conceptId } : null, online);
  useEffect(() => {
    if (start.run) router.replace(`/root-cause?run=${start.run.id}&concept=${conceptId}`);
  }, [start.run, router, conceptId]);

  const failure = walk.error instanceof ApiFailure ? walk.error : null;
  if (failure?.code === "not_failed_twice")
    return (
      <>
        <p data-testid="root-not-yet" className="rounded-lg border border-line p-4">
          The root check opens after two wrong answers on the same topic, so there is enough evidence to look for a cause.
        </p>
        <Link href="/diagnosis" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          Back to the diagnosis
        </Link>
      </>
    );
  if (go) return <StartNotice what="Checks" online={online} error={start.error} starting={start.starting} />;
  return (
    <QueryGate query={walk} what="the root check">
      {(w) =>
        w.complete ? (
          <WalkResult conceptId={conceptId} />
        ) : (
          <>
            <p data-testid="root-intro" className="mt-0">
              You may keep missing <strong>{w.concept_name}</strong> because of something it builds on. A few short checks look at those earlier ideas, one at a time, and show where the trouble may start.
            </p>
            <MainButton onClick={() => setGo(true)} note={online ? undefined : "The checks need internet."}>
              Start the short checks
            </MainButton>
          </>
        )
      }
    </QueryGate>
  );
}

function RootBody() {
  const params = useSearchParams();
  const runId = params.get("run");
  const concept = params.get("concept");
  if (runId) return <RunPlayer kind="root_check" runId={runId} summary={(run) => <WalkResult conceptId={run.concepts[0]?.id ?? concept ?? ""} />} />;
  if (!concept) return <p className="my-8">Open the diagnosis and pick a topic to check.</p>;
  return <Intro conceptId={concept} />;
}

export default function RootCausePage() {
  return (
    <Screen title="Find the root" back={{ href: "/diagnosis", label: "Diagnosis" }}>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <RootBody />
      </Suspense>
    </Screen>
  );
}
