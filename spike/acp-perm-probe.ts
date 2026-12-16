import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const cwd = mkdtempSync(join(tmpdir(), "acp-perm-"));
const log = (...a: any[]) => console.log(new Date().toISOString().slice(11, 23), ...a);
const proc = Bun.spawn(["opencode", "acp"], { cwd, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
let buf = ""; let nextId = 1;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void; method: string }>();
function send(msg: any) { proc.stdin.write(JSON.stringify(msg) + "\n"); }
function request(method: string, params: any, timeoutMs = 120000): Promise<any> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, method });
    send({ jsonrpc: "2.0", id, method, params });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("timeout " + method)); } }, timeoutMs);
  });
}
const notify = (method: string, params: any) => send({ jsonrpc: "2.0", method, params });
(async () => {
  const r = proc.stdout.getReader(); const dec = new TextDecoder();
  while (true) {
    const { value, done } = await r.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      let m: any; try { m = JSON.parse(line); } catch { continue; }
      if (m.id !== undefined && pending.has(m.id)) {
        const p = pending.get(m.id)!; pending.delete(m.id);
        log("RESPONSE", p.method, JSON.stringify(m).slice(0, 600)); p.resolve(m);
      } else if (m.id !== undefined && m.method) {
        log("AGENT REQUEST", m.method, "id=" + m.id, JSON.stringify(m.params).slice(0, 2500));
        if (m.method === "session/request_permission") {
          const opts = m.params?.options ?? [];
          const pick = opts.find((o: any) => o.kind === "allow_once") ?? opts[0];
          log("PERMISSION PICK", pick?.optionId, "of", opts.map((o: any) => o.kind + ":" + o.optionId).join(","));
          send({ jsonrpc: "2.0", id: m.id, result: { outcome: { outcome: "selected", optionId: pick.optionId } } });
        } else { send({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "not supported" } }); }
      } else if (m.method) {
        const u = m.params?.update;
        if (u) log("UPD", u.sessionUpdate, JSON.stringify(u).slice(0, 260));
        else log("NOTIFY", m.method, JSON.stringify(m.params).slice(0, 200));
      }
    }
  }
})();
// silence stderr
(async () => { const er = proc.stderr.getReader(); while (true) { const { done } = await er.read(); if (done) break; } })();
try {
  await request("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: "probe", version: "0.1.0" } });
  const s = await request("session/new", { cwd, mcpServers: [] });
  const sid = s.result.sessionId;
  log("SESSION", sid, "FULL CONFIG", JSON.stringify(s.result.configOptions));
  // permission test with bash
  const p1 = await request("session/prompt", { sessionId: sid, prompt: [{ type: "text", text: "Use the bash tool to create a file named created.txt with content hello, then tell me when done in one short sentence." }] }, 120000);
  log("P1", JSON.stringify(p1.result), "files:", readdirSync(cwd).join(","));
  // cancel test using notification
  const p2 = request("session/prompt", { sessionId: sid, prompt: [{ type: "text", text: "Write a very long detailed essay (at least 1200 words) about the history of tea, in English." }] }, 120000);
  await new Promise(r => setTimeout(r, 1200));
  log("SENDING CANCEL NOTIFICATION");
  notify("session/cancel", { sessionId: sid });
  const r2 = await p2.catch((e) => ({ error: e.message }));
  log("P2", JSON.stringify(r2).slice(0, 500));
  // set model test
  try { const sc = await request("session/set_config_option", { sessionId: sid, configId: "model", value: "opencode/big-pickle" }); log("SET MODEL", JSON.stringify(sc).slice(0, 300)); } catch (e) { log("SET MODEL ERR", e); }
} catch (e) { log("ERR", e); }
finally { await new Promise(r => setTimeout(r, 300)); proc.kill(); process.exit(0); }
