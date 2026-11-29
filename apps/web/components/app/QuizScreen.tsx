"use client";

import { Empty, MainButton, Screen } from "./ui";

/**
 * Quiz after a study session. Blocked: the API has no route that gives quiz questions or grades answers,
 * and these chapters have no questions yet (see FEATURES.md). No made-up questions are shown.
 */
export function QuizScreen({ title }: { title: string }) {
  return (
    <Screen title={`Quiz: ${title}`} back="/home" footer={<MainButton href="/home">Back to chapters</MainButton>}>
      <p role="status" className="mb-4 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">Time is up. Your study time was saved.</p>
      <Empty title="Quiz not ready yet">
        There are no quiz questions for {title} yet, and the app cannot check answers yet. The quiz will open here as soon as it is ready.
      </Empty>
    </Screen>
  );
}
