# Notes shown inside the app

Each folder is a self-contained notes page that the reader (`/subjects/<subject>/<topic>`) shows in an iframe.

| Folder | Source | Libraries |
|---|---|---|
| `magnetism/` | Claude artifact `XjbJqpKKGgSUZyvQiFk75W` (Magnetism and Matter, NCERT Class 12 Ch. 5) | `three.min.js` = three r128 (npm `three@0.128.0`, `build/three.min.js`, byte-identical); `katex.min.js` = KaTeX 0.16.11 (npm `katex@0.16.11`, `dist/katex.min.js`, byte-identical); `katex.css` = KaTeX CSS with its fonts inlined as data URIs |

`index.html` is the artifact page unchanged except for an added comment and `<link>` before `</head>` that loads `../in-app.css`
(white pages instead of the dark desk). The page also loads Inter and Source Serif 4 from Google Fonts.

To add notes: put the page in a new folder here, then set `notes: { status: "in-app", ... src: "/notes/<folder>/index.html" }`
for the topic in `src/data/physics-topics.ts`.
