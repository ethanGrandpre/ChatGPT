# AI Agent Playground runtime

Dock serves the project page and authenticates the owner. A separate Docker host runs the desktop and model connection. Each desktop is a disposable Debian container with Firefox, Xterm, Bash, and Python. Chat history and files live for the current desktop session. Reset clears both.

## Run locally

On a Linux machine with Docker and Python 3.10+, install [Ollama](https://ollama.com/download) and start its local service (`ollama serve` if it is not already running). Pull the small vision model and start Dock from the repository root:

```sh
ollama pull qwen2.5vl:3b
npm run build
docker build -t dock-agent-desktop services/agent-playground
AGENT_MODEL_PROVIDER=ollama python3 services/agent-playground/server.py
```

The default without an OpenAI key or endpoint is Ollama at `http://127.0.0.1:11434/api/chat`. It runs without API fees. CPU execution is supported and a GPU can reduce latency. The runtime keeps the model loaded for ten minutes between calls, limits each answer, and sends one screenshot and recent actions per step. Local vision can be less reliable on precise clicks or dense screens. Set `AGENT_MODEL=qwen2.5vl:7b` after pulling it if your host has the memory and you want a larger model.

To use OpenAI instead, set `AGENT_MODEL_PROVIDER=openai` and `OPENAI_API_KEY` before starting the runtime. The default OpenAI model is `gpt-4.1-mini`, with usage billed by the provider. The runtime also honors existing OpenAI keys or custom endpoint settings when no provider is explicitly selected. `AGENT_MODEL` selects a compatible vision model. `AGENT_MODEL_URL` overrides the selected provider’s final chat endpoint. Keep the key on the runtime host.

Open http://127.0.0.1:8790/projects/agent-playground/ and choose **Run playground**. Start the desktop independently or send a chat task to start it automatically. The live view is read-only. The agent can click, type, press keys and run commands inside the container. **Stop task** takes effect between actions. **Reset desktop** deletes the session's files and chat. The runtime supports one desktop shared by the Dock owner’s tabs.

## Connect to private Dock

1. Run the same desktop image on a persistent Docker host. Set `DOCK_ORIGIN` to the exact HTTPS origin of private Dock and set `AGENT_SERVER_SECRET` to a random string of at least 32 characters. Run Ollama on this host, or set `OPENAI_API_KEY` here if using OpenAI.
2. Connect the loopback runtime to a Cloudflare Tunnel targeting `http://127.0.0.1:8790`. Use a named tunnel and hostname for a stable installation. Gateway mode closes local unauthenticated access.
3. On the private Dock Worker, set `AGENT_SERVER_URL` to the tunnel's HTTPS origin and `AGENT_SERVER_SECRET` to the matching secret. Deploy the Dock build. Open **AI Agent Playground → Run playground**.

The container uses Docker's default seccomp profile, runs as a non-root user, drops Linux capabilities, and has no Docker socket, host credentials, or project files mounted. The runtime forwards only public HTTPS connections on port 443 through an egress proxy. Public pages can still refuse automation or proxy traffic. Task prompts, screenshots, and tool output are sent to the configured model provider. Use trusted model settings and avoid putting secrets in prompts or desktop files.

## Verify the runtime

After building Dock and the Docker image, run `python3 services/agent-playground/smoke_test.py` from the repository root. The check uses a local scripted model endpoint and a real Docker desktop. It verifies a browser action, a terminal-created file, the live screenshot endpoint, and recovery after the desktop stops. Set `AGENT_SMOKE_PROVIDER=ollama` to exercise the native Ollama protocol. Neither scripted check needs an API key or an external website.
