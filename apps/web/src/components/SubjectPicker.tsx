"use client";
import { ALL_SUBJECTS, type SubjectName } from "@/lib/queries";

type Props = { value: SubjectName[]; onChange: (next: SubjectName[]) => void };

export function SubjectPicker({ value, onChange }: Props) {
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="sr-only">Subjects</legend>
      <div className="flex flex-col gap-3">
        {ALL_SUBJECTS.map((s) => {
          const on = value.includes(s);
          return (
            <label
              key={s}
              className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 ${on ? "border-2 border-black" : "border-line"}`}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => onChange(on ? value.filter((x) => x !== s) : ALL_SUBJECTS.filter((x) => x === s || value.includes(x)))}
                className="h-6 w-6 accent-black"
              />
              <span className="text-lg font-medium">{s}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
