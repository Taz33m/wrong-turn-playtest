export const mechanisms = {
  "reads-as-code": "Numbers read as an entry code",
  "looks-interactive": "Scenery looks interactive",
  "unlabelled-affordance": "Available action is unclear",
  "matches-earlier-clue": "A detail resembles an earlier clue",
  "off-screen-cue": "A visible cue points beyond the frame",
  "ambiguous-route": "The route cue suggests a different move",
} as const;
export const invitations = {
  "enter-number": "Enter the visible number as a code.",
  "use-object": "Try activating the pictured object.",
  "look-for-action": "Look for a way to use the pictured object.",
  "reuse-clue": "Reuse the earlier clue here.",
  "follow-pointer": "Follow the pointer beyond the current view.",
  "follow-route": "Continue along the marked route.",
} as const;
export const invitationByMechanism = {
  "reads-as-code": "enter-number",
  "looks-interactive": "use-object",
  "unlabelled-affordance": "look-for-action",
  "matches-earlier-clue": "reuse-clue",
  "off-screen-cue": "follow-pointer",
  "ambiguous-route": "follow-route",
} as const satisfies Record<keyof typeof mechanisms, keyof typeof invitations>;
export const changes = {
  "label-code-purpose": {
    mechanism: "reads-as-code",
    text: "Label the number with its purpose beside the digits.",
  },
  "distinguish-decoration": {
    mechanism: "looks-interactive",
    text: "Give the decoration a different visual treatment from nearby controls.",
  },
  "label-action": {
    mechanism: "unlabelled-affordance",
    text: "Add the available action beside the object.",
  },
  "distinguish-clues": {
    mechanism: "matches-earlier-clue",
    text: "Give the two clues distinct labels.",
  },
  "show-destination": {
    mechanism: "off-screen-cue",
    text: "Preview the destination next to the visible pointer.",
  },
  "mark-next-move": {
    mechanism: "ambiguous-route",
    text: "Mark the next traversal action beside the route cue.",
  },
  "mark-landing": {
    mechanism: "ambiguous-route",
    text: "Mark the next reachable landing surface.",
  },
} as const;
export const predictions = {
  "reported-stuck": "Fewer reviewed runs report getting stuck.",
  "flagged-runs": "Fewer recordings contain a repeat or long-pause flag.",
  "finished-goal": "More players with a reported outcome finish their goal.",
} as const;
export const frameIds = ["F1", "F2", "F3"] as const;
export type FrameId = (typeof frameIds)[number];
export type Mechanism = keyof typeof mechanisms;
export type Hypothesis = {
  mechanism: Mechanism;
  relation: "supports" | "contradicts";
  frame: FrameId;
  observed: string;
  invitation: keyof typeof invitations;
  quote: string;
  change: keyof typeof changes;
  metric: keyof typeof predictions;
};
export type Source =
  "ON_DEVICE" | "IN_CLOUD" | "HYBRID_PUBLIC" | "ACCOUNT_CHECK";
export type Assessment = {
  version: 1;
  source: Source;
  reason: "no-account" | "insufficient-evidence" | "invalid-evidence" | null;
  hypotheses: Hypothesis[];
};
export const reasons = {
  "no-account": "There is no player explanation to check against these frames.",
  "insufficient-evidence":
    "The sampled frames do not establish a specific mismatch with the account.",
  "invalid-evidence":
    "No proposal had a valid frame, distinct mechanism and exact supporting words.",
};
export function frameTimes(at: number, duration: number, kind: string) {
  const offsets = kind === "manual" ? [-0.75, 0, 10 / 24] : [-1.5, 0, 1];
  return offsets.map((offset) =>
    Math.min(Math.max(0, at + offset), Math.max(0, duration - 0.08)),
  );
}
export function frameStamp(s: number) {
  const ticks = Math.round(s * 100);
  return (
    Math.floor(ticks / 6000) +
    ":" +
    String(Math.floor(ticks / 100) % 60).padStart(2, "0") +
    "." +
    String(ticks % 100).padStart(2, "0")
  );
}
export function noAccount(source: Source): Assessment {
  return { version: 1, source, reason: "no-account", hypotheses: [] };
}
const short = (v: unknown, max = 280): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= max;
// Only check explicit sign directions. The player's own movement can legitimately differ.
function cueDirection(text: string) {
  const described = text.match(
    /\b(?:arrow|sign|pointer|marker)\s+(?:(?:was|is)\s+)?(?:point(?:ed|ing|s)?|fac(?:ed|es|ing))\s+(?:to\s+)?(?:the\s+)?(left|right)\b/i,
  );
  if (described) return described[1].toLowerCase();
  const left = /←|<-|\bleft[- ](?:facing |pointing )?arrow\b/i.test(text);
  const right = /→|->|\bright[- ](?:facing |pointing )?arrow\b/i.test(text);
  return left === right ? undefined : left ? "left" : "right";
}
function grounded(h: Hypothesis) {
  if (
    h.mechanism === "reads-as-code" &&
    (!/\d|\b(?:zero|one|two|three|four|five|six|seven|eight|nine)\b/i.test(
      h.observed,
    ) ||
      !/\d|\b(?:code|passcode|pin|combination|keypad|digit|number|typed|entered)\b/i.test(
        h.quote,
      ))
  )
    return false;
  if (
    Array.from(h.observed).some(
      (c) => c.charCodeAt(0) < 32 && !["\n", "\t", "\r"].includes(c),
    )
  )
    return false;
  if (
    /\b(?:arrow|pointer)\b/i.test(h.quote) &&
    !/\b(?:arrow|pointer|chevron|point(?:s|ing|ed)?)\b|→|←|->|<-/i.test(
      h.observed,
    )
  )
    return false;
  if (
    h.mechanism === "matches-earlier-clue" &&
    !/\b(?:earlier|previous|before|again|same|matched|last|first clue|reminded|similar)\b/i.test(
      h.quote,
    )
  )
    return false;
  const cited = cueDirection(h.observed);
  const claimed = cueDirection(h.quote);
  return (
    !claimed || (!!cited && (claimed === cited) === (h.relation === "supports"))
  );
}
function isHypothesis(item: unknown, note: string): item is Hypothesis {
  if (typeof item !== "object" || !item) return false;
  const h = item as Hypothesis;
  return (
    Object.hasOwn(mechanisms, h.mechanism) &&
    ["supports", "contradicts"].includes(h.relation) &&
    frameIds.includes(h.frame) &&
    short(h.observed) &&
    invitationByMechanism[h.mechanism] === h.invitation &&
    Object.hasOwn(changes, h.change) &&
    changes[h.change].mechanism === h.mechanism &&
    short(h.quote, 400) &&
    h.quote.trim().length >= 3 &&
    note.includes(h.quote) &&
    Object.hasOwn(predictions, h.metric) &&
    grounded(h) &&
    !/\b(?:(?:is|was) (?:moving|running|jumping|walking)|gazed|fixated|looked at|thought|intended|followed the|pressed the|was looking at|was confused|thought that|intended to)\b/i.test(
      h.observed,
    )
  );
}
export function assessResponse(
  raw: unknown,
  note: string,
  source: Source,
): Assessment {
  if (!note.trim()) return noAccount(source);
  if (
    !raw ||
    typeof raw !== "object" ||
    !("hypotheses" in raw) ||
    !Array.isArray(raw.hypotheses)
  )
    throw Error("Gemini did not return a readable evidence check.");
  const candidates = raw.hypotheses;
  const hypotheses: Hypothesis[] = [];
  if (candidates.length <= 2)
    for (const h of candidates) {
      if (
        isHypothesis(h, note) &&
        !hypotheses.some(
          (x) =>
            x.mechanism === h.mechanism ||
            (x.frame === h.frame && x.observed === h.observed),
        )
      ) {
        const {
          mechanism,
          relation,
          frame,
          observed,
          invitation,
          quote,
          change,
          metric,
        } = h;
        hypotheses.push({
          mechanism,
          relation,
          frame,
          observed,
          invitation,
          quote,
          change,
          metric,
        });
      }
    }
  return {
    version: 1,
    source,
    reason: hypotheses.length
      ? null
      : candidates.length
        ? "invalid-evidence"
        : "insufficient-evidence",
    hypotheses,
  };
}
export function readAssessment(raw: unknown, note: string): Assessment {
  if (!raw || typeof raw !== "object")
    throw Error("Invalid saved evidence check.");
  const a = raw as Assessment;
  if (
    a.version !== 1 ||
    !["ON_DEVICE", "IN_CLOUD", "HYBRID_PUBLIC", "ACCOUNT_CHECK"].includes(
      a.source,
    ) ||
    !Array.isArray(a.hypotheses)
  )
    throw Error("Invalid saved evidence check.");
  const result = assessResponse(a, note, a.source);
  if (
    result.hypotheses.length !== a.hypotheses.length ||
    (a.source === "ACCOUNT_CHECK" && a.reason !== "no-account") ||
    (a.reason !== result.reason &&
      !(
        result.reason === "insufficient-evidence" &&
        a.reason === "invalid-evidence"
      ))
  )
    throw Error("Invalid saved evidence check.");
  return { ...result, reason: a.reason };
}
export const scriptedQuote =
  "I followed the RELAY arrow and kept running right. I thought the route continued across the first gap.";
export const scriptedAt = 44 / 24;
