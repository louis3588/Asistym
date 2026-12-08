using System.IO.Compression;
using System.Text;
using System.Xml;

namespace AsistymBackend.Service;

public static class DocxPreviewExtractor
{
    private const long MaximumDocumentXmlBytes = 5_000_000;
    private const int MaximumPreviewCharacters = 250_000;
    private const string WordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    // Produces plain text only. It does not run macros, load external resources,
    // or render embedded objects. The caller owns the input stream.
    public static string Extract(Stream contents)
    {
        using var archive = new ZipArchive(contents, ZipArchiveMode.Read, leaveOpen: true);
        var documents = archive.Entries.Where(entry => entry.FullName == "word/document.xml").ToList();

        if (documents.Count != 1 || documents[0].Length > MaximumDocumentXmlBytes)
            throw new InvalidDataException("The document cannot be previewed.");

        using var document = documents[0].Open();
        using var reader = XmlReader.Create(document, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null,
            MaxCharactersInDocument = MaximumDocumentXmlBytes
        });

        var result = new StringBuilder();

        reader.Read();
        while (!reader.EOF)
        {
            if (reader.NodeType == XmlNodeType.Element && reader.LocalName == "t" && reader.NamespaceURI == WordNamespace)
            {
                var text = reader.ReadElementContentAsString();
                if (result.Length + text.Length > MaximumPreviewCharacters)
                    throw new InvalidDataException("The document preview is too large.");
                result.Append(text);
                continue;
            }
            else if (reader.NodeType == XmlNodeType.EndElement && reader.LocalName == "p" && reader.NamespaceURI == WordNamespace)
            {
                if (result.Length >= MaximumPreviewCharacters)
                    throw new InvalidDataException("The document preview is too large.");
                result.AppendLine();
            }

            reader.Read();
        }

        return result.ToString();
    }
}
