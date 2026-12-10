using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AsistymBackend.Migrations
{
    /// <inheritdoc />
    public partial class AddFileChecksum : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ContentSha256",
                table: "StoredFiles",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ContentSha256",
                table: "StoredFiles");
        }
    }
}
