# NCAA Dynasty — Dynasty HQ

One static website for the Western Michigan, Eastern Michigan and Central Michigan dynasty, with a top-level tab for each published season. **2026 and 2027 are included, with 2027 selected by default.** Future data folders do not appear until explicitly added to the publication manifest.

[Cloudflare dashboard](https://ask-dynasty.p64zwdpy7n.workers.dev/) after deployment · [GitHub Pages fallback](https://ktgz892ydt-gif.github.io/NCAA-Dynasty/)

After connecting GitHub, push a commit to `main` to trigger the first Cloudflare build. Check [deployment instructions](docs/ask-dynasty.md#verify-the-first-site-deployment) and [Worker status](https://ask-dynasty.p64zwdpy7n.workers.dev/status) before sharing the new link.

The **2027 update** includes 842 regular-season games, with exactly 12 games for every real team. Recorded championship and bowl contributions are removed before rates are recomputed. All 26 videos and two additional images are incorporated. The J. Taylor equal splits are labeled estimates, and other source limits remain explicit. See the [2027 source notes](data/seasons/2027/source-notes.md) and [capture status](data/seasons/2027/pending-capture.md). Preview locally:

```sh
python3 -B scripts/preview.py --port 8765
```

## Browse

[Ask Dynasty](docs/ask-dynasty.md) adds a public chatbot for questions about published seasons. The setup guide covers automatic deployment of the site and chat together from GitHub, usage limits and testing.

Choose a year above the existing Dynasty, Head-to-Head, Schedules, National and Leaders navigation. All summaries, ratings, explanations and coverage notes follow that year. Links retain the selected year and section, for example `?season=2026&view=sched`.

On Leaders, select any column heading to sort and select it again to reverse the order. See [player school coverage and review notes](docs/leader-schools.md) for the sources and remaining gaps.

History provides program season records, a two-season comparison when available, recorded rivalry games and a program record book. It loads published seasons only. Player career totals remain unavailable because abbreviated names do not establish identity across seasons.

## Wins Above Playoff Bubble (WAPB)

WAPB measures how far a team's win total exceeded or fell short of what a playoff bubble team would expect against the same schedule. A team that wins 11 games against a schedule worth 10.35 expected wins earns +0.65 WAPB. Positive scores do not guarantee a playoff bid.

Each season uses the average full-precision SRS of FBS teams ranked 10th through 14th. The builder uses the same fitted win probability model and home-field adjustment as SOR. A win adds one minus the bubble team's win probability. A loss subtracts that probability. Repeat games count separately, and synthetic FCS opponents contribute to schedules but receive no rank. The builder sums unrounded values and compares scores to 12 decimals for ties.

On Schedules, **Bubble win %** estimates how often a borderline playoff team would win against that opponent at the same location using full-season ratings. **Game** shows the change in WAPB and **Total** shows the running sum. These are retrospective estimates. Dynasty, Head-to-Head, National, Quad Maps and History show season values. WAPB is unavailable when the SOR probability fit is unavailable.

## FOOT and résumé quadrants

FOOT gives equal weight to SRS and WAPB. Each season, the builder standardizes each measure across all rated FBS teams using its mean and population standard deviation. The average of those two z-scores is the FOOT rating. A positive rating is above the FBS average. The highest score earns the #1 rank. SOR remains a separate measure.

The Résumé section shows the FOOT score and national rank, followed by WAPB and the quadrant records. Each opponent's FOOT rank and game location determine the quadrant. Quad Maps offers both FOOT rating and FOOT rank as axes. See [the calculation notes](docs/2026-background.md#foot-and-résumé-quadrants).

## Files

- `index.html`: shared shell and season-view template.
- `assets/`: shared styles, loader, season views and history.
- `config/teams.json`: stable dynasty team IDs, names and colors.
- `config/metrics.json`: shared metric definitions and display formats.
- `config/methods/v1.json`: versioned model settings.
- `data/seasons.json`: publication manifest and default season.
- `data/seasons/<year>/inputs/`: authoritative input data and documented corrections.
- `data/seasons/<year>/leaders/`: player transcriptions and source coverage.
- `data/seasons/<year>/summaries.json`: reviewed narratives.
- `data/seasons/<year>/season.json`: generated browser dataset. **Do not edit directly.**
- `scripts/`: build, validate, initialize, publish and calculation commands.
- `tests/fixtures/2026-baseline.json`: independent pre-migration statistical baseline.

The dashboard reads static files. Cloudflare deploys them alongside the Ask Dynasty Worker using `wrangler.jsonc`. The build packages only browser files and published data into `dist/dynasty/`. D1 tracks chat usage. Browsing the dashboard requires no database or OpenAI calls.

## Build and check

Python 3.10 or newer is recommended. NumPy is the only runtime dependency for building ratings. Create a virtual environment if needed:

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 -B scripts/build_season.py --season 2026
python3 -B scripts/build_season.py --season 2026 --check
python3 -B scripts/validate_season.py --all
python3 -B -m unittest discover -s scripts -p 'test_*.py'
```

A build reads season inputs, never existing generated output. It validates and recomputes supported values, then atomically replaces only the selected season file. It does not update the publication manifest, commit, push, or rebuild other seasons. The old `update_*.py` and reconciliation command entrypoints delegate to this unified build for compatibility.

The imported 2026 source contains some legacy transcriptions whose original raw inputs were not exported. They are preserved explicitly in `inputs/legacy-import.json` and `inputs/team-stats.json`. The scoreboard-derived rating engine is now included, and all four published rating systems are independently checked during the archived-season build. Other imported values are not falsely claimed to have been reconstructed from raw photos.

## Preview locally

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000/`. JSON loading requires a local HTTP server; opening `index.html` directly with a `file:` URL is no longer the supported preview workflow.

Optional browser regression tests use Playwright and Chromium:

```sh
PREVIEW_URL=http://localhost:8000/ node tests/browser/multiseason.mjs
```

Install Playwright in your development environment first. `PLAYWRIGHT_MODULE` can point to an existing Playwright module, and `CHROME_PATH` can specify an installed Chromium browser. Test-only future seasons are intercepted in memory and never added to the site.

## Add a season

See [Adding a season](docs/adding-a-season.md) for the complete workflow and input examples, and the [capture checklist](docs/data-capture-checklist.md) for what to record.

```sh
python3 -B scripts/init_season.py --season 2027
# Populate inputs, coverage, settings and summaries; review and finalize metadata.
python3 -B scripts/build_season.py --season 2027
python3 -B scripts/validate_season.py --season 2027
python3 -B scripts/publish_season.py --season 2027
```

Initialization creates blank, unpublished inputs. Publishing updates the local manifest only after verification. Review, commit and push the files through GitHub Desktop when ready. Do not reinitialize the existing 2027 season; its source notes document the preparation and rebuild commands.

## Preservation and limitations

- The migration preserves every original 2026 dataset field, including all values and rankings. Additive metadata records provenance and coverage.
- The 2026 scoreboard/statistics cover the regular-season capture. Separately reported championship, bowl and final CFP outcomes do not imply that postseason box scores are included.
- Ratings are season-relative. Method versions, game lengths and coverage should be considered when comparing years.
- Missing values stay `null`, displayed as a dash; absent stats are never copied from the previous season.
- A complete recording can still be a capped player list. The Tackles for Loss and Sacks categories rank only recorded defensive players. Ties share a rank, and half-sacks count.
- For standard seasons, scoreboard-derived records, points, MOV, Pythagorean expectation, SRS, Elo, Bradley–Terry, Glicko, SOS, SOR, WAPB, FOOT, quadrant records and adjusted scoring efficiency are generated. Other measures require verified season inputs; missing ones stay blank. The special 2026 AV reconciliation does not run on another year.
- SOR needs at least 25 eligible teams and a valid probability fit. In-progress data can leave it unavailable.

Further details: [Migration report](docs/migration-report.md), [data contract](docs/data-contract.md), [original plan](docs/multi-season-plan.md), [2026 source notes](data/seasons/2026/source-notes.md), and [archived 2026 background](docs/2026-background.md).
