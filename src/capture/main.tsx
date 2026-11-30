import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Header, Setup, Live, ReviewPanel, Footer } from "./layout";
import { Comparison } from "./comparison";
import { connectCapture } from "./app";

const root = createRoot(document.getElementById("desk")!);
// The recorder binds to the mounted video elements.
flushSync(() =>
  root.render(
    <>
      <Header />
      <main>
        <Setup />
        <Live />
        <ReviewPanel />
        <Comparison />
      </main>
      <Footer />
    </>,
  ),
);
connectCapture();
