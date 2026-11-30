import { useState, useEffect } from "react";
import { Synthesis } from "./comparison";
import type { Evidence } from "./library";

export function ReviewSynthesis() {
  const [rows, setRows] = useState<Evidence[]>([]);
  useEffect(() => {
    const update = (e: Event) => setRows((e as CustomEvent<Evidence[]>).detail);
    window.addEventListener("wt-evidence", update);
    return () => window.removeEventListener("wt-evidence", update);
  }, []);
  return (
    <Synthesis
      key={JSON.stringify(rows)}
      rows={rows}
      open={(r) =>
        window.dispatchEvent(new CustomEvent("wt-seek", { detail: r.index }))
      }
    />
  );
}
