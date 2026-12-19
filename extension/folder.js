// File system handles are structured-cloneable and can be kept in IndexedDB.
export function directory(handle) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("ytdl", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("settings");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("settings", handle ? "readwrite" : "readonly");
      const store = tx.objectStore("settings");
      const request = handle ? store.put(handle, "directory") : store.get("directory");
      tx.oncomplete = () => resolve(handle || request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export async function folderStatus(handle) {
  if (!handle) return "unset";
  try {
    if (await handle.queryPermission({mode: "readwrite"}) !== "granted") return "permission";
    // Permission can outlive the directory. Reading even an empty folder checks its existence.
    await handle.keys().next();
    return "ready";
  } catch (error) {
    return error.name === "NotAllowedError" ? "permission" : "unavailable";
  }
}

export async function saveVideo(job, blob) {
  const folder = await directory();
  if (await folderStatus(folder) !== "ready") throw Error("Recording folder unavailable");
  // eslint-disable-next-line no-control-regex -- Strip control characters from the video title before saving.
  const name = job.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 100);
  const base = name + " [" + job.id + "] " + job.quality;
  const ext = blob.type === "video/mp4" ? ".mp4" : ".webm";
  for (let i = 0; ; i++) {
    const filename = base + (i ? " (" + i + ")" : "") + ext;
    const file = await folder.getFileHandle(filename, {create: true});
    if ((await file.getFile()).size) continue;
    let writer;
    try {
      writer = await file.createWritable({mode: "exclusive"});
    } catch (error) {
      if (error.name === "NoModificationAllowedError") continue;
      throw error;
    }
    await writer.write(blob);
    await writer.close();
    return filename;
  }
}
