/**
 * Screen text in one place. Welcome copy is a proposal waiting for the owner's approval
 * (the design shipped placeholder text from a reference image).
 */
export const WELCOME = {
  title: "Learn Forward, Fix Backward",
  body: "Study Twin remembers every concept you learn, finds the real reason behind each mistake, and brings weak topics back at the right time. Built for JEE and NEET.",
  cta: "Let's Go",
} as const;

export const SUBJECTS_COPY = {
  title: "Pick Your Subject",
  lead: "Learn forward, fix backward.",
  sub: "Choose the subject you want to study first.",
  cta: "Continue",
  hint: "You can change your subject anytime.",
} as const;

export const TOPICS_COPY = {
  back: "Subjects",
  lead: "Pick a topic to study.",
  comingSoon: "Coming soon",
  topicsComingSoon: "Topics coming soon",
  topicsComingSoonBody: "We're still writing the notes for this subject.",
} as const;

export const READER_COPY = {
  focus: "Focus mode",
  focusShort: "Focus",
  focusOn: "Focus mode on",
  focusHint: "Tap the top of the screen to show this bar.",
  focusLimit: "Full screen, screen stays awake. A web app can't lock your phone or block other apps.",
  back: "Back",
  openNewTab: "Open in new tab",
  blockedHint: "Notes not showing?",
  newTab: "(opens in a new tab)",
} as const;
