import type { ComponentType } from "react";
import type { SvgFigureName } from "@/src/data/onboarding-slides";
import { ForgettingCurveFigure } from "./ForgettingCurveFigure";
import { ThreeDAskFigure } from "./ThreeDAskFigure";

export const FIGURES: Record<SvgFigureName, ComponentType> = {
  "three-d-ask": ThreeDAskFigure,
  "forgetting-curve": ForgettingCurveFigure,
};
