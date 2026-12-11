namespace AsistymBackend.Service.Interface;

public interface ILegacyWordPreview
{
    Task<string> ExtractAsync(Stream document, CancellationToken cancellationToken);
}
