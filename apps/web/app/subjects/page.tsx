import { PhoneCard } from "@/components/PhoneCard";
import { SubjectPicker } from "@/components/SubjectPicker";
import { SUBJECTS_COPY } from "@/lib/copy";

export default function SubjectsPage() {
  return (
    <PhoneCard>
      <div aria-hidden="true" className="absolute -top-[110px] -left-[110px] size-[200px] rounded-full bg-blob" />
      <div className="relative flex flex-1 flex-col items-center justify-center px-4 pt-[max(56px,calc(env(safe-area-inset-top)+24px))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <h1 className="font-display text-2xl leading-9 font-bold tracking-[0.01em] text-title">
          {SUBJECTS_COPY.title}
        </h1>
        <p className="mt-2 max-w-[320px] text-center font-body text-[13px] leading-[18.2px] text-muted">
          {SUBJECTS_COPY.lead}
          <br />
          {SUBJECTS_COPY.sub}
        </p>
        <SubjectPicker />
      </div>
    </PhoneCard>
  );
}
