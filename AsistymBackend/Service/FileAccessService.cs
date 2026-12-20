using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public class FileAccessService(AsistymDbContext db)
{
    public async Task<bool> SetClientAccessAsync(int fileId, int clientId, bool canDownload, CancellationToken cancellationToken)
    {
        var fileExists = await db.StoredFiles.AnyAsync(file => file.Id == fileId && file.Status == StoredFileStatus.Ready, cancellationToken);
        var clientExists = await db.Users.AnyAsync(user => user.Id == clientId && user.Role == "Client", cancellationToken);

        if (!fileExists || !clientExists)
        {
            return false;
        }

        var access = await db.StoredFileAccess.SingleOrDefaultAsync(
            entry => entry.StoredFileId == fileId && entry.ClientId == clientId, cancellationToken);

        if (access is null)
        {
            access = new StoredFileAccess { StoredFileId = fileId, ClientId = clientId };
            db.StoredFileAccess.Add(access);
        }

        access.CanDownload = canDownload;
        await db.SaveChangesAsync(cancellationToken);

        return true;
    }

    public async Task RevokeClientAccessAsync(int fileId, int clientId, CancellationToken cancellationToken)
    {
        var access = await db.StoredFileAccess.SingleOrDefaultAsync(
            entry => entry.StoredFileId == fileId && entry.ClientId == clientId, cancellationToken);

        if (access is null)
        {
            return;
        }

        db.StoredFileAccess.Remove(access);
        await db.SaveChangesAsync(cancellationToken);
    }

    public Task<StoredFile?> FindForClientAsync(int fileId, int clientId, bool download, CancellationToken cancellationToken)
    {
        return db.StoredFiles.AsNoTracking()
            .Where(file => file.Id == fileId && file.Status == StoredFileStatus.Ready)
            .Where(file => file.Access.Any(access => access.ClientId == clientId && (!download || access.CanDownload)))
            .SingleOrDefaultAsync(cancellationToken);
    }

    public Task<List<StoredFileAccess>> ListForClientAsync(int clientId, CancellationToken cancellationToken)
    {
        return db.StoredFileAccess.AsNoTracking()
            .Include(access => access.StoredFile)
            .ThenInclude(file => file.TaskLinks)
            .ThenInclude(link => link.ClientTask)
            .Where(access => access.ClientId == clientId && access.StoredFile.Status == StoredFileStatus.Ready)
            .OrderByDescending(access => access.StoredFile.CreatedAt)
            .ToListAsync(cancellationToken);
    }
}
