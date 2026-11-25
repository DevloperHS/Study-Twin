# Study Twin – UI spec (onboarding pages 1 and 2, topics page)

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
- Title "Pick Your Subject". Subtitle: "Learn forward, fix backward." / "Choose the subject you want to study first."
- 2 x 2 grid of subject buttons, circle 116px with a 54px line icon: Physics (atom), Chemistry (flask), Mathematics (calculator symbols), Biology (DNA).
- Under each name a small exam tag: Physics "JEE · NEET", Chemistry "JEE · NEET", Mathematics "JEE", Biology "NEET".
- Single choice (radio). Exactly one subject is selected at all times, Physics by default; tapping another moves the selection.
  Selected = white circle, 3px teal ring, teal icon and label, check badge top right. Unselected = grey circle.
  `role="radiogroup"` with `<button role="radio" aria-checked>`; only the selected one is in the tab order;
  arrow keys (and Home/End) move focus and selection, wrapping at the ends.
- Button "Continue" (326 x 64, teal), always enabled, goes to `/subjects/<subject>`. Caption "You can change your subject anytime."
- Subject list matches the PRD and the consent/subject routes in `docs/specs/identity_consent.md`.

## Topics page – `/subjects/<subject>`
- Same white card and corner blob as page 2. Back link "Subjects" top left (44px tall), title = subject name, subtitle "Pick a topic to study."
- One card per topic (white, 24px radius, 2px #EEF2F3 border, selected-shadow): title (Poppins 600 15/22, navy),
  meta line (Roboto 12/16 grey) "NCERT Class 12 · chapter".
- Notes: full-width teal pill link (44px+ tall) to the Reader `/reader/<topic>`, same tab.
- Sections (e.g. "Voids"): outlined teal pills under the button, to `/reader/<topic>?page=N`.
- Notes not ready: grey line saying which notes, plus a grey "Coming soon" pill. No link.
- Subjects with no topics yet: grey panel "Topics coming soon".
- Topics live in `apps/web/src/data/<subject>-topics.ts` (Physics, Chemistry); add a topic there.

## Reader – `/reader/<topic>[?page=N]`
- Mobile screen: max width 480px, centred, height 100dvh, no page scroll (only the notes scroll inside the iframe).
- Slim app header, one 48px row in brand teal #0B685F: back arrow (`router.back()`, or the subject page when opened
  directly), title in white (one line, truncated), compact "Focus" switch (`role="switch"`, accessible name "Focus mode").
- Below: a borderless full-height iframe (`allow="autoplay"`) with the notes. `?page=6` opens `#page6`.
- Notes on another site: a small "Notes not showing? Open in new tab" line under the header (many sites, claude.ai
  included, refuse to be framed). Today every topic uses a local copy under `public/notes/`, so the line is not shown.
- **Focus mode on:** the reader fills the whole screen (browser full screen where allowed) and asks the browser to keep the
  screen awake (Wake Lock). A white bar at the top says "Focus mode on" and, as PRD 2.9 / US-8 require, that a web app
  can't lock the phone or block other apps. The bar hides itself after **2 seconds**; a small grey pill marks the top edge.
  A tap in the top 64px (also inside the notes) or any key shows it again for 2 seconds. Leaving browser full screen
  keeps focus mode on and shows the bar. Only the switch turns focus mode off.

## Accessibility
Text contrast 4.5:1 or better, touch targets 44px or more, decorative SVG `aria-hidden`.
