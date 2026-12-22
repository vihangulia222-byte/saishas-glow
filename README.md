# Saisha’s Glow

A browser-based first-person invitation, short cinematic flight, and fixed-position 360-degree star exploration experience. The project is a static ES module app with Three.js r188 loaded from jsDelivr; it has no build step or additional runtime dependencies.

## Audit and baseline

The active workspace contained no app source or repository files. A nearby `PROJECT-NEWFOUNDLAND` app is a separate geographic project, so this implementation was created in a new `outputs/saishas-glow` folder without changing that project.

Baseline findings:

- No Saisha’s Glow code, assets, dependencies, tests, or prior working features were present in the active workspace.
- No original drawing, soundtrack file, character reference, or creator dedication was supplied.
- The pasted catalogue lists 27 Looks, 27 Personality, and 55 Just Random titles (109 listed titles) while also saying the source has 111 entries and two exclusions. The two source exclusions are not identified in the pasted text.
- Three overtly sexual entries are withheld for this teen-facing implementation. The implemented, discoverable catalogue therefore contains 106 titles: 27 Looks, 27 Personality, and 52 Just Random. Its counter and tests use the implemented total.

## Run

Serve this folder over HTTP because the browser loads ES modules and Three.js from a CDN. From this folder run `node serve.mjs`, then open `http://127.0.0.1:4174` in a modern browser. Three.js requires network access on first load.

Run the automated catalogue and distribution checks with `node --test` (Node.js 18+). No package installation is needed.

## Creator settings

- `src/catalogue.js`: approved titles, internal categories, and stable IDs.
- `src/settings.js`: distribution seed, visual palette, initial audio level, and blank dedication.
- `src/audio.js`: original generated ambient score; replace this module if the creator later supplies an audio asset.

The dedication field is intentionally empty. Ordinary star panels render only the title from `catalogue.js`.

## Controls

- Opening field and exploration: drag to look, arrow keys or WASD to look.
- Universe only: click or tap a star to open it; mouse wheel or pinch to zoom.
- Escape closes an open star panel. Space pauses keyboard and motion view changes.
- The Motion button requests device orientation after an explicit tap. On iOS this may open the browser’s motion permission prompt. Touch drag remains available.
- The soundtrack attempts to start on page load and starts again on the YES gesture if browser autoplay is blocked. Its volume and mute controls appear after the journey.

## Progress and verification

| Milestone | Status |
| --- | --- |
| First-person opening and boarding | Reviewed in desktop Edge. Saisha's abstract silhouette boards first; the visitor camera moves up the ramp and into the cabin. No visitor avatar is created. |
| Takeoff and planet flyby | Reviewed in desktop Edge through the ascent and space sequence. The field fades away, planets sit at a separate altitude and the route passes beside them. The ringed planet and heart arrival were visible. |
| Heart and universe | Reviewed in desktop Edge. The heart is about 21% smaller, with its core, pink aura, pulse and particle layer retained. Star rendering uses a single instanced glow mesh. |
| Soundtrack and controls | Generated major-key score revised; YES starts playback and the mute/volume controls appeared. The audio was not audibly evaluated in this environment. |
| Desktop interactions | Opening and universe rendered in Edge; persistent discovery count and HUD appeared. |
| Mobile layout and touch | Safe-area spacing, compact breakpoints and 44px mobile buttons are implemented. No phone or mobile viewport was available for live verification. |
| Rendering performance | Adaptive frame sampling and pixel-ratio adjustment are implemented. No actual FPS reading was captured, so no FPS result is claimed. |
| Automated checks | `node --check` passed for the edited JavaScript modules; `node --test` passed all 5 existing checks. |

No physical iPhone or Android test is claimed. A character reference was not supplied, so Saisha is represented by an abstract silhouette. The scene has no bloom post-processing pass; its layered glow remains lightweight for mobile hardware. Adaptive quality uses the browser's measured frame cadence, but a live FPS figure was not captured during this review.
