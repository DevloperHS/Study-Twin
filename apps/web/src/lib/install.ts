export type InstallInput = {
  completedTopic: boolean;
  standalone: boolean;
  hasPromptEvent: boolean;
  isIos: boolean;
  dismissed: boolean;
};

export type InstallAdvice = "none" | "button" | "ios-hint";

/** PRD 2.12: Android shows Install after the first completed topic. iPhone shows a short hint. */
export function installAdvice(i: InstallInput): InstallAdvice {
  if (!i.completedTopic || i.standalone || i.dismissed) return "none";
  if (i.isIos) return "ios-hint";
  return i.hasPromptEvent ? "button" : "none";
}
