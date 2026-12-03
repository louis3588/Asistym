namespace AsistymBackend.Models;

public class StoredFileAccess
{
    public int StoredFileId { get; set; }

    public StoredFile StoredFile { get; set; } = null!;

    public int ClientId { get; set; }

    public User Client { get; set; } = null!;

    public bool CanDownload { get; set; }
}
