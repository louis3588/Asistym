using System.Net;
using System.Text;
using AsistymBackend.Service.Interface;

namespace AsistymBackend.Service;

public sealed class LegacyWordPreview(IConfiguration configuration) : ILegacyWordPreview
{
    private const int MaximumPreviewBytes = 1_000_000;
    private static readonly HttpClient Client = new(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(65)
    };

    public async Task<string> ExtractAsync(Stream document, CancellationToken cancellationToken)
    {
        // This address is intercepted inside the Cloudflare container. Never
        // fall back to the public document conversion service.
        if (!configuration.GetValue<bool>("CloudflareContainer"))
            throw new HttpRequestException("The private document converter is unavailable.");

        using var request = new HttpRequestMessage(HttpMethod.Post, "http://doc-preview.invalid/convert");
        request.Content = new StreamContent(document);
        using var response = await Client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        if (response.StatusCode == HttpStatusCode.UnsupportedMediaType)
            throw new InvalidDataException("The document cannot be previewed.");
        response.EnsureSuccessStatusCode();

        if (response.Content.Headers.ContentLength > MaximumPreviewBytes)
            throw new InvalidDataException("The document preview is too large.");

        await using var input = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var output = new MemoryStream();
        var buffer = new byte[8192];
        int count;
        while ((count = await input.ReadAsync(buffer, cancellationToken)) > 0)
        {
            if (output.Length + count > MaximumPreviewBytes)
                throw new InvalidDataException("The document preview is too large.");
            output.Write(buffer, 0, count);
        }

        try
        {
            return new UTF8Encoding(false, true).GetString(output.ToArray());
        }
        catch (DecoderFallbackException exception)
        {
            throw new InvalidDataException("The document preview is not valid UTF-8.", exception);
        }
    }
}
