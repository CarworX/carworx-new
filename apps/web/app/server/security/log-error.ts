/** Error logs name the kind of error only: messages can hold personal data. */
export function logError(error: unknown): void {
  console.error(
    JSON.stringify({
      event: "crash",
      name: error instanceof Error ? error.name : "unknown",
    }),
  );
}
