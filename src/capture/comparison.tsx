import { proposeTest } from "./cloud";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Upload } from "lucide-react";
import { Button, buttonVariants } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { NativeSelect } from "../components/ui/native-select";
import { Input } from "../components/ui/input";
import { unpack } from "./file";
import {
  addRun,
  savedRuns,
  removeRun,
  summarize,
  evidenceRows,
  cloudRecord,
  type Evidence,
  type SavedRun,
} from "./library";

export const clock = (n: number) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");

export function Synthesis({
  rows,
  open,
}: {
  rows: Evidence[];
  open: (row: Evidence) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<{ test: string; citations: string[] }>();
  async function send() {
    setPending(true);
    setMessage("");
    setResult(undefined);
    try {
      setResult(await proposeTest(rows));
    } catch {
      setMessage(
        "The cloud suggestion is unavailable. Your evidence is still here. Try again when connected.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="synthesis">
      <h3>What should we test next?</h3>
      {rows.length ? (
        <>
          <details>
            <summary>
              Preview {rows.length} approved observation
              {rows.length === 1 ? "" : "s"}
            </summary>
            <p>Up to 40 approved moments are included per request.</p>
            <ol>
              {rows.map((row) => (
                <li key={row.ref}>
                  <code>{JSON.stringify(cloudRecord(row))}</code>
                </li>
              ))}
            </ol>
          </details>
          <Button onClick={send} disabled={pending}>
            {pending ? "Asking Gemini…" : "Send approved text to Gemini"}
          </Button>
          <div role="status">
            {message ||
              (result && (
                <>
                  <b>Gemini · Cloud</b>
                  <p>{result.test}</p>
                  <div className="visits">
                    {result.citations.map((ref) => {
                      const row = rows.find((r) => r.ref === ref)!;
                      return (
                        <button key={ref} onClick={() => open(row)}>
                          {ref} · {clock(row.seconds)} ↗
                        </button>
                      );
                    })}
                  </div>
                </>
              ))}
          </div>
        </>
      ) : (
        <p>
          Player-approved observations appear here. Each suggestion links back
          to the recording.
        </p>
      )}
    </div>
  );
}

function openRun(run: SavedRun, moment?: number, seconds?: number) {
  window.dispatchEvent(
    new CustomEvent("wt-open-run", { detail: { run, moment, seconds } }),
  );
}
function RunPreview({ run }: { run: SavedRun }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(run.video);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [run.video]);
  const example =
    run.review.run?.sample &&
    ["sample-rooftops", "sample-walkway"].includes(run.review.run.id);
  const roof = run.review.run?.id === "sample-rooftops";
  const flag = run.review.moments.find((m) => m.kind !== "manual");
  const seconds = example ? (roof ? 44 / 24 : 1.48) : (flag?.at ?? 0);
  const label = example
    ? roof
      ? "First gap · 3 falls"
      : "First gap · reached next roof"
    : flag
      ? "First automatic flag"
      : "Opening frame";
  return (
    <button
      className="run-preview"
      onClick={() =>
        openRun(
          run,
          example || !flag ? undefined : run.review.moments.indexOf(flag),
          seconds,
        )
      }
    >
      <video
        src={url || undefined}
        preload="auto"
        muted
        playsInline
        aria-hidden="true"
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = seconds;
        }}
      />
      <span>
        <small>
          {example ? "Game log · scripted controls" : "Recorded frame"} ·{" "}
          {clock(seconds)}
        </small>
        <strong>{label} ↗</strong>
      </span>
    </button>
  );
}

export function Comparison() {
  const [runs, setRuns] = useState<SavedRun[]>([]);
  const [game, setGame] = useState(""),
    [left, setLeft] = useState(""),
    [right, setRight] = useState("");
  const [firstOnly, setFirstOnly] = useState(false),
    [status, setStatus] = useState(""),
    [working, setWorking] = useState(false);
  const [legacy, setLegacy] = useState<
    { name: string; file: Awaited<ReturnType<typeof unpack>> }[]
  >([]);
  const [legacyGame, setLegacyGame] = useState(""),
    [legacyBuild, setLegacyBuild] = useState("");
  const current = useRef(0);
  async function reload(focusGame?: string) {
    const revision = ++current.current;
    try {
      const all = await savedRuns();
      if (current.current === revision) {
        setRuns(all);
        if (focusGame) setGame(focusGame);
      }
    } catch {
      setStatus(
        "Local storage is unavailable. You can still open individual playtest files.",
      );
    }
  }
  useEffect(() => {
    const refresh = (event: Event) =>
      void reload((event as CustomEvent<string>).detail);
    window.addEventListener("wt-library", refresh);
    const query = new URLSearchParams(location.search);
    if (query.get("view") === "builds" && query.get("example") === "rooftops")
      void demo();
    else void reload();
    return () => window.removeEventListener("wt-library", refresh);
  }, []);
  const keyFor = (r: SavedRun) =>
    (r.review.run?.sample ? "sample:" : "game:") + r.game;
  const games = [...new Set(runs.map(keyFor))].sort();
  const active = games.includes(game) ? game : (games[0] ?? "");
  const pool = runs.filter((r) => keyFor(r) === active);
  const builds = [...new Set(pool.map((r) => r.build))].sort();
  const a = builds.includes(left) ? left : (builds[0] ?? "");
  const b =
    builds.includes(right) && right !== a
      ? right
      : (builds.find((x) => x !== a) ?? "");
  const groups = [a, b].map((build) =>
    pool.filter(
      (r) =>
        r.build === build &&
        (!firstOnly || r.review.run?.experience === "first"),
    ),
  );
  const rows = evidenceRows(
    groups.flatMap((runs, index) =>
      runs.map((r) => ({
        id: r.id,
        review: r.review,
        group: index ? "B" : "A",
      })),
    ),
  );
  async function files(list: File[]) {
    setWorking(true);
    let added = 0,
      duplicates = 0;
    const errors: string[] = [];
    let focus = "";
    const old: typeof legacy = [];
    try {
      for (const f of list) {
        try {
          const file = await unpack(f);
          if (!file.review.run) {
            old.push({ name: f.name, file });
            continue;
          }
          const { game, build } = file.review.run;
          if (await addRun(file.review, file.video, game, build)) added++;
          else duplicates++;
          focus = (file.review.run.sample ? "sample:" : "game:") + game;
        } catch {
          errors.push(f.name);
        }
      }
      setLegacy((l) => [...l, ...old]);
      await reload(focus);
      setStatus(
        [
          added + " added",
          duplicates + " already saved",
          errors.length ? "Could not open " + errors.join(", ") : "",
        ]
          .filter(Boolean)
          .join(" · "),
      );
    } finally {
      setWorking(false);
    }
  }
  async function labelLegacy() {
    const item = legacy[0],
      g = legacyGame.trim(),
      v = legacyBuild.trim();
    if (!item || !g || !v) return;
    setWorking(true);
    try {
      const added = await addRun(item.file.review, item.file.video, g, v);
      setLegacy((l) => l.slice(1));
      await reload("game:" + g);
      setStatus(
        added
          ? "Older recording added. Its account is unattributed."
          : "This recording is already saved.",
      );
    } catch {
      setStatus("Could not save this recording on this device.");
    } finally {
      setWorking(false);
    }
  }
  async function demo() {
    setWorking(true);
    setStatus("Analyzing both scripted recordings…");
    try {
      const { loadExamples } = await import("./examples");
      await loadExamples();
      await reload("sample:Night Relay · scripted example");
      setLeft("Rooftops");
      setRight("Walkway");
      setFirstOnly(false);
      setStatus(
        "Same scripted controls. The walkway joins the first two rooftops.",
      );
    } catch {
      setStatus("The example could not be opened. Try again.");
    } finally {
      setWorking(false);
    }
  }
  function groupView(index: number) {
    const build = index ? b : a,
      entries = groups[index],
      s = summarize(entries);
    return (
      <Card className={"cohort cohort-" + index} key={index}>
        <header>
          <strong>Build {index ? "B" : "A"}</strong>
          <NativeSelect
            aria-label={"Build " + (index ? "B" : "A")}
            value={build}
            disabled={!build}
            onChange={(e) => {
              if (index) {
                setRight(e.target.value);
              } else {
                if (e.target.value === b) setRight(a);
                setLeft(e.target.value);
              }
            }}
          >
            {!build && <option value="">Awaiting another build</option>}
            {builds
              .filter((x) => !index || x !== a)
              .map((x) => (
                <option key={x}>{x}</option>
              ))}
          </NativeSelect>
        </header>
        {entries[0] && <RunPreview run={entries[0]} />}
        <div className="cohort-total">
          <strong>{s.reviewed ? s.stuck : "—"}</strong>
          <span>
            {s.reviewed
              ? "of " + s.reviewed + " reviewed runs"
              : "No player verdicts yet"}
            <br />
            {s.reviewed
              ? "reported getting stuck"
              : s.total +
                (s.total === 1 ? " recording" : " recordings") +
                " in this view"}
          </span>
        </div>
        <dl>
          {[
            ["Recordings", s.total],
            ["Runs with automatic flags", s.flagged],
            ["Unresolved / checked moments", s.unresolved + " / " + s.checks],
            ["Finished / outcomes reported", s.finished + " / " + s.reported],
            ["Total recorded time", clock(s.seconds)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <ul>
          {entries.map((r, i) => (
            <li key={r.id}>
              <Button variant="neutral" size="sm" onClick={() => openRun(r)}>
                Run {i + 1} · {clock(r.review.duration)} <ArrowUpRight />
              </Button>
              <span>
                {r.review.run?.sample
                  ? "Scripted QA"
                  : r.review.run?.experience === "first"
                    ? "First play"
                    : r.review.run?.experience === "returning"
                      ? "Returning"
                      : "Experience unknown"}{" "}
                · {r.review.moments.filter((m) => m.kind !== "manual").length}{" "}
                flagged
              </span>
              <button
                className="inline-action"
                aria-label={"Remove run " + (i + 1) + " from " + build}
                onClick={async () => {
                  try {
                    await removeRun(r.id);
                    await reload();
                  } catch {
                    setStatus("Could not remove the local copy.");
                  }
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        {!entries.length && (
          <p>
            {build
              ? "No matching recordings."
              : "Import a run with a different build label."}
          </p>
        )}
      </Card>
    );
  }
  return (
    <section id="compare" className="content subpage" hidden>
      <a className="inline-action" href="/capture/">
        <ArrowLeft size={16} /> Playtest desk
      </a>
      <div className="review-head">
        <div>
          <h1 className="page-title">Compare builds.</h1>
          <p>
            Open saved player runs side by side. Recordings stay in this
            browser.
          </p>
        </div>
        <label className={buttonVariants() + " file-action"}>
          <Upload /> Add playtest files
          <input
            type="file"
            aria-label="Add playtest files"
            accept=".wtr"
            multiple
            disabled={working}
            onChange={(e) => {
              void files(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <div className="compare-bar">
        <Button variant="neutral" disabled={working} onClick={demo}>
          Compare two example runs
        </Button>
        {!!games.length && (
          <label>
            Game{" "}
            <NativeSelect
              value={active}
              onChange={(e) => {
                setGame(e.target.value);
                setLeft("");
                setRight("");
              }}
            >
              {games.map((g) => (
                <option key={g} value={g}>
                  {g.slice(g.indexOf(":") + 1)}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
        {!!games.length && (
          <label>
            <input
              type="checkbox"
              checked={firstOnly}
              onChange={(e) => setFirstOnly(e.target.checked)}
            />{" "}
            First-time runs only
          </label>
        )}
      </div>
      <p role="status" className="status">
        {status}
      </p>
      {!!legacy.length && (
        <Card className="legacy-form">
          <h3>Label older recording · {legacy[0].name}</h3>
          <label>
            Game{" "}
            <Input
              maxLength={160}
              value={legacyGame}
              onChange={(e) => setLegacyGame(e.target.value)}
            />
          </label>
          <label>
            Build{" "}
            <Input
              maxLength={160}
              value={legacyBuild}
              onChange={(e) => setLegacyBuild(e.target.value)}
            />
          </label>
          <Button
            onClick={labelLegacy}
            disabled={working || !legacyGame.trim() || !legacyBuild.trim()}
          >
            Add labeled recording
          </Button>
        </Card>
      )}
      {active ? (
        <>
          <div className="cohorts">
            {groupView(0)}
            {groupView(1)}
          </div>
          <Synthesis
            key={
              JSON.stringify(rows.map(cloudRecord)) +
              rows.map((r) => r.id).join()
            }
            rows={rows}
            open={(row) => {
              const r = pool.find((r) => r.id === row.id);
              if (r) openRun(r, row.index);
            }}
          />
        </>
      ) : (
        <Card className="compare-empty">
          <h2>Your first comparison</h2>
          <p>
            Give each game build a label when you copy its player invitation.
            Add the returned playtest files here.
          </p>
        </Card>
      )}
    </section>
  );
}
