import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cwd = mkdtempSync(join(tmpdir(), "acp-probe-"));
const proc = Bun.spawn(["opencode", "acp"], {
  cwd,
  stdin: "pipe",
  stdout: "pipe",
  stderr: "pipe",
});
let buf = "";
let nextId = 1;
const pending = new Map<number, (v: any) => void>();

function send(msg: any) {
  const line = JSON.stringify(msg) + "\n";
  console.error(">>", line.slice(0, 300));
  proc.stdin.write(line);
  proc.stdin.flush?.();
}
function request(method: string, params: any): Promise<any> {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    send({ jsonrpc: "2.0", id, method, params });
  });
}

const decoder = new TextDecoder();
(async () => {
  const reader = proc.stdout.getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      console.error("<<", line.slice(0, 500));
      try {
        const msg = JSON.parse(line);
        if (msg.id !== undefined && pending.has(msg.id)) {
          pending.get(msg.id)!(msg);
          pending.delete(msg.id);
        }
        if (msg.method === "session/request_permission") {
          // auto-select first option for probe
          const opt = msg.params?.options?.[0];
          send({ jsonrpc: "2.0", id: msg.id, result: { outcome: { outcome: "selected", optionId: opt?.optionId ?? "allow" } } });
        }
      } catch (e) { console.error("parse err", e, line.slice(0, 100)); }
    }
  }
})();
(async () => {
  const errReader = proc.stderr.getReader();
  const dec = new TextDecoder();
  while (true) {
    const { value, done } = await errReader.read();
    if (done) break;
    console.error("stderr:", dec.decode(value));
  }
})();

setTimeout(async () => {
  try {
    const init = await Promise.race([
      request("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: true }, clientInfo: { name: "acp-probe", version: "0.1.0" } }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("init timeout")), 15000)),
    ]);
    console.log("INIT:", JSON.stringify(init));
    const sess = await Promise.race([
      request("session/new", { cwd, mcpServers: [] }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("session/new timeout")), 30000)),
    ]);
    console.log("SESSION:", JSON.stringify(sess));
    const sessionId = sess.result?.sessionId;
    if (!sessionId) { proc.kill(); process.exit(1); }
    const prompt = request("session/prompt", { sessionId, prompt: [{ type: "text", text: "Reply with exactly: hello from acp probe" }] });
    const res = await Promise.race([prompt, new Promise((_, rej) => setTimeout(() => rej(new Error("prompt timeout")), 120000))]);
    console.log("PROMPT:", JSON.stringify(res));
  } catch (e) {
    console.error("ERROR:", e);
  } finally {
    await new Promise(r => setTimeout(r, 1000));
    proc.kill();
    process.exit(0);
  }
}, 500);
