import { useEffect, useRef, useState } from "react";
import { recordedChecks } from "./recorded-checks";
import { Button } from "../components/ui/button";
import {
  changes,
  invitations,
  frameIds,
  frameStamp,
  mechanisms,
  predictions,
  reasons,
  scriptedQuote,
  type Assessment,
  type Mechanism,
} from "./assessment";
import { checkPublicCase, publicCases } from "./mismatch-ai";

type Selection = Mechanism | "neither" | "";
export type MomentEvidence = {
  player?: Assessment;
  designer?: Assessment;
  choice: Selection;
  times: number[];
  editable: boolean;
};
export function Findings({
  check,
  times,
  seek,
}: {
  check: Assessment;
  times: number[];
  seek: (s: number) => void;
}) {
  return (
    <div className="hypotheses">
      <p className="section-label">
        {check.source === "ON_DEVICE"
          ? "Gemini · On device"
          : check.source === "IN_CLOUD"
            ? "Gemini · Cloud (public case)"
            : check.source === "HYBRID_PUBLIC"
              ? "Gemini · On device and cloud (public case)"
              : "Account check"}
      </p>
      {check.reason ? (
        <>
          <h3>Cause unresolved</h3>
          <p>{reasons[check.reason]}</p>
        </>
      ) : (
        check.hypotheses.map((h) => {
          const at = times[frameIds.indexOf(h.frame)];
          return (
            <article key={h.mechanism}>
              <small>
                {h.relation === "supports"
                  ? "Frame supports the quoted detail"
                  : "Frame challenges the quoted detail"}
              </small>
              <h3>{mechanisms[h.mechanism]}</h3>
              <blockquote>“{h.quote}”</blockquote>
              <button className="inline-action" onClick={() => seek(at)}>
                Show {h.frame} · {frameStamp(at)} ↗
              </button>
              <p>
                <b>Visible in the frame</b> {h.observed}
              </p>
              <p>
                <b>Possible invitation</b> {invitations[h.invitation]}
              </p>
              <p>
                <b>Change to test</b> {changes[h.change].text}
              </p>
              <p>
                <b>Prediction</b> {predictions[h.metric]}
              </p>
            </article>
          );
        })
      )}
    </div>
  );
}
export function MomentFindings() {
  const [e, setE] = useState<MomentEvidence>();
  useEffect(() => {
    const receive = (event: Event) =>
      setE((event as CustomEvent<MomentEvidence>).detail);
    window.addEventListener("wt-assessment", receive);
    return () => window.removeEventListener("wt-assessment", receive);
  }, []);
  if (!e) return null;
  const current = e.designer ?? e.player;
  const seek = (at: number) =>
    window.dispatchEvent(new CustomEvent("wt-frame", { detail: at }));
  return (
    <div>
      {e.player && <Findings check={e.player} times={e.times} seek={seek} />}
      {e.designer && (
        <div>
          <b>Designer’s recheck</b>
          <Findings check={e.designer} times={e.times} seek={seek} />
        </div>
      )}
      {e.editable && current?.hypotheses.length ? (
        <fieldset className="hypothesis-choice">
          <legend>Designer’s reading</legend>
          {[
            ...current.hypotheses.map((h) => ({
              key: h.mechanism,
              label: mechanisms[h.mechanism],
            })),
            { key: "neither", label: "Neither fits" },
            { key: "", label: "Undecided" },
          ].map((x) => (
            <label key={x.key}>
              <input
                name="reading-choice"
                type="radio"
                value={x.key}
                checked={e.choice === x.key}
                onChange={() =>
                  window.dispatchEvent(
                    new CustomEvent("wt-choice", { detail: x.key }),
                  )
                }
              />
              {x.label}
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}

export type CaseReviewRequest = {
  id: keyof typeof publicCases;
  live?: Assessment;
};
export function PublicCase({ seek }: { seek: (s: number) => void }) {
  const [id, setId] = useState<keyof typeof publicCases>("crossing");
  const [check, setCheck] = useState<Assessment>(),
    [waiting, setWaiting] = useState(false),
    [error, setError] = useState("");
  const request = useRef(0);
  function choose(next: typeof id) {
    request.current++;
    setId(next);
    setCheck(undefined);
    setError("");
    setWaiting(false);
  }
  const sample = publicCases[id];
  return (
    <section
      id="case-1"
      className="model-strip content"
      aria-label="Scripted case study"
    >
      <div className="case-panel">
        <header>
          <p className="section-label">
            Case 1 · Scripted playtest · Rooftop platformer
          </p>
          <h2>What did the arrow invite?</h2>
        </header>
        <div className="case-tabs">
          {(
            [
              ["crossing", "Authored account"],
              ["return", "No account"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              variant={id === key ? "default" : "neutral"}
              aria-pressed={id === key}
              onClick={() => choose(key)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="case-body">
          <div>
            <h3>
              {id === "crossing" ? "Scripted player account" : "Return at 0:08"}
            </h3>
            {id === "crossing" ? (
              <blockquote>“{scriptedQuote}”</blockquote>
            ) : (
              <p>
                The same rooftop view appeared twice. This flag has no player
                explanation.
              </p>
            )}
            <div className="case-frames">
              {frameIds.map((f, i) => (
                <button key={f} onClick={() => seek(sample.times[i])}>
                  <span
                    style={{
                      backgroundImage: "url(" + sample.image + ")",
                      backgroundPosition: i * 50 + "% center",
                    }}
                  />
                  <b>
                    {f} · {frameStamp(sample.times[i])} ↗
                  </b>
                </button>
              ))}
            </div>
            <Button
              disabled={waiting}
              onClick={async () => {
                const version = ++request.current;
                setWaiting(true);
                setError("");
                try {
                  const result = await checkPublicCase(id);
                  if (version === request.current) setCheck(result);
                } catch {
                  if (version === request.current)
                    setError(
                      "Live inference is unavailable. Showing the last available check.",
                    );
                } finally {
                  if (version === request.current) setWaiting(false);
                }
              }}
            >
              {waiting
                ? "Checking frames…"
                : "Check these public frames with Gemini"}
            </Button>
            <small className="public-route">
              Public frames and authored text · cloud fallback available
            </small>
          </div>
          <aside>
            <p className="section-label">
              {check ? "Latest live check" : "Recorded hardware check"}
            </p>
            <div role="status">
              {error}
              <Findings
                check={check ?? recordedChecks[id]}
                times={sample.times}
                seek={seek}
              />
            </div>
            <Button
              id="case-review"
              variant="neutral"
              disabled={waiting}
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent<CaseReviewRequest>("wt-case-review", {
                    detail: { id, live: check },
                  }),
                )
              }
            >
              Review this moment
            </Button>
          </aside>
        </div>
        <footer className="case-decision">
          <div>
            <p className="section-label">
              Build comparison · scripted controls
            </p>
            <h3>Join the first two roofs.</h3>
            <p>
              The runner fell three times at the first gap. With a walkway, the
              same controls reached the second roof and the next fall moved one
              gap farther.
            </p>
            <a
              className="inline-action"
              href="/capture/?view=builds&example=rooftops"
            >
              Compare the two recordings ↗
            </a>
          </div>
          <div>
            <p className="section-label">Team review decision</p>
            <p>
              Keep the right-pointing arrow. Test a jump cue beside it before
              choosing a permanent walkway.
            </p>
            <p className="case-method">
              Authored account · 2 recordings · 0 human participants
            </p>
          </div>
        </footer>
      </div>
    </section>
  );
}
