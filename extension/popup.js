import {mediaPlayer, videoInfo, videoPage} from "./player.js";
import {directory, folderStatus} from "./folder.js";

const $ = selector => document.querySelector(selector);
const form = $("form");
const quality = $("#quality");
const session = chrome.storage.session;
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
$("#folder").onclick = () => chrome.runtime.openOptionsPage();
let granted;

async function renderFolder() {
  const folder = await directory();
  const state = await folderStatus(folder);
  granted = state === "ready";
  form.hidden = !granted || !quality.length;
  $("#warning").hidden = state !== "unavailable";
  if (state === "unavailable") {
    $("#warning").textContent = "Recording folder “" + folder.name + "” is missing or unavailable. Choose a new folder.";
    $("#folder").textContent = "Choose a recording folder";
  } else if (folder) {
    $("#folder").textContent = (granted ? "Folder · " : "Restore access · ") + folder.name;
  }
}

async function renderJobs() {
  const jobs = Object.values(await session.get());
  $("#jobs").replaceChildren(...jobs.map(job => {
    const item = $("template").content.firstElementChild.cloneNode(true);
    item.querySelector("strong").textContent = job.title;
    const status = job.failed ? (granted ? "Save failed" : "Check the recording folder") : job.saving ? "Saving file…" : job.paused ? "Paused" :
      job.percent == null ? "Preparing…" : "Recording · " + job.percent + "%";
    item.querySelector(".detail").textContent = job.quality + " · " + status;
    if (job.percent != null) item.querySelector("progress").value = job.percent;
    const cancel = item.querySelector("button");
    if (job.failed && granted) {
      const retry = document.createElement("button");
      retry.textContent = "Retry save";
      retry.onclick = () => chrome.runtime.sendMessage({action: "retry", tabId: job.tabId});
      cancel.before(retry);
    }
    cancel.hidden = Boolean(job.saving);
    cancel.onclick = () => chrome.runtime.sendMessage({action: "cancel", tabId: job.tabId});
    return item;
  }));
}

session.onChanged.addListener(async changes => {
  if (Object.values(changes).some(change => change.newValue?.failed)) await renderFolder();
  await renderJobs();
});
await renderFolder();
await renderJobs();
const page = videoPage(tab?.url);
if (page) {
  $("#title").textContent = "Start the video and wait for ads to finish, then reopen YTDL.";
  const [{result: video}] = await chrome.scripting.executeScript({
    target: {tabId: tab.id},
    injectImmediately: true,
    ...(page.site === "youtube" ? {world: "MAIN", func: videoInfo} : {func: mediaPlayer, args: [page.site, "info"]})
  });
  if (video?.levels.length && (!video.id || video.id === page.id)) {
    $("#title").textContent = video.title;
    for (const [key, name] of video.levels) quality.add(new Option(name, key));
    quality.disabled = video.levels.length === 1;
    if (!quality.disabled) {
      const {preferred} = await chrome.storage.local.get("preferred");
      if (video.levels.some(([key]) => key === preferred)) quality.value = preferred;
    }
    form.hidden = !granted;
    form.onsubmit = event => {
      event.preventDefault();
      $("form button").disabled = true;
      if (!quality.disabled) chrome.storage.local.set({preferred: quality.value});
      chrome.runtime.sendMessage({
        action: "start", source: tab.id, url: page.url, title: video.title, duration: video.duration,
        level: quality.value, quality: quality.selectedOptions[0].text
      });
    };
  }
}
