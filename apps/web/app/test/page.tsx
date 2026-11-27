import { Suspense } from "react";
import { TestScreen } from "@/components/app/AssessmentScreens";

export default function Page() {
  return (
    <Suspense>
      <TestScreen />
    </Suspense>
  );
}
