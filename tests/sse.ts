/** Server-Sent Events, as a test reads them off a response of the companion. */

/** Reads Server-Sent Events frames off a response, one at a time. */
export function frames(response: Response): {
  next(): Promise<{ id?: string; event?: string; data: unknown }>;
  close(): Promise<void>;
} {
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  return {
    async next() {
      for (;;) {
        const end = buffer.indexOf("\n\n");
        if (end !== -1) {
          const raw = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const field = (name: string): string | undefined =>
            new RegExp(`^${name}: (.*)$`, "m").exec(raw)?.[1];
          return { id: field("id"), event: field("event"), data: JSON.parse(field("data") ?? "null") };
        }
        const chunk = await reader.read();
        if (chunk.done) throw new Error("the stream ended");
        buffer += decoder.decode(chunk.value, { stream: true });
      }
    },
    close: () => reader.cancel(),
  };
}
