// UserPromptSubmit hook: silent (no tokens) until the session's context passes
// the limit, then one short note, repeated only after each further 50k tokens.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const LIMIT = 200_000;
const STEP = 50_000;
const TAIL_BYTES = 4_000_000;

try {
  const { session_id, transcript_path } = JSON.parse(
    fs.readFileSync(0, "utf8"),
  );
  const file = fs.openSync(transcript_path, "r");
  const { size } = fs.fstatSync(file);
  const tail = Buffer.alloc(Math.min(size, TAIL_BYTES));
  fs.readSync(file, tail, 0, tail.length, size - tail.length);
  fs.closeSync(file);

  let context = 0;
  for (const line of tail.toString("utf8").split("\n").reverse()) {
    if (!line.includes('"usage"')) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const usage = entry.message?.usage;
    if (entry.type !== "assistant" || entry.isSidechain || !usage) continue;
    context =
      (usage.input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0) +
      (usage.cache_creation_input_tokens ?? 0);
    if (context > 0) break;
  }

  if (context >= LIMIT) {
    const level = Math.floor((context - LIMIT) / STEP);
    const id = String(session_id).replace(/[^\w-]/g, "");
    // Fails if this level was already announced, so the note appears once.
    fs.writeFileSync(path.join(os.tmpdir(), `light-run-${id}-${level}`), "", {
      flag: "wx",
    });
    console.log(
      `light-run: this session rereads about ${Math.round(context / 1000)}k tokens on every step (limit ${LIMIT / 1000}k). Follow "Switch" in the light-run skill at the next finished task.`,
    );
  }
} catch {
  // Never block a prompt.
}
