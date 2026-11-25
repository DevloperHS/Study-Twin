"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SUBJECTS_COPY } from "@/lib/copy";
import { SUBJECTS, savePickedSubjects, type SubjectId } from "@/lib/subjects";
import { SubjectButton } from "./SubjectButton";
import { AtomIcon, CalculatorIcon, DnaIcon, FlaskIcon } from "./SubjectIcons";

const ICONS: Record<SubjectId, ReactNode> = {
  Physics: <AtomIcon />,
  Chemistry: <FlaskIcon />,
  Maths: <CalculatorIcon />,
  Biology: <DnaIcon />,
};

type Props = {
  initial?: SubjectId[];
  /** Called with the picked subjects (API order). Defaults to saving them and going to consent. */
  onContinue?: (subjects: SubjectId[]) => void;
};

export function SubjectPicker({ initial = [], onContinue }: Props) {
  const router = useRouter();
  const [picked, setPicked] = useState<ReadonlySet<SubjectId>>(() => new Set(initial));

  const toggle = (id: SubjectId) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const chosen = SUBJECTS.filter((s) => picked.has(s.id)).map((s) => s.id);
  const canContinue = chosen.length > 0;

  const handleContinue = () => {
    if (!canContinue) return;
    if (onContinue) {
      onContinue(chosen);
      return;
    }
    savePickedSubjects(chosen);
    router.push("/consent");
  };

  return (
    <>
      <div
        role="group"
        aria-label="Subjects"
        className="mt-10 grid w-full max-w-[326px] grid-cols-2 gap-x-6 gap-y-9 [@media(max-height:700px)]:mt-6 [@media(max-height:700px)]:gap-y-5"
      >
        {SUBJECTS.map((s) => (
          <SubjectButton
            key={s.id}
            label={s.label}
            exams={s.exams}
            icon={ICONS[s.id]}
            selected={picked.has(s.id)}
            onToggle={() => toggle(s.id)}
          />
        ))}
      </div>
      <div className="mt-auto flex w-full flex-col items-center pt-11 [@media(max-height:700px)]:pt-6">
        <button
          type="button"
          onClick={handleContinue}
          disabled={!canContinue}
          aria-describedby="subjects-hint"
          className="flex h-16 w-full max-w-[326px] cursor-pointer items-center justify-center rounded-[32px] border-0 bg-brand font-display text-lg leading-none font-medium text-white outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45"
        >
          {SUBJECTS_COPY.cta}
        </button>
        <p id="subjects-hint" className="mt-3.5 text-center font-body text-xs leading-4 text-muted">
          {SUBJECTS_COPY.hint}
          {!canContinue && <span className="sr-only"> {SUBJECTS_COPY.pickOne}</span>}
        </p>
      </div>
    </>
  );
}
