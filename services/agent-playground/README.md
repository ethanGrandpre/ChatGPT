# AI Agent Playground runtime

Dock serves the project page and authenticates the owner. A separate Docker host runs the desktop and model connection. Each desktop is a disposable Debian container with Firefox, Xterm, Bash, and Python. Chat history and files live for the current desktop session. Reset clears both.

## Run locally

On a Linux machine with Docker and Python 3.10+, clone Dock and run these commands from the repository root:

```sh
npm run build
docker build -t dock-agent-desktop services/agent-playground
python3 services/agent-playground/server.py
```

Set `OPENAI_API_KEY` in the runtime's environment before starting it to enable chat. The key stays on the runtime host. The default model is `gpt-4.1-mini`. An alternative `AGENT_MODEL` must accept screenshots and JSON-mode chat completions. `AGENT_MODEL_URL` optionally selects a trusted OpenAI-compatible endpoint.

Open http://127.0.0.1:8790/projects/agent-playground/ and choose **Run playground**. Start the desktop independently or send a chat task to start it automatically. The live view is read-only. The agent can click, type, press keys and run commands inside the container. **Stop task** takes effect between actions. **Reset desktop** deletes the session's files and chat. The runtime supports one desktop shared by the Dock owner’s tabs.

## Connect to private Dock

1. Run the same desktop image on a persistent Docker host. Set `DOCK_ORIGIN` to the exact HTTPS origin of private Dock and set `AGENT_SERVER_SECRET` to a random string of at least 32 characters. Continue to set `OPENAI_API_KEY` only on this host.
2. Connect the loopback runtime to a Cloudflare Tunnel targeting `http://127.0.0.1:8790`. Use a named tunnel and hostname for a stable installation. Gateway mode closes local unauthenticated access.
3. On the private Dock Worker, set `AGENT_SERVER_URL` to the tunnel's HTTPS origin and `AGENT_SERVER_SECRET` to the matching secret. Deploy the Dock build. Open **AI Agent Playground → Run playground**.

The container uses Docker's default seccomp profile, runs as a non-root user, drops Linux capabilities, and has no Docker socket, host credentials, or project files mounted. The runtime forwards only public HTTPS connections on port 443 through an egress proxy. Public pages can still refuse automation or proxy traffic. Task prompts, screenshots, and tool output are sent to the configured model provider. Use trusted model settings and avoid putting secrets in prompts or desktop files.

## Verify the runtime

After building Dock and the Docker image, run `python3 services/agent-playground/smoke_test.py` from the repository root. The check uses a local scripted model endpoint and a real Docker desktop. It verifies a browser action, a terminal-created file, the live screenshot endpoint, and recovery after the desktop stops. It requires no API key or external website.
