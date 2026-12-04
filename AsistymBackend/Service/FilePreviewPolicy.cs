namespace AsistymBackend.Service;

public static class FilePreviewPolicy
{
    // Preview candidates are identified by bytes, not a supplied MIME type or
    // extension. Responses still require sandboxing and restrictive headers.
    public static string? GetContentType(ReadOnlySpan<byte> prefix)
    {
        if (prefix.StartsWith("%PDF-"u8))
        {
            return "application/pdf";
        }

        if (prefix.StartsWith(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }))
        {
            return "image/png";
        }

        if (prefix.StartsWith(new byte[] { 0xff, 0xd8, 0xff }))
        {
            return "image/jpeg";
        }

        return null;
    }
}
