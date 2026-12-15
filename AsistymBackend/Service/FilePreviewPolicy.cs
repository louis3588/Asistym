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

        if (prefix.StartsWith("GIF87a"u8) || prefix.StartsWith("GIF89a"u8))
        {
            return "image/gif";
        }

        if (prefix.Length >= 12 && prefix[..4].SequenceEqual("RIFF"u8) && prefix[8..12].SequenceEqual("WEBP"u8))
        {
            return "image/webp";
        }

        if (prefix.StartsWith("BM"u8))
        {
            return "image/bmp";
        }

        if (prefix.Length >= 12 && prefix[4..12].SequenceEqual("ftypavif"u8))
        {
            return "image/avif";
        }

        return null;
    }
}
