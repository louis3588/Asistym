namespace AsistymBackend.Models;

public class AboutAdminRecord
{
    public int Id { get; set; }
    public string? Title { get; set; }
    public string Description { get; set; } = string.Empty;
    public string? ImageUrl { get; set; }
    public DateTime Created { get; set; }
    public bool IsPinned { get; set; } = false;
}