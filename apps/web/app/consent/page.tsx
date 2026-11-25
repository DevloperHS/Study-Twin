import Link from "next/link";
import { PhoneCard } from "@/components/PhoneCard";
import { PickedSubjectsSummary } from "@/components/PickedSubjectsSummary";

/** Placeholder. The real consent screen (text from GET /api/v1/consent) is Milestone 2. */
export default function ConsentPage() {
  return (
    <PhoneCard>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="font-display text-2xl leading-9 font-bold text-title">Consent comes next</h1>
        <PickedSubjectsSummary />
        <Link href="/subjects" className="flex min-h-11 items-center font-display font-medium text-brand underline">
          Change subjects
        </Link>
      </div>
    </PhoneCard>
  );
}
