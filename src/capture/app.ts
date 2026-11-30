import "./style.css";
import { checkPrivateMoment } from "./mismatch-ai";
import {
  frameTimes,
  scriptedAt,
  noAccount,
  type Assessment,
  type Mechanism,
} from "./assessment";
import type { CaseReviewRequest, MomentEvidence } from "./findings";
import {
  addRun,
  saveDesignerReview,
  evidenceRows,
  type SavedRun,
} from "./library";
import { addScriptedEvidence, sampleGame } from "./examples";
import { gameUrl, screenLabels, type Moment } from "./moments";
import {
  pack,
  unpack,
  recordingFile,
  byteLimit,
  metadataLimit,
  secondsLimit,
  type Review,
} from "./file";
import { analyze, openVideo, readDuration, seek } from "./media";

export function connectCapture() {
  const el = <T extends HTMLElement>(id: string) =>
    document.getElementById(id) as T;
  const field = el<HTMLInputElement>("game-url"),
    share = el<HTMLButtonElement>("capture");
  const video = el<HTMLVideoElement>("replay"),
    save = el<HTMLButtonElement>("save"),
    mark = el<HTMLButtonElement>("mark");
  const file = el<HTMLInputElement>("import");
  const time = (s: number) =>
    Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  const status = (s: string) => (el("setup-status").textContent = s);
  const report = (s: string) => (el("review-status").textContent = s);
  const support =
    !!navigator.mediaDevices?.getDisplayMedia &&
    typeof MediaRecorder !== "undefined";
  let stream: MediaStream | null = null,
    recorder: MediaRecorder | null = null;
  let session: Review | null = null,
    footage: Blob | null = null,
    videoUrl = "";
  let reader = false;
  let fromLibrary: SavedRun | undefined;
  const gameField = el<HTMLInputElement>("project-name"),
    buildField = el<HTMLInputElement>("build-label");
  let captureGame = "",
    captureBuild = "";
  function emitEvidence() {
    const rows = session
      ? evidenceRows([
          { id: session.run?.id ?? "legacy", group: "A", review: session },
        ])
      : [];
    window.dispatchEvent(new CustomEvent("wt-evidence", { detail: rows }));
  }
  function clearApproval(m: Moment) {
    delete m.approved;
    el<HTMLInputElement>("approval").checked = false;
    emitEvidence();
  }
  let inferenceRevision = 0;
  let evidenceRevision = 0;
  let evidenceDecoder: HTMLVideoElement | null = null;
  function releaseEvidence() {
    evidenceRevision++;
    if (evidenceDecoder) {
      evidenceDecoder.removeAttribute("src");
      evidenceDecoder.load();
      evidenceDecoder = null;
    }
    el("comparison-pair").replaceChildren();
    el("moment-frames").hidden = true;
  }
  let selected = -1,
    busy = false,
    dirty = false,
    lockedHost = "";

  function view(name: string) {
    document.body.dataset.view = name;
    if (name === "compare" || name === "setup") {
      const url = new URL(location.href);
      if (name === "compare") url.searchParams.set("view", "builds");
      else url.searchParams.delete("view");
      if (url.href !== location.href) history.replaceState(null, "", url);
    }
    for (const a of document.querySelectorAll<HTMLAnchorElement>(
      ".desk-nav a",
    )) {
      if (a.search.includes("builds") === (name === "compare"))
        a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    el<HTMLVideoElement>("example-video").pause();
    window.scrollTo(0, 0);
    for (const section of ["setup", "live", "review", "compare"])
      el(section).hidden = section !== name;
  }
  const unsupported =
    "Live tab capture needs a desktop browser with tab sharing, such as Chrome or Edge. You can also open an MP4 or WebM recording here.";
  if (!support) status(unsupported);
  const invitation = new URLSearchParams(location.hash.slice(1));
  const invited = invitation.get("game");
  gameField.value = (invitation.get("project") ?? "").slice(0, 160);
  buildField.value = (invitation.get("build") ?? "").slice(0, 160);
  if (gameField.value || buildField.value)
    el<HTMLDetailsElement>("build-settings").open = true;
  function labels(url: URL) {
    return {
      game: (
        gameField.value.trim() || (url.host + url.pathname).replace(/\/$/, "")
      ).slice(0, 160),
      build: buildField.value.trim() || "Unlabeled build",
    };
  }
  if (new URLSearchParams(location.search).get("view") === "builds")
    view("compare");
  if (invited) {
    try {
      field.value = gameUrl(invited).href;
    } catch {
      status("This invitation has an invalid game link.");
    }
  }
  function readUrl() {
    try {
      const url = gameUrl(field.value);
      field.value = url.href;
      return url;
    } catch {
      field.focus();
      status("Enter a valid HTTP or HTTPS game link.");
      return null;
    }
  }
  field.oninput = () => {
    el("handoff").hidden = true;
    status("");
  };
  el("link-form").onsubmit = (event) => {
    event.preventDefault();
    const url = readUrl();
    if (!url) return;
    lockedHost = url.host;
    ({ game: captureGame, build: captureBuild } = labels(url));
    el<HTMLAnchorElement>("reopen").href = url.href;
    el("handoff").hidden = false;
    share.disabled = !support;
    if (support) el("handoff").scrollIntoView({ block: "nearest" });
    status(support ? "Choose the tab showing " + url.host + "." : unsupported);
    window.open(url.href, "_blank", "noopener,noreferrer");
  };
  el("invite").onclick = async () => {
    const url = readUrl();
    if (!url) return;
    const link = new URL("/capture/", location.origin);
    const { game, build } = labels(url);
    link.hash = new URLSearchParams({
      game: url.href,
      project: game,
      build,
    }).toString();
    try {
      await navigator.clipboard.writeText(link.href);
      status("Player invitation copied.");
    } catch {
      status("Copy this player invitation: " + link.href);
    }
  };
  function stopTracks() {
    el<HTMLVideoElement>("live-preview").srcObject = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  function stop() {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stopTracks();
  }
  el("stop").onclick = stop;
  window.addEventListener("pagehide", stop);
  window.addEventListener("beforeunload", (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  share.onclick = async () => {
    if (!support || busy) return;
    busy = true;
    share.disabled = true;
    status("");
    try {
      const options: DisplayMediaStreamOptions & Record<string, unknown> = {
        video: {
          displaySurface: "browser",
          width: { ideal: 960 },
          height: { ideal: 540 },
          frameRate: { ideal: 12, max: 15 },
        },
        audio: false,
        selfBrowserSurface: "exclude",
        monitorTypeSurfaces: "exclude",
        surfaceSwitching: "exclude",
        systemAudio: "exclude",
      };
      stream = await navigator.mediaDevices.getDisplayMedia(options);
      const track = stream.getVideoTracks()[0];
      if (track?.getSettings().displaySurface !== "browser")
        throw Error(
          "Choose a browser tab. Selecting a window or screen does not start recording.",
        );
      const mimeType = [
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4",
      ].find((m) => MediaRecorder.isTypeSupported(m));
      if (!mimeType)
        throw Error("This browser cannot record a supported video format.");
      const recording = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 1000000,
      });
      recorder = recording;
      const chunks: Blob[] = [];
      let bytes = 0,
        problem = false;
      const start = performance.now();
      const tick = () => {
        const seconds = (performance.now() - start) / 1000;
        el("timer").textContent = time(seconds) + " / 5:00";
        el<HTMLProgressElement>("live-progress").value = seconds;
        if (seconds >= secondsLimit) stop();
      };
      recording.ondataavailable = (event) => {
        if (!event.data.size || bytes > byteLimit) return;
        bytes += event.data.size;
        if (bytes > byteLimit) {
          problem = true;
          stop();
          return;
        }
        chunks.push(event.data);
        if (performance.now() - start >= secondsLimit * 1000) stop();
      };
      recording.onerror = () => {
        problem = true;
        stop();
      };
      const timer = window.setInterval(tick, 500);
      recording.onstop = async () => {
        clearInterval(timer);
        stopTracks();
        recorder = null;
        busy = false;
        const blob = new Blob(chunks, { type: recording.mimeType });
        if (!blob.size) {
          view("setup");
          dirty = false;
          status("The capture was interrupted. Try a shorter playtest.");
          share.disabled = false;
          return;
        }
        await review(
          blob,
          lockedHost,
          undefined,
          (performance.now() - start) / 1000,
        );
        if (problem)
          report(
            "Recording ended early. The available footage can still be saved.",
          );
        share.disabled = false;
      };
      track.addEventListener("ended", stop, { once: true });
      try {
        recording.start(1000);
      } catch (e) {
        clearInterval(timer);
        throw e;
      }
      dirty = true;
      tick();
      view("live");
      el<HTMLVideoElement>("live-preview").srcObject = stream;
    } catch (e) {
      stopTracks();
      recorder = null;
      busy = false;
      share.disabled = false;
      status(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Sharing was canceled or denied. Choose the game tab to try again."
          : e instanceof Error
            ? e.message
            : "Tab sharing could not start.",
      );
    }
  };

  file.onchange = async () => {
    const source = file.files?.[0];
    file.value = "";
    if (
      !source ||
      busy ||
      recorder ||
      (dirty && !confirm("Open another recording and discard unsaved changes?"))
    )
      return;
    const fileError = (message: string) =>
      document.body.dataset.view === "review"
        ? report(message)
        : document.body.dataset.view === "compare"
          ? window.alert(message)
          : status(message);
    if (source.size > byteLimit + metadataLimit + 12) {
      fileError("Choose a file under 64 MB.");
      return;
    }
    busy = true;
    try {
      if (source.name.toLowerCase().endsWith(".wtr")) {
        const { video, review: prior } = await unpack(source);
        await review(video, prior.host, prior);
      } else {
        captureGame = gameField.value.trim() || "Imported game";
        captureBuild = buildField.value.trim() || "Unlabeled build";
        await review(await recordingFile(source), "Imported recording");
      }
    } catch (e) {
      fileError(
        e instanceof Error &&
          !(e instanceof SyntaxError || e instanceof RangeError)
          ? e.message
          : "Could not open this file. Use a .wtr, MP4 or WebM file.",
      );
    } finally {
      busy = false;
    }
  };

  async function review(
    blob: Blob,
    host: string,
    prior?: Review,
    recorded?: number,
    example = false,
    libraryRun?: SavedRun,
  ) {
    busy = true;
    view("review");
    el("recovery").hidden = true;
    reader = !!prior || example;
    fromLibrary = libraryRun;
    inferenceRevision++;
    footage = blob;
    session = null;
    emitEvidence();
    el("run-fields").hidden = true;
    releaseEvidence();
    selected = -1;
    save.disabled = mark.disabled = true;
    const another = el<HTMLButtonElement>("another");
    another.disabled = true;
    el("detail").hidden = true;
    el("review-ruler").hidden = true;
    el("moment-count").textContent = "";
    el("moments").replaceChildren();
    el("source").textContent =
      host === "Imported recording" || host === "Night Relay · Example replay"
        ? host
        : "Requested game · " + host;
    el("duration").textContent = "";
    report("Reading the recording…");
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = URL.createObjectURL(blob);
    try {
      video.controls = false;
      await openVideo(video, videoUrl);
      const duration = await readDuration(video, recorded ?? prior?.duration);
      if (!(duration > 0 && duration <= secondsLimit + 4))
        throw Error("Choose a recording of five minutes or less.");
      if (prior && Math.abs(duration - prior.duration) > 2)
        throw Error("The video length does not match the saved playtest.");
      session = prior
        ? structuredClone(prior)
        : {
            host,
            duration,
            moments: [],
            run: {
              id: example ? "sample-rooftops" : crypto.randomUUID(),
              game: example ? sampleGame : captureGame,
              build: example ? "Rooftops" : captureBuild,
              experience: "unreported",
              outcome: "unreported",
              ...(example ? { sample: true } : {}),
            },
          };
      let scanFailed = false;
      if (!prior) {
        report("Looking for repeated scenes and long pauses…");
        try {
          const result = await analyze(video, duration, (part) =>
            report("Reviewing the footage · " + Math.round(part * 100) + "%"),
          );
          session.moments = result.moments;
          session.blank = result.blank;
          if (example) addScriptedEvidence(session.moments);
        } catch {
          scanFailed = true;
        }
      }
      dirty = !prior && !example;
      el("run-fields").hidden = false;
      el("run-label").textContent = session.run?.sample
        ? "Scripted example"
        : session.run
          ? "Playtest"
          : "Older file · original author unknown";
      for (const [name, value] of [
        ["experience", session.run?.experience ?? "unreported"],
        ["outcome", session.run?.outcome ?? "unreported"],
      ]) {
        const input = el<HTMLSelectElement>(name);
        input.value = value;
        input.disabled = reader;
      }
      for (const [name, value] of [
        ["review-game", session.run?.game ?? libraryRun?.game ?? host],
        ["review-build", session.run?.build ?? libraryRun?.build ?? ""],
      ]) {
        const input = el<HTMLInputElement>(name);
        input.value = value;
        input.readOnly = reader && (!!session.run || !!libraryRun);
      }
      el("add-run").textContent = libraryRun
        ? "Save and return to comparison"
        : "Save to build comparison";
      emitEvidence();
      el("duration").textContent = time(duration) + " recorded";
      save.disabled = mark.disabled = false;
      report(
        scanFailed
          ? "The scan was interrupted. You can mark moments manually and save the recording."
          : session.blank
            ? "The recording appears black. Check which tab you shared and whether the game permits capture."
            : "Review the suggested moments, or pause anywhere and mark a missed one.",
      );
      renderMoments();
      if (session.moments.length) select(0, false);
    } catch (e) {
      session = null;
      dirty = !prior && !example;
      const recovery = el<HTMLAnchorElement>("recovery");
      recovery.href = videoUrl;
      recovery.download = blob.type.includes("mp4")
        ? "playtest.mp4"
        : "playtest.webm";
      recovery.hidden = false;
      report(
        e instanceof Error ? e.message : "This recording could not be opened.",
      );
    } finally {
      video.controls = true;
      another.disabled = false;
      busy = false;
    }
  }
  const titles = {
    return: "Returned to a similar screen",
    still: "Little changed on screen",
    manual: "Marked during review",
  };
  function renderMoments() {
    const list = el("moments");
    list.replaceChildren();
    showChecks();
    const ruler = el("review-ruler");
    ruler.replaceChildren();
    ruler.hidden = !session?.moments.length;
    el("moment-count").textContent = String(session?.moments.length ?? 0);
    if (!session?.moments.length) {
      const p = document.createElement("p");
      p.textContent =
        "No repeat or long pause stood out. You can still review the whole run and mark any point.";
      list.append(p);
      return;
    }
    session.moments.forEach((m, i) => {
      const b = document.createElement("button"),
        t = document.createElement("time"),
        label = document.createElement("span");
      t.textContent = time(m.at);
      label.textContent =
        titles[m.kind] +
        (m.verdict === "stuck"
          ? " · Stuck"
          : m.verdict === "expected"
            ? " · Expected"
            : "");
      b.append(t, label);
      b.setAttribute("aria-current", String(i === selected));
      b.onclick = () => select(i, true);
      list.append(b);
      const marker = document.createElement("button");
      marker.style.left =
        Math.min(99, Math.max(1, (m.at / session!.duration) * 100)) + "%";
      marker.title = time(m.at) + " · " + titles[m.kind];
      marker.setAttribute(
        "aria-label",
        "Seek to " + time(m.at) + ", " + titles[m.kind],
      );
      marker.setAttribute("aria-current", String(i === selected));
      marker.onclick = () => select(i, true);
      ruler.append(marker);
    });
  }
  function jump(at: number, play: boolean) {
    video.currentTime = Math.min(Math.max(0, at), session?.duration ?? 0);
    if (play) void video.play().catch(() => {});
    else video.pause();
  }
  async function compareFrames(m: Moment, duration: number) {
    releaseEvidence();
    const revision = evidenceRevision;
    const decoder = document.createElement("video");
    decoder.muted = true;
    evidenceDecoder = decoder;
    const returned = m.kind === "return" && m.visits.length >= 2;
    const points = returned
      ? [
          { at: m.visits[0], title: "First visit" },
          { at: m.at, title: "Return" },
        ]
      : [
          { at: Math.max(0, m.at - 2), title: "Before" },
          { at: m.at, title: "At flag" },
        ];
    try {
      await openVideo(decoder, videoUrl);
      await readDuration(decoder, duration);
      const pair = document.createDocumentFragment();
      for (const point of points) {
        if (revision !== evidenceRevision) return;
        await seek(decoder, Math.min(point.at, Math.max(0, duration - 0.08)));
        if (revision !== evidenceRevision) return;
        const picture = document.createElement("canvas");
        picture.width = 280;
        picture.height = Math.min(
          500,
          Math.max(
            80,
            Math.round((280 * decoder.videoHeight) / decoder.videoWidth),
          ),
        );
        picture
          .getContext("2d")
          ?.drawImage(decoder, 0, 0, picture.width, picture.height);
        picture.setAttribute("aria-hidden", "true");
        const b = document.createElement("button"),
          caption = document.createElement("span");
        caption.textContent = point.title + " · " + time(point.at);
        b.setAttribute("aria-label", "Show " + caption.textContent);
        b.append(picture, caption);
        b.onclick = () => jump(point.at, false);
        pair.append(b);
      }
      el("comparison-pair").replaceChildren(pair);
      el("moment-frames").hidden = false;
    } catch {
      // Native replay remains available for decoders without random frame access.
    } finally {
      if (evidenceDecoder === decoder) {
        decoder.removeAttribute("src");
        decoder.load();
        evidenceDecoder = null;
      }
    }
  }
  function showChecks() {
    if (!session) return;
    const m = session.moments[selected];
    const checked = session.moments
      .map((m) => m.designer?.assessment ?? m.assessment)
      .filter((a): a is Assessment => !!a);
    el("check-count").textContent =
      checked.length +
      " of " +
      session.moments.length +
      " checked · " +
      checked.filter((a) => a.reason !== null).length +
      " unresolved";
    if (!m) return;
    const detail: MomentEvidence = {
      player: m.assessment,
      designer: m.designer?.assessment,
      choice: m.designer?.choice ?? "",
      times: frameTimes(m.at, session.duration, m.kind),
      editable: reader,
    };
    window.dispatchEvent(new CustomEvent("wt-assessment", { detail }));
  }
  window.addEventListener("wt-frame", (event) => {
    jump((event as CustomEvent<number>).detail, false);
    video.scrollIntoView({ block: "center" });
  });
  window.addEventListener("wt-choice", (event) => {
    const m = session?.moments[selected];
    if (!reader || !m) return;
    const choice = (event as CustomEvent<Mechanism | "neither" | "">).detail;
    const check = m.designer?.assessment ?? m.assessment;
    if (
      !check?.hypotheses.length ||
      (choice &&
        choice !== "neither" &&
        !check.hypotheses.some((h) => h.mechanism === choice))
    )
      return;
    m.designer ??= { verdict: "open", note: "" };
    if (choice) m.designer.choice = choice;
    else delete m.designer.choice;
    dirty = true;
    showChecks();
  });
  function accountChanged(m: Moment) {
    inferenceRevision++;
    delete m.assessment;
    el("live-cue").textContent = "";
    el<HTMLButtonElement>("inspect").disabled = false;
    clearApproval(m);
    showChecks();
    dirty = true;
  }
  function select(i: number, play: boolean) {
    const m = session?.moments[i];
    if (!m) return;
    inferenceRevision++;
    el("live-cue").textContent = "";
    el("cue").textContent = m.screen
      ? "Earlier screen label · " + screenLabels[m.screen]
      : "";
    el<HTMLButtonElement>("inspect").disabled = false;
    selected = i;
    renderMoments();
    el("detail").hidden = false;
    el("moment-title").textContent = time(m.at) + " · " + titles[m.kind];
    el("reason").textContent =
      m.kind === "return"
        ? "A similar view appeared " +
          m.visits.length +
          " times, with a visible change between visits. Replay an occurrence."
        : m.kind === "still"
          ? "This part of the recording looked similar for about " +
            Math.round(m.until - m.at) +
            " seconds. Reading, waiting and pausing can also look like this."
          : "This time was marked by someone reviewing the playtest.";
    const visits = el("visits");
    visits.replaceChildren();
    m.visits.forEach((at) => {
      const b = document.createElement("button");
      b.textContent = time(at);
      b.onclick = () => jump(at - 2, true);
      visits.append(b);
    });
    el("account-heading").textContent =
      m.addedBy === "designer"
        ? "Designer bookmark"
        : !session?.run
          ? "Original account · author unknown"
          : session.run.sample && !!m.note
            ? "Authored player account · scripted example"
            : "Player account";
    el<HTMLSelectElement>("verdict").disabled = reader;
    el<HTMLTextAreaElement>("note").readOnly = reader;
    el("designer-fields").hidden = !reader;
    el<HTMLSelectElement>("designer-verdict").value =
      m.designer?.verdict ?? "open";
    el<HTMLTextAreaElement>("designer-note").value = m.designer?.note ?? "";
    el<HTMLInputElement>("approval").checked = !!m.approved;
    el<HTMLInputElement>("approval").disabled = reader;
    el("approval-label").hidden = reader && !m.approved;
    el<HTMLSelectElement>("verdict").value = m.verdict;
    el<HTMLTextAreaElement>("note").value = m.note;
    jump(m.at - 2, play);
    void compareFrames(m, session!.duration);
  }
  mark.onclick = () => {
    if (!session || session.moments.length >= 600) return;
    const at = Math.min(video.currentTime, session.duration);
    video.pause();
    const m: Moment = {
      at,
      until: at,
      kind: "manual",
      ...(reader ? { addedBy: "designer" as const } : {}),
      visits: [],
      verdict: "unreviewed",
      note: "",
    };
    session.moments.push(m);
    session.moments.sort((a, b) => a.at - b.at);
    dirty = true;
    select(session.moments.indexOf(m), false);
    jump(at, false);
  };
  el<HTMLSelectElement>("verdict").onchange = (e) => {
    const m = session?.moments[selected];
    if (!m || reader) return;
    m.verdict = (e.currentTarget as HTMLSelectElement)
      .value as Moment["verdict"];
    accountChanged(m);
    renderMoments();
  };
  el<HTMLTextAreaElement>("note").oninput = (e) => {
    const m = session?.moments[selected];
    if (m && !reader) {
      m.note = (e.currentTarget as HTMLTextAreaElement).value;
      accountChanged(m);
    }
  };
  el<HTMLInputElement>("approval").onchange = () => {
    const m = session?.moments[selected];
    if (!m || reader) return;
    if (el<HTMLInputElement>("approval").checked) m.approved = true;
    else delete m.approved;
    dirty = true;
    emitEvidence();
  };
  function editDesigner() {
    const m = session?.moments[selected];
    if (!reader || !m) return;
    m.designer = {
      ...m.designer,
      verdict: el<HTMLSelectElement>("designer-verdict").value as
        "open" | "investigate" | "expected",
      note: el<HTMLTextAreaElement>("designer-note").value,
    };
    dirty = true;
  }
  el("designer-verdict").onchange = editDesigner;
  el("designer-note").oninput = editDesigner;
  function updateMetadata() {
    if (reader || !session?.run) return;
    session.run.game =
      el<HTMLInputElement>("review-game").value.trim() || captureGame;
    session.run.build =
      el<HTMLInputElement>("review-build").value.trim() || "Unlabeled build";
    session.run.experience = el<HTMLSelectElement>("experience")
      .value as typeof session.run.experience;
    session.run.outcome = el<HTMLSelectElement>("outcome")
      .value as typeof session.run.outcome;
    dirty = true;
  }
  for (const id of ["review-game", "review-build", "experience", "outcome"])
    el(id).oninput = updateMetadata;
  el("add-run").onclick = async () => {
    if (!session || !footage || busy) return;
    const game = el<HTMLInputElement>("review-game").value.trim(),
      build = el<HTMLInputElement>("review-build").value.trim();
    if (!game || !build) {
      report("Enter a game and build label to compare this recording.");
      return;
    }
    busy = true;
    try {
      if (fromLibrary)
        await saveDesignerReview(fromLibrary.id, fromLibrary.review, session);
      else if (!(await addRun(session, footage, game, build))) {
        report(
          "This recording is already in the comparison. Open its saved copy to edit it. Your current notes can still be exported.",
        );
        return;
      }
      dirty = false;
      video.pause();
      releaseEvidence();
      inferenceRevision++;
      view("compare");
      window.dispatchEvent(
        new CustomEvent("wt-library", {
          detail: (session.run?.sample ? "sample:" : "game:") + game,
        }),
      );
    } catch (e) {
      report(
        e instanceof Error
          ? e.message
          : "Could not save this recording on this device.",
      );
    } finally {
      busy = false;
    }
  };
  window.addEventListener("wt-open-run", async (event) => {
    const { run, moment, seconds } = (
      event as CustomEvent<{ run: SavedRun; moment?: number; seconds?: number }>
    ).detail;
    if (busy) return;
    await review(run.video, run.review.host, run.review, undefined, false, run);
    if (moment !== undefined && session) {
      select(moment, false);
      jump(session.moments[moment]?.at ?? 0, false);
    } else if (seconds !== undefined && session) jump(seconds, false);
  });
  window.addEventListener("wt-seek", (event) => {
    const i = (event as CustomEvent<number>).detail;
    select(i, false);
    if (session?.moments[i]) jump(session.moments[i].at, false);
  });
  save.onclick = () => {
    if (!session || !footage) return;
    let packed: Blob;
    try {
      packed = pack(session, footage);
    } catch (e) {
      report(e instanceof Error ? e.message : "Unable to export this run.");
      return;
    }
    const url = URL.createObjectURL(packed),
      a = document.createElement("a");
    a.href = url;
    a.download =
      [
        "wrong-turn",
        session.run?.build,
        (session.run?.id ?? "playtest").slice(0, 8),
      ]
        .filter(Boolean)
        .join("-")
        .replace(/[^a-z0-9-]/gi, "-") + ".wtr";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    dirty = false;
    report(
      reader
        ? "Saved a review copy with the original account and separate designer notes."
        : "Saved the video and your account. Send the file to the designer.",
    );
  };
  el("another").onclick = () => {
    if (dirty && !confirm("Start over and discard this unsaved playtest?"))
      return;
    video.pause();
    releaseEvidence();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(videoUrl);
    videoUrl = "";
    inferenceRevision++;
    dirty = false;
    session = null;
    footage = null;
    el("handoff").hidden = true;
    status(support ? "" : unsupported);
    view("setup");
    field.focus();
  };
  if (import.meta.env.PROD && "serviceWorker" in navigator)
    window.addEventListener("load", () => {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    });

  el("inspect").onclick = async () => {
    const m = session?.moments[selected];
    if (!session || !m) return;
    const revision = ++inferenceRevision;
    const button = el<HTMLButtonElement>("inspect"),
      cue = el("live-cue");
    const note = session.run && m.addedBy !== "designer" ? m.note : "";
    function storeCheck(result: Assessment) {
      if (revision !== inferenceRevision) return;
      if (reader) {
        m!.designer ??= { verdict: "open", note: "" };
        m!.designer.assessment = result;
        delete m!.designer.choice;
      } else {
        m!.assessment = result;
        clearApproval(m!);
      }
      dirty = true;
      cue.textContent = "";
      showChecks();
    }
    if (!note.trim()) {
      storeCheck(noAccount("ACCOUNT_CHECK"));
      return;
    }
    const times = frameTimes(m.at, session.duration, m.kind);
    const decoder = document.createElement("video");
    decoder.muted = true;
    button.disabled = true;
    cue.textContent = "Checking the account and three frames on this device…";
    try {
      await openVideo(decoder, videoUrl);
      await readDuration(decoder, session.duration);
      const canvas = document.createElement("canvas");
      const width = 480,
        height = Math.max(
          90,
          Math.min(
            420,
            Math.round((width * decoder.videoHeight) / decoder.videoWidth),
          ),
        );
      canvas.width = 3 * width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      for (const [i, at] of times.entries()) {
        await seek(decoder, at);
        ctx.drawImage(decoder, i * width, 0, width, height);
      }
      if (revision === inferenceRevision)
        storeCheck(await checkPrivateMoment(canvas, note, times));
    } catch (e) {
      if (revision === inferenceRevision)
        cue.textContent =
          e instanceof Error ? e.message : "Local analysis is unavailable.";
    } finally {
      decoder.removeAttribute("src");
      decoder.load();
      if (revision === inferenceRevision) button.disabled = false;
    }
  };

  async function openSample(request?: CaseReviewRequest) {
    if (busy) return;
    const button = el<HTMLButtonElement>("sample-review");
    const caseButton = el<HTMLButtonElement>("case-review");
    busy = true;
    caseButton.disabled = button.disabled = true;
    try {
      const response = await fetch("/examples/night-relay.mp4");
      if (!response.ok) throw Error("The example could not load. Try again.");
      await review(
        await response.blob(),
        "Night Relay · Example replay",
        undefined,
        undefined,
        true,
      );
      if (request && session?.run?.sample) {
        const i = session.moments.findIndex((m) =>
          request.id === "crossing"
            ? m.kind === "manual" && m.at === scriptedAt
            : m.kind === "return" && m.at === 8,
        );
        if (i >= 0) {
          const m = session.moments[i];
          if (request.live) {
            m.designer = {
              verdict: "open",
              note: "",
              assessment: request.live,
            };
            dirty = true;
          }
          select(i, false);
          jump(m.at, false);
          el("detail").scrollIntoView({ block: "start" });
        }
      }
    } catch (e) {
      status(e instanceof Error ? e.message : "The example could not load.");
    } finally {
      caseButton.disabled = button.disabled = false;
      busy = false;
    }
  }
  el("sample-review").addEventListener("click", () => void openSample());
  window.addEventListener(
    "wt-case-review",
    (event) =>
      void openSample((event as CustomEvent<CaseReviewRequest>).detail),
  );
}
