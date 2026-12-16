import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cwd = mkdtempSync(join(tmpdir(), "acp-full-"));
writeFileSync(join(cwd, "hello.txt"), "hello world\n");
const log = (...a: any[]) => console.log(new Date().toISOString().slice(11, 23), ...a);
const proc = Bun.spawn(["opencode", "acp"], { cwd, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
let buf = ""; let nextId = 1;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void; method: string }>();
let permissionCount = 0;

function send(msg: any) { proc.stdin.write(JSON.stringify(msg) + "\n"); }
function request(method: string, params: any, timeoutMs = 30000): Promise<any> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, method });
    send({ jsonrpc: "2.0", id, method, params });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("timeout " + method)); } }, timeoutMs);
  });
}
function respond(id: any, result: any) { send({ jsonrpc: "2.0", id, result }); }
function respondError(id: any, code: number, message: string) { send({ jsonrpc: "2.0", id, error: { code, message } }); }

(async () => {
  const r = proc.stdout.getReader(); const dec = new TextDecoder();
  while (true) {
    const { value, done } = await r.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      let m: any;
      try { m = JSON.parse(line); } catch { log("RAW NON-JSON", line.slice(0, 200)); continue; }
      if (m.id !== undefined && pending.has(m.id)) {
        const p = pending.get(m.id)!; pending.delete(m.id);
        log("RESPONSE", p.method, "id=" + m.id, JSON.stringify(m).slice(0, 4000));
        p.resolve(m);
      } else if (m.id !== undefined && m.method) {
        log("AGENT REQUEST", m.method, "id=" + m.id, JSON.stringify(m.params).slice(0, 1500));
        if (m.method === "session/request_permission") {
          permissionCount++;
          const opts = m.params?.options ?? [];
          const allow = opts.find((o: any) => o.kind === "allow_once") ?? opts[0];
          log("PERMISSION OPTIONS", JSON.stringify(opts));
          respond(m.id, { outcome: { outcome: "selected", optionId: allow.optionId } });
        } else if (m.method === "fs/read_text_file") {
          respondError(m.id, -32601, "not supported in probe");
        } else if (m.method === "fs/write_text_file") {
          respondError(m.id, -32601, "not supported in probe");
        } else if (m.method === "session/update") {
          // notification as request? respond anyway
          respond(m.id, {});
        } else {
          respondError(m.id, -32601, "method not found");
        }
      } else if (m.method) {
        const u = m.params?.update;
        const summary = u ? { sessionUpdate: u.sessionUpdate, keys: Object.keys(u), preview: JSON.stringify(u).slice(0, 700) } : { params: JSON.stringify(m.params).slice(0, 500) };
        log("NOTIFICATION", m.method, JSON.stringify(summary));
      } else {
        log("OTHER", JSON.stringify(m).slice(0, 1000));
      }
    }
  }
  log("STDOUT CLOSED");
})();
(async () => {
  const er = proc.stderr.getReader(); const dec = new TextDecoder();
  while (true) { const { value, done } = await er.read(); if (done) break; process.stderr.write("[stderr] " + dec.decode(value)); }
})();

try {
  const init = await request("initialize", {
    protocolVersion: 1,
    clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    clientInfo: { name: "openbot-mobile-probe", version: "0.1.0" },
  });
  log("INIT RESULT", JSON.stringify(init.result));
  if (!init.result) { proc.kill(); process.exit(1); }
  const s = await request("session/new", { cwd, mcpServers: [] });
  const sid = s.result.sessionId;
  log("NEW SESSION", sid, "configOptions:", JSON.stringify(s.result.configOptions?.map((c: any) => ({ id: c.id, currentValue: c.currentValue, options: c.options?.map((o: any) => o.value) }))));
  const prompt1 = await request("session/prompt", {
    sessionId: sid,
    prompt: [{ type: "text", text: "List the files in the current directory using your tools, then reply with one short sentence." }],
  }, 120000);
  log("PROMPT1 STOP REASON", prompt1.result?.stopReason, "permissions:", permissionCount);
  // session/load check
  const load = await request("session/load", { sessionId: sid, cwd, mcpServers: [] });
  log("LOAD RESULT", JSON.stringify(load).slice(0, 500));
  // session/list
  const list = await request("session/list", {});
  log("LIST RESULT", JSON.stringify(list).slice(0, 1000));
  // cancel test on second prompt
  try {
    const p2 = request("session/prompt", { sessionId: sid, prompt: [{ type: "text", text: "Count from 1 to 500 slowly, one number per line." }] }, 60000);
    await new Promise(r => setTimeout(r, 1500));
    const cancel = await request("session/cancel", { sessionId: sid });
    log("CANCEL RESULT", JSON.stringify(cancel));
    const r2 = await p2.catch((e) => ({ error: e.message }));
    log("PROMPT2 RESULT", JSON.stringify(r2).slice(0, 400));
  } catch (e) { log("CANCEL TEST ERR", e); }
} catch (e) { log("ERROR", e); }
finally { await new Promise(r => setTimeout(r, 500)); proc.kill(); process.exit(0); }
