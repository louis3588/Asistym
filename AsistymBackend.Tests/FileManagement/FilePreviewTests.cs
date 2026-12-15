using System.IO.Compression;
using System.Text;
using AsistymBackend.Service;
using Xunit;

namespace AsistymBackend.Tests;

public class FilePreviewTests
{
    [Fact]
    public void IdentifiesOnlySupportedSignatures()
    {
        Assert.Equal("application/pdf", FilePreviewPolicy.GetContentType("%PDF-1.7"u8));
        Assert.Equal("image/png", FilePreviewPolicy.GetContentType(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }));
        Assert.Equal("image/jpeg", FilePreviewPolicy.GetContentType(new byte[] { 0xff, 0xd8, 0xff, 0xe0 }));
        Assert.Equal("image/gif", FilePreviewPolicy.GetContentType("GIF89a"u8));
        Assert.Equal("image/webp", FilePreviewPolicy.GetContentType("RIFF0000WEBP"u8));
        Assert.Equal("image/bmp", FilePreviewPolicy.GetContentType("BM"u8));
        Assert.Equal("image/avif", FilePreviewPolicy.GetContentType("....ftypavif"u8));
        Assert.Null(FilePreviewPolicy.GetContentType("<svg onload=alert(1)>"u8));
        Assert.Null(FilePreviewPolicy.GetContentType("%PDF"u8));
        Assert.Null(FilePreviewPolicy.GetContentType(ReadOnlySpan<byte>.Empty));
    }

    [Fact]
    public void ExtractsDocxPlainTextWithoutExecutingDocumentContent()
    {
        using var file = Document("<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>Hello &amp; welcome</w:t></w:r><w:r><w:t> again</w:t></w:r></w:p></w:body></w:document>");
        Assert.Equal($"Hello & welcome again{Environment.NewLine}", DocxPreviewExtractor.Extract(file));
    }

    [Fact]
    public void RejectsDocumentWithDtd()
    {
        using var file = Document("<!DOCTYPE x [<!ENTITY e 'secret'>]><x>&e;</x>");
        Assert.Throws<System.Xml.XmlException>(() => DocxPreviewExtractor.Extract(file));
    }

    [Fact]
    public void RejectsArchiveWithoutWordDocument()
    {
        using var file = new MemoryStream();
        using (var archive = new ZipArchive(file, ZipArchiveMode.Create, leaveOpen: true))
            archive.CreateEntry("unrelated.txt");
        file.Position = 0;
        Assert.Throws<InvalidDataException>(() => DocxPreviewExtractor.Extract(file));
    }

    private static MemoryStream Document(string xml)
    {
        var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            using var writer = new StreamWriter(archive.CreateEntry("word/document.xml").Open(), Encoding.UTF8);
            writer.Write(xml);
        }
        stream.Position = 0;
        return stream;
    }
}
