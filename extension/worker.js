import {mediaPlayer, prepare, record, videoPage} from "./player.js";
import {directory, folderStatus, saveVideo} from "./folder.js";

const jobs = chrome.storage.session;
const getJob = async id => (await jobs.get(String(id)))[id];
const save = job => jobs.set({[job.tabId]: job});

function matches(url, job) {
  return videoPage(url)?.url === job.url;
}

async function start({source, url, title, duration, level, quality}) {
  const page = videoPage((await chrome.tabs.get(source)).url);
  if (!page || page.url !== url) return false;
  if (await folderStatus(await directory()) !== "ready") return chrome.runtime.openOptionsPage();
  await chrome.scripting.executeScript({
    target: {tabId: source}, injectImmediately: true, func: mediaPlayer, args: [page.site, "pause"]
  });
  // Chrome can defer playback in a tab that has never been visible.
  const tab = await chrome.tabs.create({url: "about:blank", active: true});
  await chrome.tabs.update(tab.id, {muted: true, autoDiscardable: false});
  await save({tabId: tab.id, source, ...page, title, duration, level, quality});
  await chrome.tabs.update(tab.id, {url});
}

async function finish(job, error) {
  await jobs.remove(String(job.tabId));
  const tab = await chrome.tabs.get(job.tabId).catch(() => null);
  if (matches(tab?.url, job)) await chrome.tabs.remove(job.tabId);
  await chrome.notifications.create({
    type: "basic", iconUrl: "icon.png",
    title: error || "Video saved · " + job.quality,
    message: job.title
  });
}

async function begin(job) {
  const {tabId, source, id, level} = job;
  await save({...job, started: true});
  try {
    const [ready] = await chrome.scripting.executeScript({
      target: {tabId}, injectImmediately: true,
      ...(job.site === "youtube" ? {world: "MAIN", func: prepare, args: [id, level]} :
        {func: mediaPlayer, args: [job.site, "prepare", job.duration]})
    });
    if (!await getJob(tabId)) return;
    if (!ready.result) return finish(job, "Could not prepare the video");
    const [started] = await chrome.scripting.executeScript({
      target: {tabId, documentIds: [ready.documentId]}, injectImmediately: true, func: record
    });
    if (!started.result) throw Error();
    const tab = await chrome.tabs.get(tabId);
    if (tab.active) await chrome.tabs.update(source, {active: true}).catch(() => {});
  } catch {
    if (await getJob(tabId)) await finish(job, "Could not start recording");
  }
}

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (!change.url && change.status !== "complete") return;
  const job = await getJob(tabId);
  if (!job) return;
  // Chrome omits the URL for about:blank without the broad "tabs" permission.
  if (!job.started && (!tab.url || tab.url === "about:blank")) return;
  if (!matches(tab.url, job)) {
    await jobs.remove(String(tabId));
    await chrome.tabs.update(tabId, {muted: false, autoDiscardable: true});
  } else if (!job.started && (change.status === "complete" || job.site !== "youtube")) {
    await begin(job);
  }
});

chrome.tabs.onRemoved.addListener(tabId => jobs.remove(String(tabId)));

async function receive(message, sender) {
  if (sender.url === chrome.runtime.getURL("popup.html")) {
    if (message.action === "start") return start(message);
    const job = await getJob(message.tabId);
    if (job?.failed && message.action === "retry") {
      return chrome.tabs.sendMessage(job.tabId, {action: "retry"});
    }
    if (job && message.action === "cancel") {
      const tab = await chrome.tabs.get(job.tabId);
      if (matches(tab.url, job)) await chrome.tabs.remove(job.tabId);
    }
    return;
  }
  const job = await getJob(sender.tab.id);
  if (!job || !matches(sender.url, job) || job.saving) return false;
  if (message.error) return finish(job, message.error);
  if (message.blob instanceof Blob) {
    await save({...job, saving: true, failed: false});
    try {
      await saveVideo(job, message.blob);
    } catch {
      await save({...job, failed: true});
      const missing = await folderStatus(await directory()) === "unavailable";
      return chrome.notifications.create({
        type: "basic", iconUrl: "icon.png", title: "Could not save the file",
        message: missing ? "Recording folder missing or unavailable. Choose a new folder in YTDL, then click Retry save." :
          "Check the recording folder in YTDL, then click Retry save."
      });
    }
    return finish(job);
  }
  await save({...job, ...message});
  return true;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  receive(message, sender).then(result => respond(result ?? true), () => respond(false));
  return true;
});
