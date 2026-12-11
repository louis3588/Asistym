namespace AsistymBackend.Models;

public class StoredFileTask
{
    public int StoredFileId { get; set; }

    public StoredFile StoredFile { get; set; } = null!;

    public long ClientTaskId { get; set; }

    public ClientTask ClientTask { get; set; } = null!;
}
