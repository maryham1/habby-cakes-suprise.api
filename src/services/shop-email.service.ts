
import { Resend } from "resend";
import prisma from "../config/prisma";

const resendApiKey = process.env.RESEND_API_KEY;
const senderEmail = process.env.RESEND_FROM_EMAIL;
const businessEmail = process.env.BUSINESS_EMAIL;
const businessLogoUrl = process.env.BUSINESS_LOGO_URL;

if (!resendApiKey) {
  throw new Error("RESEND_API_KEY is missing.");
}

if (!senderEmail) {
  throw new Error("RESEND_FROM_EMAIL is missing.");
}

if (!businessEmail) {
  throw new Error("BUSINESS_EMAIL is missing.");
}

const resend = new Resend(resendApiKey);

interface OrderEmailItem {
  treatName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

interface OrderEmailDetails {
  id: string;
  trackingCode: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  deliveryAddress: string;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  paidAt: Date | null;
  items: OrderEmailItem[];
}

export class ShopEmailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShopEmailError";
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

function formatNaira(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(date: Date | null): string {
  if (!date) {
    return "Payment confirmed";
  }

  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(date);
}

function emailHeader(): string {
  const logo = businessLogoUrl
    ? `
      <img
        src="${escapeHtml(businessLogoUrl)}"
        alt="Habby Cakes & Surprise"
        style="max-width:150px;max-height:75px;object-fit:contain;margin-bottom:18px;"
      />
    `
    : `
      <div style="font-size:23px;font-weight:700;color:#ffffff;margin-bottom:18px;">
        Habby Cakes & Surprise
      </div>
    `;

  return `
    <div style="background:#021C73;padding:30px 24px;text-align:center;">
      ${logo}
      <h1 style="color:#ffffff;font-size:23px;margin:0;">
        Thank you for shopping with us!
      </h1>
    </div>
  `;
}

function emailFooter(): string {
  return `
    <div style="background:#EFF5FF;padding:22px;text-align:center;color:#52627A;font-size:13px;">
      <p style="margin:0 0 8px;">
        Habby Cakes & Surprise
      </p>
      <p style="margin:0 0 8px;">
        Making your special moments memorable.
      </p>
      <p style="margin:0;">
        <a
          href="https://www.instagram.com/habbycakes12/"
          style="color:#1765D1;text-decoration:none;"
        >
          Instagram
        </a>
        &nbsp;|&nbsp;
        <a
          href="https://www.tiktok.com/@habbycakesandsurprise"
          style="color:#1765D1;text-decoration:none;"
        >
          TikTok
        </a>
      </p>
    </div>
  `;
}

function orderItemsTable(items: OrderEmailItem[]): string {
  const rows = items
    .map(
      (item) => `
        <tr>
          <td style="padding:12px 8px;border-bottom:1px solid #E5EAF2;">
            ${escapeHtml(item.treatName)}
          </td>
          <td style="padding:12px 8px;border-bottom:1px solid #E5EAF2;text-align:center;">
            ${item.quantity}
          </td>
          <td style="padding:12px 8px;border-bottom:1px solid #E5EAF2;text-align:right;">
            ${formatNaira(item.lineTotal)}
          </td>
        </tr>
      `
    )
    .join("");

  return `
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <thead>
        <tr style="background:#EFF5FF;">
          <th style="padding:12px 8px;text-align:left;">Treat</th>
          <th style="padding:12px 8px;text-align:center;">Qty</th>
          <th style="padding:12px 8px;text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function totalsTable(order: OrderEmailDetails): string {
  return `
    <table style="width:100%;margin-top:18px;border-collapse:collapse;font-size:14px;">
      <tr>
        <td style="padding:8px 0;color:#52627A;">Subtotal</td>
        <td style="padding:8px 0;text-align:right;">
          ${formatNaira(order.subtotal)}
        </td>
      </tr>
      <tr>
        <td style="padding:8px 0;color:#52627A;">Delivery fee</td>
        <td style="padding:8px 0;text-align:right;">
          ${formatNaira(order.deliveryFee)}
        </td>
      </tr>
      <tr>
        <td style="padding:14px 0;border-top:1px solid #DCEAFF;font-weight:700;color:#021C73;">
          Total paid
        </td>
        <td style="padding:14px 0;border-top:1px solid #DCEAFF;text-align:right;font-weight:700;color:#021C73;font-size:18px;">
          ${formatNaira(order.totalAmount)}
        </td>
      </tr>
    </table>
  `;
}

function customerEmailHtml(order: OrderEmailDetails): string {
  return `
    <div style="background:#F6F8FC;padding:25px 12px;font-family:Arial,sans-serif;">
      <div style="max-width:620px;margin:auto;background:#ffffff;border-radius:12px;overflow:hidden;">
        ${emailHeader()}

        <div style="padding:28px 24px;color:#27364B;">
          <h2 style="font-size:19px;color:#021C73;">
            Hello ${escapeHtml(order.fullName)},
          </h2>

          <p style="line-height:1.7;">
            Your payment has been successfully verified. Your order is now confirmed, and we are excited to prepare it for you.
          </p>

          <div style="background:#EFF5FF;padding:18px;border-radius:9px;margin:22px 0;">
            <p style="margin:0 0 7px;color:#52627A;font-size:13px;">
              YOUR ORDER TRACKING CODE
            </p>
            <p style="font-size:25px;font-weight:700;letter-spacing:2px;color:#1765D1;margin:0;">
              ${escapeHtml(order.trackingCode)}
            </p>
            <p style="font-size:12px;color:#52627A;margin:10px 0 0;">
              Keep this code safe. You will need it to track your order.
            </p>
          </div>

          <h3 style="color:#021C73;font-size:16px;">
            Order summary
          </h3>

          ${orderItemsTable(order.items)}
          ${totalsTable(order)}

          <h3 style="color:#021C73;font-size:15px;margin-top:26px;">
            Delivery details
          </h3>

          <p style="line-height:1.8;font-size:14px;">
            <strong>Name:</strong> ${escapeHtml(order.fullName)}<br/>
            <strong>Phone:</strong> ${escapeHtml(order.phoneNumber)}<br/>
            <strong>Address:</strong> ${escapeHtml(order.deliveryAddress)}<br/>
            <strong>Payment verified:</strong> ${formatDate(order.paidAt)}
          </p>

          <p style="line-height:1.7;margin-top:24px;">
            Thank you for choosing Habby Cakes & Surprise. We appreciate your order!
          </p>
        </div>

        ${emailFooter()}
      </div>
    </div>
  `;
}

function adminEmailHtml(order: OrderEmailDetails): string {
  return `
    <div style="background:#F6F8FC;padding:25px 12px;font-family:Arial,sans-serif;">
      <div style="max-width:620px;margin:auto;background:#ffffff;border-radius:12px;overflow:hidden;">
        <div style="background:#021C73;padding:25px;color:#ffffff;">
          <h1 style="font-size:22px;margin:0;">
            New Paid Order
          </h1>
          <p style="margin:10px 0 0;color:#DCEAFF;">
            A customer has successfully completed payment.
          </p>
        </div>

        <div style="padding:25px;color:#27364B;">
          <div style="background:#EFF5FF;padding:16px;border-radius:8px;margin-bottom:20px;">
            <p style="margin:0 0 8px;font-size:13px;color:#52627A;">
              TRACKING CODE
            </p>
            <strong style="font-size:22px;color:#1765D1;">
              ${escapeHtml(order.trackingCode)}
            </strong>
          </div>

          <h3 style="color:#021C73;">Customer details</h3>

          <p style="line-height:1.9;font-size:14px;">
            <strong>Name:</strong> ${escapeHtml(order.fullName)}<br/>
            <strong>Email:</strong> ${escapeHtml(order.email)}<br/>
            <strong>Phone:</strong> ${escapeHtml(order.phoneNumber)}<br/>
            <strong>Delivery address:</strong> ${escapeHtml(order.deliveryAddress)}
          </p>

          <h3 style="color:#021C73;margin-top:25px;">
            Purchased treats
          </h3>

          ${orderItemsTable(order.items)}
          ${totalsTable(order)}

          <p style="font-size:13px;color:#52627A;margin-top:20px;">
            Payment verified at ${formatDate(order.paidAt)}.
          </p>
        </div>
      </div>
    </div>
  `;
}

/**
 * Call this only after a successful payment has been verified
 * and the order has been marked as PAID in the database.
 *
 * Both emails are attempted independently so one delivery failure
 * does not prevent the other email from being sent.
 */
export async function sendPaidOrderEmails(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
    },
  });

  if (!order) {
    throw new ShopEmailError("Order not found.");
  }

  if (order.paymentStatus !== "PAID" || !order.paidAt) {
    throw new ShopEmailError(
      "Cannot send paid-order emails before payment is verified."
    );
  }

  const emailOrder: OrderEmailDetails = {
    id: order.id,
    trackingCode: order.trackingCode,
    fullName: order.fullName,
    email: order.email,
    phoneNumber: order.phoneNumber,
    deliveryAddress: order.deliveryAddress,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    totalAmount: order.totalAmount,
    paidAt: order.paidAt,
    items: order.items.map((item) => ({
      treatName: item.treatName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
    })),
  };

  const results = await Promise.allSettled([
    resend.emails.send({
      from: senderEmail!,
      to: [emailOrder.email],
      subject: `Your Habby Cakes order is confirmed — ${emailOrder.trackingCode}`,
      html: customerEmailHtml(emailOrder),
    }),

    resend.emails.send({
      from: senderEmail!,
      to: [businessEmail!],
      subject: `New paid order — ${emailOrder.trackingCode}`,
      html: adminEmailHtml(emailOrder),
    }),
  ]);

  const customerResult = results[0];
  const adminResult = results[1];

  const errors: string[] = [];

  if (customerResult.status === "rejected") {
    errors.push("Customer email failed.");
  } else if (customerResult.value.error) {
    errors.push("Customer email failed.");
  }

  if (adminResult.status === "rejected") {
    errors.push("Admin email failed.");
  } else if (adminResult.value.error) {
    errors.push("Admin email failed.");
  }

  if (errors.length > 0) {
    throw new ShopEmailError(errors.join(" "));
  }

  return {
    customerEmailSent: true,
    adminEmailSent: true,
  };
}
