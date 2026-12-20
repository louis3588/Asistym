using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;

namespace AsistymBackend.Data;

public class AsistymDbContext : DbContext, IDataProtectionKeyContext
{
    public AsistymDbContext(DbContextOptions<AsistymDbContext> options) : base(options)
    {
        
    }
    
    public DbSet<User> Users => Set<User>();
    public DbSet<StoredFile> StoredFiles => Set<StoredFile>();
    public DbSet<StoredFileAccess> StoredFileAccess => Set<StoredFileAccess>();
    public DbSet<StoredFileTask> StoredFileTasks => Set<StoredFileTask>();
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();
    public DbSet<BlogPost> BlogPosts => Set<BlogPost>();
    public DbSet<BlogLabel> BlogLabels => Set<BlogLabel>();
    public DbSet<Enquiry> Enquiries => Set<Enquiry>();
    public DbSet<EnquiryReply> EnquiryReplies => Set<EnquiryReply>();
    public DbSet<PractitionerNote> PractitionerNotes => Set<PractitionerNote>();
    public DbSet<SharedClientNote> SharedClientNotes => Set<SharedClientNote>();
    public DbSet<ClientTask> ClientTasks => Set<ClientTask>();
    public DbSet<CalendarEvent> CalendarEvents => Set<CalendarEvent>();
    public DbSet<ScheduledCall> ScheduledCalls => Set<ScheduledCall>();
    public DbSet<ScheduledMeeting> ScheduledMeetings => Set<ScheduledMeeting>();
    public DbSet<CallRequest> CallRequests => Set<CallRequest>();
    public DbSet<ClientInvitation> ClientInvitations => Set<ClientInvitation>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<WellnessAssessment> WellnessAssessments => Set<WellnessAssessment>();
    public DbSet<ClientData> ClientData => Set<ClientData>();
    public DbSet<WeeklyReview> WeeklyReviews => Set<WeeklyReview>();
    public DbSet<AboutAdminRecord> AboutAdminRecords => Set<AboutAdminRecord>();
    public DbSet<ClientNotification> ClientNotifications => Set<ClientNotification>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {

        modelBuilder.Entity<AboutAdminRecord>(entity =>
        {
            entity.HasKey(record => record.Id);
            entity.Property(record => record.Subheader).HasMaxLength(280).IsRequired();
            entity.Property(record => record.Description).HasMaxLength(3500);
            entity.Property(record => record.Position).IsRequired();
            entity.Property(record => record.CreatedAt).IsRequired();
            entity.Property(record => record.UpdatedAt).IsRequired();
            entity.Property(record => record.IsPublic).HasDefaultValue(false).IsRequired();
            entity.HasIndex(record => new { record.Position, record.Id });
        });
        modelBuilder.Entity<ClientNotification>(entity =>
        {
            entity.Property(notification => notification.Type).HasConversion<string>().HasMaxLength(32).IsRequired();
            entity.Property(notification => notification.Title).HasMaxLength(160).IsRequired();
            entity.Property(notification => notification.Detail).HasMaxLength(500).IsRequired();
            entity.Property(notification => notification.Anchor).HasMaxLength(128).IsRequired();
            entity.Property(notification => notification.SourceKey).HasMaxLength(128).IsRequired();
            entity.HasOne(notification => notification.Client).WithMany().HasForeignKey(notification => notification.ClientId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(notification => new { notification.ClientId, notification.ClearedAt, notification.CreatedAt });
            entity.HasIndex(notification => new { notification.ClientId, notification.Type, notification.SourceKey }).IsUnique();
        });
        modelBuilder.Entity<StoredFile>(entity =>
        {
            entity.HasIndex(file => file.ObjectKey).IsUnique();
            entity.Property(file => file.ObjectKey).HasMaxLength(128).IsRequired();
            entity.Property(file => file.DisplayName).HasMaxLength(255).IsRequired();
            entity.Property(file => file.OriginalFileName).HasMaxLength(255);
            entity.Property(file => file.ContentSha256).HasMaxLength(64);
            entity.Property(file => file.ContentType).HasMaxLength(128).IsRequired();
            entity.Property(file => file.Status).HasConversion<string>().HasMaxLength(16).IsRequired().IsConcurrencyToken();
            entity.Property(file => file.UploadLeaseId).IsConcurrencyToken();
            entity.ToTable(table => table.HasCheckConstraint("CK_StoredFile_Size", "\"SizeBytes\" > 0"));
            entity.ToTable(table => table.HasCheckConstraint("CK_StoredFile_Status", "\"Status\" IN ('Pending', 'Ready', 'Deleting', 'Recovering')"));
        });
        modelBuilder.Entity<StoredFileAccess>(entity =>
        {
            entity.HasKey(access => new { access.StoredFileId, access.ClientId });
            entity.HasOne(access => access.StoredFile).WithMany(file => file.Access).HasForeignKey(access => access.StoredFileId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(access => access.Client).WithMany().HasForeignKey(access => access.ClientId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<StoredFileTask>(entity =>
        {
            entity.HasKey(link => new { link.StoredFileId, link.ClientTaskId });
            entity.HasOne(link => link.StoredFile).WithMany(file => file.TaskLinks)
                .HasForeignKey(link => link.StoredFileId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(link => link.ClientTask).WithMany(task => task.FileLinks)
                .HasForeignKey(link => link.ClientTaskId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(link => link.ClientTaskId);
        });
        modelBuilder.Entity<WeeklyReview>(entity =>
        {
            entity.HasOne(review => review.ClientData).WithMany().HasForeignKey(review => review.ClientDataId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(review => new { review.ClientDataId, review.ReviewDate }).IsUnique();
            entity.HasIndex(review => review.ClientDataId).IsUnique().HasFilter("\"Status\" <> 'Completed'");
            entity.Property(review => review.Status).HasMaxLength(24).IsRequired();
            entity.ToTable(table => table.HasCheckConstraint("CK_WeeklyReview_Status", "\"Status\" IN ('PendingContact', 'Contacted', 'Completed')"));
            foreach (var field in new[] { "Physical", "Dietary", "Social", "Emotional", "Intellectual", "Habitual", "Financial" })
            {
                entity.Property<decimal>(field).HasPrecision(4, 2);
                entity.ToTable(table => table.HasCheckConstraint($"CK_WeeklyReview_{field}", $"\"{field}\" >= 0 AND \"{field}\" <= 10"));
            }
        });
        modelBuilder.Entity<ClientData>(entity =>
        {
            entity.Property(e => e.FirstName).HasMaxLength(64).IsRequired();
            entity.Property(e => e.LastName).HasMaxLength(64);
            entity.HasOne(e => e.User).WithOne().HasForeignKey<ClientData>(e => e.UserId).OnDelete(DeleteBehavior.SetNull);
            entity.HasIndex(e => e.UserId).IsUnique();
        });

        modelBuilder.Entity<WellnessAssessment>(entity =>
        {
            entity.HasOne(e => e.ClientData).WithMany().HasForeignKey(e => e.ClientDataId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(e => new { e.ClientDataId, e.AssessmentDate }).IsUnique();
            foreach (var field in new[] { "Physical", "Dietary", "Social", "Emotional", "Intellectual", "Habitual", "Financial", "PREOS" })
            {
                entity.Property<decimal>(field).HasPrecision(4, 2);
                entity.ToTable(table => table.HasCheckConstraint($"CK_WellnessAssessment_{field}", $"\"{field}\" >= 0 AND \"{field}\" <= 10"));
            }
        });
        modelBuilder.Entity<ClientInvitation>(entity =>
        {
            entity.Property(e => e.NormalizedEmail).HasMaxLength(254).IsRequired();
            entity.Property(e => e.TokenHash).HasMaxLength(64).IsRequired();
            entity.Property(e => e.EmailStatus).HasConversion<string>().HasMaxLength(16).IsRequired();
            entity.Property(e => e.EmailMessageId).HasMaxLength(255);
            entity.Property(e => e.EmailLastError).HasMaxLength(500);
            entity.HasIndex(e => e.NormalizedEmail).IsUnique();
            entity.HasIndex(e => e.TokenHash).IsUnique();
            entity.HasOne(e => e.Client).WithMany().HasForeignKey(e => e.ClientId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.IssuedBy).WithMany().HasForeignKey(e => e.IssuedById).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<PasswordResetToken>(entity =>
        {
            entity.Property(token => token.TokenHash).HasMaxLength(64).IsRequired();
            entity.HasIndex(token => token.TokenHash).IsUnique();
            entity.HasIndex(token => new { token.UserId, token.ExpiresAt });
            entity.HasOne(token => token.User).WithMany().HasForeignKey(token => token.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<PractitionerNote>(entity =>
        {
            entity.Property(e => e.Content).HasMaxLength(4000).IsRequired();
            entity.HasOne(e => e.Client).WithMany().HasForeignKey(e => e.ClientId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(e => new { e.ClientId, e.CreatedAt });
        });

        modelBuilder.Entity<SharedClientNote>(entity =>
        {
            entity.Property(e => e.Content).HasMaxLength(4000).IsRequired();
            entity.HasOne(e => e.Client).WithMany().HasForeignKey(e => e.ClientId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(e => new { e.ClientId, e.SharedAt });
        });

        modelBuilder.Entity<CalendarEvent>(entity =>
        {
            entity.ToTable("ClientTasks");
            entity.HasDiscriminator<string>("EventType")
                .HasValue<ClientTask>("Task")
                .HasValue<ScheduledCall>("Call")
                .HasValue<ScheduledMeeting>("Meeting");
            entity.Property(e => e.Title).HasMaxLength(160).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(4000).IsRequired();
            entity.HasOne(e => e.Client).WithMany().HasForeignKey(e => e.ClientId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(e => new { e.ClientId, e.CreatedAt });
        });
        modelBuilder.Entity<TimedEvent>();
        modelBuilder.Entity<ClientTask>().Property(e => e.Pillar).HasMaxLength(20).IsRequired();
        modelBuilder.Entity<CallRequest>(entity =>
        {
            entity.Property(e => e.Message).HasMaxLength(1000).IsRequired();
            entity.Property(e => e.Status).HasMaxLength(16).IsRequired().IsConcurrencyToken();
            entity.HasOne(e => e.Client).WithMany().HasForeignKey(e => e.ClientId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.ScheduledCall).WithMany().HasForeignKey(e => e.ScheduledCallId).OnDelete(DeleteBehavior.SetNull);
            entity.HasIndex(e => new { e.ClientId, e.CreatedAt });
            entity.ToTable(table => table.HasCheckConstraint("CK_CallRequests_Status", "\"Status\" IN ('Pending', 'Scheduled', 'Declined')"));
        });

        modelBuilder.Entity<Enquiry>(entity =>
        {
            entity.Property(e => e.Name).HasMaxLength(120).IsRequired();
            entity.Property(e => e.Email).HasMaxLength(254).IsRequired();
            entity.Property(e => e.PhoneNumber).HasMaxLength(32);
            entity.Property(e => e.Message).HasMaxLength(2000).IsRequired();
            entity.Property(e => e.Status).HasMaxLength(32).IsRequired();
            entity.HasIndex(e => e.CreatedAt);
        });

        modelBuilder.Entity<EnquiryReply>(entity =>
        {
            entity.HasKey(reply => reply.Id);
            entity.Property(reply => reply.Content).HasMaxLength(4000).IsRequired();
            entity.HasOne(reply => reply.Enquiry).WithMany(enquiry => enquiry.Replies)
                .HasForeignKey(reply => reply.EnquiryId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(reply => new { reply.EnquiryId, reply.CreatedAt });
        });

        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable(table => table.HasCheckConstraint("CK_Users_AccountState", "\"AccountState\" IN (0, 1, 2)"));
            entity.HasKey(e => e.Id);

            entity.Property(e => e.ConfirmationTokenHash)
                .HasColumnName("ComfirmationTokenHash");

            entity.Property(e => e.Role).HasMaxLength(16);

            entity.Property(e => e.FirstName)
                .IsRequired()
                .HasMaxLength(64);
            
            entity.Property(e => e.Email)
                .IsRequired()
                .HasMaxLength(256);

            entity.Property(e => e.NormalizedEmail)
                .IsRequired()
                .HasMaxLength(256);
            entity.HasIndex(e => e.NormalizedEmail).IsUnique();

            entity.Property(e => e.PhoneNumber)
                .IsRequired()
                .HasMaxLength(16);

            entity.Property(e => e.City)
                .IsRequired()
                .HasMaxLength(128);
        });

        modelBuilder.Entity<BlogPost>(entity =>
        {
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Title)
                .IsRequired()
                .HasMaxLength(128);

            entity.Property(e => e.Content)
                .IsRequired()
                .HasMaxLength(8192);
            entity.HasIndex(e => new { e.IsPublished, e.ReleaseTime });
            entity.HasMany(e => e.Labels).WithMany(e => e.Posts);
            
        });
        

    }
}
