"use client";

import { HomeTour } from "@/components/app/HomeTour";
import { ResumeRuns } from "@/components/app/ResumeRuns";
import { CardLink, MainButton, Screen, Section } from "@/components/app/ui";
import { useCurrentSubject } from "@/src/lib/current";

/** Home for the one open subject. Every feature of the API is one tap away. */
export default function HomePage() {
  const s = useCurrentSubject();
  return (
    <Screen title={s ? s.label : "Study Twin"} back="none" right={<HomeTour />} footer={<MainButton href="/learn">Continue learning</MainButton>}>
      <ResumeRuns />
      <Section title="Learn">
        <CardLink href="/learn" title="Chapters" sub="Overview, prerequisite map and lessons" />
        {s && <CardLink href={`/subjects/${s.slug}`} title="3D notes" sub="Book-style notes with 3D figures" />}
      </Section>
      <Section title="Practise and revise">
        <CardLink href="/revision" title="Revision" sub="Due today, quick refreshers, chapter revision" />
        <CardLink href="/progress" title="Progress" sub="What you know, and wrong beliefs to fix" />
      </Section>
      <Section title="Your tools">
        <CardLink href="/notes" title="Notes and search" sub="Saved notes and one search box" />
        <CardLink href="/timer" title="Study timer" sub="Up to 60 minutes with a goal" />
        <CardLink href="/settings" title="Settings" sub="Subject, questions, your data" />
      </Section>
    </Screen>
  );
}
