namespace AsistymBackend.Models;

public class ClientTask : CalendarEvent
{
    public string Pillar { get; set; } = string.Empty;
    public DateTime? DueAt { get; set; }
    public DateTime? CompletedAt { get; set; }

    public ICollection<StoredFileTask> FileLinks { get; set; } = new List<StoredFileTask>();
}
