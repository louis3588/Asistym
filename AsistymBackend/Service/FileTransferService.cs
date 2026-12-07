using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public class FileTransferService(AsistymDbContext db, IFileQuotaService quota, IFileStore store, TimeProvider? timeProvider = null)
{
    public async Task<StoredFile?> UploadAsync(string displayName, string contentType, Stream contents,
        long sizeBytes, CancellationToken cancellationToken, string? originalFileName = null)
    {
        var safeFileName = Path.GetFileName((originalFileName ?? displayName).Replace('\\', '/'));
        if (string.IsNullOrWhiteSpace(safeFileName) || safeFileName.Length > 255 || safeFileName.Any(char.IsControl))
        {
            throw new ArgumentException("Invalid original file name.");
        }

        if (!contents.CanSeek || contents.Length - contents.Position != sizeBytes)
        {
            throw new ArgumentException("The upload length does not match the received file.");
        }

        var file = await quota.ReserveAsync(displayName, contentType, sizeBytes, cancellationToken);

        if (file is null)
        {
            return null;
        }

        file.OriginalFileName = safeFileName;
        await db.SaveChangesAsync(cancellationToken);

        // Preserve the reservation on every failure: the remote write may have
        // succeeded even when its response was lost.
        await store.UploadAsync(file.ObjectKey, contents, contentType, cancellationToken);

        if (contents.Position != contents.Length)
        {
            throw new InvalidOperationException("The upload did not consume the complete file.");
        }

        if (file.UploadLeaseId is null || file.UploadLeaseExpiresAt is null ||
            file.UploadLeaseExpiresAt <= (timeProvider ?? TimeProvider.System).GetUtcNow().UtcDateTime)
        {
            throw new InvalidOperationException("The upload lease has expired and requires recovery.");
        }

        file.Status = StoredFileStatus.Ready;
        file.UploadLeaseId = null;
        file.UploadLeaseExpiresAt = null;
        await db.SaveChangesAsync(cancellationToken);

        return file;
    }

    public async Task<bool> DeleteAsync(int fileId, CancellationToken cancellationToken)
    {
        var file = await db.StoredFiles.SingleOrDefaultAsync(entry => entry.Id == fileId, cancellationToken);

        if (file is null || (file.Status != StoredFileStatus.Ready && file.Status != StoredFileStatus.Deleting))
        {
            return false;
        }

        file.Status = StoredFileStatus.Deleting;
        await db.SaveChangesAsync(cancellationToken);

        // The scheduled recovery job performs the remote deletion. The record
        // continues to count towards quota until that deletion has succeeded.
        return true;
    }
}
