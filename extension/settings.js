import {directory, writable} from "./folder.js";

const status = document.querySelector("#status");
const allow = document.querySelector("#allow");
const choose = document.querySelector("#choose");
let folder = await directory();

async function render() {
  const granted = await writable(folder);
  allow.hidden = !folder || granted;
  status.textContent = granted ? `YTDL will save recordings in “${folder.name}”. If access is temporary, keep this tab open while recording. You can switch back to YouTube.` :
    folder ? `Allow YTDL to save recordings in “${folder.name}”.` : "";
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
  await folder.requestPermission({mode: "readwrite"});
  await render();
};
await render();
