using AsistymBackend.Models;

namespace AsistymBackend.Service.Interface;

public interface IFileQuotaService
{
    Task<StoredFile?> ReserveAsync(string displayName, string contentType, long sizeBytes, CancellationToken cancellationToken);
}
