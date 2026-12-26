<div align="center">
  <img src="public/mark.svg" width="70" alt="">
  <h1>GitHub Universe</h1>
  <p>Pick a developer. Pilot a ship between their repositories. Land in a city built from their files.</p>
  <p><strong><a href="https://teunvanderploeg.github.io/GitHubUniverse/">Open the galaxy</a>　·　<a href="https://teunvanderploeg.github.io/GitHubUniverse/trailer.mp4">Watch the 26-second trailer</a>　·　<a href="docs/engineering.md">Inside the engine</a></strong></p>
  <a href="https://teunvanderploeg.github.io/GitHubUniverse/trailer.mp4"><img src="docs/media/poster.webp" width="100%" alt="Play the trailer. A twin-engine ship approaches a stormy ocean planet, with a ringed gas giant and volcanic planet on either side."></a>
  <p><a href="https://github.com/teunvanderploeg/GitHubUniverse/actions/workflows/verify.yml"><img src="https://github.com/teunvanderploeg/GitHubUniverse/actions/workflows/verify.yml/badge.svg" alt="Verify and publish"></a>　<sub>TypeScript · Three.js · WebGL 2 · WebGPU · Blender · MediaRecorder</sub></p>
</div>

## From orbit to street level

The [opening galaxy](https://teunvanderploeg.github.io/GitHubUniverse/) is a public snapshot of [@teunvanderploeg](https://github.com/teunvanderploeg) from **25 December 2026 UTC**. It spans 47 repositories, 1,038 default-branch commits, 35 linked authors, 23 published releases and 22 pull requests. The first screen needs zero GitHub API calls.

1. Choose **Guided tour** for a film assembled from loaded milestones. Or press **Play** to watch the system grow from September 2019. Drag the clock to pick a date.
2. [Take the controls](https://teunvanderploeg.github.io/GitHubUniverse/?mode=flight). Click a planet or its name and the ship turns, approaches and brakes into orbit. For manual flight, hold **W** and point where you want to go. The username determines your ship’s wings, livery and call sign.
3. [Land on BureauProfiel](https://teunvanderploeg.github.io/GitHubUniverse/?repo=BureauProfiel&amp;mode=surface). There are 125 file buildings in 42 districts at the snapshot date. Fly over the harbor or walk a street. Open **Files**, find `resources/css/app.css`, and step through six observed versions with links to the source at each commit.
4. [Meet the neighbors](https://teunvanderploeg.github.io/GitHubUniverse/?mode=connections). The starter chart has 37 neighboring accounts, 10 verified fork links and two upstream organizations. Choose a star to find the shared repositories or travel to that profile.

<a href="https://teunvanderploeg.github.io/GitHubUniverse/?repo=BureauProfiel&amp;mode=surface"><img src="docs/media/city.webp" width="100%" alt="BureauProfiel at sunset, with illuminated towers, waterfront districts and a maglev loop"></a>

## Read a project from orbit

[Open BureauProfiel at the merge of pull request #13](https://teunvanderploeg.github.io/GitHubUniverse/?repo=BureauProfiel&amp;at=1654244483000&amp;change=merge-%2313). Press **→** once to see the commit recorded in the same second. Press it again for the README update. Each step moves the planet to that moment in its history.

**Activity** opens alongside every planet. Search by author, title or SHA. Select a row to see its date and GitHub link under the globe. **Play** holds each change for 1.8 seconds at normal speed. **Timelapse** fits the whole project into 11 seconds. The galaxy uses calendar time. On a planet, ticks are evenly spaced by activity so a busy afternoon stays easy to explore.

## Your own universe

Press **/** to enter any public GitHub username. The date under the username opens the coverage report. Inspect a planet to load its history, follow commit links and land. **Share** copies a link to the profile, repository and selected moment. Flight, city and network views also have direct URLs.

**Live** opts into a public event feed. It establishes a baseline, then looks for new pushes, releases, repository creations, forks and pull requests while the tab is visible. Events can be delayed. No sign-in or token is needed.

**Year recap** makes a 26-second film on your device. Pick a year, landscape or portrait, and whether to include the original score. The seven scenes draw on observed activity, languages, streaks, collaborators and changes from the previous year. Download a WebM or MP4, depending on browser support.

<a href="https://teunvanderploeg.github.io/GitHubUniverse/"><img src="docs/media/galaxy.webp" alt="47 public repositories orbit a golden star above a seven-year scrubber" width="100%"></a>

## Reading the sky

| Public signal | From orbit | At street level |
| --- | --- | --- |
| Repository | Creation brings a planet into the system. Size and orbital position set its radius. | The landscape and city layout are deterministic. |
| Language | Swift oceans, Rust lava fields, TypeScript storms, PHP ice, JavaScript dunes, Java crystal and Python forests. Secondary languages perturb the surface. | Terrain and lighting take their palette from the planet. |
| Commit | Two skyline towers per observed commit, up to 160. Night lights intensify. | Recorded changes construct, resize and remove file buildings. |
| Directory and file | The inspector links to the repository. | Folders group neighboring lots. Tower height follows line count on a logarithmic scale. An ≈ indicates an estimate. |
| Linked author | A suited resident on a rooftop, up to 18. | Up to 60 inhabitants walk the roads. |
| Dependency | A dotted route joins matching package names. | Imports add trains to the elevated loop. |
| Release | A cratered moon, up to eight, can cast an eclipse. | Up to eight launches. |
| Pull request and issue | A courier flies while a pull request is open, up to six. | Merges bring up to eight deliveries. Open issues bring up to six cranes. |
| Dormancy | A year without observed changes or an archived project dims the lights. | Buildings decay, traffic stops and vegetation takes over. |

<p align="center">
  <a href="https://teunvanderploeg.github.io/GitHubUniverse/?repo=BureauProfiel"><img src="docs/media/planet.webp" width="77%" alt="The glacial BureauProfiel planet with a selected Laravel commit, author, GitHub link and searchable history"></a>
  <a href="docs/media/phone.webp"><img src="docs/media/phone.webp" width="20%" alt="The same galaxy on a phone with touch controls"></a>
</p>

## Controls

| View | Explore | Shortcuts |
| --- | --- | --- |
| Galaxy | Drag to orbit, scroll or pinch to zoom. The repository count opens the directory. | Space plays history when the map has focus. P toggles frame timing. Escape returns. |
| Planet | Pick an activity, scrub the timeline or follow a source link. Gold marks releases and lilac marks pull requests. | ← and → step through changes, including events with identical timestamps. |
| Ship | Click a planet to fly there. Tap empty sky to face it. Hold W and move the pointer to steer. A/D turn, S reverses, Shift boosts and Space brakes. | C switches camera, P starts autopilot, H jumps, L lands, F shows help. |
| City | Drag to orbit, WASD to move, Q/E to change altitude. Pick a tower or use Files. | Walk enters street view. R resets the camera. Escape closes an inspector or takes off. |

Touch controls are built in. Display settings let you toggle motion, labels, paths, or cinematic effects. The app respects reduced motion and includes a [2D map](https://teunvanderploeg.github.io/GitHubUniverse/?flat=1) and a [fictional offline demo](https://teunvanderploeg.github.io/GitHubUniverse/?demo=1).

<a href="https://teunvanderploeg.github.io/GitHubUniverse/?mode=connections"><img src="docs/media/connections.webp" alt="The connections map shows the shared history and fork evidence for a neighboring developer" width="100%"></a>

## Run locally

Use Node.js 24 and npm. The baked assets and surveys are checked in. Blender, a GitHub account and API keys are optional.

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
  events["Opt-in event feed"] --> state
  state --> time["Event clock and orbit schedule"]
  state --> stars["Connections and travel"]
  trees["Git trees and file deltas"] --> worker["City worker"]
  worker --> city["Districts and terrain"]
  time --> city
  time --> render["Galaxy and flight"]
  art["Blender textures and meshes"] --> render
  art --> city
  render --> video["Local recap encoder"]
```

Open **Field guide → Inside the engine** for a readout of the current profile, clock and renderer. The [engineering notes](docs/engineering.md) cover the reversible orbit schedule, atmospheric shading, file surveys, GPU budgets and capture pipeline. The [flight screenshot](docs/media/flight.webp) and [MP4](docs/media/trailer.mp4) are also in this repository.

## Measured performance

A local production build ran on an Apple M1 Pro with Chromium 161, Metal, 1280 × 720 and a device scale of 1. Each row samples 90 animation-frame intervals after 15 warm-up frames.

| Scene | Renderer | Mean FPS | 95th percentile frame interval |
| --- | --- | ---: | ---: |
| Empty fixture | Canvas 2D | 60.0 | 16.7 ms |
| One repository | Canvas 2D | 60.0 | 16.7 ms |
| 47 real repositories | WebGL 2 + WebGPU clouds | 60.0 | 16.7 ms |
| 1,000 synthetic repositories | Canvas 2D | 60.0 | 16.8 ms |
| 1,000 synthetic repositories | WebGL 2 + WebGPU clouds | 60.0 | 16.7 ms |
| BureauProfiel activity timelapse | WebGL 2 + WebGPU clouds | 60.0 | 16.7 ms |
| Flight to Prompt2Scroll | WebGL 2 | 60.0 | 16.8 ms |
| BureauProfiel flyover | WebGL 2 | 60.0 | 16.8 ms |

Run `npm run build && npm run bench` to repeat the measurement. This is a short, refresh-limited sample of frame callbacks. It excludes network latency, shader startup and recording. The 1,000-world fixture contains metadata only. The renderer culls distant planets and uses simpler geometry outside the inner system.

## Coverage and privacy

- **Public profiles** use anonymous requests. The browser sends no token. It reads up to ten pages of 100 repositories and starts with histories for two planets when quota allows. The coverage panel can load batches of five.
- **History** covers up to 300 records per type per live repository. Missing or capped results are marked partial. The starter profile has 1,018 short public commit titles. The other 20 entries show their commit IDs. Counts include collaborators and inherited fork commits. Deleted and private repositories are absent. Current language totals, repository sizes and supported root manifests apply across all years.
- **Cities** use 1,455 source paths and 768 first-parent revisions across the 47 starter repositories. Other profiles sample up to three Git trees and estimate unmeasured heights from byte counts. Incomplete surveys can miss changes. If a survey fails, the city shows labeled commit markers.
- **Caching** keeps small projected profiles for 30 minutes and allows a labeled stale copy for up to 24 hours after failed lookups. The app honors rate limits. Optional event checks run at most once every three minutes, cover the latest 100 public events and can miss bursts or other users’ activity.
- **Recaps** cover loaded activity only. Keep the tab visible until encoding finishes. Video and music are mixed locally without microphone access.

An independent visualization project. GitHub and GitHub Universe are names used by GitHub. This project has no affiliation with GitHub.
