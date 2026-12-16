#!/usr/bin/env python3
"""Loopback-only, authenticated PTY broker for OpenBot Mobile.

The broker is installed and started by the Termux RUN_COMMAND API. It uses only
Python's standard library and never exposes a non-loopback listening socket.
"""
import argparse
import base64
import errno
import fcntl
import hashlib
import hmac
import json
import os
import pty
import secrets
import selectors
import signal
import socket
import struct
import sys
import termios
import time
import uuid
import re

MAX_FRAME = 96 * 1024
MAX_OUTPUT_FRAME = 24 * 1024
MAX_INPUT_FRAME = 64 * 1024
MAX_SCROLLBACK = 256 * 1024
MAX_CLIENT_QUEUE = 768 * 1024
MAX_SESSIONS = 6
EXECUTABLE_RE = re.compile(r"^[A-Za-z0-9._+-]{1,64}$")
SESSION_RE = re.compile(r"^[A-Za-z0-9-]{1,64}$")
FIXED_WRAPPER = 'cd "$1" && shift && exec "$@"'


def encode_frame(value):
    return (json.dumps(value, separators=(",", ":"), ensure_ascii=True) + "\n").encode("utf-8")


def valid_cwd(value):
    if not isinstance(value, str) or not value.startswith("/") or len(value) > 512:
        return False
    if any(part == ".." for part in value.split("/")):
        return False
    return not any(ord(ch) < 32 or ord(ch) == 127 for ch in value)


class PtySession:
    def __init__(self, session_id, pid, master_fd, executable, args, cwd):
        self.session_id = session_id
        self.pid = pid
        self.master_fd = master_fd
        self.executable = executable
        self.args = args
        self.cwd = cwd
        self.created_at = int(time.time() * 1000)
        self.status = "running"
        self.exit_code = None
        self.output = bytearray()
        self.attached = False

    def append_output(self, chunk):
        self.output.extend(chunk)
        overflow = len(self.output) - MAX_SCROLLBACK
        if overflow > 0:
            del self.output[:overflow]

    def metadata(self):
        return {
            "id": self.session_id,
            "pid": self.pid,
            "executable": self.executable,
            "args": self.args,
            "cwd": self.cwd,
            "createdAt": self.created_at,
            "status": self.status,
            "exitCode": self.exit_code,
        }


class PtyBroker:
    def __init__(self, port, token):
        self.token = token
        self.selector = selectors.DefaultSelector()
        self.listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.listener.bind(("127.0.0.1", port))
        self.listener.listen(1)
        self.listener.setblocking(False)
        self.selector.register(self.listener, selectors.EVENT_READ, "listener")
        self.client = None
        self.client_authenticated = False
        self.client_nonce = None
        self.client_buffer = bytearray()
        self.client_output = bytearray()
        self.attached_ids = set()
        self.sessions = {}
        self.session_by_fd = {}

    def drop_client(self):
        client = self.client
        if client is None:
            return
        try:
            self.selector.unregister(client)
        except Exception:
            pass
        try:
            client.close()
        except Exception:
            pass
        self.client = None
        self.client_authenticated = False
        self.client_nonce = None
        self.client_buffer.clear()
        self.client_output.clear()
        self.attached_ids.clear()
        for session in self.sessions.values():
            session.attached = False

    def set_client_events(self):
        if self.client is None:
            return
        events = selectors.EVENT_READ
        if self.client_output:
            events |= selectors.EVENT_WRITE
        try:
            self.selector.modify(self.client, events, "client")
        except Exception:
            self.drop_client()

    def queue_frame(self, value):
        if self.client is None or not self.client_authenticated:
            return
        frame = encode_frame(value)
        if len(self.client_output) + len(frame) > MAX_CLIENT_QUEUE:
            self.drop_client()
            return
        self.client_output.extend(frame)
        self.set_client_events()

    def accept_client(self):
        connection, address = self.listener.accept()
        if address[0] != "127.0.0.1":
            connection.close()
            return
        self.drop_client()
        connection.setblocking(False)
        self.client = connection
        self.client_authenticated = False
        self.client_nonce = secrets.token_urlsafe(32)
        self.client_buffer.clear()
        self.client_output.clear()
        self.attached_ids.clear()
        self.selector.register(connection, selectors.EVENT_READ | selectors.EVENT_WRITE, "client")
        self.client_output.extend(encode_frame({
            "type": "challenge",
            "nonce": self.client_nonce,
        }))

    def flush_client(self):
        if self.client is None or not self.client_output:
            return
        try:
            sent = self.client.send(self.client_output)
            if sent > 0:
                del self.client_output[:sent]
        except BlockingIOError:
            return
        except OSError:
            self.drop_client()
            return
        self.set_client_events()

    def read_client(self):
        if self.client is None:
            return
        try:
            chunk = self.client.recv(32 * 1024)
        except BlockingIOError:
            return
        except OSError:
            self.drop_client()
            return
        if not chunk:
            self.drop_client()
            return
        self.client_buffer.extend(chunk)
        if len(self.client_buffer) > MAX_FRAME:
            self.drop_client()
            return
        while b"\n" in self.client_buffer:
            line, _, rest = self.client_buffer.partition(b"\n")
            self.client_buffer = bytearray(rest)
            if not line:
                continue
            try:
                message = json.loads(line.decode("utf-8"))
            except Exception:
                self.drop_client()
                return
            if not self.client_authenticated:
                self.authenticate(message)
                if self.client is None:
                    return
            else:
                self.handle_message(message)

    def authenticate(self, message):
        if not isinstance(message, dict) or message.get("type") != "auth":
            self.drop_client()
            return
        supplied = message.get("mac")
        expected = hmac.new(self.token, self.client_nonce.encode("ascii"), hashlib.sha256).hexdigest()
        if not isinstance(supplied, str) or not hmac.compare_digest(supplied, expected):
            self.drop_client()
            return
        self.client_authenticated = True
        proof = hmac.new(
            self.token,
            ("server:" + self.client_nonce).encode("ascii"),
            hashlib.sha256,
        ).hexdigest()
        self.queue_frame({"type": "authenticated", "protocol": 1, "proof": proof})

    def handle_message(self, message):
        if not isinstance(message, dict):
            return
        kind = message.get("type")
        if kind == "ping":
            self.queue_frame({"type": "pong", "time": int(time.time() * 1000)})
        elif kind == "list":
            self.queue_frame({
                "type": "sessions",
                "sessions": [session.metadata() for session in self.sessions.values()],
            })
        elif kind == "create":
            self.create_session(message)
        elif kind == "attach":
            self.attach_session(message.get("id"))
        elif kind == "detach":
            session_id = message.get("id")
            self.attached_ids.discard(session_id)
            session = self.sessions.get(session_id)
            if session:
                session.attached = False
            self.queue_frame({"type": "detached", "id": session_id})
        elif kind == "input":
            self.write_input(message)
        elif kind == "resize":
            self.resize_session(message)
        elif kind == "close":
            self.close_session(message.get("id"))

    def create_session(self, message):
        session_id = message.get("id")
        executable = message.get("executable")
        args = message.get("args", [])
        cwd = message.get("cwd", "/root")
        columns = message.get("columns", 80)
        rows = message.get("rows", 24)
        if not isinstance(session_id, str) or not SESSION_RE.fullmatch(session_id):
            self.queue_frame({"type": "error", "code": "invalid_session_id"})
            return
        if session_id in self.sessions:
            self.queue_frame({"type": "error", "id": session_id, "code": "session_exists"})
            return
        if len(self.sessions) >= MAX_SESSIONS:
            self.queue_frame({"type": "error", "id": session_id, "code": "session_limit"})
            return
        if not isinstance(executable, str) or not EXECUTABLE_RE.fullmatch(executable):
            self.queue_frame({"type": "error", "id": session_id, "code": "invalid_executable"})
            return
        if not isinstance(args, list) or len(args) > 64:
            self.queue_frame({"type": "error", "id": session_id, "code": "invalid_arguments"})
            return
        if any(not isinstance(arg, str) or len(arg) > 4096 or "\x00" in arg for arg in args):
            self.queue_frame({"type": "error", "id": session_id, "code": "invalid_arguments"})
            return
        if not valid_cwd(cwd):
            self.queue_frame({"type": "error", "id": session_id, "code": "invalid_working_directory"})
            return
        if not isinstance(columns, int) or not 1 <= columns <= 300:
            columns = 80
        if not isinstance(rows, int) or not 1 <= rows <= 200:
            rows = 24

        prefix = os.environ.get("PREFIX", "")
        proot = os.path.join(prefix, "bin", "proot-distro")
        if not os.path.isfile(proot):
            self.queue_frame({"type": "error", "id": session_id, "code": "proot_distro_missing"})
            return

        pid, master_fd = pty.fork()
        if pid == 0:
            try:
                os.chdir("/root")
                env = os.environ.copy()
                env["TERM"] = "xterm-256color"
                env["COLORTERM"] = "truecolor"
                env["LANG"] = env.get("LANG", "C.UTF-8")
                argv = [
                    proot,
                    "login",
                    "debian",
                    "--",
                    "/bin/sh",
                    "-c",
                    FIXED_WRAPPER,
                    "openbot-launch",
                    cwd,
                    executable,
                ] + args
                os.execvpe(proot, argv, env)
            except BaseException as error:
                try:
                    os.write(2, ("OpenBot PTY launch failed: " + str(error) + "\r\n").encode("utf-8"))
                except Exception:
                    pass
                os._exit(127)

        try:
            fcntl.ioctl(master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))
            os.set_blocking(master_fd, False)
            session = PtySession(session_id, pid, master_fd, executable, args, cwd)
            self.sessions[session_id] = session
            self.session_by_fd[master_fd] = session_id
            self.selector.register(master_fd, selectors.EVENT_READ, ("pty", session_id))
            self.attached_ids.add(session_id)
            session.attached = True
            self.queue_frame({"type": "created", "session": session.metadata()})
        except Exception as error:
            try:
                os.killpg(pid, signal.SIGKILL)
            except Exception:
                pass
            try:
                os.close(master_fd)
            except Exception:
                pass
            self.queue_frame({"type": "error", "id": session_id, "code": "pty_setup_failed", "detail": str(error)[:256]})

    def attach_session(self, session_id):
        session = self.sessions.get(session_id)
        if not session:
            self.queue_frame({"type": "error", "id": session_id, "code": "session_not_found"})
            return
        session.attached = True
        self.attached_ids.add(session_id)
        self.queue_frame({"type": "attached", "session": session.metadata()})
        output = bytes(session.output)
        for offset in range(0, len(output), MAX_OUTPUT_FRAME):
            chunk = output[offset:offset + MAX_OUTPUT_FRAME]
            self.queue_frame({
                "type": "output",
                "id": session_id,
                "data": base64.b64encode(chunk).decode("ascii"),
                "replay": True,
            })

    def write_input(self, message):
        session = self.sessions.get(message.get("id"))
        encoded = message.get("data")
        if not session or session.status != "running" or not isinstance(encoded, str):
            return
        try:
            data = base64.b64decode(encoded, validate=True)
        except Exception:
            return
        if not data or len(data) > MAX_INPUT_FRAME:
            return
        try:
            os.write(session.master_fd, data)
        except (BlockingIOError, InterruptedError):
            self.queue_frame({"type": "error", "id": session.session_id, "code": "input_backpressure"})
        except OSError:
            self.finish_session(session, 255)

    def resize_session(self, message):
        session = self.sessions.get(message.get("id"))
        if not session or session.status != "running":
            return
        columns = message.get("columns")
        rows = message.get("rows")
        width = message.get("widthPixels", 0)
        height = message.get("heightPixels", 0)
        if not isinstance(columns, int) or not 1 <= columns <= 300:
            return
        if not isinstance(rows, int) or not 1 <= rows <= 200:
            return
        if not isinstance(width, int) or not 0 <= width <= 65535:
            width = 0
        if not isinstance(height, int) or not 0 <= height <= 65535:
            height = 0
        try:
            fcntl.ioctl(session.master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, width, height))
            os.killpg(session.pid, signal.SIGWINCH)
        except (OSError, ProcessLookupError):
            pass

    def close_session(self, session_id):
        session = self.sessions.get(session_id)
        if not session or session.status != "running":
            return
        try:
            os.killpg(session.pid, signal.SIGTERM)
        except (OSError, ProcessLookupError):
            pass
        self.queue_frame({"type": "stopping", "id": session_id})

    def finish_session(self, session, exit_code):
        if session.status != "running":
            return
        session.status = "exited"
        session.exit_code = int(exit_code)
        try:
            self.selector.unregister(session.master_fd)
        except Exception:
            pass
        self.session_by_fd.pop(session.master_fd, None)
        try:
            os.close(session.master_fd)
        except OSError:
            pass
        if session.session_id in self.attached_ids:
            self.queue_frame({
                "type": "exit",
                "id": session.session_id,
                "exitCode": session.exit_code,
            })

    def read_pty(self, session_id):
        session = self.sessions.get(session_id)
        if not session or session.status != "running":
            return
        try:
            chunk = os.read(session.master_fd, MAX_OUTPUT_FRAME)
        except BlockingIOError:
            return
        except OSError as error:
            if error.errno not in (errno.EIO, errno.EBADF):
                return
            self.finish_session(session, 255)
            return
        if not chunk:
            return
        session.append_output(chunk)
        if session.session_id in self.attached_ids:
            self.queue_frame({
                "type": "output",
                "id": session.session_id,
                "data": base64.b64encode(chunk).decode("ascii"),
                "replay": False,
            })

    def poll_children(self):
        for session in list(self.sessions.values()):
            if session.status != "running":
                continue
            try:
                waited, status = os.waitpid(session.pid, os.WNOHANG)
            except ChildProcessError:
                waited, status = session.pid, 255 << 8
            if waited == session.pid:
                if os.WIFEXITED(status):
                    code = os.WEXITSTATUS(status)
                elif os.WIFSIGNALED(status):
                    code = 128 + os.WTERMSIG(status)
                else:
                    code = 255
                self.finish_session(session, code)

    def run(self):
        while True:
            for key, mask in self.selector.select(timeout=0.1):
                kind = key.data
                if kind == "listener":
                    try:
                        self.accept_client()
                    except OSError:
                        continue
                elif kind == "client":
                    if mask & selectors.EVENT_READ:
                        self.read_client()
                    if self.client is not None and mask & selectors.EVENT_WRITE:
                        self.flush_client()
                elif isinstance(kind, tuple) and kind[0] == "pty":
                    if mask & selectors.EVENT_READ:
                        self.read_pty(kind[1])
            self.poll_children()


def daemonize():
    first = os.fork()
    if first > 0:
        return False
    os.setsid()
    second = os.fork()
    if second > 0:
        os._exit(0)
    os.chdir(os.path.expanduser("~"))
    os.umask(0o077)
    null_fd = os.open(os.devnull, os.O_RDWR)
    for fd in (0, 1, 2):
        try:
            os.dup2(null_fd, fd)
        except OSError:
            pass
    if null_fd > 2:
        os.close(null_fd)
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=("serve",))
    parser.add_argument("--port", type=int, required=True)
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        raise SystemExit("port out of range")

    token_text = sys.stdin.readline().strip()
    if not re.fullmatch(r"[0-9a-f]{64}", token_text):
        raise SystemExit("invalid broker token")
    token = bytes.fromhex(token_text)

    broker = PtyBroker(args.port, token)
    if not daemonize():
        print("OPENBOT_PTY_BRIDGE_STARTED", flush=True)
        return
    try:
        state_dir = os.path.join(os.path.expanduser("~"), ".local", "state", "openbot")
        os.makedirs(state_dir, mode=0o700, exist_ok=True)
        with open(os.path.join(state_dir, "pty-bridge.pid"), "w", encoding="ascii") as pid_file:
            pid_file.write(str(os.getpid()))
        broker.run()
    except BaseException:
        raise


if __name__ == "__main__":
    main()
