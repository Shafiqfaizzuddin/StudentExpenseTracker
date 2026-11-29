import 'dotenv/config';
import { spawn, type ChildProcess } from 'node:child_process';

const baseUrl = process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434';
const model = process.env.OLLAMA_VISION_MODEL?.trim() || 'qwen2.5vl:3b';
const ollamaUrl = new URL(baseUrl);
const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(ollamaUrl.hostname);
let ollama: ChildProcess | undefined;
let app: ChildProcess | undefined;
let stopping = false;

async function getModels(): Promise<string[] | null> {
  try {
    const response = await fetch(new URL('/api/tags', ollamaUrl), {
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return null;
    const data = await response.json() as { models?: Array<{ name?: string; model?: string }> };
    return (data.models ?? []).flatMap((entry) => [entry.name, entry.model].filter((name): name is string => Boolean(name)));
  } catch {
    return null;
  }
}

function stop(exitCode = 0): void {
  if (stopping) return;
  stopping = true;
  app?.kill();
  ollama?.kill();
  process.exitCode = exitCode;
  // On Windows a child may remain open after a terminal interrupt.
  setTimeout(() => process.exit(exitCode), 500).unref();
}

process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

async function main(): Promise<void> {
  let models = await getModels();
  if (models === null) {
    if (!isLocal) throw new Error(`Ollama is unavailable at ${ollamaUrl.origin}. Check OLLAMA_BASE_URL.`);
    console.log(`Starting Ollama at ${ollamaUrl.origin}...`);
    ollama = spawn('ollama', ['serve'], {
      stdio: 'inherit',
      windowsHide: true,
      env: { ...process.env, OLLAMA_HOST: ollamaUrl.host },
    });
    let launchError: Error | undefined;
    ollama.on('error', (error) => { launchError = error; });
    for (let attempt = 0; attempt < 30 && models === null; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (launchError) throw new Error(`Could not start Ollama: ${launchError.message}. Install Ollama or set OLLAMA_BASE_URL.`);
      if (ollama.exitCode !== null) throw new Error(`Ollama stopped before becoming ready (exit ${ollama.exitCode}).`);
      models = await getModels();
    }
    if (models === null) throw new Error(`Ollama did not become ready at ${ollamaUrl.origin}.`);
  } else {
    console.log(`Using Ollama at ${ollamaUrl.origin}.`);
  }

  if (!models.includes(model)) {
    throw new Error(`Vision model ${model} is not installed. Run "ollama pull ${model}", then retry.`);
  }
  console.log(`Vision model ready: ${model}`);
  app = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    stdio: 'inherit',
    windowsHide: true,
    env: process.env,
  });
  app.on('error', (error) => {
    console.error(`Could not start the app: ${error.message}`);
    stop(1);
  });
  app.on('exit', (code) => stop(code ?? 1));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  stop(1);
});
