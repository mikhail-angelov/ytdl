import {videoInfo} from "./player.js";
import {directory, writable} from "./folder.js";

const $ = selector => document.querySelector(selector);
const form = $("form");
const quality = $("#quality");
const session = chrome.storage.session;
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
const folder = await directory();
const granted = await writable(folder);
$("#folder").onclick = () => chrome.runtime.openOptionsPage();
if (folder) $("#folder").textContent = (granted ? "Folder · " : "Restore access · ") + folder.name;

async function renderJobs() {
  const jobs = Object.values(await session.get());
  $("#jobs").replaceChildren(...jobs.map(job => {
    const item = $("template").content.firstElementChild.cloneNode(true);
    item.querySelector("strong").textContent = job.title;
    const status = job.failed ? "Check the recording folder" : job.saving ? "Saving file…" : job.paused ? "Paused" :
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

session.onChanged.addListener(renderJobs);
await renderJobs();
if (/^https:\/\/(www\.|m\.)youtube\.com\/(watch\?|shorts\/|live\/)/.test(tab?.url)) {
  const [{result: video}] = await chrome.scripting.executeScript({
    target: {tabId: tab.id}, world: "MAIN", func: videoInfo
  });
  if (video?.levels.length) {
    $("#title").textContent = video.title;
    for (const [key, name] of video.levels) quality.add(new Option(name, key));
    const {preferred} = await chrome.storage.local.get("preferred");
    if (video.levels.some(([key]) => key === preferred)) quality.value = preferred;
    form.hidden = !granted;
    form.onsubmit = event => {
      event.preventDefault();
      $("form button").disabled = true;
      chrome.storage.local.set({preferred: quality.value});
      chrome.runtime.sendMessage({
        action: "start", source: tab.id, id: video.id, title: video.title,
        level: quality.value, quality: quality.selectedOptions[0].text
      });
    };
  }
}
