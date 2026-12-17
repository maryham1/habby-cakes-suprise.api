
import { resend } from "../config/resend";
import { Booking } from "@prisma/client";

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });

export const sendBookingNotification = async (booking: Booking) => {
  const businessEmail = process.env.BUSINESS_EMAIL;
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  const logoUrl = process.env.BUSINESS_LOGO_URL;

  if (!businessEmail || !fromEmail) {
    throw new Error("Business email configuration is missing");
  }

  const eventDate = booking.eventDate
    ? booking.eventDate.toLocaleDateString("en-NG", {
        dateStyle: "long",
      })
    : "Not specified";

  const bookingTypeLabels: Record<string, string> = {
    CAKES: "Cakes",
    SURPRISE_DELIVERY: "Surprise Delivery",
    EVENT_HOSTING: "Event Hosting",
    OTHER: "Other",
  };

  const bookingDetails = [
    ["Customer Name", booking.fullName],
    ["Phone Number", booking.phoneNumber],
    ["Booking Type", bookingTypeLabels[booking.bookingType] || booking.bookingType],
    ["Other Request", booking.otherRequest || "Not applicable"],
    ["Event Date", eventDate],
    ["Event Location", booking.eventLocation],
    ["Additional Message", booking.message || "No additional message"],
  ];

  const rows = bookingDetails
    .map(
      ([label, value]) => `
        <tr>
          <td style="
            padding: 13px 15px;
            color: #64748b;
            font-size: 13px;
            font-weight: 600;
            border-bottom: 1px solid #e8edf5;
            width: 38%;
            vertical-align: top;
          ">
            ${escapeHtml(label)}
          </td>

          <td style="
            padding: 13px 15px;
            color: #172554;
            font-size: 14px;
            font-weight: 500;
            border-bottom: 1px solid #e8edf5;
            vertical-align: top;
            line-height: 1.6;
            word-break: break-word;
          ">
            ${escapeHtml(value)}
          </td>
        </tr>
      `
    )
    .join("");

  const logo = logoUrl
    ? `
      <img
        src="${escapeHtml(logoUrl)}"
        alt="Habby Cakes & Surprise"
        width="90"
        style="
          display: block;
          width: 90px;
          max-width: 90px;
          height: auto;
          margin: 0 auto 12px;
          border: 0;
        "
      />
    `
    : `
      <div style="
        color: #ffffff;
        font-size: 24px;
        font-weight: 800;
        letter-spacing: -1px;
        margin-bottom: 8px;
      ">
        Habby Cakes
        <span style="color: #b9d5ff;">& Surprise</span>
      </div>
    `;

  const { data, error } = await resend.emails.send({
    from: fromEmail,
    to: [businessEmail],
    subject: `New Booking Request - ${booking.fullName}`,

    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>New Booking Request</title>
        </head>

        <body style="
          margin: 0;
          padding: 30px 12px;
          background-color: #f1f5fb;
          font-family: Arial, Helvetica, sans-serif;
          color: #172554;
        ">

          <div style="
            max-width: 620px;
            margin: 0 auto;
            background-color: #ffffff;
            border-radius: 14px;
            overflow: hidden;
            border: 1px solid #e4eaf3;
          ">

            <!-- Branded Header -->
            <div style="
              background-color: #021C73;
              padding: 32px 20px;
              text-align: center;
            ">
              ${logo}

              <p style="
                margin: 0;
                color: #dceaff;
                font-size: 12px;
                letter-spacing: 2px;
                text-transform: uppercase;
              ">
                Cakes, Gifts & Beautiful Surprises
              </p>
            </div>

            <!-- Email Content -->
            <div style="padding: 32px 25px;">

              <div style="
                display: inline-block;
                padding: 7px 12px;
                background-color: #eff5ff;
                border-radius: 20px;
                color: #1765D1;
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.5px;
                text-transform: uppercase;
              ">
                New Booking
              </div>

              <h1 style="
                margin: 18px 0 10px;
                color: #021C73;
                font-size: 25px;
                line-height: 1.3;
              ">
                You've received a new booking!
              </h1>

              <p style="
                margin: 0 0 25px;
                color: #64748b;
                font-size: 14px;
                line-height: 1.8;
              ">
                Hello Habby Cakes & Surprise,
                <br /><br />
                Someone has submitted a booking request through your website.
                Here are the details of the request:
              </p>

              <!-- Booking Details -->
              <div style="
                margin-bottom: 24px;
                border: 1px solid #e2eaf5;
                border-radius: 10px;
                overflow: hidden;
              ">
                <div style="
                  padding: 15px;
                  background-color: #eff5ff;
                  color: #021C73;
                  font-size: 14px;
                  font-weight: 700;
                ">
                  Booking Information
                </div>

                <table
                  role="presentation"
                  cellpadding="0"
                  cellspacing="0"
                  style="
                    width: 100%;
                    border-collapse: collapse;
                    background-color: #ffffff;
                  "
                >
                  ${rows}
                </table>
              </div>

              <!-- Action Reminder -->
              <div style="
                padding: 18px;
                background-color: #eff5ff;
                border-left: 4px solid #1765D1;
                border-radius: 6px;
              ">
                <p style="
                  margin: 0 0 6px;
                  color: #021C73;
                  font-size: 14px;
                  font-weight: 700;
                ">
                  What happens next?
                </p>

                <p style="
                  margin: 0;
                  color: #475569;
                  font-size: 13px;
                  line-height: 1.7;
                ">
                  Contact the customer using the phone number provided
                  to discuss their request, confirm availability, and
                  agree on the booking details.
                </p>
              </div>

              <p style="
                margin: 28px 0 0;
                color: #64748b;
                font-size: 13px;
                line-height: 1.7;
              ">
                Thank you for using your Habby Cakes & Surprise website
                to manage your customer bookings.
              </p>

            </div>

            <!-- Footer -->
            <div style="
              padding: 22px 20px;
              background-color: #021C73;
              text-align: center;
            ">
              <p style="
                margin: 0 0 7px;
                color: #ffffff;
                font-size: 14px;
                font-weight: 700;
              ">
                Habby Cakes & Surprise
              </p>

              <p style="
                margin: 0;
                color: #dceaff;
                font-size: 11px;
                line-height: 1.7;
              ">
                Making every celebration sweeter and every moment special.
              </p>

              <p style="
                margin: 14px 0 0;
                color: #b9d5ff;
                font-size: 10px;
              ">
                Automated booking notification. Please do not reply directly
                to this email.
              </p>
            </div>

          </div>

        </body>
      </html>
    `,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data;
};
