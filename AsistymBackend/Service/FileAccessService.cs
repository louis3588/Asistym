using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public class FileAccessService(AsistymDbContext db)
{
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
            .Where(access => access.ClientId == clientId && access.StoredFile.Status == StoredFileStatus.Ready)
            .OrderByDescending(access => access.StoredFile.CreatedAt)
            .ToListAsync(cancellationToken);
    }
}
