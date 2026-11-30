"""HTTPS CONNECT proxy for the network-disabled desktop."""
import ipaddress
import os
import select
import socket
import socketserver
from urllib.parse import urlsplit


class Connect(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(8)
        try:
            method, target, _ = self.rfile.readline(2048).decode("ascii").split()
            parsed = urlsplit("//" + target)
            if (method != "CONNECT" or parsed.port != 443 or not parsed.hostname
                    or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment):
                raise ValueError()
            for _ in range(40):
                line = self.rfile.readline(2048)
                if line == b"\r\n":
                    break
                if not line or not line.endswith(b"\r\n"):
                    raise ValueError()
            else:
                raise ValueError()
            addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
            for family, kind, protocol, _, address in addresses:
                ip = ipaddress.ip_address(address[0])
                if not ip.is_global or ip.is_multicast or ip.is_reserved or getattr(ip, "ipv4_mapped", None):
                    raise ValueError()
            family, kind, protocol, _, address = addresses[0]
            with socket.socket(family, kind, protocol) as upstream:
                upstream.settimeout(8)
                upstream.connect(address)
                self.request.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                while True:
                    readable, _, _ = select.select([self.request, upstream], [], [], 60)
                    if not readable:
                        break
                    for source in readable:
                        data = source.recv(65536)
                        if not data:
                            return
                        destination = upstream if source is self.request else self.request
                        destination.sendall(data)
        except (OSError, ValueError, UnicodeError):
            pass


class Proxy(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True

    def __init__(self, path):
        super().__init__(path, Connect)
        os.chmod(path, 0o666)
