import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const cwd = mkdtempSync(join(tmpdir(), "acp-probe-"));
const proc = Bun.spawn(["opencode", "acp"], { cwd, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
let buf = ""; let nextId = 1; const pending = new Map<number, (v: any) => void>();
function send(msg: any) { proc.stdin.write(JSON.stringify(msg) + "\n"); }
function request(method: string, params: any): Promise<any> {
  const id = nextId++; return new Promise((resolve, reject) => {
    pending.set(id, resolve);
    send({ jsonrpc: "2.0", id, method, params });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("timeout " + method)); } }, 15000);
  });
}
(async () => {
  const r = proc.stdout.getReader(); const dec = new TextDecoder();
  while (true) { const { value, done } = await r.read(); if (done) break; buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      try { const m = JSON.parse(line); if (m.id !== undefined && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); } else if (m.method) console.error("NOTIFY", m.method, JSON.stringify(m.params).slice(0, 200)); } catch {}
    }
  }
})();
try {
  await request("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false }, clientInfo: { name: "probe", version: "0.1.0" } });
  const s = await request("session/new", { cwd, mcpServers: [] });
  const sid = s.result.sessionId;
  console.log("session", sid, "keys", Object.keys(s.result));
  for (const [method, params] of [
    ["session/set_config_option", { sessionId: sid, configId: "effort", value: "low" }],
    ["session/set_mode", { sessionId: sid, modeId: "plan" }],
    ["session/set_config_option", { sessionId: sid, configId: "mode", value: "plan" }],
    ["session/load", { sessionId: sid, cwd, mcpServers: [] }],
  ] as const) {
    try { const res = await request(method, params); console.log(method, "=>", JSON.stringify(res).slice(0, 500)); }
    catch (e) { console.log(method, "ERR", (e as Error).message); }
  }
} catch (e) { console.error("ERR", e); } finally { proc.kill(); process.exit(0); }
