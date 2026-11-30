import { scriptedAt, scriptedQuote } from "./assessment";
import { recordedChecks } from "./recorded-checks";
import type { Moment } from "./moments";
import { addRun } from "./library";
import { analyze, openVideo, readDuration } from "./media";
import type { Review } from "./file";

export const sampleGame = "Night Relay · scripted example";
export function addScriptedEvidence(moments: Moment[]) {
  const repeat = moments.find((m) => m.kind === "return" && m.at === 8);
  if (repeat) {
    repeat.assessment = structuredClone(recordedChecks.return);
    repeat.approved = true;
  }
  moments.push({
    at: scriptedAt,
    until: scriptedAt,
    kind: "manual",
    visits: [],
    verdict: "stuck",
    note: scriptedQuote,
    approved: true,
    assessment: structuredClone(recordedChecks.crossing),
  });
}
export async function loadExamples() {
  for (const [build, path, id] of [
    ["Rooftops", "night-relay", "sample-rooftops"],
    ["Walkway", "walkway", "sample-walkway"],
  ]) {
    const response = await fetch("/examples/" + path + ".mp4");
    if (!response.ok) throw Error("Example unavailable.");
    const video = await response.blob(),
      url = URL.createObjectURL(video),
      decoder = document.createElement("video");
    try {
      await openVideo(decoder, url);
      const duration = await readDuration(decoder);
      const { moments } = await analyze(decoder, duration, () => {});
      if (build === "Rooftops") addScriptedEvidence(moments);
      const review: Review = {
        host: sampleGame,
        duration,
        moments,
        run: {
          id,
          game: sampleGame,
          build,
          experience: "unreported",
          outcome: "unreported",
          sample: true,
        },
      };
      await addRun(review, video, sampleGame, build, true);
    } finally {
      decoder.removeAttribute("src");
      decoder.load();
      URL.revokeObjectURL(url);
    }
  }
}
