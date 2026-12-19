// Only open canonical video URLs, even when VK shows a video over another page.
export function videoPage(url) {
  if (!url) return;
  const {origin, pathname, searchParams} = new URL(url);
  if (["https://www.youtube.com", "https://m.youtube.com"].includes(origin)) {
    const id = pathname === "/watch" ? searchParams.get("v") : pathname.match(/^\/(?:shorts|live)\/([\w-]+)/)?.[1];
    if (id && /^[\w-]{11}$/.test(id)) return {site: "youtube", id, url: "https://www.youtube.com/watch?v=" + id};
  }
  if (["https://rutube.ru", "https://www.rutube.ru"].includes(origin)) {
    const id = pathname.match(/^\/video\/([a-f0-9]{32})\/?$/i)?.[1];
    if (id) return {site: "rutube", id, url: "https://rutube.ru/video/" + id + "/"};
  }
  if (["https://vkvideo.ru", "https://vk.com", "https://m.vk.com"].includes(origin)) {
    const path = searchParams.get("z") || pathname.slice(1);
    const id = path.match(/^video(-?\d+_\d+)(?:\/|$)/)?.[1];
    if (id) return {site: "vk", id, url: "https://vkvideo.ru/video" + id};
  }
}

// These two functions run in YouTube's main world, where the player API lives.
export function videoInfo() {
  const player = document.querySelector("#movie_player, #shorts-player");
  const data = player?.getVideoData?.();
  if (!data?.video_id || data.isLive || player.classList.contains("ad-showing")) return;
  const labels = {
    highres: "4320p", hd2880: "2880p", hd2160: "2160p", hd1440: "1440p",
    hd1080: "1080p", hd720: "720p", large: "480p", medium: "360p", small: "240p", tiny: "144p"
  };
  const levels = player.getAvailableQualityLevels().filter(k => labels[k]).map(k => [k, labels[k]]);
  return {id: data.video_id, title: data.title || document.title, levels};
}

export async function prepare(id, level) {
  const deadline = Date.now() + 45000;
  let selected = false;
  while (Date.now() < deadline) {
    const player = document.querySelector("#movie_player");
    const video = player?.querySelector("video.html5-main-video");
    if (video && player.getVideoData?.()?.video_id === id && !player.classList.contains("ad-showing")) {
      if (!selected && player.getAvailableQualityLevels().includes(level)) {
        player.setPlaybackQualityRange(level, level);
        player.setPlaybackQuality(level);
        video.playbackRate = 1;
        video.play().catch(() => {});
        selected = true;
      } else if (selected && player.getPlaybackQuality() === level && video.readyState >= 3 &&
                 Number.isFinite(video.duration) && video.videoHeight) {
        video.pause();
        video.currentTime = 0;
        while (video.seeking && Date.now() < deadline) await new Promise(r => setTimeout(r, 100));
        return !video.seeking;
      }
    }
    await new Promise(r => setTimeout(r, 250));
  }
  return false;
}

// RUTUBE and VK Video expose native media elements. VK keeps its main video
// and a separate ad player in the same shadow root.
export async function mediaPlayer(site, action, duration) {
  const findVideo = () => {
    if (site === "youtube") return document.querySelector("video.html5-main-video");
    if (site === "rutube") return document.querySelector('[class*="playback-module__videoWrapper"] video, #video-player video');
    for (const host of document.querySelectorAll(".shadow-root-container")) {
      const video = host.shadowRoot?.querySelector("video.player-media");
      if (video?.offsetWidth) return video;
    }
    return document.querySelector("video.player-media, .videoplayer_media_provider video");
  };
  if (action === "pause") return findVideo()?.pause();
  if (action === "info") {
    const video = findVideo();
    if (!video?.videoHeight || !Number.isFinite(video.duration) || !video.duration) return;
    const title = document.querySelector("h1")?.innerText || document.title;
    return {title, duration: video.duration, levels: [["auto", "Auto"]]};
  }

  // VK may spend over a minute loading its media before exposing a duration.
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    const video = findVideo();
    if (video && Math.abs(video.duration - duration) < 1) {
      if (video.readyState >= 3 && video.videoHeight) {
        video.pause();
        video.playbackRate = 1;
        video.currentTime = 0;
        while (video.seeking && Date.now() < deadline) await new Promise(r => setTimeout(r, 100));
        if (video.seeking || !video.isConnected) return false;
        // Keep the exact element for record() in this document's isolated world.
        globalThis.ytdlVideo = video;
        return true;
      }
      if (video.paused) video.play().catch(() => {});
    }
    await new Promise(r => setTimeout(r, 250));
  }
  return false;
}

// Record in an isolated world. Only the extension can send job updates to its worker.
export function record() {
  const player = document.querySelector("#movie_player");
  const video = globalThis.ytdlVideo || player?.querySelector("video.html5-main-video");
  if (!video?.isConnected) return false;
  const duration = video.duration;
  const send = data => chrome.runtime.sendMessage(data);
  const mimeType = ["video/mp4;codecs=avc1.640033,mp4a.40.2", "video/webm;codecs=vp9,opus"]
    .find(type => MediaRecorder.isTypeSupported(type));
  if (!mimeType || !video.captureStream) return false;

  const stream = video.captureStream();
  if (!stream.getVideoTracks().length || !stream.getAudioTracks().length) return false;
  const recorder = new MediaRecorder(stream, {
    mimeType, videoBitsPerSecond: Math.max(1500000, video.videoWidth * video.videoHeight * 6)
  });
  const chunks = [];
  let error;
  let percent = -1;
  const events = new AbortController();
  const on = (type, handler) => video.addEventListener(type, handler, {signal: events.signal});
  const abort = reason => {
    error = reason;
    if (recorder.state !== "inactive") recorder.stop();
  };
  recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  recorder.onerror = () => abort("Recording failed");
  recorder.onstop = async () => {
    events.abort();
    stream.getTracks().forEach(track => track.stop());
    if (error || !chunks.length || percent < 99) {
      await send({error: error || "Playback was interrupted"});
      return;
    }
    const blob = new Blob(chunks, {type: mimeType.split(";")[0]});
    chrome.runtime.onMessage.addListener(message => {
      if (message.action === "retry") send({blob});
    });
    await send({blob});
  };
  on("timeupdate", () => {
    if (player?.classList.contains("ad-showing")) return abort("Playback was interrupted");
    const next = Math.floor(video.currentTime / duration * 100);
    if (percent !== next) {
      percent = next;
      send({percent});
    }
  });
  on("seeking", () => abort("Seeking stopped the recording"));
  on("ratechange", () => abort("Playback speed changed"));
  on("error", () => abort("Playback failed"));
  on("pause", () => {
    if (!video.ended && recorder.state === "recording") {
      recorder.pause();
      send({paused: true});
    }
  });
  on("playing", () => {
    if (recorder.state === "paused") {
      recorder.resume();
      send({paused: false});
    }
  });
  on("ended", () => {
    percent = 100;
    if (recorder.state !== "inactive") recorder.stop();
  });
  recorder.start(1000);
  video.play().catch(() => abort("Chrome blocked playback"));
  return true;
}
