using System.IO.Compression;
using System.Text;
using AsistymBackend.Service;
using Xunit;

namespace AsistymBackend.Tests;

public class DocxPreviewExtractorTests
{
    [Fact]
    public void ExtractsPlainTextWithoutExecutingDocumentContent()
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
