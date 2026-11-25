# Study Twin – UI spec (onboarding pages 1 and 2)

Source of truth: `onboarding-1-welcome.html` and `onboarding-2-subjects.html` (exact inline CSS) and the two PNGs next to them.
Design size: card 390 x 738 CSS px (phone screen). Build mobile-first; on wider screens centre the card.

## Tokens
| Token | Value |
|---|---|
| Page background | #E3FDF7 |
| Brand teal (buttons, selected ring, check badge) | #0B685F |
| Hero green | #158A73 |
| Title navy | #051438 |
| Accent yellow (active pager dot) | #FDC602 |
| Inactive dot | #D9DFE5 |
| Body text page 1 | #000000 |
| Secondary grey text | #6B7280 |
| Unselected subject circle / icon / label | #EEF2F3 / #6F7C88 / #4B5563 |
| Card radius | 54px, sheet top radius 45px |
| Card shadow | 0 10px 44px -2px rgba(5,100,70,0.2) |

Fonts: Poppins 400/500/600/700 (titles, labels, buttons) and Roboto 400 (body). Load with `next/font`.

## Page 1 – Welcome
Green hero with illustration (`hero.webp`, 390 wide) and a white bottom sheet starting at y=395.
Three pager dots (first yellow), title (Poppins 700, 24/36), body (Roboto 13/18.2), pill button "Let's Go" (204 x 69, teal).
Copy on this page is PLACEHOLDER text from a reference image. Do not treat it as final. Rewrite it for Study Twin
("Learn forward, fix backward" for JEE and NEET) and confirm the new text with the owner.

## Page 2 – Pick Your Subjects
- Title "Pick Your Subjects". Subtitle: "Learn forward, fix backward." / "Choose the subjects you want to study first."
- 2 x 2 grid of subject buttons, circle 116px with a 54px line icon: Physics (atom), Chemistry (flask), Mathematics (calculator symbols), Biology (DNA).
- Under each name a small exam tag: Physics "JEE · NEET", Chemistry "JEE · NEET", Mathematics "JEE", Biology "NEET".
- Multi-select. Selected = white circle, 3px teal ring, teal icon and label, check badge top right. Unselected = grey circle.
  Use real `<button aria-pressed>`.
- Button "Continue" (326 x 64, teal), caption "You can add or change subjects anytime."
- Subject list matches the PRD and the consent/subject routes in `docs/specs/identity_consent.md`.

## Accessibility
Text contrast 4.5:1 or better, touch targets 44px or more, decorative SVG `aria-hidden`.
