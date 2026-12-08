using Amazon.S3.Model;

namespace AsistymBackend.Service;

public interface IFileReader
{
    Task<GetObjectResponse> OpenAsync(string objectKey, CancellationToken cancellationToken);
}
