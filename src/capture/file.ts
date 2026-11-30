import { readAssessment } from "./assessment.ts";
import type { Moment, Screen, DesignerReading } from "./moments";

export const secondsLimit = 300;
export const byteLimit = 64 * 1024 * 1024;
export const metadataLimit = 16 * 1024 * 1024;
const magic = "WTCLIP1\n";
export type Run = {
  id: string;
  game: string;
  build: string;
  experience: "unreported" | "first" | "returning";
  outcome: "unreported" | "finished" | "stopped";
  sample?: true;
};
export type Review = {
  run?: Run;
  host: string;
  duration: number;
  blank?: boolean;
  moments: Moment[];
};

export function pack(review: Review, video: Blob) {
  const meta = new TextEncoder().encode(
    JSON.stringify({ ...review, mime: video.type }),
  );
  if (meta.byteLength > metadataLimit)
    throw Error("The saved observations exceed the playtest file limit.");
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, meta.byteLength);
  return new Blob([magic, size.buffer, meta, video], {
    type: "application/octet-stream",
  });
}

export async function unpack(
  file: Blob,
): Promise<{ review: Review; video: Blob }> {
  const invalid = () =>
    Error("This file is not a readable Wrong Turn playtest.");
  if (
    file.size > byteLimit + metadataLimit + 12 ||
    (await file.slice(0, 8).text()) !== magic
  )
    throw invalid();
  const length = new DataView(await file.slice(8, 12).arrayBuffer()).getUint32(
    0,
  );
  if (
    length > metadataLimit ||
    length + 12 >= file.size ||
    file.size - length - 12 > byteLimit
  )
    throw invalid();
  const data = JSON.parse(await file.slice(12, 12 + length).text());
  const seconds = (v: unknown) =>
    typeof v === "number" &&
    Number.isFinite(v) &&
    v >= 0 &&
    v <= secondsLimit + 4;
  if (
    !data ||
    !seconds(data.duration) ||
    typeof data.host !== "string" ||
    data.host.length > 256 ||
    !Array.isArray(data.moments) ||
    data.moments.length > 600 ||
    typeof data.mime !== "string" ||
    !/^video\/(webm|mp4)(;[\w.,="' -]+)?$/i.test(data.mime)
  )
    throw invalid();
  let run: Run | undefined;
  if (data.run !== undefined) {
    const r = data.run;
    if (
      !r ||
      typeof r.id !== "string" ||
      !/^[a-z0-9-]{1,80}$/i.test(r.id) ||
      ![r.game, r.build].every(
        (v) => typeof v === "string" && v.length <= 160 && v.trim(),
      ) ||
      !["unreported", "first", "returning"].includes(r.experience) ||
      !["unreported", "finished", "stopped"].includes(r.outcome)
    )
      throw invalid();
    run = {
      id: r.id,
      game: r.game,
      build: r.build,
      experience: r.experience,
      outcome: r.outcome,
      ...(r.sample === true ? { sample: true } : {}),
    };
  }
  const moments: Moment[] = data.moments.map((m: Moment) => {
    if (
      !m ||
      !seconds(m.at) ||
      !seconds(m.until) ||
      m.at > m.until ||
      m.until > data.duration ||
      !["still", "return", "manual"].includes(m.kind) ||
      !["unreviewed", "stuck", "expected"].includes(m.verdict) ||
      typeof m.note !== "string" ||
      m.note.length > 400 ||
      !Array.isArray(m.visits) ||
      m.visits.length > 400 ||
      !m.visits.every((t) => seconds(t) && t <= data.duration)
    )
      throw invalid();
    if (
      m.screen !== undefined &&
      !["retry", "instructions", "gameplay", "unknown"].includes(m.screen)
    )
      throw invalid();
    const d = m.designer;
    if (
      d !== undefined &&
      (!d ||
        !["open", "investigate", "expected"].includes(d.verdict) ||
        typeof d.note !== "string" ||
        d.note.length > 400)
    )
      throw invalid();
    const account = run && m.addedBy !== "designer" ? m.note : "";
    const assessment =
      m.assessment === undefined
        ? undefined
        : readAssessment(m.assessment, account);
    const designerCheck =
      d?.assessment === undefined
        ? undefined
        : readAssessment(d.assessment, account);
    const effective = designerCheck ?? assessment;
    if (
      d?.choice !== undefined &&
      (!effective?.hypotheses.length ||
        (d.choice !== "neither" &&
          !effective.hypotheses.some((h) => h.mechanism === d.choice)))
    )
      throw invalid();
    return {
      ...(assessment ? { assessment } : {}),
      ...(m.screen ? { screen: m.screen as Screen } : {}),
      ...(run && m.approved === true && m.addedBy !== "designer"
        ? { approved: true as const }
        : {}),
      ...(d
        ? {
            designer: {
              verdict: d.verdict,
              note: d.note,
              ...(designerCheck ? { assessment: designerCheck } : {}),
              ...(d.choice ? { choice: d.choice } : {}),
            } as DesignerReading,
          }
        : {}),
      ...(m.addedBy === "designer" ? { addedBy: "designer" as const } : {}),
      at: m.at,
      until: m.until,
      kind: m.kind,
      visits: m.visits,
      verdict: m.verdict,
      note: m.note,
    };
  });
  return {
    review: {
      ...(run ? { run } : {}),
      host: data.host,
      duration: data.duration,
      moments,
      ...(data.blank === true ? { blank: true } : {}),
    },
    video: file.slice(12 + length, file.size, data.mime),
  };
}

export async function recordingFile(file: Blob) {
  if (!file.size || file.size > byteLimit)
    throw Error("Choose a recording under 64 MB.");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const webm =
    header[0] === 0x1a &&
    header[1] === 0x45 &&
    header[2] === 0xdf &&
    header[3] === 0xa3;
  const mp4 = String.fromCharCode(...header.slice(4, 8)) === "ftyp";
  if (!webm && !mp4) throw Error("Choose an MP4 or WebM recording.");
  return file.slice(0, file.size, webm ? "video/webm" : "video/mp4");
}
