"use client";
// Widget gallery: every widget with sample params. No API needed. Used by the tests and by reviewers.
// ?plan=default|shaky|expose|solid picks the personalisation plan the widgets get; ?only=<widget id> shows one widget; ?invalid=<widget id> breaks its parameters.
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Screen } from "@/components/Screen";
import { InteractiveBlock } from "@/visuals/InteractiveBlock";
import { SAMPLE_BLOCKS, SAMPLE_MAP, samplePlan } from "@/visuals/samples";
import { WIDGET_IDS } from "@/visuals/schemas";

function Gallery() {
  const query = useSearchParams();
  const planName = query.get("plan") ?? "default";
  const only = query.get("only"); // show one widget (used to measure its size)
  const invalid = query.get("invalid"); // give that widget a parameter its schema refuses (shows the static fallback)
  return (
    <>
      <p className="mb-4 mt-0 text-sm text-muted">Every interactive widget with sample values.</p>
      {WIDGET_IDS.filter((id) => !only || only === id).map((id) => (
        <div key={id} className="mb-6 border-t border-line pt-4">
          <InteractiveBlock block={invalid === id ? { ...SAMPLE_BLOCKS[id], params: { ...(SAMPLE_BLOCKS[id].params as object), not_a_parameter: 1 } } : SAMPLE_BLOCKS[id]} plan={samplePlan(planName, id)} data={id === "core.concept-map" ? SAMPLE_MAP : undefined} />
        </div>
      ))}
    </>
  );
}

export default function VisualsPage() {
  return (
    <Screen title="Widget gallery" needSignIn={false} needConsent={false} showNav={false}>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <Gallery />
      </Suspense>
    </Screen>
  );
}
