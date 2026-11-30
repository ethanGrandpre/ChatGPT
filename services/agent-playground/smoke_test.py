"""Exercise the local runtime with real Docker and a scripted model endpoint."""
import base64
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import tempfile
import threading
import time
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

from egress import Proxy
import server

TITLE = "Dock Browser Check"
FILE_CONTENT = "Hello from Dock"
PAGE = "data:text/html," + quote(f"<title>{TITLE}</title><h1>{TITLE}</h1>")


@contextmanager
def listening(http_server):
    with http_server:
        worker = threading.Thread(target=http_server.serve_forever, daemon=True)
        worker.start()
        try:
            yield
        finally:
            http_server.shutdown()
            worker.join()


class Model(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/api/tags":
            models = [{"name": "local-test:latest"}] if self.server.model_installed else []
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps({"models": models}).encode())
            return
        self.server.redirect_followed = True
        self.send_error(400)

    def do_POST(self):
        try:
            payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            local = self.path == "/api/chat"
            if local:
                assert self.headers.get("Authorization") is None
                assert payload["format"]["required"] == ["action", "message"]
                assert not payload["stream"]
                assert payload["keep_alive"] == "10m"
                encoded = payload["messages"][-1]["images"][0]
            else:
                assert self.path == "/v1/chat/completions"
                assert self.headers.get("Authorization") == "Bearer smoke-test-only"
                image = payload["messages"][-1]["content"][1]["image_url"]["url"]
                prefix, _, encoded = image.partition(",")
                assert prefix == "data:image/jpeg;base64"
            assert base64.b64decode(encoded).startswith(b"\xff\xd8")
            action = next(self.server.actions, None)
            if action == "unauthorized":
                self.send_error(401, "private-test-provider-detail")
                return
            if action == "redirect":
                self.send_response(302)
                self.send_header("Location", "/another-endpoint")
                self.end_headers()
                return
            if action == "switched":
                assert local == (server.DEFAULT_PROVIDER != "ollama")
                assert FILE_CONTENT not in json.dumps(payload["messages"][:-1])
                action = {"action": "reply", "message": "Switched providers."}
            elif action == "delayed":
                self.server.waiting.set()
                if not self.server.release.wait(15):
                    raise TimeoutError("Smoke test did not release the model response")
                action = {"action": "terminal", "text": "touch stopped-task.txt", "message": "Unexpected action."}
            if action["message"] == "Created and verified hello.txt.":
                assert FILE_CONTENT in payload["messages"][-2]["content"]
            message = {"content": json.dumps(action)}
            result = {"message": message} if local else {"choices": [{"message": message}]}
            response = json.dumps(result).encode()
            self.send_response(200)
            self.end_headers()
            self.wfile.write(response)
        except Exception as error:
            self.server.failure = error
            self.send_error(500)


def wait_for(check, description, timeout=30):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = check()
        if value:
            return value
        time.sleep(.25)
    raise AssertionError(f"Timed out waiting for {description}")


def main():
    with tempfile.TemporaryDirectory(prefix="dock-agent-smoke-") as directory:
        Path(directory).chmod(0o755)
        proxy = Proxy(str(Path(directory) / "browser.sock"))
        provider = ThreadingHTTPServer(("127.0.0.1", 0), Model)
        runtime = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        runtime.gateway_only = False
        runtime.session = server.Session(directory)
        server.PORT = runtime.server_port
        server.LOCAL_ORIGIN = f"http://127.0.0.1:{server.PORT}"
        server.DEFAULT_PROVIDER = os.environ.get("AGENT_SMOKE_PROVIDER", "openai")
        alternate = "openai" if server.DEFAULT_PROVIDER == "ollama" else "ollama"
        server.API_KEY = "smoke-test-only"
        host = f"http://127.0.0.1:{provider.server_port}"
        server.MODELS = {
            "ollama": ("local-test", host + "/api/chat"),
            "openai": ("cloud-test", host + "/v1/chat/completions"),
        }
        provider.failure = None
        provider.model_installed = False
        provider.redirect_followed = False
        provider.waiting = threading.Event()
        provider.release = threading.Event()
        provider.actions = iter([
            {"action": "key", "text": "Ctrl+l", "message": "Focus the browser address bar."},
            {"action": "type", "text": PAGE, "message": "Enter the test page address."},
            {"action": "key", "text": "Return", "message": "Open the test page."},
            {"action": "terminal", "text": f"echo '{FILE_CONTENT}' > hello.txt; cat hello.txt",
             "message": "Write and read the file."},
            {"action": "reply", "message": "Created and verified hello.txt."},
            "unauthorized",
            "redirect",
            "delayed",
            "switched",
        ])

        def request(path, data=None):
            body = json.dumps(data).encode() if data is not None else None
            headers = {"Origin": server.LOCAL_ORIGIN, "Content-Type": "application/json"}
            with urlopen(Request(server.LOCAL_ORIGIN + path, body, headers), timeout=24) as response:
                return response.read()

        def api(path, data=None):
            return json.loads(request("/_agent/" + path, data))

        session = runtime.session
        with listening(proxy), listening(provider), listening(runtime):
            try:
                assert b"AI Agent Playground" in request("/projects/agent-playground/run.html")
                assert api("models")["ollama"]["status"] == "missing"
                provider.model_installed = True
                assert api("models")["ollama"]["status"] == "ready"
                firefox = ("xdotool", "search", "--onlyvisible", "--class", "firefox")
                assert not api("status")["desktop"]
                assert api("prompt", {"prompt": "Open the test page and create hello.txt."})["running"]

                def live_frame():
                    try:
                        return request("/_agent/frame").startswith(b"\xff\xd8")
                    except HTTPError as error:
                        if error.code != 503:
                            raise
                        return False

                wait_for(live_frame, "a live screenshot")
                wait_for(lambda: not api("status")["running"], "the chat task")
                if provider.failure:
                    raise provider.failure
                assert api("status")["messages"][-1]["text"] == "Created and verified hello.txt."
                assert session.execute("cat", "/home/desktop/workspace/hello.txt").stdout.decode().strip() == FILE_CONTENT
                assert TITLE in session.execute(*firefox, "getwindowname", "%@").stdout.decode()

                assert api("prompt", {"prompt": "Check the model connection."})["running"]
                wait_for(lambda: not api("status")["running"], "the rejected model request")
                messages = api("status")["messages"]
                assert "model provider rejected access" in messages[-1]["text"]
                assert "private-test-provider-detail" not in json.dumps(messages)

                assert api("prompt", {"prompt": "Check the model endpoint."})["running"]
                wait_for(lambda: not api("status")["running"], "the model redirect")
                assert "model endpoint redirected" in api("status")["messages"][-1]["text"]
                assert not provider.redirect_followed

                assert api("prompt", {"prompt": "Run a command after waiting."})["running"]
                assert provider.waiting.wait(12)
                assert api("stop", {})["stopping"]
                provider.release.set()
                wait_for(lambda: not api("status")["running"], "task cancellation")
                assert api("status")["messages"][-1]["text"] == "Task stopped."
                assert session.execute("test", "!", "-e", "/home/desktop/workspace/stopped-task.txt").returncode == 0

                desktop_name = session.name
                assert api("status")["providers"] == {"ollama": True, "openai": True}
                assert api("prompt", {"prompt": "Try the other provider.", "provider": alternate})["running"]
                wait_for(lambda: not api("status")["running"], "the provider switch")
                if provider.failure:
                    raise provider.failure
                assert api("status")["messages"][-1]["text"] == "Switched providers."
                assert session.name == desktop_name

                server.API_KEY = ""
                assert not api("status")["providers"]["openai"]
                for chosen, expected in (("openai", 409), ("invalid", 400)):
                    try:
                        api("prompt", {"prompt": "Test unavailable provider.", "provider": chosen})
                        raise AssertionError("The runtime accepted an unavailable provider.")
                    except HTTPError as error:
                        assert error.code == expected

                assert server.command(["docker", "rm", "-f", session.name]).returncode == 0
                try:
                    request("/_agent/frame")
                    raise AssertionError("A stopped desktop still returned a screenshot.")
                except HTTPError as error:
                    assert error.code == 503
                assert not api("status")["desktop"]
                assert api("start", {})["desktop"]
                assert not api("reset", {})["desktop"]
                print("Verified chat, Firefox, terminal output, live screenshots, and desktop recovery.")
            finally:
                session.close()


if __name__ == "__main__":
    main()
