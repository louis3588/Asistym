namespace AsistymBackend.Service;

public interface IUploadLeaseHeartbeat
{
    Task MaintainAsync(int fileId, Guid leaseId, CancellationTokenSource uploadCancellation);
}

public sealed class UploadLeaseHeartbeat(IServiceScopeFactory scopeFactory, TimeProvider timeProvider) : IUploadLeaseHeartbeat
{
    public async Task MaintainAsync(int fileId, Guid leaseId, CancellationTokenSource uploadCancellation)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(5), timeProvider);

        try
        {
            while (await timer.WaitForNextTickAsync(uploadCancellation.Token))
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var recovery = scope.ServiceProvider.GetRequiredService<FileRecoveryService>();
                var renewed = await recovery.TryRenewUploadLeaseAsync(fileId, leaseId, timeProvider.GetUtcNow().UtcDateTime, uploadCancellation.Token);

                if (!renewed)
                    throw new InvalidOperationException("The upload lease is no longer owned by this upload.");
            }
        }
        catch (OperationCanceledException) when (uploadCancellation.IsCancellationRequested)
        {
            // The upload has finished or the caller cancelled it.
        }
        catch
        {
            uploadCancellation.Cancel();
            throw;
        }
    }
}
