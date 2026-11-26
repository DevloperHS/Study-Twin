/**
 * Welcome carousel slides. Change a slide by editing only this file.
 * figure: { type: "svg", name } uses a component from src/components/onboarding/figures (see FIGURES there);
 *         { type: "image", src } shows a file from public/ (for example /onboarding/x.png), object-fit contain,
 *         alt text = the slide title unless `alt` is given. `fit: "cover"` fills the panel instead.
 */
export type SvgFigureName = "three-d-ask" | "forgetting-curve";
export type SlideFigure =
  | { type: "svg"; name: SvgFigureName }
  | { type: "image"; src: string; alt?: string; fit?: "contain" | "cover" };
export type OnboardingSlide = { id: string; title: string; subtitle: string; figure: SlideFigure };

export const ONBOARDING_SLIDES: OnboardingSlide[] = [
  {
    id: "learn-forward",
    title: "Learn Forward, Fix Backward",
    subtitle:
      "Study Twin remembers every concept you learn, finds the real reason behind each mistake, and brings weak topics back at the right time. Built for JEE and NEET.",
    figure: {
      type: "image",
      src: "/hero.webp",
      alt: "A student in yellow headphones writes in a notebook beside a laptop and a stack of books",
      fit: "cover",
    },
  },
  {
    id: "see-in-3d",
    title: "See it in 3D. Ask anything.",
    subtitle: "Turn the concept around, tap or circle any word or formula, and get a clear explanation.",
    figure: { type: "svg", name: "three-d-ask" },
  },
  {
    id: "fix-the-cause",
    title: "Fix the real cause. Revise on time.",
    subtitle: "We find the idea behind each mistake and bring it back just before you forget it.",
    figure: { type: "svg", name: "forgetting-curve" },
  },
];
