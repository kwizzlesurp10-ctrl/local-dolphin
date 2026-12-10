#!/usr/bin/env python3
"""Organize dolphin-local prompts as a small filesystem.

Sections are paths. A file holds prompt text. A directory groups sections.
assemble() packs pinned system files, then as much recent history as fits,
then /user/current, into an Ollama /api/chat body inside the 2048-token window.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

DEFAULT_ROOT = Path.home() / ".hermes" / "state" / "dolphin-prompt-fs"
MODEL = "dolphin-local"
ENDPOINT = "http://127.0.0.1:11434/api/chat"
CONTEXT = 2048
REPLY_RESERVE = 256
DISK_BYTES = 1_900_000_000
KEEP_ALIVE = "5m"

SYSTEM_TEXT = (
    "You are Dolphin 3B running locally on this machine through Ollama. "
    "You have no internet, no tools, and no memory of past chats. "
    "Answer in plain sentences. Keep replies under 60 words. "
    "If you do not know, say so. When asked who you are, start with: "
    "local Dolphin, one model, CPU."
)


class FSError(Exception):
    pass


def estimate_tokens(text: str) -> int:
    """Rough token count. Good enough to stay under the hard 512 window."""
    if not text:
        return 0
    return max(1, (len(text) + 3) // 4)


def split_path(path: str) -> list[str]:
    raw = path.strip()
    if not raw or raw == "/":
        return []
    if not raw.startswith("/"):
        raise FSError(f"path must be absolute: {path}")
    parts = [p for p in raw.split("/") if p not in ("", ".")]
    if any(p == ".." for p in parts):
        raise FSError(f"path escape refused: {path}")
    if any(not re.fullmatch(r"[A-Za-z0-9._-]+", p) for p in parts):
        raise FSError(f"illegal path segment: {path}")
    return parts


@dataclass
class Node:
    rel: Path
    kind: str
    role: str
    pinned: bool
    readonly: bool
    content: str

    @property
    def path(self) -> str:
        return "/" + "/".join(self.rel.parts) if self.rel.parts else "/"

    @property
    def tokens(self) -> int:
        return estimate_tokens(self.content) if self.kind == "file" else 0


class PromptFS:
    def __init__(self, root: Path = DEFAULT_ROOT):
        self.root = root

    def _node_dir(self, parts: list[str]) -> Path:
        return self.root.joinpath(*parts) if parts else self.root

    def _read_node(self, parts: list[str]) -> Node:
        directory = self._node_dir(parts)
        meta_path = directory / "meta.json"
        if not meta_path.is_file():
            raise FSError(f"no such path: /{'/'.join(parts)}")
        meta = json.loads(meta_path.read_text())
        content = ""
        content_path = directory / "content"
        if content_path.is_file():
            content = content_path.read_text()
        return Node(
            rel=Path(*parts),
            kind=meta["kind"],
            role=meta.get("role", "none"),
            pinned=bool(meta.get("pinned", False)),
            readonly=bool(meta.get("readonly", False)),
            content=content,
        )

    def init(self) -> None:
        if (self.root / "meta.json").is_file():
            return
        self.root.mkdir(parents=True, exist_ok=True)
        self._write_meta([], "dir", "none", pinned=True, readonly=True)
        layout = [
            ("/system", "dir", "system", True, True, ""),
            ("/system/identity", "file", "system", True, False, SYSTEM_TEXT),
            ("/system/rules", "file", "system", True, False, "Context window is 512 tokens. One model. No tools. No web. No chat memory."),
            ("/model", "dir", "none", True, True, ""),
            ("/model/name", "file", "none", True, True, MODEL),
            ("/model/endpoint", "file", "none", True, True, ENDPOINT),
            ("/model/context", "file", "none", True, True, str(CONTEXT)),
            ("/history", "dir", "none", False, False, ""),
            ("/user", "dir", "user", True, False, ""),
            ("/user/current", "file", "user", True, False, ""),
        ]
        for path, kind, role, pinned, readonly, content in layout:
            self._create(split_path(path), kind, role, pinned, readonly, content)

    def _write_meta(self, parts: list[str], kind: str, role: str, pinned: bool, readonly: bool) -> None:
        directory = self._node_dir(parts)
        directory.mkdir(parents=True, exist_ok=True)
        (directory / "meta.json").write_text(json.dumps({
            "kind": kind,
            "role": role,
            "pinned": pinned,
            "readonly": readonly,
        }, indent=2) + "\n")

    def _create(self, parts: list[str], kind: str, role: str, pinned: bool, readonly: bool, content: str) -> None:
        if not parts:
            raise FSError("cannot recreate root")
        parent = self._read_node(parts[:-1])
        if parent.kind != "dir":
            raise FSError(f"not a directory: {parent.path}")
        self._write_meta(parts, kind, role, pinned, readonly)
        if kind == "file":
            (self._node_dir(parts) / "content").write_text(content)

    def mkdir(self, path: str, role: str = "none") -> None:
        self.init()
        parts = split_path(path)
        if (self._node_dir(parts) / "meta.json").is_file():
            raise FSError(f"already exists: {path}")
        self._create(parts, "dir", role, False, False, "")

    def write(self, path: str, content: str, role: str | None = None) -> Node:
        self.init()
        parts = split_path(path)
        meta_path = self._node_dir(parts) / "meta.json"
        if not meta_path.is_file():
            parent_role = self._read_node(parts[:-1]).role if len(parts) > 1 else "none"
            self._create(parts, "file", role or parent_role or "user", False, False, content)
        else:
            node = self._read_node(parts)
            if node.kind != "file":
                raise FSError(f"not a file: {path}")
            if node.readonly:
                raise FSError(f"readonly: {path}")
            (self._node_dir(parts) / "content").write_text(content)
            if role:
                meta = json.loads(meta_path.read_text())
                meta["role"] = role
                meta_path.write_text(json.dumps(meta, indent=2) + "\n")
        return self._read_node(parts)

    def read(self, path: str) -> str:
        self.init()
        node = self._read_node(split_path(path))
        if node.kind != "file":
            raise FSError(f"not a file: {path}")
        return node.content

    def ls(self, path: str = "/") -> list[Node]:
        self.init()
        parts = split_path(path)
        node = self._read_node(parts)
        if node.kind != "dir":
            return [node]
        children = []
        for child in sorted(self._node_dir(parts).iterdir()):
            if not child.is_dir() or not (child / "meta.json").is_file():
                continue
            children.append(self._read_node(parts + [child.name]))
        return children

    def tree(self, path: str = "/") -> list[str]:
        self.init()
        lines: list[str] = []

        def walk(parts: list[str], prefix: str, connector: str) -> None:
            node = self._read_node(parts)
            if not parts:
                lines.append("/")
            else:
                label = parts[-1] + ("/" if node.kind == "dir" else f"  [{node.role} {node.tokens}t]")
                lines.append(f"{prefix}{connector}{label}")
            if node.kind != "dir":
                return
            kids = list(self.ls(node.path))
            child_prefix = "" if not parts else prefix + ("    " if connector == "`-- " else "|   ")
            for index, child in enumerate(kids):
                last = index == len(kids) - 1
                walk(list(child.rel.parts), child_prefix, "`-- " if last else "|-- ")

        walk(split_path(path), "", "")
        return lines

    def rm(self, path: str) -> None:
        self.init()
        parts = split_path(path)
        if not parts:
            raise FSError("cannot remove root")
        node = self._read_node(parts)
        if node.readonly or node.pinned:
            raise FSError(f"refusing to remove pinned or readonly path: {path}")
        shutil.rmtree(self._node_dir(parts))

    def append_turn(self, role: str, content: str) -> str:
        if role not in ("user", "assistant"):
            raise FSError(f"bad role: {role}")
        self.init()
        existing = [n for n in self._files() if n.path.startswith("/history/")]
        number = 1 + max((int(n.rel.parts[1].split(".")[0]) for n in existing if len(n.rel.parts) > 1), default=0)
        path = f"/history/{number:04d}.{role}"
        self.write(path, content, role=role)
        return path

    def _files(self) -> list[Node]:
        found: list[Node] = []

        def walk(parts: list[str]) -> None:
            node = self._read_node(parts)
            if node.kind == "file":
                found.append(node)
                return
            for child in self.ls(node.path):
                walk(list(child.rel.parts))

        walk([])
        return found

    def assemble(self, reply_reserve: int = REPLY_RESERVE) -> dict:
        """Build a chat body. Drop oldest unpinned history until the budget fits."""
        self.init()
        budget = CONTEXT - reply_reserve
        system_files = [n for n in self._files() if n.role == "system" and n.content.strip()]
        history = [n for n in self._files() if n.path.startswith("/history/") and n.content.strip()]
        history.sort(key=lambda n: n.path)
        current = self._read_node(split_path("/user/current"))
        system_text = "\n".join(n.content.strip() for n in system_files)
        overhead = 8
        used = estimate_tokens(system_text) + overhead
        if current.content.strip():
            used += estimate_tokens(current.content) + overhead
        kept: list[Node] = []
        for node in reversed(history):
            cost = estimate_tokens(node.content) + overhead
            if used + cost > budget:
                continue
            kept.append(node)
            used += cost
        kept.reverse()
        messages = []
        if system_text:
            messages.append({"role": "system", "content": system_text})
        for node in kept:
            messages.append({"role": node.role, "content": node.content})
        if current.content.strip():
            messages.append({"role": "user", "content": current.content})
        dropped = len(history) - len(kept)
        return {
            "model": MODEL,
            "messages": messages,
            "stream": False,
            "keep_alive": KEEP_ALIVE,
            "options": {"num_ctx": CONTEXT},
            "budget": {"context": CONTEXT, "used": used, "reserve": reply_reserve, "dropped_history": dropped},
        }

    def send(self) -> dict:
        available = _available_ram()
        if available < DISK_BYTES and not _model_loaded():
            raise FSError(f"available RAM {available} is below dolphin-local on-disk size")
        body = self.assemble()
        payload = {k: body[k] for k in ("model", "messages", "stream", "keep_alive", "options")}
        req = urllib.request.Request(
            ENDPOINT,
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                data = json.loads(resp.read().decode())
        except urllib.error.URLError as exc:
            raise FSError(f"ollama chat failed: {exc}") from exc
        reply = (data.get("message") or {}).get("content", "")
        if reply:
            self.append_turn("user", self.read("/user/current"))
            self.append_turn("assistant", reply)
            self.write("/user/current", "")
        data["budget"] = body["budget"]
        return data


def _available_ram() -> int:
    text = subprocess.check_output(["free", "-b"], text=True)
    return int([line.split()[6] for line in text.splitlines() if line.startswith("Mem:")][0])


def _model_loaded() -> bool:
    return "dolphin-local" in subprocess.check_output(["ollama", "ps"], text=True)


def _print_assemble(fs: PromptFS) -> None:
    body = fs.assemble()
    print(json.dumps(body["budget"]))
    for message in body["messages"]:
        preview = message["content"].replace("\n", " ")
        if len(preview) > 80:
            preview = preview[:77] + "..."
        print(f"{message['role']}: {preview}")


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Filesystem of prompt sections for dolphin-local")
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init")
    sub.add_parser("tree")
    ls = sub.add_parser("ls")
    ls.add_argument("path", nargs="?", default="/")
    cat = sub.add_parser("cat")
    cat.add_argument("path")
    write = sub.add_parser("write")
    write.add_argument("path")
    write.add_argument("content")
    write.add_argument("--role")
    mkdir = sub.add_parser("mkdir")
    mkdir.add_argument("path")
    rm = sub.add_parser("rm")
    rm.add_argument("path")
    turn = sub.add_parser("turn")
    turn.add_argument("role", choices=("user", "assistant"))
    turn.add_argument("content")
    sub.add_parser("assemble")
    sub.add_parser("send")
    args = parser.parse_args(list(argv) if argv is not None else None)
    fs = PromptFS(args.root)
    try:
        if args.cmd == "init":
            fs.init()
            print(fs.root)
        elif args.cmd == "tree":
            print("\n".join(fs.tree()))
        elif args.cmd == "ls":
            for node in fs.ls(args.path):
                print(f"{node.kind:4} {node.path}")
        elif args.cmd == "cat":
            print(fs.read(args.path), end="" if fs.read(args.path).endswith("\n") else "\n")
        elif args.cmd == "write":
            node = fs.write(args.path, args.content, role=args.role)
            print(f"wrote {node.path} {node.tokens}t")
        elif args.cmd == "mkdir":
            fs.mkdir(args.path)
            print(args.path)
        elif args.cmd == "rm":
            fs.rm(args.path)
            print(f"removed {args.path}")
        elif args.cmd == "turn":
            print(fs.append_turn(args.role, args.content))
        elif args.cmd == "assemble":
            _print_assemble(fs)
        elif args.cmd == "send":
            data = fs.send()
            print((data.get("message") or {}).get("content", ""))
            print(json.dumps(data.get("budget")))
    except FSError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
