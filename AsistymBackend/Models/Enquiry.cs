namespace AsistymBackend.Models;

public class Enquiry
{
    //TODO: uncouple cloudlfare merge with dev pulls, should only be pointing to master
    public long Id { get; set; }
    //todo: on frontend if they are picking enterprise, name is the business name
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string ContactPreference { get; set; } = string.Empty;
    public ServiceProduct Service { get; set; } = ServiceProduct.Other;
    public string Message { get; set; } = string.Empty;
    public string Status { get; set; } = "New";
    public DateTime CreatedAt { get; set; }

    public ICollection<EnquiryReply> Replies { get; set; } = new List<EnquiryReply>();
}
