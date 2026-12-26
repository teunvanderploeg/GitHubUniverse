# Inside GitHub Universe

[Open the atlas](https://teunvanderploeg.github.io/GitHubUniverse/) · [Return to the README](../README.md)

A star system is a view of one dated profile. Loading data, deciding what existed at a given moment and drawing it are separate operations. Both renderers, the repository directory and video export read the same clock.

## 1. Bound the cost of a lookup

[The data adapter](../src/data.ts) takes a page reader. In the browser it uses anonymous fetch with credentials omitted. During a snapshot build, [the maintainer script](../scripts/snapshot.ts) runs the GitHub CLI locally. Both use the public owner repository listing, verify the owner and require both public visibility and a false private flag before loading history.

Requests use 100 rows per page and stop when the response has no next link. The client builds subsequent URLs itself. A response interrupted after a successful page retains the earlier rows and sets a partial flag. A missing user, an empty owner, an empty commit history, a timeout and an exhausted budget each have different UI outcomes.

| Source | Browser bound | Retained fields |
| --- | ---: | --- |
| Owner repositories | 10 pages | Name, description, fork and archive flags, creation and push times, primary language, size, stars and default branch |
| Default branch commits | 3 pages per repository | SHA, committer date, short public subject and linked author login when available |
| Releases | 3 pages | Published time and tag, excluding drafts |
| Pull requests | 3 pages | Number, creation and closing time, merged flag |
| Languages | One response | Byte totals by language |
| Manifest | One supported root file | Up to 60 package identifiers and the file name |
| City | Up to four API calls plus eight bounded public source reads | Revision IDs, eligible paths, dates, sizes, line counts and issue lifetimes |
| Connections | Up to eight calls per requested scan | Public memberships, fork endpoints and account types |
| Live | Latest 100 public events per poll | A baseline of IDs and a short in-memory activity log |

A live profile initially requests two histories when more than ten core requests remain. Further histories run in sequence when selected. The date under the username reveals coverage and a batch action. Starting another profile cancels outdated work. Rate-limit response headers and Retry-After govern the next attempt. Only the opt-in activity feed polls. The app can keep showing the current galaxy when new requests fail.

[The cache](../src/cache.ts) stores up to four live profile projections below 900,000 serialized characters each. Fresh lifetime is 30 minutes from catalog acquisition. Stale reads after an error stop at 24 hours. Old entries are pruned on subsequent writes. Disabling storage leaves the in-memory map functional. The [subject filter](../src/subject.ts) takes the first line of a public commit message, normalizes whitespace and keeps up to 140 Unicode code points. It omits lines that look like contact details, URLs, local paths or credentials. This is a heuristic. The projection omits message bodies, Git email fields and raw API responses. The viewer falls back to the short SHA when no subject is available.

### A second clock for live events

[The watcher](../src/network/live.ts) checks account type, then reads the public organization feed or the user’s public actions. Only public events on repositories belonging to the selected account qualify. A user’s feed misses pushes by other people. The first page establishes a baseline, so enabling Live never celebrates an old release. Later pages deduplicate up to 500 IDs and process changes oldest first. A closed pull with no merge evidence can trigger one confirmation per poll.

The minimum interval is three minutes. A longer server interval takes precedence. The loop pauses in hidden tabs and backs off on errors. The shared request budget suppresses calls during a rate limit. Fast bursts can outrun the most recent page. GitHub may also delay an event. [The feed](../src/feed.ts) keeps twelve recent entries, groups changes by world and refreshes histories for at most two affected worlds per poll. A missing planet triggers a single catalog page. The current view stays on a scrubbed date unless it was already following the latest point. These overlays remain in memory. Loading another profile clears them.

### What the clock can prove

The first instant is the earliest creation time among loaded public repositories. A fork may have commits older than its creation. Those towers first appear when the fork exists. A commit timestamp is the Git committer date. The totals span all authors and can count the same inherited commit in multiple repositories.

There is no historical census of deleted repositories, previous owners, renamed projects, old default branches or language changes. A pull request uses its recorded creation and final close dates, so earlier close and reopen cycles are invisible. Capped history favors recent API pages. A quiet period can indicate missing data.

GitHub exposes the current archive flag. With no dated archive record, the last push is the proxy for the onset of archived ruins. Ordinary dormancy uses a year since the last visible change.

The trade graph is a name-based approximation. The parser chooses one current manifest based on primary language. It reads runtime packages from package.json and composer.json, plus common declarations in requirements.txt, Cargo.toml, Package.swift and go.mod. It never evaluates scripts or installs packages. Matching a repository name takes precedence over linking to the previous project with that package. Shared names can be ambiguous across registries. Nested workspaces, lockfiles, renamed imports and transitive dependencies can be missed.

## 2. Make time reversible

[The clock](../src/model.ts) uses UTC milliseconds. Commits are sorted once. An upper-bound binary search includes every event at or before a given time, including ties. Scrubbing back through a repository with hundreds of commits performs the same lookup as scrubbing forward. The skyline reads the resulting instance count.

The galaxy plays 24 seconds of linear calendar time at normal speed. The histogram combines births and commits and scales bar heights logarithmically. The [planet timeline](../src/events.ts) places a tick at creation, each distinct observed change and the survey cutoff. A binary search maps UTC time to a fractional position between ticks. Dragging snaps to the nearest tick. Dates before a fork was created share the creation tick and retain their original labels.

The [activity inspector](../src/inspector.ts) orders commits, releases, pull-request openings and their merges or closures. The list includes later changes as navigation targets. The selected row, counts and skyline reflect the current clock. Play advances one row every 1.8 seconds at 1×. Timelapse interpolates through the distinct timestamps in 11 seconds at 1×. When multiple events share an instant, stepping preserves the chosen row. A share link adds a change identifier when the timestamp alone would select a different row.

### Why planets stay in place

An early prototype compacted the repository array on every birth. When one project appeared, dozens of worlds crossed the star at once. [The orbit schedule](../src/layout.ts) now starts at the present and processes creations in reverse.

1. Reserve twelve inner positions. Give recent non-forks and different primary languages priority. Place the rest on a golden-angle spiral.
2. Remove the newest remaining repository. If it leaves an inner vacancy, fill exactly that vacancy from the outer system, or from the last occupied inner position.
3. Save a dated change only for the replacement. Reverse playback follows those changes in the opposite direction.

At most one existing world changes places per birth. A unit test checks seat uniqueness and the inner positions at every timestamp. Numeric radius combines a composition-dependent base size with a small logarithmic adjustment for the repository size reported by GitHub. It should not be read as a direct measure of code volume.

### Directing a tour

[The itinerary](../src/story.ts) picks a growth milestone, an open pull, a release, a linked contributor and a dormant project where evidence exists. It favors different projects and sorts events chronologically between the first known creation and the survey date. Metadata-only profiles can show a birth without inventing a launch. [The player](../src/tour.ts) connects stops with calendar time, switches to the event-weighted project clock for close approaches and restores the original map time on exit. Explore opens the selected stop at its recorded date. The score starts with a user gesture and can be muted.

## 3. Build the planets in Blender

The scripts run in separate background Blender processes with factory settings. The app ships their outputs. No Blender process runs while you explore.

| Material | Technique | Runtime use |
| --- | --- | --- |
| [Ocean](../scripts/blender/ocean.py) | Spherical noise, elevation bands and a separate weather field | Land mask, ocean highlights, moving cloud shadows |
| [Volcanic](../scripts/blender/rock.py) | Impact craters, relief and fracture networks | Bump lighting, night-side emission and cratered release moons |
| [Gas](../scripts/blender/gas.py) | Turbulent bands, vortex deformation and an RGBA density strip | Giant storms, orbital gaps and reciprocal shadows |
| [Ice](../scripts/blender/ice.py) | Cycles emission bakes of warped Voronoi boundaries and noise | Pressure ridges, blue channels and pink crystal variants |
| [City kit](../scripts/blender/city.py) | Six architectural silhouettes with triangulated facades | Instanced towers, window lighting and street-level picking |
| [Miniatures](../scripts/blender/kit.py) | Joined primitives, triangulated faces and material indices | Instanced tower districts, pressure suits and courier ships |

![An ocean planet with a cyclone and three release satellites](media/ocean.webp)

[The shader](../src/shaders.ts) samples each family’s maps in spherical coordinates. The repository name seeds longitude, axial tilt, settlement locations and satellite phase. Language diversity is one minus the largest language’s fraction of total bytes. It perturbs texture coordinates. Texture coordinates slow their distortion near the poles to avoid pinching.

A height gradient is projected onto the local tangent plane before shading. The day side receives direct light. The opposite hemisphere retains faint atmospheric light and additive windows or lava. A ring fragment tests its distance from the star ray through the planet center. The planetary surface intersects the same light ray with the ring plane and samples the alpha strip to shade the matching shadow.

The [stage](../src/stage.ts) transforms the system into an orthographic view. During travel the scale interpolates exponentially and the projection follows the selected planet into the open space next to the inspector. On narrow screens the inspector sits below the globe. The map uses a canvas for orbit paths and a separate WebGL layer for three-dimensional surfaces. HTML buttons and the searchable directory expose the destinations without requiring precise pointer hits.

### Light, motion and depth

The planet shader also projects the direction to the star past up to eight moon positions. The distance from the ray to a satellite sets eclipse coverage with a soft edge. A thin atmosphere approximates Rayleigh and forward-peaked Mie scattering along the limb. Two scrolling height fields break up ocean reflections. Noise modulates polar curtains and occasional cloud flashes. These are artistic effects. Solar flares, auroras and the 2,600 instanced asteroids carry no activity data.

The [nebula](../src/nebula.ts) ray marches a seeded 64³ density texture at reduced screen resolution. WebGPU runs a 14-step WGSL shader. A 10-step WebGL 2 shader handles browsers without WebGPU. The two paths share density and palette. Motion updates are throttled to roughly 13 Hz, except during capture, when every output frame needs a fresh GPU texture. Append `?webgl=1` to test the GLSL path. The main globe renderer always uses WebGL 2 in 3D mode.

[The lens](../src/lens.ts) renders to a half-float target with a depth texture when supported and below 4.5 million drawing-buffer pixels. A single filter samples highlights for bloom, defocuses distant layers in close approaches and applies radial shutter blur from the change in zoom. It compresses the brightest values for ordinary displays. Direct rendering remains available. Detected software rasterizers start at a lower pixel ratio with the extra effects disabled. The 2D map bypasses the globe renderer entirely.

## 4. From a file to a district

[The survey builder](../scripts/cities.ts) checks current public visibility and owner, then uses a temporary bare repository and a blob-filtered fetch at the pinned commit. It walks up to 300 first-parent revisions. Only eligible source paths are considered. Generated dependencies, hidden directories, credentials and binary data are excluded. The build counts physical lines, keeps compact path changes and discards the temporary repository. No file bodies are distributed in the survey.

The 47 bundled surveys contain 768 first-parent revisions, 1,455 unique paths counted per repository, 93 removals and 22 issue lifetimes. Following first parents means the city sees a merged change at integration time. The orbit view counts the full loaded commit graph, including side branches. The two counts answer different questions.

[Live surveys](../src/citydata/live.ts) sample the earliest, middle and latest available trees when history permits. The app reads up to eight public source blobs of at most 64,000 bytes each with a total budget of 240,000 bytes. It discards the bytes after counting and marks heights estimated from bytes divided by 42 with ≈. A file missing from a truncated tree cannot prove a deletion. A rename can look like a removal and a new path. Changes between samples, intermediate issue reopens and paths outside the 400-file cap may be absent. Survey failures expose a labeled fallback of up to 180 commit markers.

A [worker](../src/citydata/worker.ts) reconstructs the projected changes, with a synchronous fallback. Six recent surveys can stay in memory for 30 minutes. [The layout](../src/surface/layout.ts) groups paths by directory, sorts the districts by weight and reserves stable lots. An inactive lot stays reserved so scrubbing through a deletion never shuffles its neighbors. The height term is the normalized log of one plus the line count, raised to 2.6. A file’s revision chart jumps to observed changes and links to the corresponding GitHub blob.

[The renderer](../src/surface/skyline.ts) instances six Blender kits and makes buildings ease toward their historical heights. A quadtree refines nearby terrain and skirts hide seams between resolutions. District bounds reject invisible work. Picking tests candidate bounds before triangle intersections. A mirrored camera supplies water reflections. The connected road grid supports pedestrians and vehicles. Open issues place cranes, merged pulls bring couriers, and published releases launch ships. Ships repeat as visual markers. The city clock controls which markers exist.

## 5. Fly between profiles

[Flight](../src/flight/navigation.ts) uses a perspective camera and a separate collision-safe arrangement that prioritizes a varied opening view. The galaxy map, flight and city share the selected project and date. The transition into the atmospheric city joins separate scenes. Distances and speeds are fictional. The [ship](../src/flight/ship.ts) derives a call sign, color, sweep, wingspan and spine from the username. Flight caps detailed spheres at 32 and release moons at eight per planet. Distant targets start as points. The fallback chart shares the movement model and supports landing.

Clicking a globe casts a ray against the visible planetary spheres and sends the nearest hit to the same autopilot as a label or destination selection. The pilot turns toward a clear waypoint, limits acceleration until aligned and slows near the orbit radius. Manual thrust or steering takes over. A circular dead zone and a progressive response curve keep the ship steady near the center. The chase camera follows the turn with exponential damping. The cockpit follows the hull directly. Reduced motion removes bank and camera lag.

[The navigator](../src/expedition.ts) suspends the galaxy animation, isolates keyboard focus and associates each view with an abort signal. Landing from flight returns to the ship on takeoff. Landing from the inspector returns to the planet. Changing modes cancels listeners, requests and rendering work for the outgoing view.

[Connections](../src/network/graph.ts) collects linked contributors, public fork relationships and available public organizations. Shared history requires both accounts to have contributed to the same original project. Inherited fork commits are labeled separately. Gold marks the selected account, mint marks contributors and members, blue indicates fork history and violet spirals identify organizations. The starter chart bundles public relationships. Other profiles require an explicit scan for additional fork and membership evidence. Sampled scans are cached for 30 minutes. An animated crossing loads a fresh public profile subject to the same limits.

## 6. Budget the frame

[The renderer](../src/worlds.ts) caches textures per material family, shares sphere geometry, caps WebGL pixel density at 1.75 and culls bodies outside the viewport. The first 80 positions and the selected planet get detailed geometry. More distant bodies use Canvas sprites. Towers allocate only on a close visit. A shared mesh and per-instance transforms let the renderer grow each skyline with one instance count. Visible routes are bounded and deduplicated by endpoint pair.

The [benchmark](../scripts/bench.mjs) starts a loopback production preview on port 4192. It opens a fresh Chromium page per scenario, waits for profile and renderer initialization, warms up for 15 animation frames and records 90 successive frame intervals. The city run waits for the descent and starts a flyover. Flight measures the approach to Prompt2Scroll from the chase camera. The timeline run starts the BureauProfiel timelapse after its planet has come into view. Mean FPS is the sample count divided by elapsed time. The 95th percentile uses the 86th sorted interval. See the [measured results](../README.md#measured-performance).

This measures browser callback cadence in a settled opening view. It does not measure GPU execution time, API throughput, startup time, worst-case zoom or export cost. Synthetic catalogs reuse metadata with unique names and omit histories. On machines with software rendering, compare the backend printed by the script before drawing conclusions.

Press **P** on the map for a rolling 120-interval monitor with a frame-time graph. Calls and triangles are WebGL scene totals, including the post-process draw when active. The external nebula pass has its own canvas and budget. The monitor reports browser frame callbacks, so the value can stay high while a reduced-motion scene is idle.

## 7. Capture and reproduce

[The recap recorder](../src/recap.ts) drives the same clock over a selected UTC year, composites the sky and render layers into a separate canvas, adds observed counts and records its stream with MediaRecorder. The output is 1280 × 720 or 720 × 1280, depending on orientation. Each export lasts about 26 seconds. The original score uses a media stream destination in Web Audio. An unsupported audio codec or a missing score falls back to silent export with a notice. The browser selects a supported container and the download points to a local Blob. The film depends on the loaded histories and can change after additional planets are inspected.

[Recap statistics](../src/recaps/stats.ts) weight current primary project languages by observed commit counts. Streaks use UTC committer dates and linked owner commits, falling back to project activity when no owner match exists. Collaborator rankings exclude the owner, bot logins and inherited pre-fork commits. Year-over-year growth requires complete non-fork histories and compares matching UTC intervals. Missing evidence changes which scene is shown.

The [trailer](media/trailer.mp4) is a separate screen recording of the production app. The [capture script](../scripts/capture.mjs) records seven takes in Chromium and saves the real screenshots. The [edit script](../scripts/media.mjs) trims the takes, adds captions, mixes the score and exports a fast-start H.264/AAC MP4. Raw takes stay under the ignored `.local/reel` directory. Run the following with FFmpeg, FFprobe, libx264 and Chromium installed. Review cut timing after a new capture because setup and encoding latency vary by device.

```sh
npm run build
npx playwright install chromium
npm run capture
npm run media
```

### Rebuild optional source assets

Use Node.js 24, npm and Blender 5.2. The Blender command uses the application bundle on macOS and the blender executable on PATH elsewhere. Set the BLENDER environment variable to override it.

```sh
npm ci
npm run textures
npm run blender
npm test
npm run build
```

The Blender scripts also save editable ice, city and miniature scenes locally. To refresh the public starter profile, authenticate the GitHub CLI locally and run `npm run snapshot`. It reads up to 15 pages per history type. Then run `npm run cities` with a recent Git supporting `--no-lazy-fetch` and `npm run network` to refresh the related surveys. To rebuild just one city, run `npm run cities -- PloegShot`. Review changed names, descriptions, commit subjects, linked authors, dates and coverage flags before committing the new projection. The shipped frontend never invokes the CLI.

The [workflow](../.github/workflows/verify.yml) runs type checking, a production build, unit tests and Chromium tests on pushes to main and pull requests. Only main in the original repository deploys the verified static files and trailer to GitHub Pages.
