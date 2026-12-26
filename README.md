<div align="center">
  <img src="public/mark.svg" width="70" alt="">
  <h1>GitHub Universe</h1>
  <p>Fly through a developer’s public repositories and watch the cities grow, commit by commit.</p>
  <p><strong><a href="https://teunvanderploeg.github.io/GitHubUniverse/">Open the galaxy</a>　·　<a href="https://teunvanderploeg.github.io/GitHubUniverse/trailer.mp4">Watch the 29-second tour</a>　·　<a href="docs/engineering.md">Inside the engine</a></strong></p>
  <a href="https://teunvanderploeg.github.io/GitHubUniverse/trailer.mp4"><img src="docs/media/poster.webp" width="100%" alt="Play the trailer. The public repositories around a golden star include an ocean planet, a violet ringed giant and a world of volcanic fissures."></a>
  <p><a href="https://github.com/teunvanderploeg/GitHubUniverse/actions/workflows/verify.yml"><img src="https://github.com/teunvanderploeg/GitHubUniverse/actions/workflows/verify.yml/badge.svg" alt="Verify and publish"></a>　<sub>TypeScript · Three.js · GLSL · Blender · MediaRecorder</sub></p>
</div>

## A flight through seven years

The opening galaxy is a public snapshot of [@teunvanderploeg](https://github.com/teunvanderploeg) from **25 December 2026 UTC**. It spans 47 repositories, 1,038 default-branch commits, 35 linked authors, 23 published releases and 22 pull requests. It opens without spending a GitHub API request.

1. **Press Play.** The first repository appears in September 2019. Drag the clock to jump between years, or change the speed from ½× to 4×.
2. **Visit [BureauProfiel](https://teunvanderploeg.github.io/GitHubUniverse/?repo=BureauProfiel).** Replay 138 commits on a fractured ice shelf. Open the flight log and follow a commit ID back to GitHub.
3. **Visit [PloegShot](https://teunvanderploeg.github.io/GitHubUniverse/?repo=PloegShot).** Drag the planet to follow a cyclone across the ocean. Three moons mark three releases.
4. **Press `/` and enter a GitHub username.** Share the profile, planet and date with a link, or choose **Year recap** to make a local 12-second video.

<a href="https://teunvanderploeg.github.io/GitHubUniverse/?repo=BureauProfiel"><img src="docs/media/planet.webp" alt="BureauProfiel’s ice planet and its flight log of individually linked commits" width="100%"></a>

## Reading the sky

| Public signal | What you see |
| --- | --- |
| Repository creation | A new planet enters orbit. Current size and orbital position set its radius. |
| Language | Swift oceans, Rust lava fields, TypeScript storms, PHP ice, JavaScript dunes, Java crystal and Python forests. The language mix perturbs the surface. |
| Commit | Two skyline towers per observed commit, up to 160. The night side fills with city lights. |
| Linked author | A suited resident on a rooftop, up to 18 per world. |
| Dependency | A dotted trade route connects projects with matching package names. Open the manifest from the inspector. |
| Release | A cratered moon enters orbit, up to eight visible. |
| Pull request | A delta-wing courier flies while the request is open, up to six visible. |
| Inactivity | After 365 days without an observed push or commit, the terrain loses color, buildings sink and windows go dark. |

<p align="center">
  <a href="https://teunvanderploeg.github.io/GitHubUniverse/?repo=PloegShot"><img src="docs/media/ocean.webp" width="77%" alt="A close view of PloegShot with an ocean storm and release moons"></a>
  <a href="docs/media/phone.webp"><img src="docs/media/phone.webp" width="20%" alt="The same galaxy on a phone with touch controls"></a>
</p>

Drag to orbit, scroll or pinch to zoom, and select any visible world. The repository count opens a keyboard-accessible directory for distant planets. Use **Escape** to return, **Space** to play when the map has focus, and **Display settings** to hide routes or stop ambient motion. The app respects reduced motion and includes a [2D map](https://teunvanderploeg.github.io/GitHubUniverse/?flat=1) and a [fictional offline demo](https://teunvanderploeg.github.io/GitHubUniverse/?demo=1).

## Run locally

Use Node.js 24 and npm. The baked assets and starter history are checked in. Blender, a GitHub account and API keys are optional.

```sh
git clone https://github.com/teunvanderploeg/GitHubUniverse.git
cd GitHubUniverse
npm ci
npm run dev
```

Open the URL Vite prints. To run without external services, choose **Field guide → Explore the offline demo**. The app still needs its own static files, served locally or by GitHub Pages.

```sh
npm test
npm run build
npx playwright install chromium
npm run e2e
npm run bench
npm run preview
```

## How a profile becomes a world

```mermaid
flowchart LR
  api["Public REST pages"] --> load["Filter and cache"]
  raw["Root manifests"] --> load
  load --> state["Dated profile"]
  bundled["Snapshot or demo"] --> state
  state --> time["Event clock and orbit schedule"]
  time --> ui["Timeline and GitHub links"]
  time --> render["Three.js or Canvas 2D"]
  art["Blender maps and meshes"] --> render
  render --> video["Local video encoder"]
```

The [engineering notes](docs/engineering.md) walk through the reversible orbit schedule, atmospheric shading, Blender pipeline, camera transitions, API budget and video capture. The [full-size screenshot](docs/media/galaxy.webp) and [MP4 source](docs/media/trailer.mp4) are also in this repository.

## Measured performance

A local production build ran on an Apple M1 Pro with Chromium 161, Metal, 1280 × 720 and a device scale of 1. Each row samples 90 animation-frame intervals after 15 warm-up frames.

| Profile | Renderer | Mean FPS | 95th percentile frame interval |
| --- | --- | ---: | ---: |
| Empty fixture | Canvas 2D | 60.0 | 16.7 ms |
| One repository | Canvas 2D | 60.0 | 16.8 ms |
| 47 real repositories | WebGL 2 | 60.0 | 16.7 ms |
| 1,000 synthetic repositories | Canvas 2D | 60.0 | 16.7 ms |
| 1,000 synthetic repositories | WebGL 2 | 60.0 | 16.7 ms |

Run `npm run build && npm run bench` to repeat the measurement. This is a short, refresh-limited sample of the initial view. It excludes network latency. The large fixture contains metadata only. The renderer culls distant planets and uses simpler geometry outside the inner system.

## Coverage and privacy

- **Live profiles** use anonymous public requests. The browser sends no token. It reads up to ten pages of 100 repositories and starts with histories for two planets when quota allows. Visit a planet to load it or open the dated status under the username for batches of five.
- **History** covers up to 300 records per type per live repository. Unavailable or capped results are marked partial. Default-branch counts include collaborators and inherited fork commits. Deleted and private repositories are absent. Current language totals, repository sizes and supported root manifests are used across all dates.
- **Caching** keeps small projected profiles for 30 minutes and allows a clearly labeled stale copy for up to 24 hours after a failed lookup. The status panel offers a fresh lookup. GitHub may limit requests for a shared IP address.
- **Recaps** cover loaded activity only. Keep the tab visible until encoding finishes. Download format depends on browser support for WebM or MP4. Recording happens entirely on your device.

An independent visualization project. GitHub and GitHub Universe are names used by GitHub. This project has no affiliation with GitHub.
