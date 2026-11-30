import { readAssessment, scriptedQuote } from "./assessment";
import receipt from "./recorded-checks.json";

// Verified offline on the same public images as the live rerun.
export const recordedChecks = {
  crossing: readAssessment(receipt.crossing, scriptedQuote),
  return: readAssessment(receipt.return, ""),
};
