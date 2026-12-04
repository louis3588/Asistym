using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public class FileQuotaService(AsistymDbContext db, TimeProvider timeProvider) : IFileQuotaService
{
    public const long LimitBytes = 9_500_000_000;

    // All upload reservations must acquire this transaction-scoped lock before
    // calculating usage. Pending and deleting objects remain counted until their
    // absence from object storage has been confirmed.
    private const long QuotaLock = 4_713_940_021;

    public async Task<StoredFile?> ReserveAsync(string displayName, string contentType, long sizeBytes, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(displayName) || displayName.Length > 255 ||
            string.IsNullOrWhiteSpace(contentType) || contentType.Length > 128 ||
            sizeBytes <= 0 || sizeBytes > LimitBytes)
        {
            throw new ArgumentException("Invalid file metadata.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({QuotaLock})", cancellationToken);

        var usedBytes = await db.StoredFiles.SumAsync(file => (long?)file.SizeBytes, cancellationToken) ?? 0;

        if (!CanReserve(usedBytes, sizeBytes))
        {
            await transaction.RollbackAsync(cancellationToken);
            return null;
        }

        var storedFile = new StoredFile
        {
            ObjectKey = $"files/{Guid.NewGuid():N}",
            DisplayName = displayName.Trim(),
            ContentType = contentType,
            SizeBytes = sizeBytes,
            CreatedAt = timeProvider.GetUtcNow().UtcDateTime,
            Status = StoredFileStatus.Pending
        };

        db.StoredFiles.Add(storedFile);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return storedFile;
    }

    public static bool CanReserve(long usedBytes, long requestedBytes)
    {
        return usedBytes >= 0 && requestedBytes > 0 &&
               requestedBytes <= LimitBytes && usedBytes <= LimitBytes - requestedBytes;
    }
}
