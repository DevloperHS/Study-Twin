"use client";

import { Muted, Screen } from "@/components/app/ui";
import { InteractiveBlock } from "@/src/visuals/InteractiveBlock";
import { SAMPLE_BLOCKS, SAMPLE_MAP, samplePlan } from "@/src/visuals/samples";
import { WIDGET_IDS } from "@/src/visuals/schemas";

/** Every widget with sample values, for reviewers. Not linked from the app; nothing here is a student's data. */
export default function VisualsPage() {
  return (
    <Screen title="Interactive samples" back="/home">
      <Muted>Every interactive widget with sample values, for reviewers. The concept map shows sample states, not yours.</Muted>
      <div className="mt-4 flex flex-col gap-6">
        {WIDGET_IDS.map((id) => (
          <InteractiveBlock key={id} block={SAMPLE_BLOCKS[id]} plan={samplePlan("default", id)} data={id === "core.concept-map" ? SAMPLE_MAP : undefined} />
        ))}
      </div>
    </Screen>
  );
}
