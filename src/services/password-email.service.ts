import { resend } from "../config/resend";

const escapeHtml = (value: string): string =>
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

export const sendAdminPasswordResetEmail = async (
  email: string,
  resetUrl: string,
): Promise<void> => {
  const fromEmail = process.env.RESEND_FROM_EMAIL;

  if (!fromEmail) {
    throw new Error("RESEND_FROM_EMAIL is missing.");
  }

  const safeUrl = escapeHtml(resetUrl);
  const logoUrl = process.env.BUSINESS_LOGO_URL;

  const logo = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="Habby Cakes & Surprise" width="90" style="display:block;margin:0 auto 12px;height:auto;" />`
    : `<div style="color:#ffffff;font-size:24px;font-weight:800;margin-bottom:8px;">Habby Cakes <span style="color:#b9d5ff;">&amp; Surprise</span></div>`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Reset your admin password</title>
      </head>
      <body style="margin:0;padding:30px 12px;background:#f1f5fb;font-family:Arial,Helvetica,sans-serif;color:#172554;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e4eaf3;">
          <div style="background:#021C73;padding:32px 20px;text-align:center;">
            ${logo}
            <p style="margin:0;color:#dceaff;font-size:12px;letter-spacing:2px;text-transform:uppercase;">
              Cakes, Gifts &amp; Beautiful Surprises
            </p>
          </div>

          <div style="padding:32px 25px;">
            <h1 style="margin:0 0 15px;color:#021C73;font-size:24px;">
              Reset your password
            </h1>

            <p style="color:#64748b;font-size:14px;line-height:1.8;">
              We received a request to reset the password for your Habby Cakes &amp; Surprise administrator account.
              Click the button below to choose a new password.
            </p>

            <div style="text-align:center;margin:28px 0;">
              <a href="${safeUrl}" style="display:inline-block;padding:14px 25px;background:#021C73;color:#ffffff;text-decoration:none;border-radius:9px;font-size:14px;font-weight:700;">
                Reset Password
              </a>
            </div>

            <p style="color:#64748b;font-size:13px;line-height:1.7;">
              This link expires in 15 minutes and can only be used once.
              If you did not request a password reset, you can safely ignore this email.
            </p>

            <p style="color:#94a3b8;font-size:12px;line-height:1.7;word-break:break-all;">
              If the button does not work, copy this link into your browser:<br />
              ${safeUrl}
            </p>
          </div>

          <div style="padding:22px 20px;background:#021C73;text-align:center;">
            <p style="margin:0;color:#ffffff;font-size:14px;font-weight:700;">
              Habby Cakes &amp; Surprise
            </p>
            <p style="margin:10px 0 0;color:#b9d5ff;font-size:10px;">
              Automated security email. Please do not reply.
            </p>
          </div>
        </div>
      </body>
    </html>
  `;

  const { error } = await resend.emails.send({
    from: fromEmail,
    to: [email],
    subject: "Reset your Habby Cakes admin password",
    html,
  });

  if (error) {
    throw new Error(error.message);
  }
};
