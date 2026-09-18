# Mirror Hall — source

This bundle is the complete source for the **Mirror Hall** section: a single self-contained
`mirror-hall.html` file plus any assets it needs (in `assets/`). It's a plain HTML/CSS/JS
screen-section — no build step, no framework — with the tunable values grouped in a `CONFIG`
block near the bottom of the file.

## Drop it into your AI

Hand this whole folder to your AI coding assistant — Claude, Cursor, Copilot, v0, whatever you
use — and ask it to reimplement the section inside the project you already have, whether that's
**React, Next.js, Vue, Svelte, or a plain HTML/JS site**. Because everything lives in one file
with the layout, styles and interaction together, the assistant can lift the markup, CSS and
behaviour and wrap them in a component that fits your stack. A prompt as simple as *"turn this
section into a reusable React component, keeping the CONFIG values adjustable"* is enough to start.

## Run it as-is first

Serve it from a local web server rather than double-clicking (relative asset paths + ES modules
need a real origin):

```sh
npx serve .          # then open the printed URL and click mirror-hall.html
# or:  python3 -m http.server
```

Tweak the values in the `CONFIG` object to make the section your own, then port it across with
your AI.
