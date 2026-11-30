FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
  ca-certificates firefox-esr dbus-x11 fonts-dejavu imagemagick openbox python3 socat xdotool xterm xvfb xauth \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --create-home --shell /bin/bash desktop
COPY --chmod=755 desktop.sh /usr/local/bin/agent-desktop
USER desktop
ENV DISPLAY=:99 HOME=/home/desktop
WORKDIR /home/desktop
ENTRYPOINT ["/bin/sh", "/usr/local/bin/agent-desktop"]
