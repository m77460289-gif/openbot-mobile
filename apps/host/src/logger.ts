export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ***'],
  [/([?&](?:token|password|secret|key)=)[^&\s]+/gi, '$1***'],
  [
    /("(?:token|password|secret|apiKey|api_key|authorization)"\s*:\s*")[^"]*(")/gi,
    '$1***$2',
  ],
];

export function redactSecrets(input: string, secrets: Array<string | null | undefined> = []): string {
  let out = input;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      out = out.split(secret).join('***');
    }
  }
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export class Logger {
  private readonly secrets: Array<string | null | undefined>;
  private level: LogLevel;

  constructor(options: { level?: LogLevel; secrets?: Array<string | null | undefined> } = {}) {
    const envLevel = process.env.OPENBOT_LOG_LEVEL as LogLevel | undefined;
    this.level = options.level ?? (envLevel && envLevel in LEVEL_WEIGHT ? envLevel : 'info');
    this.secrets = options.secrets ?? [];
  }

  addSecret(secret: string | null | undefined): void {
    this.secrets.push(secret);
  }

  setLevel(level: LogLevel): void {
    this.level = level;
  }

  child(scope: string): Logger {
    const parent = this;
    return {
      debug: (msg, meta) => parent.write('debug', scope, msg, meta),
      info: (msg, meta) => parent.write('info', scope, msg, meta),
      warn: (msg, meta) => parent.write('warn', scope, msg, meta),
      error: (msg, meta) => parent.write('error', scope, msg, meta),
      child: (sub: string) => parent.child(`${scope}:${sub}`),
      addSecret: (s) => parent.addSecret(s),
      setLevel: (l) => parent.setLevel(l),
    } as Logger;
  }

  debug(msg: string, meta?: unknown): void {
    this.write('debug', 'host', msg, meta);
  }
  info(msg: string, meta?: unknown): void {
    this.write('info', 'host', msg, meta);
  }
  warn(msg: string, meta?: unknown): void {
    this.write('warn', 'host', msg, meta);
  }
  error(msg: string, meta?: unknown): void {
    this.write('error', 'host', msg, meta);
  }

  private write(level: Exclude<LogLevel, 'silent'>, scope: string, msg: string, meta?: unknown): void {
    if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[this.level]) return;
    const ts = new Date().toISOString();
    let line = `${ts} ${level.toUpperCase().padEnd(5)} [${scope}] ${msg}`;
    if (meta !== undefined) {
      let metaText: string;
      if (meta instanceof Error) {
        metaText = meta.stack || meta.message;
      } else if (typeof meta === 'string') {
        metaText = meta;
      } else {
        try {
          metaText = JSON.stringify(meta);
        } catch {
          metaText = String(meta);
        }
      }
      if (metaText) line += ` ${metaText}`;
    }
    line = redactSecrets(line, this.secrets);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  }
}
