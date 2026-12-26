# Inside GitHub Universe

[Open the atlas](https://teunvanderploeg.github.io/GitHubUniverse/) · [Return to the README](../README.md)

A star system is a view of one dated profile. Loading data, deciding what existed at a given moment and drawing it are separate operations. Both renderers, the repository directory and video export read the same clock.

## 1. Bound the cost of a lookup

[The data adapter](../src/data.ts) takes a page reader. In the browser it uses anonymous fetch with credentials omitted. During a snapshot build, [the maintainer script](../scripts/snapshot.ts) runs the GitHub CLI locally. Both use the public owner repository listing, verify the owner and require both public visibility and a false private flag before loading history.

Requests use 100 rows per page and stop when the response has no next link. The client builds subsequent URLs itself. A response interrupted after a successful page retains the earlier rows and sets a partial flag. A missing user, an empty owner, an empty commit history, a timeout and an exhausted budget each have different UI outcomes.

| Source | Browser bound | Retained fields |
| --- | ---: | --- |
| Owner repositories | 10 pages | Name, description, fork flag, creation and push times, primary language, size, stars and default branch |
| Default branch commits | 3 pages per repository | SHA, committer date and linked author login when present |
| Releases | 3 pages | Published time and tag, excluding drafts |
| Pull requests | 3 pages | Number, creation and closing time, merged flag |
| Languages | One response | Byte totals by language |
| Manifest | One supported root file | Up to 60 package identifiers and the file name |

A live profile initially requests two histories when more than ten core requests remain. Further histories run in sequence when selected. The date under the username reveals coverage and a batch action. Starting another profile cancels outdated work. Rate-limit response headers and Retry-After govern the next attempt. There is no polling loop. The app can keep showing the current galaxy when new requests fail.

[The cache](../src/cache.ts) stores up to four live profile projections below 900,000 serialized characters each. Fresh lifetime is 30 minutes from catalog acquisition. Stale reads after an error stop at 24 hours. Old entries are pruned on subsequent writes. Disabling storage leaves the in-memory map functional. Commit messages, Git author email addresses, raw API bodies and credentials have no fields in the saved profile.

### What the clock can prove

The first instant is the earliest creation time among loaded public repositories. A fork may have commits older than its creation. Those towers first appear when the fork exists. A commit timestamp is the Git committer date. The totals span all authors and can count the same inherited commit in multiple repositories.

There is no historical census of deleted repositories, previous owners, renamed projects, old default branches or language changes. A pull request uses its recorded creation and final close dates, so earlier close and reopen cycles are invisible. Capped history favors recent API pages. A quiet period can indicate missing data.

The trade graph is a name-based approximation. The parser chooses one current manifest based on primary language. It reads runtime packages from package.json and composer.json, plus common declarations in requirements.txt, Cargo.toml, Package.swift and go.mod. It never evaluates scripts or installs packages. Matching a repository name takes precedence over linking to the previous project with that package. Shared names can be ambiguous across registries. Nested workspaces, lockfiles, renamed imports and transitive dependencies can be missed.

## 2. Make time reversible

[The clock](../src/model.ts) uses UTC milliseconds. Commits are sorted once. An upper-bound binary search includes every event at or before a given time, including ties. Scrubbing back through a repository with hundreds of commits performs the same lookup as scrubbing forward. The skyline reads the resulting instance count.

The galaxy plays 24 seconds of linear calendar time at normal speed. The histogram combines births and commits and scales bar heights logarithmically. The planet view leaves the scrubber linear but plays through unique commit, release and pull-request timestamps over 11 seconds. This keeps a busy weekend visible even when the repository has been quiet for years.

### Why planets stay in place

An early prototype compacted the repository array on every birth. When one project appeared, dozens of worlds crossed the star at once. [The orbit schedule](../src/layout.ts) now starts at the present and processes creations in reverse.

1. Reserve twelve inner positions. Give recent non-forks and different primary languages priority. Place the rest on a golden-angle spiral.
2. Remove the newest remaining repository. If it leaves an inner vacancy, fill exactly that vacancy from the outer system, or from the last occupied inner position.
3. Save a dated change only for the replacement. Reverse playback follows those changes in the opposite direction.

At most one existing world changes places per birth. A unit test checks seat uniqueness and the inner positions at every timestamp. Numeric radius combines a composition-dependent base size with a small logarithmic adjustment for the repository size reported by GitHub. It should not be read as a direct measure of code volume.

## 3. Build the planets in Blender

The scripts run in separate background Blender processes with factory settings. The app ships their outputs. No Blender process runs while you explore.

| Material | Technique | Runtime use |
| --- | --- | --- |
| [Ocean](../scripts/blender/ocean.py) | Spherical noise, elevation bands and a separate weather field | Land mask, ocean highlights, moving cloud shadows |
| [Volcanic](../scripts/blender/rock.py) | Impact craters, relief and fracture networks | Bump lighting, night-side emission and cratered release moons |
| [Gas](../scripts/blender/gas.py) | Turbulent bands, vortex deformation and an RGBA density strip | Giant storms, orbital gaps and reciprocal shadows |
| [Ice](../scripts/blender/ice.py) | Cycles emission bakes of warped Voronoi boundaries and noise | Pressure ridges, blue channels and pink crystal variants |
| [Miniatures](../scripts/blender/kit.py) | Joined primitives, triangulated faces and material indices | Instanced tower districts, pressure suits and courier ships |

![An ocean planet with a cyclone and three release satellites](media/ocean.webp)

[The shader](../src/shaders.ts) samples each family’s maps in spherical coordinates. The repository name seeds longitude, axial tilt, settlement locations and satellite phase. Language diversity is one minus the largest language’s fraction of total bytes. It perturbs texture coordinates. Texture coordinates slow their distortion near the poles to avoid pinching.

A height gradient is projected onto the local tangent plane before shading. The day side receives direct light. The opposite hemisphere retains faint atmospheric light and additive windows or lava. A ring fragment tests its distance from the star ray through the planet center. The planetary surface intersects the same light ray with the ring plane and samples the alpha strip to shade the matching shadow.

The [stage](../src/stage.ts) transforms the system into an orthographic view. During travel the scale interpolates exponentially and the projection follows the selected planet into the open space next to the inspector. On narrow screens the inspector sits below the globe. The map uses a canvas for orbit paths and a separate WebGL layer for three-dimensional surfaces. HTML buttons and the searchable directory expose the destinations without requiring precise pointer hits.

## 4. Budget the frame

[The renderer](../src/worlds.ts) caches textures per material family, shares sphere geometry, caps WebGL pixel density at 1.75 and culls bodies outside the viewport. The first 80 positions and the selected planet get detailed geometry. More distant bodies use Canvas sprites. Towers allocate only on a close visit. A shared mesh and per-instance transforms let the renderer grow each skyline with one instance count. Visible routes are bounded and deduplicated by endpoint pair.

The [benchmark](../scripts/bench.mjs) starts a loopback production preview on port 4192. It opens a fresh Chromium page per scenario, waits for profile and renderer initialization, warms up for 15 animation frames and records 90 successive frame intervals. Mean FPS is the sample count divided by elapsed time. The 95th percentile uses the 86th sorted interval. See the [measured results](../README.md#measured-performance).

This measures browser callback cadence in a settled opening view. It does not measure GPU execution time, API throughput, startup time, worst-case zoom or export cost. Synthetic catalogs reuse metadata with unique names and omit histories. On machines with software rendering, compare the backend printed by the script before drawing conclusions.

## 5. Capture and reproduce

[The recap recorder](../src/recap.ts) drives the same clock over a selected UTC year, composites the sky and render layers into a separate canvas, adds observed counts and records its stream with MediaRecorder. The output is 1280 × 720 or 720 × 1280, depending on orientation. Each export lasts about 12 seconds. The browser selects a supported container and the download points to a local Blob. The film depends on the loaded histories and can change after additional planets are inspected.

The public [trailer](media/trailer.mp4) is a separate, silent screen recording of the running production build. It follows the real snapshot through time, flies into BureauProfiel, shows PloegShot, uva-opencode and Prompt2Scroll, then opens the recap control. Captions are burned into the video. The [edit script](../scripts/media.mjs) trims the original takes, adjusts pacing, composites titles and exports fast-start H.264. To make a new edit, record 16:9 takes named intro, growth, settlement and moons as MP4s in the ignored .local directory. Capture galaxy, ocean, planet and phone PNGs there too. Adjust the shot in and out times, install FFmpeg with libx264 and run `npm run media`. The unedited recordings are kept out of Git.

### Rebuild optional source assets

Use Node.js 24, npm and Blender 5.2. The Blender command uses the application bundle on macOS and the blender executable on PATH elsewhere. Set the BLENDER environment variable to override it.

```sh
npm ci
npm run textures
npm run blender
npm test
npm run build
```

The Blender scripts also save editable ice and miniature scenes locally. To refresh the public starter profile, authenticate the GitHub CLI locally and run `npm run snapshot`. It reads up to 15 pages per history type. Review changed names, descriptions, linked authors, dates and coverage flags before committing the new projection. The shipped frontend never invokes the CLI.

The [workflow](../.github/workflows/verify.yml) runs type checking, a production build, unit tests and Chromium tests on pushes to main and pull requests. Only main in the original repository deploys the verified static files and trailer to GitHub Pages.
