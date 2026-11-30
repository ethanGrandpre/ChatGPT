#!/bin/sh
set -eu
mkdir -p "$HOME/workspace"
Xvfb "$DISPLAY" -screen 0 1024x640x24 -nolisten tcp &
display_pid=$!
for attempt in $(seq 1 60); do
  if xdotool getdisplaygeometry >/dev/null 2>&1; then break; fi
  kill -0 "$display_pid"
  sleep .1
done
xdotool getdisplaygeometry >/dev/null
openbox &
socat TCP-LISTEN:3128,bind=127.0.0.1,reuseaddr,fork UNIX-CONNECT:/egress/browser.sock &
xterm -fa 'DejaVu Sans Mono' -fs 12 -bg '#111821' -fg '#e3edf2' -geometry 88x12+36+345 -T 'Playground Terminal' -e sh -c 'cd "$HOME/workspace"; exec bash' &
touch /tmp/playground-terminal.log
xterm -fa "DejaVu Sans Mono" -fs 12 -bg "#111821" -fg "#e3edf2" -geometry 88x12+36+345 -T "Agent Terminal" -e tail -n 40 -F /tmp/playground-terminal.log &
mkdir -p "$HOME/browser"
cat > "$HOME/browser/user.js" <<'PREFS'
user_pref("network.proxy.type", 1);
user_pref("network.proxy.ssl", "127.0.0.1");
user_pref("network.proxy.ssl_port", 3128);
user_pref("network.proxy.no_proxies_on", "");
user_pref("network.proxy.allow_hijacking_localhost", true);
user_pref("network.http.http3.enable", false);
user_pref("media.peerconnection.enabled", false);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("startup.homepage_welcome_url", "");
user_pref("startup.homepage_welcome_url.additional", "");
user_pref("browser.startup.homepage", "about:blank");
PREFS
firefox-esr --no-remote --profile "$HOME/browser" about:blank &
browser_pid=$!
for attempt in $(seq 1 100); do
  if xdotool search --onlyvisible --name '^Agent Terminal$' >/dev/null &&
     xdotool search --onlyvisible --class firefox windowactivate >/dev/null 2>&1; then
    touch /tmp/playground-ready
    break
  fi
  kill -0 "$display_pid" "$browser_pid"
  sleep .2
done
test -f /tmp/playground-ready
wait "$display_pid"
