using Amazon.S3.Model;

namespace AsistymBackend.Service.Interface;

public interface IFileStore
{
    Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken);
    Task DeleteAsync(string objectKey, CancellationToken cancellationToken);
    Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken);
    Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken);
    Task<ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken);
}
