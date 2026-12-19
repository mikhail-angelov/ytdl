import {directory, folderStatus} from "./folder.js";

const status = document.querySelector("#status");
const allow = document.querySelector("#allow");
const choose = document.querySelector("#choose");
let folder = await directory();

async function render() {
  const state = await folderStatus(folder);
  allow.hidden = state !== "permission";
  if (state === "unavailable") {
    status.textContent = `Folder “${folder.name}” is missing or unavailable. Choose a new folder.`;
  } else if (state === "permission") {
    status.textContent = `Allow YTDL to save recordings in “${folder.name}”.`;
  } else if (state === "ready") {
    status.textContent = `YTDL will save recordings in “${folder.name}”. If access is temporary, keep this tab open while recording. You can switch back to your video.`;
  }
}

choose.onclick = async () => {
  try {
    const selected = await showDirectoryPicker({mode: "readwrite", startIn: "downloads"});
    folder = await directory(selected);
    await render();
  } catch (error) {
    if (error.name !== "AbortError") status.textContent = "Could not access this folder. Try another one.";
  }
};
allow.onclick = async () => {
  try {
    await folder.requestPermission({mode: "readwrite"});
    await render();
  } catch {
    status.textContent = "Could not restore access. Choose a new folder.";
  }
};
window.addEventListener("focus", render);
await render();
