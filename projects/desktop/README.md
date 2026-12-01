# Desktop

Desktop is Dock’s developer-first workspace. It runs from Dock’s desktop experience and keeps the mobile project page view-only.

## Built-in tools

- **Terminal** — local workspace commands (`help`, `ls`, `projects`, `open`, `cat`, `status`, and `ai`). Arrow keys recall recent commands for this tab.
- **System Monitor** — browser-safe uptime, JavaScript memory, logical CPU count, network type, storage estimate, battery status when available, and open Dock windows.
- **Files** — synced Dock text files with import and download support.
- **Browser** — opens Dock’s authenticated browser project when its companion runtime is configured.

## Shortcuts

- `Ctrl/⌘ K` — open the app launcher
- `Ctrl/⌘ Shift P` — open Projects
- `Ctrl/⌘ Alt T` — open Terminal
- `Ctrl/⌘ 1–8` — launch a pinned app
- `Ctrl/⌘ W` — close the focused window

The Terminal’s API connection field sends an OpenAI key only to the configured private agent runtime. The key is held in runtime memory and is not saved in Dock or browser storage.
