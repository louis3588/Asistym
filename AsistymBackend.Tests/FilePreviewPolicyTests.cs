using AsistymBackend.Service;
using Xunit;

namespace AsistymBackend.Tests;

public class FilePreviewPolicyTests
{
    [Fact]
    public void Identifies_only_supported_signatures()
    {
        Assert.Equal("application/pdf", FilePreviewPolicy.GetContentType("%PDF-1.7"u8));
        Assert.Equal("image/png", FilePreviewPolicy.GetContentType(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }));
        Assert.Equal("image/jpeg", FilePreviewPolicy.GetContentType(new byte[] { 0xff, 0xd8, 0xff, 0xe0 }));
        Assert.Null(FilePreviewPolicy.GetContentType("<svg onload=alert(1)>"u8));
        Assert.Null(FilePreviewPolicy.GetContentType("%PDF"u8));
    }
}
