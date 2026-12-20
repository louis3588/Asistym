export async function runScheduledMaintenance(env, ctx) {
  if (!env.MAINTENANCE_SECRET) throw new Error("Maintenance secret is missing.");

  const request = new Request("https://internal/internal/data-retention", {
    method: "POST",
    headers: { "X-Asistym-Maintenance-Secret": env.MAINTENANCE_SECRET },
  });
  const response = await ctx.exports.BackendContainer.getByName("backend").fetch(request);
  if (response.status === 409) {
    console.log("Data retention skipped: another run is active.");
  } else if (!response.ok) {
    throw new Error(`Data retention failed with status ${response.status}.`);
  } else {
    console.log("Scheduled data retention completed.");
  }

  const namespace = ctx.exports?.JenkinsDeliveryGuard;
  if (!namespace) return;
  const guard = namespace.getByName("github-workflow");
  const cleanupResponse = await guard.fetch(new Request("https://delivery-guard.invalid", {
    method: "POST",
    body: JSON.stringify({ operation: "cleanup" }),
  }));
  if (!cleanupResponse.ok) throw new Error(`Jenkins delivery cleanup failed with status ${cleanupResponse.status}.`);
  console.log("Scheduled Jenkins delivery cleanup completed.");
}
