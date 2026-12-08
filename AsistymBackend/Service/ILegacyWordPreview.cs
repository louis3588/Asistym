namespace AsistymBackend.Service;

public interface ILegacyWordPreview
{
    Task<string> ExtractAsync(Stream document, CancellationToken cancellationToken);
}
