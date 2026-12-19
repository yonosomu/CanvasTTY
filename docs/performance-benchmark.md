# Runtime benchmark

`scripts/bench-runtime.mjs` measures what CanvasTTY costs while it runs: memory and CPU of the built app,
and the main-process hot paths that grow with the number of cards. Use it before and after a change that
touches terminal output, the canvas, orchestration, redaction or the Even G2 companion.

```sh
npx electron-vite build                 # the app scenarios measure out/
node scripts/bench-runtime.mjs          # 3 runs, medians
node scripts/bench-runtime.mjs --runs 1 --micro-only
node scripts/bench-runtime.mjs --runs 1 --pan-only    # cards and the pan only, about 30 s
node scripts/bench-runtime.mjs --terminals 8 --kbps 1024 --flood-seconds 20 --json bench.json
node scripts/bench-runtime.mjs --app-only --runs 3 --terminals 8 --kbps 256 --flood-seconds 15 --json stream.json
```

Every run gets its own temporary `HOME` (with `GROK_HOME`, `CODEX_HOME`, `CLAUDE_CONFIG_DIR` and the XDG
folders inside it), userData and working folder, removed afterwards. The app runs from `out/` through a
small harness in `scripts/bench-runtime/app/`. Windows start hidden and unfocusable.
Only `--garden --visible` displays the isolated main window. The harness answers native dialogs
locally, disables `safeStorage` and refuses access to `/usr/bin/security`. Temporary folders go under `/tmp` (or `BENCH_TMPDIR`)
because the app's Unix sockets live in userData and macOS caps a socket path at 104 bytes.

## App scenarios

| Scenario | What happens | Reported |
| --- | --- | --- |
| idle | 8 s after the workspace is ready, 10 s window | RSS per process kind, CPU % per kind |
| terminals | N plain terminal cards (`--terminals`, default 8), 8 s settle, 10 s window | same |
| flood | every card runs `scripts/bench-runtime/flood.mjs` at `--kbps` KB/s (default 1024) | same, peak RSS, UTF-16 code units ÷ 2²⁰ sent to the renderer (`terminal:data` or `terminal:data-batch`) |
| after | 10 s after the flood ended, 5 s window | same |
| pan | a middle-button drag of 300 moves, 16 ms apart, over the N cards | React commits, components rendered with new props per move, TerminalCard renders per move, renderer main-thread ms per move (script, style, layout, all tasks, from the DevTools Performance domain), the most rendered components, renderer CPU % |

CPU % is per process kind, of one core, from the kernel's per-process CPU time (`ps`) over the window.
"pty" is the shells and whatever runs in them (the flood generators included); "electron" is the app itself.
Component renders are counted by a minimal React DevTools hook the harness installs in the page; it needs no
component names, so a minified build counts the same way.

## Personal and Red Garden (PF-02 to PF-09)

Use the **same harness** with each build of `out/`. The profile must retain the
temporary user-data path, including when running an unpackaged build. The
garden scenario keeps Chromium's background rendering clock active in a hidden
window. It needs a graphical desktop with motion enabled, a working shell,
and Ghostty. It does not import projects or agent credentials.

```sh
node scripts/bench-runtime.mjs --garden --terminals 5 --runs 3 --garden-dom --json dom.json
node scripts/bench-runtime.mjs --garden --terminals 5 --runs 3 --json garden.json
node scripts/bench-runtime.mjs --garden --terminals 5 --runs 3 --no-flowers --json control.json
node scripts/bench-runtime.mjs --garden --terminals 1 --runs 1 --check-wind --check-parked --json visibility.json
node scripts/bench-runtime.mjs --garden --terminals 20 --runs 1 --json twenty.json
node scripts/bench-runtime.mjs --garden --terminals 50 --runs 1 --json fifty.json
node scripts/bench-runtime.mjs --garden --terminals 5 --cycles 5 --runs 1 --json close.json
```

1. A fixed 12 × 8 layout uses dark Red Garden, wind on, wheel panning and no restore.
   Sample Home for five seconds. `--no-flowers` switches off the flowerbed and window
   decorations inside the test profile. The optional `--check-wind` also samples
   ten seconds after the wind falls still and checks that pointer input restarts it.
2. Click the Home terminal button once per card. Measure the delay until a new
   non-empty card is within 80 CSS px of the viewport centre on each axis.
   The next two frames are reserved for intersection observers outside the timed interval.
   This is independent of when a CLI is ready to accept the first command.
3. Dispatch one wheel event per animation frame, reversing both deltas every 30
   events. Check displacement on all four segments. Record 120 frame intervals,
   nearest-rank p95, intervals over 25 ms, synchronous wheel ownership messages,
   React commits and Chromium task time. Repeat after growth has settled.
   Frame callbacks describe renderer scheduling. Physical trackpad inertia, native
   input transfer and display presentation need a separate device check.
4. Collect process samples after the first gesture, after the second gesture
   and after closing. The first gesture takes longer on a slow build, so roses
   may already be mature in its `growthAtRest` sample. Do not compare that sample
   as equal amounts of animation. With repeated cycles, compare process and
   listener counts after closure in `runs.app[i].cycles[j]`. The summary
   `app.scenarios` aggregates the last cycle of each valid run.
5. `--check-parked` opens a separate shell. It checks backing-store release and
   return on the same Ghostty canvas, parser acknowledgement while out of view,
   a marker in the alternate screen, primary screen recovery, card fullscreen
   and a stable shell PID. Polling every 25 ms measures buffer availability.

RSS is summed in MiB across Electron processes. Shared pages may appear more
than once. Other descendants, including shells, are reported separately.
Peak RSS covers the whole tree sampled at one-second intervals. For app CPU,
sum the main, renderer, GPU and utility percentages in each trial first,
then take the median across valid trials. One full core is 100%.

### M3 measurements, 18–19 December 2026

The test host was a MacBook Air M3 with 8 CPU cores, 16 GiB RAM, macOS 26.6.2
arm64 and Node 26.9.0. Both local CanvasTTY 2.0.0 builds used the same
1440 × 1000 CSS pixel viewport at device pixel ratio 2. The garden trials ran
with Ghostty and wind enabled. They used plain PTYs without additional agents.
Each five-terminal column is the median of three valid trials, each starting
in a fresh profile. Each trial has five launches and two sets of 120 intervals.

The first B series preceded the scrollback parser change described under
PF-01. The final B series used the updated build. Its three trials were run
in two batches (one and two), with the same settings. The optional parked
terminal check ran after all timed phases. With five launches, the nearest-rank
p95 equals the slowest launch of each trial.

| Five terminals | Original | Original without flowers | First B | Final B |
|---|---:|---:|---:|---:|
| Click to centred card, median (ms) | 267.1 | 22.8 | 24.7 | 26.8 |
| Click to centred card, p95 (ms) | 401.4 | 50.7 | 35.3 | 54.4 |
| Slowest launch across all 15 clicks (ms) | 556.0 | 52.8 | 63.7 | 140.7 |
| First gesture, p95 interval (ms) | 399.6 | 17.5 | 17.2 | 17.3 |
| First gesture, intervals over 25 ms | 17 | 1 | 0 | 0 |
| First gesture, React commits | 124 | 122 | 2 | 2 |
| First gesture, synchronous owner messages | 120 | 120 | 0 | 0 |
| First gesture, renderer task time per step (ms) | 49.00 | 3.02 | 3.50 | 3.65 |
| First gesture, app CPU (% of one core) | 129.9 | 49.2 | 61.6 | 64.5 |
| First gesture, app RSS (MiB) | 3136.1 | 631.4 | 770.2 | 761.4 |
| Second gesture, p95 interval (ms) | 17.9 | 17.7 | 17.3 | 17.4 |
| Second gesture, app CPU (% of one core) | 61.8 | 32.0 | 33.6 | 35.2 |
| Stationary with five shells after second gesture, app CPU (%) | 4.2 | 2.8 | 3.4 | 4.2 |
| Stationary with five shells after second gesture, app RSS (MiB) | 2975.7 | 627.3 | 708.1 | 867.3 |

Across the three final B trials, first-gesture p95 was 17.3–17.6 ms and the
slowest single interval was 21.3 ms. In the original build the corresponding
range was 391.7–405.9 ms and the slowest interval was 543 ms. Disabling
flowers in the original build isolated most of the delay. The comparison
does not assign individual speedups to each change in B. One trial exceeded
the 100 ms launch target. The two other trials had maxima of 51.2 and 54.4 ms.

| Real PTYs in first B series | Trials | Median launch (ms) | First p95 (ms) | Second p95 (ms) | First app RSS (MiB) | Stems near viewport at launch |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1 | 42.4 | 17.5 | 17.2 | 710.6 | 9 |
| 5 | 3 | 24.7 | 17.2 | 17.3 | 770.2 | 34 |
| 20 | 1 | 16.9 | 17.3 | 17.2 | 855.8 | 34 |
| 50 | 1 | 16.8 | 17.2 | 16.8 | 895.2 | 40 |

The count of stems depends on placement. Distant cards retain their geometry
and sessions. A five-card scene previously mounted 115 stems and 345 leaf
elements. After growth, B left zero separate leaf elements. Precompiled
lossless assets increased the renderer image payload by 4,878 KiB. Regenerate
them only after changing source artwork or joint geometry, using
`node scripts/build-garden-sprites.mjs` with the workspace tools and Playwright
Chromium installed.

CPU still varies with motion. During the three seconds of resumed growth
after a gesture the app used 82.7% of one core with five terminals in the first
B series and 80.6% in the final series. The five-second Home sample with
wind active rose from 10.8% in the original build to 14.8% in final B.
Immediately after closing cards the samples were 2.0% and 12.8%. On Home,
the separate single wind check measured 13.6% with moving petals and 1.9%
over ten seconds after the idle pause. The 2% idle target applies to Home
at rest. Open shells, animated cursors, CLI activity and real input change
the workload. A 60 Hz device has a nominal interval of 16.7 ms, so the
measured p95 values do not guarantee that every frame meets that budget.

The matching three-run control for the first B series with flowers disabled recorded p95
intervals of 17.5 and 17.3 ms, with zero intervals over 25 ms in both gestures.
Its first gesture used 48.9% of one core and 671.9 MiB. Resumed growth motivated
the separate renderer in variant C.
The stationary sample without flowers used 5.1% of one core. The gesture
results alone do not justify replacing the renderer.

### Closing cards (PF-07)

The five-cycle trial ran for 114 seconds in a single process tree. Each
cycle launched five real shells, ran both gestures and disposed all five
sessions. No session, terminal card, sprout or vine remained at any checkpoint.
The count of descendants outside Electron went from one to six and returned
to one each time. The parser acknowledgement handler count stayed at one.

| Cycle | 1 | 2 | 3 | 4 | 5 |
|---|---:|---:|---:|---:|---:|
| App RSS after closing (MiB) | 503.1 | 564.5 | 569.6 | 584.3 | 590.0 |
| Chromium event listeners after closing | 1533 | 1533 | 2833 | 2833 | 2833 |

These are short snapshots without forced collection. They include caches
and objects awaiting garbage collection. They cannot establish a long-term
memory bound on their own.

A separate diagnostic used the same hidden harness and another fresh profile.
After one warm-up, open five shells from Home, wait one second, close all five
through the terminal API, then wait 1.5 s. Check that the session list and
garden are empty. Collect renderer garbage with `HeapProfiler.collectGarbage`
and read `Memory.getDOMCounters` and `Runtime.getHeapUsage` 100 ms later.
Repeat 15 times. Across those 75 launches, every post-collection sample had
1,292 nodes, 1,551 DOM listeners, one acknowledgement handler and the original
child count. Used JS heap grew from 9,130 to 9,815 KiB between the first and
last cycles. The run lasted 48 s including a final five-second wait. Final
app RSS was 560.2 MiB. This rules out accumulating DOM nodes in this trial,
without proving that the heap cannot grow during a long session.

### Classic and continuous output (PF-01)

Three full trials per build used the standard layout and eight real terminal
cards at 256 KiB/s each for 15 seconds. The first ten-second flood sample
starts three seconds into the load. The volume includes the entire command
and its tail. Both builds delivered 30.0 Mi UTF-16 code units per run at the
precision of the report. The initial comparison below preceded the replay
parser change.

| Phase | Original app CPU (%) | B app CPU (%) | Original app RSS (MiB) | B app RSS (MiB) | Child RSS, original / B (MiB) | Peak tree RSS, original / B (MiB) |
|---|---:|---:|---:|---:|---:|---:|
| Empty | 0.5 | 0.5 | 530.3 | 526.7 | 1.7 / 1.7 | 533 / 528 |
| Eight shells | 2.2 | 2.2 | 611.5 | 609.0 | 25.3 / 25.4 | 644 / 643 |
| Streaming | 44.1 | 46.9 | 763.3 | 750.6 | 486.2 / 486.0 | 1248 / 1235 |
| After load | 1.0 | 0.6 | 698.4 | 690.4 | 25.4 / 25.4 | 728 / 719 |

For the 300-step drag, React commits fell from 298 to 2, components with new
props per step from 8.2 to 0.3 and renderer task time from 2.05 to 1.78 ms per
step. This gesture uses the middle mouse button, separate from the wheel trials.

The initial increase in streaming CPU led to a second check in the order
original, B, B, original. Two disposable harness copies additionally counted
batched terminal events and acknowledgements **during** the CPU window.
Both versions used the same 10-second sampling window and 20,995,664 code
units of output each time.

| Build in order | App CPU (%) | Main (%) | Renderer (%) | Messages | Events / acknowledgements |
|---|---:|---:|---:|---:|---:|
| Original | 46.6 | 14.3 | 24.3 | 382 | 1645 / 1645 |
| B | 51.9 | 23.6 | 19.6 | 377 | 1683 / 1683 |
| B | 51.3 | 23.5 | 19.4 | 314 | 1776 / 1776 |
| Original | 44.7 | 13.5 | 23.1 | 199 | 1591 / 1591 |

An in-process V8 profile identified work in `TerminalReplayState.feed`,
`csi` and `rendition` when old text leaves the scrollback buffer. The same
parser existed in both builds. Sampling alone does not explain the difference
between them. Whole SGR sequences with up to three digits now go directly
to the common attribute handler. All other cases still use the streaming
parser. Differential checks matched 45,631 state prefixes, including split
sequences. No changes were made to packet timing or backpressure.

Three more trials of final B used the same eight terminals and rate.
During the stream the app used 45.7%, 52.4% and 49.1% of a core. The
median was **5.0 percentage points above** the original. The parser change
did not establish an overall CPU saving for sustained output. After the load,
median app RSS fell from 698.4 to 644.1 MiB. The 300-step drag took 1.89 ms
of renderer task time per step, with 2 commits and 0.3 changed components
per step.

| Final B phase | App CPU (%) | App RSS (MiB) | Child RSS (MiB) | Peak tree RSS (MiB) |
|---|---:|---:|---:|---:|
| Empty | 0.6 | 525.7 | 1.7 | 528 |
| Eight shells | 2.1 | 609.3 | 25.4 | 642 |
| Streaming | 49.1 | 729.3 | 485.9 | 1215 |
| After load | 0.6 | 644.1 | 25.4 | 669 |

### Installed Personal B on macOS

The local arm64 package passed strict signature verification. Its installed
archive matched the packaged archive. Home opened in dark Red Garden with
flowers, wind and Ghostty enabled. A separate 10.05 s sample of the six
running application processes measured 3.4% of one core and 1,287.2 MiB of
summed RSS. The session list showed seven entries immediately before sampling.
Activity was uncontrolled and shell processes were excluded. This sample
cannot establish idle performance or the latency of a physical trackpad.

### Red Garden C on Apple Silicon (PF-08, PF-09)

Use the same application build for all three modes. `--garden-dom` selects
the B renderer, `--garden` alone selects automatic acceleration and
`--no-flowers` disables the flowerbed and window decorations. The automatic
mode can fall back to DOM. The harness keeps the raw data from that run and
excludes it from C. Compare the observed `scenarios.mature.renderer` and
`backend`, the device pixel ratio, viewport, terminal count and visibility.
The WebGL feature policy alone cannot identify the device that drew a frame.
Only the benchmark requests the adapter category. It never writes a raw
renderer string to its report.

The default window is hidden. For a separate, attended desktop test,
`--garden --visible --runs 1` shows an unfocused 980 × 680 window on top of
other windows. Use a free screen. A real click or wheel event interrupts
the trial. Hiding or resizing it also invalidates the run. Keep these
measurements separate from the hidden 1440 × 1000 runs below.

#### Rendering and recovery

The [garden canvas](../src/renderer/src/features/home/GardenCanvas.tsx)
loads a [packed atlas](../scripts/build-garden-atlas.mjs) when the first
decorated card appears. The WebGL2 layer draws stems, joints, petals and
vine segments in one instanced draw per nonempty frame. The camera moves
the existing layer along with the cards. The cache includes 144 CSS px on
each side and uses at most six million pixels. Nearby mutations and changes
of scale can invalidate it. The scheduler stops after growth and pauses
while the page is hidden. Terminal canvases remain separate.

To reproduce the fallback check, start Red Garden with flowers enabled in
an isolated profile. Open three plain terminals. On the decorative canvas,
simulate context loss with `WEBGL_lose_context`. Verify that the original
cards and sessions remain, one DOM garden replaces the shared canvas and
the saved option is still Auto. Choose Standard and then Auto in Appearance
→ Theme & canvas → Garden graphics. Check the light theme, then turn flowers
off and on with WebGL2 unavailable. Initial fallback should still grow
flowers. The renderer test also exercises allocation, upload and draw errors.

Two independent fixtures used 47 stems and one vine in both palettes.
Chromium screenshots at DPR 2 used SwiftShader with a controlled animation
clock. Summed opacity at each of 17 samples, 0.5 s apart, was divided by
its final value. The largest difference was 0.10 percentage point in dark
mode and 0.74 in light mode. Final coverage was 0.17% and 0.27% higher
in C respectively. Edges were slightly softer. A 1.5 s pan preserved the
frame on return and advancing the clock by another three seconds after
maturity added no GPU draws. The separate Electron test exercised Metal,
renderer loss, retry, the settings search and the same three live PTYs.

#### Matched background trials, 19 December 2026

All three modes ran on the M3 above. The test harness used the same
compiled files as the installed arm64 Personal package. Each run started
with a new profile, wind enabled and five empty Ghostty terminals. Each
measurement used a hidden window at 1440 × 1000 CSS px, DPR 2, with
background throttling disabled. The order was C / off / B, B / C / off,
off / B / C. A separate interrupted foreground trial was discarded.

Each column reports the median of three per-run values except the worst
launch and the total number of long intervals. The harness uses nearest-rank
quantiles. For five openings, the run p95 is that run's maximum. The first
gesture moves the canvas during growth. The next three-second stationary
sample covers resumed growth, followed by a second gesture and five seconds
of rest. All C runs used Metal. CPU means the cost of the Electron processes
in units of one CPU core, including the CPU used by the GPU process.

| Five terminals | B · DOM | C · WebGL2 | Flowers off |
|---|---:|---:|---:|
| Click to centred card, p50 (ms) | 20.4 | 16.0 | 15.6 |
| Click to centred card, p95 (ms) | 51.4 | 25.4 | 20.3 |
| Worst of 15 openings (ms) | 58.7 | 55.3 | 50.1 |
| First gesture, p95 (ms) | 17.5 | 17.3 | 17.7 |
| First gesture, task time per step (ms) | 3.33 | 2.07 | 2.28 |
| First gesture, CPU (%) | 57.1 | 38.1 | 46.3 |
| First gesture, RSS (MiB) | 773.8 | 760.8 | 612.5 |
| Stationary growth phase, CPU (%) | 76.6 | 22.4 | 8.7 |
| Stationary growth phase, RSS (MiB) | 872.9 | 740.5 | 605.1 |
| Stationary growth phase, p95 (ms) | 16.9 | 17.5 | 17.5 |
| Second gesture, p95 (ms) | 17.4 | 17.2 | 17.1 |
| Second gesture, CPU (%) | 39.1 | 44.2 | 38.6 |
| Both gestures, intervals over 25 ms out of 720 | 0 | 0 | 0 |
| Five shells at rest, CPU (%) | 3.6 | 3.2 | 3.2 |
| Five shells at rest, RSS (MiB) | 883.8 | 743.9 | 613.7 |

With five terminals the CPU cost during resumed growth fell by
70.8% relative to B. The median summed RSS after growth was
139.9 MiB lower. The two implementations share the same layout. Their render
lists differ. B counted 34 stems. C prepared 51 to cover the full cached
rectangle. Both counted two vines. All runs registered zero synchronous
wheel ownership requests. During the second gesture, median app CPU rose
from 39.1% to 44.2% of a core. The first gesture used less CPU. The
interval p95 changed by only 0.2 ms on the first gesture and
0.2 ms on the second. Intervals near the refresh period do not
establish a steady 60 FPS on a physical display. Compare opening times,
growth and panning separately. These opening times end when the new card
reaches the centre tolerance. Shell startup and first output can take longer.

Each of the next rows is a single stress run. The two gesture p95 values
are separate from the stationary growth CPU sample.

| Renderer | Terminals | Launch p50 / p95 / max (ms) | Pan p95, first / second (ms) | Pan CPU, first / second (%) | Growth CPU (%) | Rest RSS (MiB) |
|---|---:|---:|---:|---:|---:|---:|
| B | 20 | 16.5 / 25.4 / 51.8 | 17.6 / 17.6 | 71.0 / 32.6 | 75.6 | 916.8 |
| C | 20 | 16.7 / 34.2 / 52.3 | 18.0 / 17.7 | 62.3 / 38.0 | 27.0 | 796.5 |
| B | 50 | 16.8 / 27.1 / 41.3 | 17.1 / 16.8 | 62.2 / 38.0 | 74.9 | 1130.3 |
| C | 50 | 16.7 / 25.3 / 50.3 | 17.6 / 17.3 | 61.7 / 33.2 | 22.7 | 949.8 |

With 20 shells the launch p95 rose from 25.4 to 34.2 ms. With 50 shells
one of C's 240 pan intervals exceeded 25 ms (26.9 ms during the first
gesture). The other three stress runs recorded no such interval. A single
run per mode and count cannot establish how common either effect is.

An independent C run used three open/close cycles of five shells each
with `--cycles 3 --check-wind --check-parked`. After each close there were
zero cards, sessions or garden nodes. Summed Electron RSS was
660.6 / 655.7 / 658.1 MiB. The renderer reported 2782 / 2818 / 2818
event listeners and the output acknowledgement channel had 1 / 1 / 1
listeners. A short series does not prove a long-term memory bound.
Home with the wind stopped used 2.0% of one core over ten seconds.
The additional Ghostty check parked the buffer after 634 ms and
restored it in 27 ms with the same canvas, shell PID and session.

## Micro-benchmarks

`scripts/bench-runtime/micro.mjs` runs in plain Node against `src/` with fake PTYs:

| Key | Meaning |
| --- | --- |
| `scrollbackRetainedChars` | characters the scrollback chunk array still references after 2 MB of output in 1/4/16 KB chunks (the ring keeps 240 000) |
| `visibleResendBytes8Cards` | bytes sent to the renderer when 8 hidden cards with full scrollback become visible after 1 KB more output each |
| `orchestratorToolCallMs`, `orchestratorToolCallAllocatedBytes` | one `observe_agent` call (ownership check, status, observation) on a canvas of 20 agent cards with full scrollback |
| `observeAgentMs`, `listAgentsMs` | `observe_agent` and `list_agents` alone |
| `evenG2FeedMs`, `evenG2HeadlessTerminals` | Even G2 companion on, 8 cards stream 512 KB each while the glasses show one |
| `kimiFirstLaunchBlockMs` | how long the first Kimi launch blocks the main thread when the CLI takes 1 s to answer `--help` |

The report prints medians; `--json` also keeps every run.
