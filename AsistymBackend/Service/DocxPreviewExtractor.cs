using System.IO.Compression;
using System.Net;
using System.Text;
using System.Xml;
using System.Xml.Linq;

namespace AsistymBackend.Service;

public static class DocxPreviewExtractor
{
    private const long MaximumDocumentXmlBytes = 5_000_000;
    private const int MaximumPreviewCharacters = 250_000;
    private const int MaximumPreviewHtmlCharacters = 1_000_000;
    private const string WordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private const string DrawingNamespace = "http://schemas.openxmlformats.org/drawingml/2006/main";
    private const string RelationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const string PackageRelationshipNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";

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

    public static string ExtractHtml(Stream contents)
    {
        using var archive = new ZipArchive(contents, ZipArchiveMode.Read, leaveOpen: true);
        var documentEntry = archive.GetEntry("word/document.xml")
            ?? throw new InvalidDataException("The document cannot be previewed.");
        if (documentEntry.Length > MaximumDocumentXmlBytes)
            throw new InvalidDataException("The document cannot be previewed.");

        var relationships = ReadRelationships(archive);
        XDocument document;
        using (var stream = documentEntry.Open())
        using (var reader = XmlReader.Create(stream, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null,
            MaxCharactersInDocument = MaximumDocumentXmlBytes
        }))
        {
            document = XDocument.Load(reader, LoadOptions.PreserveWhitespace);
        }

        var body = document.Descendants(W("body")).SingleOrDefault() ?? document.Root
            ?? throw new InvalidDataException("The document cannot be previewed.");
        var html = new StringBuilder("<!doctype html><html><head><meta charset=\"utf-8\"><style>body{margin:0;background:#dfeade;color:#24382a;font:16px/1.65 Georgia,serif}.page{box-sizing:border-box;width:min(100%,780px);min-height:100vh;margin:0 auto;padding:clamp(2rem,7vw,5rem);background:#fff;box-shadow:0 8px 28px rgba(28,65,34,.16)}p{margin:0 0 1rem}.heading{font-size:1.55rem;font-weight:700;color:#173d25}img{display:block;max-width:100%;height:auto;margin:1.25rem auto}strong{font-weight:700}em{font-style:italic}u{text-decoration:underline}</style></head><body><main class=\"page\">");

        foreach (var paragraph in body.Descendants(W("p")))
        {
            var paragraphStyle = (string?)paragraph.Element(W("pPr"))?.Element(W("pStyle"))?.Attribute(W("val"));
            html.Append(paragraphStyle?.StartsWith("Heading", StringComparison.OrdinalIgnoreCase) == true ? "<p class=\"heading\">" : "<p>");
            foreach (var run in paragraph.Descendants(W("r")))
            {
                var properties = run.Element(W("rPr"));
                var bold = properties?.Element(W("b")) is not null;
                var italic = properties?.Element(W("i")) is not null;
                var underline = properties?.Element(W("u")) is not null;
                var runStyle = new StringBuilder();
                var fontName = (string?)properties?.Element(W("rFonts"))?.Attribute(W("ascii"));
                if (!string.IsNullOrWhiteSpace(fontName) && fontName.All(character => char.IsLetterOrDigit(character) || character is ' ' or '-' or ','))
                    runStyle.Append($"font-family:{fontName};");
                if (int.TryParse((string?)properties?.Element(W("sz"))?.Attribute(W("val")), out var halfPoints) && halfPoints is > 0 and <= 144)
                    runStyle.Append($"font-size:{halfPoints / 2d:0.##}pt;");
                var colour = (string?)properties?.Element(W("color"))?.Attribute(W("val"));
                if (colour?.Length == 6 && colour.All(Uri.IsHexDigit))
                    runStyle.Append($"color:#{colour};");
                if (runStyle.Length > 0) html.Append($"<span style=\"{runStyle}\">");
                if (bold) html.Append("<strong>");
                if (italic) html.Append("<em>");
                if (underline) html.Append("<u>");

                foreach (var text in run.Elements(W("t")))
                    html.Append(WebUtility.HtmlEncode(text.Value));

                foreach (var drawing in run.Descendants(Drawing("blip")))
                {
                    var relationshipId = (string?)drawing.Attribute(Relationship("embed"));
                    if (relationshipId is null || !relationships.TryGetValue(relationshipId, out var target)) continue;
                    var image = archive.GetEntry(target);
                    if (image is null || image.Length > MaximumDocumentXmlBytes) continue;
                    using var imageStream = image.Open();
                    using var imageBuffer = new MemoryStream();
                    imageStream.CopyTo(imageBuffer);
                    var mediaType = GetImageMediaType(target);
                    html.Append($"<img src=\"data:{mediaType};base64,{Convert.ToBase64String(imageBuffer.ToArray())}\" alt=\"Embedded document image\">");
                }

                if (underline) html.Append("</u>");
                if (italic) html.Append("</em>");
                if (bold) html.Append("</strong>");
                if (runStyle.Length > 0) html.Append("</span>");
            }
            html.Append("</p>");
            if (html.Length > MaximumPreviewHtmlCharacters)
                throw new InvalidDataException("The document preview is too large.");
        }

        html.Append("</main></body></html>");
        return html.ToString();
    }

    private static Dictionary<string, string> ReadRelationships(ZipArchive archive)
    {
        var entry = archive.GetEntry("word/_rels/document.xml.rels");
        if (entry is null) return new Dictionary<string, string>(StringComparer.Ordinal);

        using var stream = entry.Open();
        using var reader = XmlReader.Create(stream, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null,
            MaxCharactersInDocument = MaximumDocumentXmlBytes
        });
        var relationships = XDocument.Load(reader);
        return relationships.Descendants(XName.Get("Relationship", PackageRelationshipNamespace))
            .Where(item => item.Attribute("Type")?.Value.EndsWith("/image", StringComparison.Ordinal) == true)
            .Select(item => new
            {
                Id = (string?)item.Attribute("Id"),
                Target = (string?)item.Attribute("Target")
            })
            .Where(item => item.Id is not null && item.Target is not null)
            .ToDictionary(item => item.Id!, item => NormalizeTarget(item.Target!), StringComparer.Ordinal);
    }

    private static string NormalizeTarget(string target)
    {
        var normalized = target.Replace('\\', '/').TrimStart('/');
        while (normalized.StartsWith("../", StringComparison.Ordinal))
            normalized = normalized[3..];
        return normalized.StartsWith("word/", StringComparison.Ordinal)
            ? normalized
            : $"word/{normalized}";
    }

    private static string GetImageMediaType(string target) => Path.GetExtension(target).ToLowerInvariant() switch
    {
        ".jpg" or ".jpeg" => "image/jpeg",
        ".gif" => "image/gif",
        ".svg" => "image/svg+xml",
        _ => "image/png"
    };

    private static XName W(string localName) => XName.Get(localName, WordNamespace);
    private static XName Drawing(string localName) => XName.Get(localName, DrawingNamespace);
    private static XName Relationship(string localName) => XName.Get(localName, RelationshipNamespace);
}
