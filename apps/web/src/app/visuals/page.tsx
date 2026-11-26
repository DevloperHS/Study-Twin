"use client";
// Widget gallery: every widget with sample params. No API needed. Used by the tests and by reviewers.
// ?plan=default|shaky|expose|solid picks the personalisation plan the widgets get.
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Screen } from "@/components/Screen";
import { InteractiveBlock } from "@/visuals/InteractiveBlock";
import { WIDGET_LOADERS } from "@/visuals/registry";
import { SAMPLE_BLOCKS, SAMPLE_MAP, SAMPLE_PLANS } from "@/visuals/samples";
import { WIDGET_IDS } from "@/visuals/schemas";

function Gallery() {
  const planName = useSearchParams().get("plan") ?? "default";
  const plan = SAMPLE_PLANS[planName] ?? SAMPLE_PLANS.default;
  return (
    <>
      <p className="mb-4 mt-0 text-sm text-muted">Every interactive widget with sample values.</p>
      {WIDGET_IDS.filter((id) => id in WIDGET_LOADERS).map((id) => (
        <div key={id} className="mb-6 border-t border-line pt-4">
          <InteractiveBlock block={SAMPLE_BLOCKS[id]} plan={plan} data={id === "core.concept-map" ? SAMPLE_MAP : undefined} />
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
