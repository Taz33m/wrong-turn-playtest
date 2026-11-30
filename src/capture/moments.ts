import type { Assessment, Mechanism } from "./assessment";
export const screenLabels = {
  retry: "A retry or results screen may be visible.",
  instructions: "An instruction or menu screen may be visible.",
  gameplay: "Gameplay appears to be visible.",
  unknown: "The screen type is unclear.",
};
export type Screen = keyof typeof screenLabels;
export type DesignerReading = {
  verdict: "open" | "investigate" | "expected";
  note: string;
  assessment?: Assessment;
  choice?: Mechanism | "neither";
};

export type Moment = {
  at: number;
  until: number;
  kind: "return" | "still" | "manual";
  visits: number[];
  verdict: "unreviewed" | "stuck" | "expected";
  note: string;
  screen?: Screen;
  assessment?: Assessment;
  approved?: true;
  designer?: DesignerReading;
  addedBy?: "designer";
};
export type Sample = { at: number; pixels: Uint8ClampedArray };

// Weight the most changed tiles as well as the whole scene. A small game
// viewport or a reset dialog can occupy only part of a shared browser tab.
function difference(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let sum = 0,
    changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const delta =
      (Math.abs(a[i] - b[i]) +
        Math.abs(a[i + 1] - b[i + 1]) +
        Math.abs(a[i + 2] - b[i + 2])) /
      3;
    sum += delta;
    if (delta > 24) changed++;
  }
  return (sum / 255 + changed * 0.65) / (a.length / 4);
}

export function findMoments(samples: Sample[], duration: number): Moment[] {
  const moments: Moment[] = [];
  if (samples.length < 3) return moments;
  // Estimate the visual range of this clip. An overlay in a mostly still
  // puzzle can change just a few tiles; a scrolling platformer changes many.
  const distances: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    for (const lag of [1, 3, 7, 15]) {
      if (i >= lag)
        distances.push(difference(samples[i].pixels, samples[i - lag].pixels));
    }
  }
  distances.sort((a, b) => a - b);
  const range = distances[Math.floor(distances.length * 0.85)];
  const similar = Math.max(0.004, Math.min(0.032, range * 0.24));
  const distinct = Math.max(0.016, Math.min(0.09, range * 0.6), similar * 2.4);
  const still = Math.max(0.003, Math.min(0.014, range * 0.13));
  function add(
    kind: Moment["kind"],
    at: number,
    until: number,
    visits: number[] = [],
  ) {
    moments.push({
      kind,
      at,
      until: Math.min(duration, until),
      visits,
      verdict: "unreviewed",
      note: "",
    });
  }
  // A still opening screen alone is weak evidence. Begin measuring pauses
  // after a visible change, and compare to a fixed anchor to avoid drift.
  let anchor = 0,
    moved = false;
  for (let i = 1; i <= samples.length; i++) {
    if (
      i < samples.length &&
      difference(samples[i].pixels, samples[anchor].pixels) < still
    )
      continue;
    const end = samples[i]?.at ?? duration;
    if (moved && end - samples[anchor].at >= 9)
      add("still", samples[anchor].at, end);
    anchor = i;
    moved = true;
  }
  // Keep a rolling set of recently seen scenes. Count a return only after
  // a distinct scene appeared and enough time passed to separate attempts.
  type Scene = {
    frame: Sample;
    visits: number[];
    departure: number;
    clearestReturn: number;
    lastSeen: number;
  };
  const scenes: Scene[] = [];
  const singleReturns: Scene[] = [];
  for (const frame of samples) {
    let matched = false;
    for (const scene of scenes) {
      const d = difference(scene.frame.pixels, frame.pixels);
      scene.departure = Math.max(scene.departure, d);
      // Animated backgrounds may change while a stable menu or results panel
      // returns. Require the intervening scene to look substantially different.
      const matchLimit = Math.min(
        0.05,
        Math.max(similar, scene.departure / 3.5),
      );
      if (d > matchLimit) continue;
      matched = true;
      if (
        scene.departure >= distinct &&
        frame.at - scene.lastSeen >= 1 &&
        frame.at - scene.visits.at(-1)! >= 2.5
      ) {
        scene.visits.push(frame.at);
        scene.clearestReturn = Math.max(
          scene.clearestReturn,
          scene.departure - 2 * d,
        );
      }
      scene.lastSeen = frame.at;
      scene.departure = 0;
    }
    if (!matched) {
      if (scenes.length >= 48) {
        const oldest = scenes.reduce((a, b) =>
          a.lastSeen <= b.lastSeen ? a : b,
        );
        scenes.splice(scenes.indexOf(oldest), 1);
        saveScene(oldest);
      }
      scenes.push({
        frame,
        visits: [frame.at],
        departure: 0,
        clearestReturn: 0,
        lastSeen: frame.at,
      });
    }
  }
  function saveScene(scene: Scene) {
    if (scene.visits.length >= 3)
      add("return", scene.visits[1], scene.visits.at(-1)! + 1, scene.visits);
    else if (
      scene.visits.length === 2 &&
      scene.visits[1] - scene.visits[0] >= 4 &&
      scene.clearestReturn >= Math.max(0.028, similar * 3)
    )
      singleReturns.push(scene);
  }
  scenes.forEach(saveScene);
  if (!moments.some((m) => m.kind === "return") && singleReturns.length) {
    // Surface only the clearest single return when a run is too short for a
    // pattern. The reviewer sees both timestamps and can dismiss it.
    const best = singleReturns.reduce((a, b) =>
      a.clearestReturn >= b.clearestReturn ? a : b,
    );
    add("return", best.visits[1], best.visits[1] + 1, best.visits);
  }
  // Several frames of one reset animation can describe the same retries.
  const kept: Moment[] = [];
  for (const m of moments.sort(
    (a, b) => b.visits.length - a.visits.length || a.at - b.at,
  )) {
    if (
      m.kind === "return" &&
      kept.some(
        (k) =>
          k.kind === "return" &&
          k.visits.filter((t) => m.visits.some((u) => Math.abs(t - u) <= 2))
            .length >= 2,
      )
    )
      continue;
    kept.push(m);
  }
  return kept.sort((a, b) => a.at - b.at);
}

export function gameUrl(text: string) {
  const value = text.trim();
  if (!value || value.length > 4096) throw Error("Enter a game link.");
  const url = new URL(/^[\w+.-]+:/.test(value) ? value : "https://" + value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !url.hostname
  )
    throw Error("Use an HTTP or HTTPS game link.");
  return url;
}
