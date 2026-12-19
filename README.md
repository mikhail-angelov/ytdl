# YTDL for Chrome

YTDL records videos from YouTube, RUTUBE and VK Video from the beginning in a separate, muted tab. You can keep browsing while it records. The saved file includes audio.

**Chrome 148+** · **Real-time recording** · **MP4 or WebM**

[![Watch the 22-second demo of YTDL recording a clip and playing the saved file](docs/demo.jpg)](docs/demo.mp4)

[Watch the demo (22 seconds, MP4)](docs/demo.mp4) · The demo uses a local test clip and the actual YTDL popup.

## Install

1. Download **ytdl.zip** from the [latest release](https://github.com/mikhail-angelov/ytdl/releases/latest) and extract it to a permanent folder. For an unreleased build, download **ytdl.zip** from the artifacts of a [successful workflow run](https://github.com/mikhail-angelov/ytdl/actions/workflows/ci.yml).
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`. If you cloned the repository, select [`extension/`](extension/) instead.
4. Pin **YTDL** from Chrome’s Extensions menu.

No build step is required. After updating the files, click **Reload** on the YTDL card in `chrome://extensions`.

## Record a video

1. **Choose a folder.** Open YTDL and click **Choose a recording folder**. On the settings page, click **Choose folder**, choose a dedicated folder such as `Downloads/YouTube`, and allow Chrome to write to it.
2. **Open a video** on YouTube, RUTUBE (`/video/…`) or VK Video (`vkvideo.ru/video…` or `vk.com/video…`). Wait for playback to start and any ads to finish.
3. **Start recording.** Open YTDL and click **Record in a muted tab**. You can choose a resolution on YouTube. RUTUBE and VK Video use the player’s automatic quality setting. YTDL pauses the original video and opens a muted tab. Once recording starts, it takes you back to the original tab if you haven’t already switched away.
4. **Check progress** by opening YTDL from any tab. You can start more recordings while the first one runs. Keep Chrome and the recording tabs open until the files are saved.

When a recording finishes, YTDL saves the file, closes its tab, and sends a Chrome notification. Look in **your chosen folder**. Files written there don’t appear in `chrome://downloads`.

To cancel, click **Cancel** under the recording or close its muted tab. YTDL discards the partial recording.

## What to expect

- **A 10-minute video takes about 10 minutes to record.** YTDL uses `captureStream()` and `MediaRecorder` to re-encode playback. It saves MP4 (H.264/AAC) when supported, with WebM (VP9/Opus) as a fallback.
- **Leave the recording tab alone.** Seeking, changing speed, navigating away, or an ad break can interrupt recording. Live streams and protected playback are unsupported.
- **Long or simultaneous recordings use more resources.** Chrome buffers each recording until playback ends. Reduce the resolution or run fewer recordings if memory or CPU usage is high.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| The quality selector is missing | Check folder access, then reopen YTDL once the video is playing and ads have finished. |
| Chrome asks for folder access again | Click **Restore access** and allow Chrome to write to the folder again. If permission is temporary, keep the folder settings tab open while recording. To change the folder, click its name in YTDL. |
| The recording folder is missing or unavailable | Choose a new folder. If a recording is waiting to be saved, keep its muted tab open, reopen YTDL and click **Retry save**. |
| The file couldn’t be saved | Keep the recording tab open. Check free space and folder permissions, then click **Retry save** to retry. |

## Permissions and privacy

YTDL uses access to `www.youtube.com`, `m.youtube.com`, `rutube.ru`, `www.rutube.ru`, `vkvideo.ru`, `vk.com` and `m.vk.com` to identify videos and control playback. Chrome storage tracks active recordings and remembers your preferred YouTube quality. The folder handle stays in your Chrome profile. The extension saves recordings locally, sends completion and error notifications, and doesn’t read cookies or upload recordings.

Only record videos you have permission to save.

## Development and releases

Use Node.js 24 and run `npm ci` followed by `npm run lint` to check the JavaScript with ESLint.

GitHub Actions runs the same checks on pushes, pull requests, and manual runs. Each successful build uploads `ytdl.zip` with the contents of `extension/` at the archive root. The ZIP is excluded from Git.

To publish a release, push a tag matching the version in [`manifest.json`](extension/manifest.json), for example `v3.1.0` for version `3.1.0`. The workflow checks the version and attaches the same ZIP to a GitHub release.
