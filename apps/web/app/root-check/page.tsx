import { Suspense } from "react";
import { RootCheckScreen } from "@/components/app/AssessmentScreens";

export default function Page() {
  return (
    <Suspense>
      <RootCheckScreen />
    </Suspense>
  );
}
