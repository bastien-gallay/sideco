/**
 * What the notes give the reader to be told (out of digest-net.ts): a note or a
 * reply, a thread closed or opened again, a note taken back (T453), net of what
 * cancels out before they look.
 */
import type { Entry, On } from "./digest-net.ts";

type NoteEvent = "NoteAdded" | "NoteResolved" | "NoteReopened" | "NoteWithdrawn" | "NoteRestored";

export const NOTES: { [K in NoteEvent]: On<K> } = {
  NoteAdded: (c, e) => {
    const { id, text, target, thread, author } = e;
    c.put("note", id, { kind: "noted", id, text, target, thread, author });
    if (!thread) return;
    const key = c.k("thread", thread);
    c.replies.set(key, [...(c.replies.get(key) ?? []), id]);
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
  // Written and taken back before the reader looked: no news; told before, it is taken back (T453).
  NoteWithdrawn: (c, e) => {
    if (!c.entries.delete(c.k("note", e.id)))
      c.put("withdraw", e.id, { kind: "withdrawn", id: e.id, thread: e.thread });
  },
  NoteRestored: (c, { note }) => {
    if (c.entries.delete(c.k("withdraw", note.id))) return;
    const { id, text, target, thread, author } = note;
    c.put("note", id, { kind: "noted", id, text, target, thread, author });
  },
};
