/**
 * A page past its welcome (src/web/first-steps.ts): the pictures and the film show a session at work, not a first
 * visit. Given to addInitScript, before the page loads.
 */
export function welcomed(): void {
  try {
    localStorage.setItem("sideco.welcomed", "1");
  } catch {
    // about:blank, before a stage is written, keeps no storage.
  }
}
