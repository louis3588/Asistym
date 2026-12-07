using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace AsistymBackend.Service;

public class FileRecoveryService(AsistymDbContext db, IFileStore store)
{
    private const long RecoveryLock = 4_713_940_022;

    public async Task<Guid?> TryClaimExpiredUploadAsync(int fileId, DateTime utcNow, CancellationToken cancellationToken)
    {
        if (utcNow.Kind != DateTimeKind.Utc) throw new ArgumentException("The recovery time must be UTC.");

        var leaseId = Guid.NewGuid();
        var claimed = await db.StoredFiles.Where(file => file.Id == fileId &&
                (file.Status == StoredFileStatus.Pending || file.Status == StoredFileStatus.Recovering) &&
                file.UploadLeaseExpiresAt != null && file.UploadLeaseExpiresAt <= utcNow)
            .ExecuteUpdateAsync(update => update
                .SetProperty(file => file.Status, StoredFileStatus.Recovering)
                .SetProperty(file => file.UploadLeaseId, leaseId)
                .SetProperty(file => file.UploadLeaseExpiresAt, utcNow.AddMinutes(30)), cancellationToken);

        // Claiming alone never releases quota or deletes a remote object.
        return claimed == 1 ? leaseId : null;
    }

    public async Task<int?> RetryPendingDeletionsAsync(CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = transaction.GetDbTransaction();
        command.CommandText = $"SELECT pg_try_advisory_xact_lock({RecoveryLock})";

        if ((bool)(await command.ExecuteScalarAsync(cancellationToken) ?? false) == false)
        {
            return null;
        }

        var files = await db.StoredFiles.Where(file => file.Status == StoredFileStatus.Deleting)
            .OrderBy(file => file.Id).Take(100).ToListAsync(cancellationToken);

        foreach (var file in files)
        {
            await store.DeleteAsync(file.ObjectKey, cancellationToken);
            db.StoredFiles.Remove(file);
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return files.Count;
    }

    public async Task<bool> RetryDeletionAsync(int fileId, CancellationToken cancellationToken)
    {
        var file = await db.StoredFiles.SingleOrDefaultAsync(
            entry => entry.Id == fileId && entry.Status == StoredFileStatus.Deleting, cancellationToken);

        if (file is null)
        {
            return false;
        }

        // DeleteObject is idempotent. Keep the reservation if the request fails
        // because the remote outcome may be unknown.
        await store.DeleteAsync(file.ObjectKey, cancellationToken);
        db.StoredFiles.Remove(file);
        await db.SaveChangesAsync(cancellationToken);

        return true;
    }
}
