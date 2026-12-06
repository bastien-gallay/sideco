/**
 * `sideco serve`: the companion in the foreground, as the daemon runs it, or a
 * container (T496). Where it listens, how long it idles, and whether it is the
 * demo (T497) come from its flags and settings.
 */
import type { Locale } from "../domain/i18n.ts";
import { DEFAULT_PORT, IDLE_GRACE_MS, start } from "../server/start.ts";
import { type Args, UsageError } from "./argv.ts";
import { openBrowser } from "./browser.ts";
import { initRoot } from "./client.ts";
import { readSetting } from "./setting.ts";

const setting = (name: string): string | undefined => readSetting(name, process.env);

/** Serves the project at `given` until a signal or `sideco stop`. */
export async function serveForeground(given: string, args: Args, locale: Locale): Promise<number> {
  const root = initRoot(given);
  const port = Number(args.flags.get("port") ?? setting("SIDECO_PORT") ?? DEFAULT_PORT);
  const graceMs = idleGraceMs();
  // As share's: `sideco serve --demo HOST`; a container says it once, in SIDECO_DEMO_HOST (T497).
  const demo = args.flags.has("demo") ? args.positional[0] : setting("SIDECO_DEMO_HOST");
  if (args.flags.has("demo") && demo === undefined)
    throw new UsageError("serve --demo needs the demo's host");
  const running = await start(root, port, {
    show: openBrowser,
    // The system's opener, never $BROWSER: the file opens in the app it belongs to.
    openFile: (path) => openBrowser(path, ""),
    locale,
    idle: graceMs === undefined ? undefined : { graceMs, onIdle: () => stop() },
    onEmpty: () => stop(),
    hostname: setting("SIDECO_HOST"),
    demo,
  });
  console.log(`sideco is serving ${root}\n  ${running.url}`);
  if (demo)
    console.log(
      `  as a demo at https://${demo}${new URL(running.url).pathname}/: anyone writes, nobody hands over to Claude`,
    );
  const stop = (): void => {
    running.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  await new Promise(() => {});
  return 0;
}

/**
 * How long the companion stays once no page, no session uses it: SIDECO_IDLE_MS,
 * or five minutes. `off` keeps it running until `sideco stop`.
 */
function idleGraceMs(): number | undefined {
  const asked = setting("SIDECO_IDLE_MS");
  if (asked === "off") return undefined;
  const ms = Number(asked);
  return asked !== undefined && Number.isFinite(ms) && ms > 0 ? ms : IDLE_GRACE_MS;
}
