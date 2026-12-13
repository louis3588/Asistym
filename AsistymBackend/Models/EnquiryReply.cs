namespace AsistymBackend.Models;

public class EnquiryReply
{
    public int Id { get; set; }

    public long EnquiryId { get; set; }

    public Enquiry Enquiry { get; set; } = null!;

    public string Content { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; }
}
