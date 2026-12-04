using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public class FileTransferService(AsistymDbContext db, IFileQuotaService quota, IFileStore store)
{
    public async Task<StoredFile?> UploadAsync(string displayName, string contentType, Stream contents,
        long sizeBytes, CancellationToken cancellationToken)
    {
        if (!contents.CanSeek || contents.Length - contents.Position != sizeBytes)
        {
            throw new ArgumentException("The upload length does not match the received file.");
        }

        var file = await quota.ReserveAsync(displayName, contentType, sizeBytes, cancellationToken);

        if (file is null)
        {
            return null;
        }

        // Preserve the reservation on every failure: the remote write may have
        // succeeded even when its response was lost.
        await store.UploadAsync(file.ObjectKey, contents, contentType, cancellationToken);

        if (contents.Position != contents.Length)
        {
            throw new InvalidOperationException("The upload did not consume the complete file.");
        }

        file.Status = StoredFileStatus.Ready;
        await db.SaveChangesAsync(cancellationToken);

        return file;
    }

    public async Task<bool> DeleteAsync(int fileId, CancellationToken cancellationToken)
    {
        var file = await db.StoredFiles.SingleOrDefaultAsync(entry => entry.Id == fileId, cancellationToken);

        if (file is null || file.Status == StoredFileStatus.Pending)
        {
            return false;
        }

        file.Status = StoredFileStatus.Deleting;
        await db.SaveChangesAsync(cancellationToken);

        // S3-compatible DeleteObject is idempotent. A failed request keeps the
        // record and its reserved bytes for a later retry.
        await store.DeleteAsync(file.ObjectKey, cancellationToken);

        db.StoredFiles.Remove(file);
        await db.SaveChangesAsync(cancellationToken);

        return true;
    }
}
