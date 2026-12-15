using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AsistymBackend.Migrations
{
    /// <inheritdoc />
    public partial class AddEnquiryPhoneNumber : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ContactPreference",
                table: "Enquiries");

            migrationBuilder.AddColumn<string>(
                name: "PhoneNumber",
                table: "Enquiries",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PhoneNumber",
                table: "Enquiries");

            migrationBuilder.AddColumn<string>(
                name: "ContactPreference",
                table: "Enquiries",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "");
        }
    }
}
