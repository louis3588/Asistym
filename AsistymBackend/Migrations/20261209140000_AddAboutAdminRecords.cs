using AsistymBackend.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace AsistymBackend.Migrations;

[Migration("20261209140000_AddAboutAdminRecords")]
[DbContext(typeof(AsistymDbContext))]
public partial class AddAboutAdminRecords : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "AboutAdminRecords",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                Title = table.Column<string>(type: "character varying(280)", maxLength: 280, nullable: true),
                Description = table.Column<string>(type: "character varying(4000)", maxLength: 4000, nullable: false),
                ImageUrl = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: true),
                Created = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                IsPinned = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AboutAdminRecords", x => x.Id);
            });

        migrationBuilder.CreateIndex(
            name: "IX_AboutAdminRecords_IsPinned",
            table: "AboutAdminRecords",
            column: "IsPinned",
            unique: true,
            filter: "\"IsPinned\" = true");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "AboutAdminRecords");
    }
}
