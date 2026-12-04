using AsistymBackend.Models;

namespace AsistymBackend.Service;

public interface IFileQuotaService
{
    Task<StoredFile?> ReserveAsync(string displayName, string contentType, long sizeBytes, CancellationToken cancellationToken);
}
