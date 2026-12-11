export async function runScheduledRecovery(env, ctx) {
  if (env.R2_ENABLED !== "true") return;
  if (!env.R2_RECOVERY_SECRET) throw new Error("File recovery secret is missing.");

  const request = new Request("https://internal/internal/file-recovery", {
    method: "POST",
    headers: { "X-Asistym-Recovery-Secret": env.R2_RECOVERY_SECRET },
  });
  const response = await ctx.exports.BackendContainer.getByName("backend").fetch(request);
  if (response.status === 409) {
    console.log("File recovery skipped: another run is active.");
    return;
  }
  if (!response.ok) throw new Error(`File recovery failed with status ${response.status}.`);
  console.log("Scheduled file recovery completed.");
}
