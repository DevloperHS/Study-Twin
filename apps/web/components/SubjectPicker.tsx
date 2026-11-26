"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { SUBJECTS_COPY } from "@/lib/copy";
import { DEFAULT_SUBJECT, SUBJECTS, savePickedSubjects, type SubjectId } from "@/lib/subjects";
import { setCurrentSubject } from "@/src/lib/current";
import { SubjectButton } from "./SubjectButton";
import { AtomIcon, CalculatorIcon, DnaIcon, FlaskIcon } from "./SubjectIcons";

const ICONS: Record<SubjectId, ReactNode> = {
  Physics: <AtomIcon />,
  Chemistry: <FlaskIcon />,
  Maths: <CalculatorIcon />,
  Biology: <DnaIcon />,
};

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);
const PREV_KEYS = new Set(["ArrowLeft", "ArrowUp"]);

type Props = {
  initial?: SubjectId;
  /** Called with the picked subject. Defaults to saving it and going to consent, which opens Home. */
  onContinue?: (subject: SubjectId) => void;
};

/** Single choice (radio group): one subject is always selected, Physics by default. */
export function SubjectPicker({ initial = DEFAULT_SUBJECT, onContinue }: Props) {
  const router = useRouter();
  const [picked, setPicked] = useState<SubjectId>(initial);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (index: number) => {
    const n = SUBJECTS.length;
    const i = ((index % n) + n) % n;
    setPicked(SUBJECTS[i].id);
    refs.current[i]?.focus();
  };

  const handleKeyDown = (index: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (NEXT_KEYS.has(e.key)) select(index + 1);
    else if (PREV_KEYS.has(e.key)) select(index - 1);
    else if (e.key === "Home") select(0);
    else if (e.key === "End") select(SUBJECTS.length - 1);
    else return;
    e.preventDefault();
  };

  const handleContinue = () => {
    if (onContinue) {
      onContinue(picked);
      return;
    }
    savePickedSubjects([picked]);
    setCurrentSubject(picked);
    router.push("/consent");
  };

  return (
    <>
      <div
        role="radiogroup"
        aria-label="Subjects"
        className="mt-10 grid w-full max-w-[326px] grid-cols-2 gap-x-6 gap-y-9 [@media(max-height:700px)]:mt-6 [@media(max-height:700px)]:gap-y-5"
      >
        {SUBJECTS.map((s, i) => (
          <SubjectButton
            key={s.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            label={s.label}
            exams={s.exams}
            icon={ICONS[s.id]}
            selected={picked === s.id}
            tabIndex={picked === s.id ? 0 : -1}
            onSelect={() => setPicked(s.id)}
            onKeyDown={handleKeyDown(i)}
          />
        ))}
      </div>
      <div className="mt-auto flex w-full flex-col items-center pt-11 [@media(max-height:700px)]:pt-6">
        <button
          type="button"
          onClick={handleContinue}
          aria-describedby="subjects-hint"
          className="flex h-16 w-full max-w-[326px] cursor-pointer items-center justify-center rounded-[32px] border-0 bg-brand font-display text-lg leading-none font-medium text-white outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
        >
          {SUBJECTS_COPY.cta}
        </button>
        <p id="subjects-hint" className="mt-3.5 text-center font-body text-xs leading-4 text-muted">
          {SUBJECTS_COPY.hint}
        </p>
      </div>
    </>
  );
}
