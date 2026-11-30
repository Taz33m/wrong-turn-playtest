import { PublicCase, MomentFindings } from "./findings";
import { useRef, useState, type CSSProperties } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronsRight,
  Clapperboard,
  Copy,
  Film,
  Flag,
  Focus,
  Link2,
  LockKeyhole,
  Maximize,
  Pause,
  Play,
  Plus,
  ScanLine,
  Square,
  Upload,
  VolumeX,
} from "lucide-react";
import { ReviewSynthesis } from "./review-synthesis";
import { Button, buttonVariants } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Textarea } from "../components/ui/textarea";

const examplePath = "/examples/night-relay.mp4";
const posterTime = 40 / 24;
const clipSeconds = 9;
const frames = [
  {
    image: "approach",
    at: 26 / 24,
    title: "The approach",
    alt: "Runner approaching the edge of the first rooftop",
    tint: "lilac",
  },
  {
    image: "miss",
    at: 44 / 24,
    title: "The missed crossing",
    alt: "Runner below the far lip of the rooftop gap",
    tint: "peach",
  },
  {
    image: "reset",
    at: 54 / 24,
    title: "Back at the start",
    alt: "Runner on the first rooftop after the fall",
    tint: "mint",
  },
];
function stamp(s: number) {
  return (
    "0:" +
    Math.floor(s).toString().padStart(2, "0") +
    "." +
    Math.floor((s % 1) * 10)
  );
}

export function Header() {
  return (
    <header className="wt-mast">
      <div className="wt-mast-inner">
        <a className="wt-signature" href="/capture/">
          Wrong Turn
        </a>
        <nav className="desk-nav" aria-label="Main navigation">
          <a href="/capture/" aria-current="page">
            Playtest
          </a>
          <a href="/capture/?view=builds">Compare builds</a>
        </nav>
        <label
          className={
            buttonVariants({ variant: "neutral", size: "sm" }) +
            " import-action"
          }
        >
          <Upload />
          <span>Open recording</span>
          <input
            id="import"
            type="file"
            accept=".wtr,.mp4,.webm,video/mp4,video/webm"
            aria-label="Open recording or saved playtest"
          />
        </label>
      </div>
    </header>
  );
}

function LaunchForm() {
  return (
    <>
      <form id="link-form">
        <label htmlFor="game-url">Game link</label>
        <div className="url-row">
          <div className="url-wrap">
            <Link2 aria-hidden="true" />
            <Input
              id="game-url"
              type="text"
              inputMode="url"
              autoComplete="url"
              placeholder="Paste a game URL"
              required
              maxLength={4096}
            />
          </div>
          <Button type="submit" size="lg" className="launch-button">
            Open game <ArrowUpRight />
          </Button>
        </div>
        <details id="build-settings">
          <summary>Set game and build labels</summary>
          <div className="build-inputs">
            <label>
              Game name
              <Input
                id="project-name"
                maxLength={160}
                placeholder="Defaults to the game URL path"
              />
            </label>
            <label>
              Build label
              <Input
                id="build-label"
                maxLength={100}
                placeholder="e.g. Playtest 1"
              />
            </label>
          </div>
        </details>
      </form>
      <div className="form-tools">
        <button id="invite" className="inline-action">
          <Copy />
          Copy player invitation
        </button>
        <span>
          <LockKeyhole />
          Local capture · 5 min
        </span>
      </div>
      <a className="mobile-compare inline-action" href="/capture/?view=builds">
        Compare builds <ArrowRight size={15} />
      </a>
      <div id="handoff" className="handoff" hidden>
        <h2>Share the game tab</h2>
        <p>
          Leave the game open. Choose its tab here, then switch back to play.
          Only tab video is recorded. It stays here unless you save and share
          it.
        </p>
        <div className="actions">
          <button id="capture" className={buttonVariants()}>
            Choose game tab <ArrowRight />
          </button>
          <a
            id="reopen"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-action"
          >
            Reopen game <ArrowUpRight />
          </a>
        </div>
      </div>
      <p className="status" id="setup-status" role="status"></p>
    </>
  );
}

export function Setup() {
  const player = useRef<HTMLVideoElement>(null);
  const requestedTime = useRef(posterTime);
  const stage = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(posterTime);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  function go(at: number) {
    const v = player.current;
    requestedTime.current = at;
    setTime(at);
    if (v && v.readyState >= 1) v.currentTime = at;
  }
  function toggle() {
    const v = player.current;
    if (!v) return;
    if (!v.paused) {
      v.pause();
      return;
    }
    setChosen(null);
    if (v.ended || !v.dataset.started) {
      go(0);
      v.dataset.started = "1";
    }
    void v.play().catch(() => setFailed(true));
  }
  function choose(index: number) {
    const f = frames[index];
    player.current?.pause();
    if (player.current) player.current.dataset.started = "1";
    go(f.at);
    setChosen(f.image);
    const bounds = stage.current?.getBoundingClientRect();
    if (bounds && (bounds.top < 0 || bounds.bottom > innerHeight))
      stage.current?.scrollIntoView({ block: "center" });
  }
  const playIcon = playing ? (
    <Pause fill="currentColor" />
  ) : (
    <Play fill="currentColor" />
  );
  return (
    <section id="setup">
      <div className="hero">
        <div className="hero-grid content">
          <div className="launch">
            <div className="section-label">
              <span className="crosshair">
                <Focus size={17} />
              </span>
              Browser game playtesting
            </div>
            <h1>
              Find the
              <br />
              <span className="highlight">wrong turn.</span>
            </h1>
            <p className="lead">
              Paste a browser game link. Record a playtest.
              <br className="wide-break" /> Review repeats and pauses with the
              player.
            </p>
            <LaunchForm />
          </div>
          <div
            className={"replay-wrap" + (expanded ? " expanded" : "")}
            ref={stage}
            role={expanded ? "dialog" : undefined}
            aria-modal={expanded ? true : undefined}
            aria-label={expanded ? "Expanded example replay" : undefined}
            onKeyDown={(e) => {
              if (e.key === "Escape" && expanded) {
                setExpanded(false);
                expandButton.current?.focus();
              }
              if (expanded && e.key === "Tab") {
                const controls = Array.from(
                  stage.current!.querySelectorAll<HTMLElement>(
                    "button:not(:disabled),input",
                  ),
                );
                if (e.shiftKey && document.activeElement === controls[0]) {
                  e.preventDefault();
                  controls.at(-1)?.focus();
                } else if (
                  !e.shiftKey &&
                  document.activeElement === controls.at(-1)
                ) {
                  e.preventDefault();
                  controls[0]?.focus();
                }
              }
            }}
          >
            <Card className="replay-deck">
              <div className="deck-head">
                <div>
                  <Clapperboard />
                  <strong>Night Relay</strong>
                </div>
                <span className="example-tag">Example replay</span>
              </div>
              <div className="footage">
                <video
                  ref={player}
                  id="example-video"
                  src={examplePath}
                  poster="/examples/poster.webp"
                  playsInline
                  muted
                  preload="auto"
                  aria-label="Night Relay rooftop playtest"
                  onLoadedMetadata={() => go(requestedTime.current)}
                  onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onError={() => setFailed(true)}
                />
                {!playing && time > 1.48 && time < 1.92 && !failed && (
                  <span className="annotation" aria-hidden="true">
                    <Flag size={13} fill="currentColor" /> Missed crossing
                  </span>
                )}
                {!playing && !failed && (
                  <button
                    className="poster-play"
                    aria-label="Play example replay"
                    onClick={toggle}
                  >
                    <Play fill="currentColor" />
                  </button>
                )}
                {failed && (
                  <p className="clip-error">
                    Video playback is unavailable. The frames below show the
                    crossing.
                  </p>
                )}
              </div>
              <div className="transport">
                <button
                  className="icon-control"
                  aria-label={playing ? "Pause replay" : "Play replay"}
                  onClick={toggle}
                  disabled={failed}
                >
                  {playIcon}
                </button>
                <div className="scrub">
                  <span
                    className="rail"
                    style={
                      {
                        "--progress": (time / clipSeconds) * 100 + "%",
                      } as CSSProperties
                    }
                  />
                  {[2.1, 4.8, 7.5].map((t) => (
                    <i
                      key={t}
                      style={{ left: (t / clipSeconds) * 100 + "%" }}
                    />
                  ))}
                  <i
                    className="scan-tick"
                    style={{ left: (8 / clipSeconds) * 100 + "%" }}
                  />
                  <input
                    type="range"
                    min={0}
                    max={clipSeconds}
                    step={0.05}
                    value={time}
                    aria-label="Seek example replay"
                    aria-valuetext={stamp(time)}
                    disabled={failed}
                    onChange={(e) => {
                      if (player.current) player.current.dataset.started = "1";
                      go(Number(e.target.value));
                    }}
                  />
                </div>
                <time>
                  {stamp(time)} <span>/ 0:09</span>
                </time>
                <button
                  ref={expandButton}
                  className="icon-control expand-control"
                  aria-label={
                    expanded ? "Close expanded replay" : "Expand replay"
                  }
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                >
                  <Maximize />
                </button>
              </div>
              <div className="track-key">
                <span>
                  <i /> Game log · 3 falls
                </span>
                <button
                  onClick={() => {
                    player.current?.pause();
                    go(8);
                  }}
                >
                  <i /> Frame match · 0:08 ↗
                </button>
              </div>
            </Card>
          </div>
        </div>
      </div>
      <PublicCase
        seek={(at) => {
          if (player.current) {
            player.current.pause();
            player.current.dataset.started = "1";
          }
          setChosen(null);
          go(at);
          stage.current?.scrollIntoView({ block: "center" });
        }}
      />
      <div className="frames content" aria-labelledby="frames-heading">
        <div className="frames-head">
          <div>
            <div className="section-label">
              <Film size={16} />
              Game log · first crossing
            </div>
            <h2 id="frames-heading">Inside the first miss.</h2>
          </div>
          <Button id="sample-review" variant="neutral">
            Open full review <ArrowRight />
          </Button>
        </div>
        <div className="frames-grid">
          {frames.map((f, i) => (
            <button
              key={f.image}
              className={"frame-card " + f.tint}
              aria-pressed={chosen === f.image}
              onClick={() => choose(i)}
            >
              <div className="frame-img">
                <img
                  src={"/examples/" + f.image + ".webp"}
                  alt={f.alt}
                  width={620}
                  height={340}
                />
                <time>{stamp(f.at)}</time>
              </div>
              <div className="frame-label">
                <strong>{f.title}</strong>
                <span>{chosen === f.image ? <Check /> : <ArrowUpRight />}</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Live() {
  return (
    <section id="live" className="content subpage" hidden>
      <div className="section-label">
        <span className="rec-light" />
        Recording
      </div>
      <h1 className="page-title">Your game is live.</h1>
      <p className="sublead">
        Switch to the game tab and play. Finish here or stop sharing in your
        browser.
      </p>
      <Card className="live-deck">
        <video
          id="live-preview"
          muted
          autoPlay
          playsInline
          aria-label="Live preview of the shared tab"
        />
        <div className="live-transport">
          <span className="signal-time">
            <i /> <time id="timer"></time>
          </span>
          <span className="audio-mode">
            <VolumeX /> Video only
          </span>
          <button id="stop" className={buttonVariants()}>
            <Square fill="currentColor" />
            Finish playtest
          </button>
        </div>
        <progress
          id="live-progress"
          max={300}
          value={0}
          aria-label="Time recorded"
        ></progress>
      </Card>
    </section>
  );
}

export function ReviewPanel() {
  return (
    <section id="review" className="content subpage" hidden>
      <div className="review-head">
        <div>
          <p className="section-label">
            <Clapperboard size={16} />
            <span id="source"></span>
          </p>
          <h1 className="page-title">Session replay.</h1>
        </div>
        <div className="actions">
          <button
            id="another"
            className={buttonVariants({ variant: "neutral" })}
          >
            <Plus />
            New playtest
          </button>
          <button id="save" className={buttonVariants()} disabled>
            <ArrowDownToLine />
            Save playtest file
          </button>
        </div>
      </div>
      <div id="run-fields" className="run-fields" hidden>
        <strong id="run-label"></strong>
        <label>
          Game <Input id="review-game" maxLength={160} />
        </label>
        <label>
          Build <Input id="review-build" maxLength={160} />
        </label>
        <label>
          Played before?{" "}
          <NativeSelect id="experience">
            <option value="unreported">Unreported</option>
            <option value="first">First play</option>
            <option value="returning">Played before</option>
          </NativeSelect>
        </label>
        <label>
          Run outcome{" "}
          <NativeSelect id="outcome">
            <option value="unreported">Unreported</option>
            <option value="finished">Finished my goal</option>
            <option value="stopped">Stopped early</option>
          </NativeSelect>
        </label>
        <Button id="add-run" variant="neutral">
          Save to build comparison
        </Button>
      </div>
      <p id="review-status" className="status" role="status"></p>
      <a id="recovery" className="inline-action" hidden>
        Save original footage
      </a>
      <div className="review-grid">
        <div>
          <Card className="viewer">
            <video
              id="replay"
              controls
              playsInline
              muted
              preload="auto"
              aria-label="Gameplay recording"
            />
            <div className="viewer-tools">
              <span>
                <Film />
                <time id="duration"></time>
              </span>
              <button
                id="mark"
                className={buttonVariants({ variant: "neutral", size: "sm" })}
                disabled
              >
                <Flag />
                Mark this time
              </button>
            </div>
          </Card>
          <div
            className="review-ruler"
            id="review-ruler"
            hidden
            role="group"
            aria-label="Flagged timestamps"
          ></div>
        </div>
        <aside className="findings">
          <header>
            <Flag />
            <h2>Moments to review</h2>
            <span id="moment-count" aria-label="Moment count"></span>
          </header>
          <p id="check-count" aria-live="polite"></p>
          <div id="moments"></div>
          <div id="moment-frames" className="moment-frames" hidden>
            <p className="section-label">
              <Film size={15} />
              Frame comparison
            </p>
            <div id="comparison-pair"></div>
          </div>
        </aside>
      </div>
      <Card id="detail" className="evidence" hidden>
        <div>
          <p className="section-label">
            <Focus size={16} />
            Timestamp evidence
          </p>
          <h2 id="moment-title"></h2>
          <p id="reason"></p>
          <div id="visits" className="visits"></div>
          <button
            id="inspect"
            className={buttonVariants({ variant: "neutral", size: "sm" })}
          >
            <ScanLine />
            Check account against frames
          </button>
          <p id="cue" role="status"></p>
          <p id="live-cue" role="status"></p>
          <MomentFindings />
        </div>
        <div className="field-stack">
          <h3 id="account-heading">Player account</h3>
          <label htmlFor="verdict">How did this moment feel?</label>
          <NativeSelect id="verdict">
            <option value="unreviewed">Unreviewed</option>
            <option value="stuck">I got stuck here</option>
            <option value="expected">Expected gameplay</option>
          </NativeSelect>
          <label htmlFor="note">Add context</label>
          <Textarea
            id="note"
            maxLength={400}
            placeholder="What were you trying to do?"
            rows={2}
          />
          <label id="approval-label">
            <input id="approval" type="checkbox" /> Allow this timestamp, my
            account and its saved evidence check in a cloud suggestion.
          </label>
          <div id="designer-fields" hidden>
            <h3>Designer interpretation</h3>
            <label htmlFor="designer-verdict">Review decision</label>
            <NativeSelect id="designer-verdict">
              <option value="open">Open</option>
              <option value="investigate">Investigate</option>
              <option value="expected">Expected gameplay</option>
            </NativeSelect>
            <label htmlFor="designer-note">Designer note</label>
            <Textarea
              id="designer-note"
              maxLength={400}
              rows={2}
              placeholder="After seeing the evidence, what would you change or keep, and why?"
            />
          </div>
        </div>
      </Card>
      <ReviewSynthesis />
    </section>
  );
}
export function Footer() {
  return (
    <footer className="desk-footer content">
      <a href="/capture/" className="footer-brand">
        <ChevronsRight />
        Wrong Turn
      </a>
      <a href="/capture/?view=builds&example=rooftops">
        Compare example builds <ArrowUpRight />
      </a>
    </footer>
  );
}
