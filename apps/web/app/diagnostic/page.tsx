import { Suspense } from "react";
import { DiagnosticScreen } from "@/components/app/AssessmentScreens";

export default function Page() {
  return (
    <Suspense>
      <DiagnosticScreen />
    </Suspense>
  );
}
