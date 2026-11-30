import { findMoments, type Sample } from "./moments";
import { secondsLimit } from "./file";

function ready(el: HTMLVideoElement, event: string, timeout = 10000) {
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      el.removeEventListener(event, ok);
      el.removeEventListener("error", bad);
      if (error) reject(error);
      else resolve();
    };
    const ok = () => finish();
    const bad = () => finish(Error("This browser could not decode the video."));
    const timer = setTimeout(
      () => finish(Error("The browser timed out reading the recording.")),
      timeout,
    );
    el.addEventListener(event, ok);
    el.addEventListener("error", bad);
  });
}

export async function openVideo(video: HTMLVideoElement, url: string) {
  const loaded = ready(video, "loadeddata");
  video.src = url;
  video.load();
  await loaded;
}
export async function seek(video: HTMLVideoElement, at: number) {
  if (Math.abs(video.currentTime - at) < 0.012 && video.readyState >= 2) return;
  const done = ready(video, "seeked");
  video.currentTime = at;
  await done;
}

export async function readDuration(video: HTMLVideoElement, recorded?: number) {
  // A freshly finalized MediaRecorder WebM can omit its duration header.
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    await seek(video, 1e7);
    const end = Number.isFinite(video.duration)
      ? video.duration
      : video.currentTime;
    await seek(video, 0);
    if (end > 0 && end < 1e7) return end;
    if (recorded) return recorded;
    throw Error("The browser could not read the clip length.");
  }
  return video.duration;
}

export async function analyze(
  video: HTMLVideoElement,
  duration: number,
  progress: (part: number) => void,
) {
  if (duration > secondsLimit + 4)
    throw Error("Choose a recording of five minutes or less.");
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 18;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  const samples: Sample[] = [];
  for (let at = 0; at < duration - 0.07; at += 0.5) {
    await seek(video, at);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    samples.push({
      at,
      pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    });
    if (samples.length % 4 === 1) progress(at / duration);
  }
  await seek(video, 0);
  const blank = !samples.some(({ pixels }) => {
    let visible = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 16) visible++;
    }
    return visible > (pixels.length / 4) * 0.01;
  });
  return { moments: findMoments(samples, duration), blank };
}
