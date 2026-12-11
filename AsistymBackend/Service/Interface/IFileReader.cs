using Amazon.S3.Model;

namespace AsistymBackend.Service.Interface;

public interface IFileReader
{
    Task<GetObjectResponse> OpenAsync(string objectKey, CancellationToken cancellationToken);
}
