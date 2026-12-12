using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using AsistymBackend.Service.Interface;

namespace AsistymBackend.Service;

public sealed class R2FileStore : IFileStore, IFileReader, IDisposable
{
    private readonly AmazonS3Client client;
    private readonly string bucketName;

    public R2FileStore(IConfiguration configuration)
    {
        var endpoint = configuration["R2:Endpoint"];
        var accessKey = configuration["R2:AccessKeyId"];
        var secretKey = configuration["R2:SecretAccessKey"];
        bucketName = configuration["R2:Bucket"] ?? "";

        if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var endpointUri) ||
            endpointUri.Scheme != Uri.UriSchemeHttps ||
            !endpointUri.Host.EndsWith(".r2.cloudflarestorage.com", StringComparison.OrdinalIgnoreCase) ||
            string.IsNullOrWhiteSpace(accessKey) || string.IsNullOrWhiteSpace(secretKey) ||
            string.IsNullOrWhiteSpace(bucketName))
        {
            throw new InvalidOperationException("R2 storage is not configured correctly.");
        }

        client = new AmazonS3Client(new BasicAWSCredentials(accessKey, secretKey), new AmazonS3Config
        {
            ServiceURL = endpointUri.GetLeftPart(UriPartial.Authority),
            ForcePathStyle = true,
            AuthenticationRegion = "auto"
        });
    }

    public async Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken)
    {
        var request = new PutObjectRequest
        {
            BucketName = bucketName,
            Key = objectKey,
            InputStream = contents,
            ContentType = contentType,
            AutoCloseStream = false,
            AutoResetStreamPosition = false,

            // Cloudflare R2 does not implement the streaming SigV4 payload
            // and trailing-checksum formats emitted by the AWS SDK defaults.
            // The upload is still verified by FileTransferService using the
            // persisted SHA-256 checksum and recovery reconciliation.
            DisablePayloadSigning = true,
            DisableDefaultChecksumValidation = true
        };

        await client.PutObjectAsync(request, cancellationToken);
    }

    public Task<GetObjectResponse> OpenAsync(string objectKey, CancellationToken cancellationToken) =>
        client.GetObjectAsync(new GetObjectRequest { BucketName = bucketName, Key = objectKey }, cancellationToken);

    public Task<ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken) =>
        client.ListObjectsV2Async(new ListObjectsV2Request
        {
            BucketName = bucketName,
            ContinuationToken = continuationToken
        }, cancellationToken);

    public async Task DeleteAsync(string objectKey, CancellationToken cancellationToken)
    {
        await client.DeleteObjectAsync(new DeleteObjectRequest { BucketName = bucketName, Key = objectKey }, cancellationToken);
    }

    public async Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken)
    {
        try
        {
            var metadata = await client.GetObjectMetadataAsync(new GetObjectMetadataRequest
            {
                BucketName = bucketName,
                Key = objectKey
            }, cancellationToken);

            return metadata.ContentLength;
        }
        catch (AmazonS3Exception exception) when (exception.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public async Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken)
    {
        try
        {
            using var response = await client.GetObjectAsync(new GetObjectRequest { BucketName = bucketName, Key = objectKey }, cancellationToken);
            if (response.ContentLength != expectedSize) return null;

            using var hash = System.Security.Cryptography.IncrementalHash.CreateHash(System.Security.Cryptography.HashAlgorithmName.SHA256);
            var buffer = new byte[64 * 1024];
            long total = 0;

            while (true)
            {
                var count = await response.ResponseStream.ReadAsync(buffer, cancellationToken);
                if (count == 0) break;
                total += count;
                if (total > expectedSize) return null;
                hash.AppendData(buffer, 0, count);
            }

            return total == expectedSize ? Convert.ToHexStringLower(hash.GetHashAndReset()) : null;
        }
        catch (AmazonS3Exception exception) when (exception.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public void Dispose() => client.Dispose();
}
