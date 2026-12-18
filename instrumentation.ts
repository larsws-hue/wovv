export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startInboxPolling } = await import("./lib/inbox-poll");
    startInboxPolling();
  }
}
