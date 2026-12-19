import { resend } from "../config/resend";
import prisma from "../config/prisma";
import { Booking, EmailDeliveryStatus, Prisma } from "@prisma/client";

/* =========================================================
   SHARED HELPERS
========================================================= */

const escapeHtml = (value: unknown): string => {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
};

const formatNaira = (amount: number | Prisma.Decimal): string => {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount));
};

/**
 * Builds the customer-facing order tracking URL.
 * FRONTEND_URL should contain the deployed website origin, for example:
 * https://your-domain.com
 */
const getOrderTrackingUrl = (trackingCode: string): string => {
  const frontendUrl = process.env.FRONTEND_URL?.trim();

  if (!frontendUrl) {
    throw new Error(
      "FRONTEND_URL is missing. Cannot create order tracking link.",
    );
  }

  const baseUrl = frontendUrl.replace(/\/+$/, "");

  return `${baseUrl}/track-order?code=${encodeURIComponent(trackingCode)}`;
};

type OrderWithItems = Prisma.OrderGetPayload<{
  include: {
    items: true;
  };
}>;

const getEmailLogo = (): string => {
  const logoUrl = process.env.BUSINESS_LOGO_URL;

  if (logoUrl) {
    return `
      <img
        src="${escapeHtml(logoUrl)}"
        alt="Habby Cakes & Surprise"
        width="90"
        style="
          display:block;
          width:90px;
          max-width:90px;
          height:auto;
          margin:0 auto 12px;
          border:0;
        "
      />
    `;
  }

  return `
    <div style="
      color:#ffffff;
      font-size:24px;
      font-weight:800;
      letter-spacing:-1px;
      margin-bottom:8px;
    ">
      Habby Cakes
      <span style="color:#b9d5ff;">&amp; Surprise</span>
    </div>
  `;
};

const emailLayout = (title: string, content: string): string => {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${escapeHtml(title)}</title>
      </head>

      <body style="
        margin:0;
        padding:30px 12px;
        background-color:#f1f5fb;
        font-family:Arial,Helvetica,sans-serif;
        color:#172554;
      ">
        <div style="
          max-width:620px;
          margin:0 auto;
          background-color:#ffffff;
          border-radius:14px;
          overflow:hidden;
          border:1px solid #e4eaf3;
        ">
          <div style="
            background-color:#021C73;
            padding:32px 20px;
            text-align:center;
          ">
            ${getEmailLogo()}

            <p style="
              margin:0;
              color:#dceaff;
              font-size:12px;
              letter-spacing:2px;
              text-transform:uppercase;
            ">
              Cakes, Gifts &amp; Beautiful Surprises
            </p>
          </div>

          <div style="padding:32px 25px;">
            ${content}
          </div>

          <div style="
            padding:22px 20px;
            background-color:#021C73;
            text-align:center;
          ">
            <p style="
              margin:0 0 7px;
              color:#ffffff;
              font-size:14px;
              font-weight:700;
            ">
              Habby Cakes &amp; Surprise
            </p>

            <p style="
              margin:0;
              color:#dceaff;
              font-size:11px;
              line-height:1.7;
            ">
              Making every celebration sweeter and every moment special.
            </p>

            <p style="
              margin:14px 0 0;
              color:#b9d5ff;
              font-size:10px;
            ">
              This is an automated email. Please do not reply directly.
            </p>
          </div>
        </div>
      </body>
    </html>
  `;
};

/* =========================================================
   EXISTING BOOKING EMAIL
========================================================= */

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
    [
      "Booking Type",
      bookingTypeLabels[booking.bookingType] || booking.bookingType,
    ],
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
            padding:13px 15px;
            color:#64748b;
            font-size:13px;
            font-weight:600;
            border-bottom:1px solid #e8edf5;
            width:38%;
            vertical-align:top;
          ">
            ${escapeHtml(label)}
          </td>

          <td style="
            padding:13px 15px;
            color:#172554;
            font-size:14px;
            font-weight:500;
            border-bottom:1px solid #e8edf5;
            vertical-align:top;
            line-height:1.6;
            word-break:break-word;
          ">
            ${escapeHtml(value)}
          </td>
        </tr>
      `,
    )
    .join("");

  const logo = logoUrl
    ? `
      <img
        src="${escapeHtml(logoUrl)}"
        alt="Habby Cakes & Surprise"
        width="90"
        style="
          display:block;
          width:90px;
          max-width:90px;
          height:auto;
          margin:0 auto 12px;
          border:0;
        "
      />
    `
    : `
      <div style="
        color:#ffffff;
        font-size:24px;
        font-weight:800;
        letter-spacing:-1px;
        margin-bottom:8px;
      ">
        Habby Cakes
        <span style="color:#b9d5ff;">&amp; Surprise</span>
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
          margin:0;
          padding:30px 12px;
          background-color:#f1f5fb;
          font-family:Arial,Helvetica,sans-serif;
          color:#172554;
        ">
          <div style="
            max-width:620px;
            margin:0 auto;
            background-color:#ffffff;
            border-radius:14px;
            overflow:hidden;
            border:1px solid #e4eaf3;
          ">
            <div style="
              background-color:#021C73;
              padding:32px 20px;
              text-align:center;
            ">
              ${logo}

              <p style="
                margin:0;
                color:#dceaff;
                font-size:12px;
                letter-spacing:2px;
                text-transform:uppercase;
              ">
                Cakes, Gifts &amp; Beautiful Surprises
              </p>
            </div>

            <div style="padding:32px 25px;">
              <div style="
                display:inline-block;
                padding:7px 12px;
                background-color:#eff5ff;
                border-radius:20px;
                color:#1765D1;
                font-size:11px;
                font-weight:700;
                letter-spacing:0.5px;
                text-transform:uppercase;
              ">
                New Booking
              </div>

              <h1 style="
                margin:18px 0 10px;
                color:#021C73;
                font-size:25px;
                line-height:1.3;
              ">
                You've received a new booking!
              </h1>

              <p style="
                margin:0 0 25px;
                color:#64748b;
                font-size:14px;
                line-height:1.8;
              ">
                Hello Habby Cakes &amp; Surprise,
                <br /><br />
                Someone has submitted a booking request through your website.
                Here are the details of the request:
              </p>

              <div style="
                margin-bottom:24px;
                border:1px solid #e2eaf5;
                border-radius:10px;
                overflow:hidden;
              ">
                <div style="
                  padding:15px;
                  background-color:#eff5ff;
                  color:#021C73;
                  font-size:14px;
                  font-weight:700;
                ">
                  Booking Information
                </div>

                <table
                  role="presentation"
                  cellpadding="0"
                  cellspacing="0"
                  style="
                    width:100%;
                    border-collapse:collapse;
                    background-color:#ffffff;
                  "
                >
                  ${rows}
                </table>
              </div>

              <div style="
                padding:18px;
                background-color:#eff5ff;
                border-left:4px solid #1765D1;
                border-radius:6px;
              ">
                <p style="
                  margin:0 0 6px;
                  color:#021C73;
                  font-size:14px;
                  font-weight:700;
                ">
                  What happens next?
                </p>

                <p style="
                  margin:0;
                  color:#475569;
                  font-size:13px;
                  line-height:1.7;
                ">
                  Contact the customer using the phone number provided
                  to discuss their request, confirm availability, and
                  agree on the booking details.
                </p>
              </div>

              <p style="
                margin:28px 0 0;
                color:#64748b;
                font-size:13px;
                line-height:1.7;
              ">
                Thank you for using your Habby Cakes &amp; Surprise website
                to manage your customer bookings.
              </p>
            </div>

            <div style="
              padding:22px 20px;
              background-color:#021C73;
              text-align:center;
            ">
              <p style="
                margin:0 0 7px;
                color:#ffffff;
                font-size:14px;
                font-weight:700;
              ">
                Habby Cakes &amp; Surprise
              </p>

              <p style="
                margin:0;
                color:#dceaff;
                font-size:11px;
                line-height:1.7;
              ">
                Making every celebration sweeter and every moment special.
              </p>

              <p style="
                margin:14px 0 0;
                color:#b9d5ff;
                font-size:10px;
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

/* =========================================================
   ORDER EMAIL TEMPLATES
========================================================= */

const buildOrderItemsHtml = (order: OrderWithItems): string => {
  const rows = order.items
    .map(
      (item) => `
        <tr>
          <td style="
            padding:13px 10px;
            border-bottom:1px solid #e8edf5;
            color:#172554;
            font-size:13px;
          ">
            ${escapeHtml(item.treatName)}
            <span style="color:#64748b;"> × ${item.quantity}</span>
          </td>

          <td style="
            padding:13px 10px;
            border-bottom:1px solid #e8edf5;
            color:#172554;
            font-size:13px;
            text-align:right;
            white-space:nowrap;
          ">
            ${formatNaira(item.lineTotal)}
          </td>
        </tr>
      `,
    )
    .join("");

  return `
    <table
      role="presentation"
      cellpadding="0"
      cellspacing="0"
      style="width:100%;border-collapse:collapse;margin:20px 0;"
    >
      <thead>
        <tr>
          <th style="
            text-align:left;
            padding:12px 10px;
            background:#eff5ff;
            color:#021C73;
            font-size:13px;
          ">
            Item
          </th>

          <th style="
            text-align:right;
            padding:12px 10px;
            background:#eff5ff;
            color:#021C73;
            font-size:13px;
          ">
            Amount
          </th>
        </tr>
      </thead>

      <tbody>${rows}</tbody>
    </table>

    <div style="
      padding:15px;
      background:#f8faff;
      border-radius:8px;
    ">
      <p style="margin:7px 0;font-size:13px;">
        Subtotal:
        <strong>${formatNaira(order.subtotal)}</strong>
      </p>

      <p style="margin:7px 0;font-size:13px;">
        Delivery fee:
        <strong>${formatNaira(order.deliveryFee)}</strong>
      </p>

      <p style="
        margin:14px 0 0;
        padding-top:12px;
        border-top:1px solid #e2e8f0;
        color:#021C73;
        font-size:17px;
      ">
        Total paid:
        <strong>${formatNaira(order.totalAmount)}</strong>
      </p>
    </div>
  `;
};

const buildCustomerOrderConfirmation = (order: OrderWithItems): string => {
  const trackingUrl = getOrderTrackingUrl(order.trackingCode);

  return emailLayout(
    "Payment Successful",
    `
      <div style="
        display:inline-block;
        padding:7px 12px;
        background:#eff5ff;
        border-radius:20px;
        color:#1765D1;
        font-size:11px;
        font-weight:700;
      ">
        PAYMENT CONFIRMED
      </div>

      <h1 style="
        margin:18px 0 10px;
        color:#021C73;
        font-size:25px;
      ">
        Your order is confirmed!
      </h1>

      <p style="color:#64748b;font-size:14px;line-height:1.8;">
        Hello ${escapeHtml(order.fullName)},
        <br /><br />
        Thank you for shopping with Habby Cakes &amp; Surprise.
        We have successfully received your payment and your order
        is now ready for processing.
      </p>

      <div style="
        margin:22px 0;
        padding:18px;
        background:#eff5ff;
        border-radius:10px;
      ">
        <p style="
          margin:0 0 7px;
          color:#64748b;
          font-size:12px;
        ">
          Your tracking code
        </p>

        <strong style="
          color:#021C73;
          font-size:21px;
          letter-spacing:1px;
        ">
          ${escapeHtml(order.trackingCode)}
        </strong>
      </div>

      <div style="margin:24px 0;text-align:center;">
        <a
          href="${escapeHtml(trackingUrl)}"
          style="
            display:inline-block;
            padding:14px 26px;
            background-color:#021C73;
            color:#ffffff;
            text-decoration:none;
            font-size:14px;
            font-weight:700;
            border-radius:8px;
          "
        >
          Track Your Order
        </a>
      </div>

      <p style="color:#64748b;font-size:12px;line-height:1.7;text-align:center;">
        You can also copy this link into your browser:<br />
        <a
          href="${escapeHtml(trackingUrl)}"
          style="color:#1765D1;word-break:break-all;"
        >${escapeHtml(trackingUrl)}</a>
      </p>

      <h2 style="color:#021C73;font-size:17px;">
        Order summary
      </h2>

      ${buildOrderItemsHtml(order)}

      <h2 style="color:#021C73;font-size:17px;">
        Delivery information
      </h2>

      <p style="color:#475569;font-size:13px;line-height:1.7;">
        ${escapeHtml(order.deliveryAddress)}
      </p>

      <div style="margin:24px 0;text-align:center;">
        <a
          href="${escapeHtml(trackingUrl)}"
          style="
            display:inline-block;
            padding:14px 26px;
            background-color:#021C73;
            color:#ffffff;
            text-decoration:none;
            font-size:14px;
            font-weight:700;
            border-radius:8px;
          "
        >
          Track Your Order
        </a>
      </div>

      <p style="color:#64748b;font-size:12px;line-height:1.7;text-align:center;">
        Keep your tracking code safe. You can also use it on our website
        to check your order progress.
      </p>
    `,
  );
};

const buildAdminNewOrderNotification = (order: OrderWithItems): string => {
  return emailLayout(
    "New Paid Order",
    `
      <div style="
        display:inline-block;
        padding:7px 12px;
        background:#eff5ff;
        border-radius:20px;
        color:#1765D1;
        font-size:11px;
        font-weight:700;
      ">
        NEW PAID ORDER
      </div>

      <h1 style="color:#021C73;font-size:24px;">
        A customer has placed an order!
      </h1>

      <p style="color:#64748b;font-size:14px;line-height:1.7;">
        A new order has been successfully paid for on your website.
        Here are the order and customer details.
      </p>

      <div style="
        margin:20px 0;
        padding:17px;
        background:#eff5ff;
        border-radius:8px;
      ">
        <p style="margin:0 0 7px;color:#64748b;font-size:12px;">
          Tracking code
        </p>

        <strong style="color:#021C73;font-size:20px;">
          ${escapeHtml(order.trackingCode)}
        </strong>
      </div>

      <h2 style="color:#021C73;font-size:17px;">
        Customer information
      </h2>

      <p style="font-size:13px;line-height:1.8;">
        <strong>Name:</strong> ${escapeHtml(order.fullName)}<br />
        <strong>Email:</strong> ${escapeHtml(order.email)}<br />
        <strong>Phone:</strong> ${escapeHtml(order.phoneNumber)}<br />
        <strong>Delivery address:</strong>
        ${escapeHtml(order.deliveryAddress)}
      </p>

      <h2 style="color:#021C73;font-size:17px;">
        Order details
      </h2>

      ${buildOrderItemsHtml(order)}

      <p style="color:#64748b;font-size:13px;line-height:1.7;">
        Log in to your admin dashboard to process this order.
      </p>
    `,
  );
};

const buildDeliveryConfirmation = (order: OrderWithItems): string => {
  const trackingUrl = getOrderTrackingUrl(order.trackingCode);

  return emailLayout(
    "Your Order Has Been Delivered",
    `
      <div style="
        display:inline-block;
        padding:7px 12px;
        background:#eff5ff;
        border-radius:20px;
        color:#1765D1;
        font-size:11px;
        font-weight:700;
      ">
        ORDER DELIVERED
      </div>

      <h1 style="color:#021C73;font-size:25px;">
        Your order has been delivered!
      </h1>

      <p style="color:#64748b;font-size:14px;line-height:1.8;">
        Hello ${escapeHtml(order.fullName)},
        <br /><br />
        We are happy to let you know that your order has been
        marked as delivered.
      </p>

      <div style="
        margin:22px 0;
        padding:18px;
        background:#eff5ff;
        border-radius:10px;
      ">
        <p style="margin:0 0 7px;color:#64748b;font-size:12px;">
          Your tracking code
        </p>

        <strong style="color:#021C73;font-size:20px;">
          ${escapeHtml(order.trackingCode)}
        </strong>
      </div>

      <div style="margin:24px 0;text-align:center;">
        <a
          href="${escapeHtml(trackingUrl)}"
          style="
            display:inline-block;
            padding:14px 26px;
            background-color:#021C73;
            color:#ffffff;
            text-decoration:none;
            font-size:14px;
            font-weight:700;
            border-radius:8px;
          "
        >
          View Order Details
        </a>
      </div>

      <p style="color:#475569;font-size:14px;line-height:1.8;">
        Thank you for choosing Habby Cakes &amp; Surprise.
        We hope you love your order!
      </p>
    `,
  );
};

/* =========================================================
   EMAIL OUTBOX
========================================================= */

type EmailJobInput = {
  orderId: string;
  recipient: string;
  emailType: string;
  subject: string;
  html: string;
};

/**
 * Creates an outbox record using the same transaction
 * as the order update.
 */
export const enqueueEmail = async (
  tx: Prisma.TransactionClient,
  email: EmailJobInput,
): Promise<void> => {
  await tx.emailOutbox.createMany({
    data: [email],
    skipDuplicates: true,
  });
};

/**
 * Queue customer confirmation and admin notification
 * after a payment has been verified.
 */
export const enqueuePaidOrderEmails = async (
  tx: Prisma.TransactionClient,
  order: OrderWithItems,
): Promise<void> => {
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  const businessEmail = process.env.BUSINESS_EMAIL?.trim();

  if (!fromEmail) {
    throw new Error("RESEND_FROM_EMAIL is missing. Cannot queue order emails.");
  }

  if (!order.email?.trim()) {
    throw new Error(`Customer email is missing for order ${order.id}.`);
  }

  if (!businessEmail) {
    throw new Error(
      "BUSINESS_EMAIL is missing. Cannot queue admin order notification.",
    );
  }

  await tx.emailOutbox.createMany({
    data: [
      {
        orderId: order.id,
        recipient: order.email.trim(),
        emailType: "ORDER_CONFIRMATION",
        subject: `Payment confirmed - Order ${order.trackingCode}`,
        html: buildCustomerOrderConfirmation(order),
      },
      {
        orderId: order.id,
        recipient: businessEmail,
        emailType: "ADMIN_NEW_ORDER",
        subject: `New paid order - ${order.trackingCode}`,
        html: buildAdminNewOrderNotification(order),
      },
    ],
    skipDuplicates: true,
  });
};

/**
 * Queue a customer delivery confirmation.
 */
export const enqueueDeliveryEmail = async (
  tx: Prisma.TransactionClient,
  order: OrderWithItems,
): Promise<void> => {
  if (!process.env.RESEND_FROM_EMAIL) {
    throw new Error(
      "RESEND_FROM_EMAIL is missing. Cannot queue delivery email.",
    );
  }

  if (!order.email?.trim()) {
    throw new Error(`Customer email is missing for order ${order.id}.`);
  }

  await enqueueEmail(tx, {
    orderId: order.id,
    recipient: order.email.trim(),
    emailType: "ORDER_DELIVERED",
    subject: `Your order has been delivered - ${order.trackingCode}`,
    html: buildDeliveryConfirmation(order),
  });
};

/* =========================================================
   EMAIL OUTBOX PROCESSOR
========================================================= */

const MAX_EMAIL_ATTEMPTS = 5;
const EMAIL_PROCESS_INTERVAL_MS = 15_000;
const EMAIL_PROCESS_BATCH_SIZE = 10;
const STALE_PROCESSING_MINUTES = 10;

let processorStarted = false;
let processorRunning = false;

const processOneEmail = async (emailId: string): Promise<void> => {
  /*
   * Claim the email atomically.
   * Only one process can change a PENDING email to PROCESSING.
   */
  const claimed = await prisma.emailOutbox.updateMany({
    where: {
      id: emailId,
      status: EmailDeliveryStatus.PENDING,
      nextAttemptAt: {
        lte: new Date(),
      },
    },
    data: {
      status: EmailDeliveryStatus.PROCESSING,
      attempts: {
        increment: 1,
      },
    },
  });

  if (claimed.count !== 1) {
    return;
  }

  const email = await prisma.emailOutbox.findUnique({
    where: {
      id: emailId,
    },
  });

  if (!email) {
    return;
  }

  try {
    const fromEmail = process.env.RESEND_FROM_EMAIL;

    if (!fromEmail) {
      throw new Error("RESEND_FROM_EMAIL is missing.");
    }

    const { error } = await resend.emails.send({
      from: fromEmail,
      to: [email.recipient],
      subject: email.subject,
      html: email.html,
    });

    if (error) {
      throw new Error(error.message);
    }

    await prisma.emailOutbox.update({
      where: {
        id: email.id,
      },
      data: {
        status: EmailDeliveryStatus.SENT,
        sentAt: new Date(),
        lastError: null,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown email delivery error.";

    const shouldRetry = email.attempts < MAX_EMAIL_ATTEMPTS;

    /*
     * Exponential retry delay:
     * 1, 2, 4, 8 minutes.
     */
    const delayMinutes = Math.min(2 ** Math.max(email.attempts - 1, 0), 60);

    await prisma.emailOutbox.update({
      where: {
        id: email.id,
      },
      data: {
        status: shouldRetry
          ? EmailDeliveryStatus.PENDING
          : EmailDeliveryStatus.FAILED,
        nextAttemptAt: new Date(Date.now() + delayMinutes * 60_000),
        lastError: message.slice(0, 2000),
      },
    });

    console.error(
      `Email ${email.id} failed on attempt ${email.attempts}:`,
      message,
    );
  }
};

/**
 * Recover emails left in PROCESSING after an interrupted
 * server run. This should only run after the stale threshold.
 */
const recoverStaleEmails = async (): Promise<void> => {
  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MINUTES * 60_000);

  await prisma.emailOutbox.updateMany({
    where: {
      status: EmailDeliveryStatus.PROCESSING,
      updatedAt: {
        lt: staleBefore,
      },
    },
    data: {
      status: EmailDeliveryStatus.PENDING,
      nextAttemptAt: new Date(),
      lastError: "Recovered after an interrupted email processing attempt.",
    },
  });
};

/**
 * Processes a batch of pending emails.
 */
export const processEmailOutbox = async (): Promise<void> => {
  if (processorRunning) {
    return;
  }

  processorRunning = true;

  try {
    await recoverStaleEmails();

    const pendingEmails = await prisma.emailOutbox.findMany({
      where: {
        status: EmailDeliveryStatus.PENDING,
        nextAttemptAt: {
          lte: new Date(),
        },
      },
      orderBy: {
        createdAt: "asc",
      },
      take: EMAIL_PROCESS_BATCH_SIZE,
      select: {
        id: true,
      },
    });

    await Promise.all(pendingEmails.map((email) => processOneEmail(email.id)));
  } catch (error) {
    console.error("Email outbox processor error:", error);
  } finally {
    processorRunning = false;
  }
};

/**
 * Starts the email processor.
 */
export const startEmailOutboxProcessor = (): void => {
  if (processorStarted) {
    return;
  }

  processorStarted = true;

  void processEmailOutbox();

  setInterval(() => {
    void processEmailOutbox();
  }, EMAIL_PROCESS_INTERVAL_MS);

  console.log("Email outbox processor started.");
};
