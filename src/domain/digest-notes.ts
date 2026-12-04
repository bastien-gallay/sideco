/**
 * What the notes give the reader to be told (out of digest-net.ts): a note or a
 * reply, a thread closed or opened again, net of what cancels out before they look.
 */
import type { Entry, On } from "./digest-net.ts";

type NoteEvent = "NoteAdded" | "NoteResolved" | "NoteReopened";

export const NOTES: { [K in NoteEvent]: On<K> } = {
  NoteAdded: (c, e) => {
    c.put("note", e.id, { kind: "noted", id: e.id, text: e.text, target: e.target, thread: e.thread });
    if (!e.thread) return;
    const thread = c.k("thread", e.thread);
    c.replies.set(thread, [...(c.replies.get(thread) ?? []), e.id]);
  },
  NoteResolved: (c, e) => {
    // A thread opened and closed before the reader looked never existed for them, replies included.
    const notes = [e.id, ...(c.replies.get(c.k("thread", e.id)) ?? [])].map((id) => c.k("note", id));
    const told = notes.flatMap((key): [string, Entry][] => {
      const entry = c.entries.get(key);
      return entry ? [[key, entry]] : [];
    });
    if (told[0]?.[0] !== c.k("note", e.id)) {
      c.put("resolve", e.id, { kind: "resolved", id: e.id });
      return;
    }
    for (const [key] of told) c.entries.delete(key);
    c.hushed.set(c.k("thread", e.id), told);
  },
  NoteReopened: (c, e) => {
    // Closed and opened again unseen: nothing changed for the reader, the thread's notes are told as before.
    const hushed = c.hushed.get(c.k("thread", e.id));
    if (hushed) {
      c.hushed.delete(c.k("thread", e.id));
      for (const [key, entry] of hushed) c.entries.set(key, entry);
      return;
    }
    if (!c.entries.delete(c.k("resolve", e.id))) c.put("reopen", e.id, { kind: "reopened", id: e.id });
  },
};
