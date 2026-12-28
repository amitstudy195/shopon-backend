const nodemailer = require('nodemailer');

function createTransporter() {
  const gmailUser = (process.env.GMAIL_USER || '').trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').trim();

  if (gmailUser && gmailPass) {
    return {
      from: (process.env.SMTP_FROM || gmailUser).trim(),
      transporter: nodemailer.createTransport({
        service: 'gmail',
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      }),
    };
  }

  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (host && user && pass) {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
    return {
      from: (process.env.SMTP_FROM || user).trim(),
      transporter: nodemailer.createTransport({
        host,
        port,
        secure,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
        auth: { user, pass },
      }),
    };
  }

  return null;
}

async function sendViaHttpsApi({ toEmail, subject, text, html }) {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    const fromEmail = (process.env.SMTP_FROM || process.env.RESEND_FROM || 'onboarding@resend.dev').trim();
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `ShopOn Security <${fromEmail}>`,
        to: [toEmail],
        subject,
        text,
        html,
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Resend API error (${res.status}): ${errBody}`);
    }
    return true;
  }

  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  if (brevoKey) {
    const senderEmail = (process.env.SMTP_FROM || process.env.GMAIL_USER || '').trim();
    if (!senderEmail) {
      throw new Error('Set GMAIL_USER or SMTP_FROM along with BREVO_API_KEY.');
    }
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'ShopOn Security', email: senderEmail },
        to: [{ email: toEmail }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Brevo API error (${res.status}): ${errBody}`);
    }
    return true;
  }

  return false;
}

async function sendPasswordResetEmail(toEmail, code, userName = '') {
  const safeName = String(userName || '').trim() || 'ShopOn Member';
  const subject = `${code} is your ShopOn password reset code`;
  const text = [
    `Hi ${safeName},`,
    '',
    'We received a request to reset the password for your ShopOn account.',
    '',
    `Your One-Time Password (OTP): ${code}`,
    'This code is valid for 10 minutes.',
    '',
    'Security Notice: Never share this code with anyone. ShopOn staff will never ask for your OTP or password.',
    '',
    'If you did not request a password reset, you can safely ignore this email.',
    '',
    '— ShopOn Security Team',
  ].join('\n');

  const html = `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ShopOn Password Reset</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F9FAFB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
      Your ShopOn password reset code is ${code}. Valid for 10 minutes.
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F9FAFB;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border-radius:20px;overflow:hidden;border:1px solid #FCE7F3;box-shadow:0 8px 24px rgba(17,24,39,0.06);">
            
            <!-- Header Banner -->
            <tr>
              <td style="background:linear-gradient(135deg,#FF007A 0%,#FF4D9D 100%);padding:26px 28px;text-align:left;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td>
                      <span style="display:inline-block;font-size:24px;font-weight:900;letter-spacing:-0.5px;color:#FFFFFF;">ShopOn</span>
                      <div style="font-size:12px;color:rgba(255,255,255,0.9);margin-top:2px;font-weight:600;">
                        Watch. Bid. Shop. Own.
                      </div>
                    </td>
                    <td align="right" valign="middle">
                      <span style="display:inline-block;background:rgba(255,255,255,0.2);color:#FFFFFF;font-size:11px;font-weight:700;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,0.35);">
                        SECURITY VERIFICATION
                      </span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Body -->
            <tr>
              <td style="padding:30px 28px 24px;">
                <h1 style="margin:0 0 10px;font-size:20px;font-weight:800;color:#111827;">
                  Reset your password
                </h1>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
                  Hi <strong>${safeName}</strong>,
                </p>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#4B5563;">
                  We received a request to reset the password for your ShopOn account. Please use the verification code below in the app to set a new password:
                </p>

                <!-- OTP Box -->
                <div style="background-color:#FDF2F8;border:1.5px dashed #FF007A;border-radius:16px;padding:22px 16px;text-align:center;margin:0 0 22px;">
                  <div style="font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#BE185D;margin-bottom:8px;">
                    ONE-TIME VERIFICATION CODE
                  </div>
                  <div style="font-size:34px;font-weight:900;letter-spacing:10px;color:#111827;font-family:'Courier New',Courier,monospace;margin-left:10px;">
                    ${code}
                  </div>
                  <div style="margin-top:10px;">
                    <span style="display:inline-block;background-color:#FFFFFF;color:#9D174D;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;border:1px solid #FBCFE8;">
                      ⏱ Valid for 10 minutes
                    </span>
                  </div>
                </div>

                <!-- Security Notice -->
                <div style="background-color:#F9FAFB;border-left:3px solid #FF007A;border-radius:6px;padding:12px 14px;margin-bottom:18px;">
                  <p style="margin:0;font-size:12px;line-height:1.5;color:#4B5563;">
                    <strong style="color:#111827;">Keep your account safe:</strong> Never share this OTP with anyone. ShopOn support will never ask you for your password or verification code.
                  </p>
                </div>

                <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;">
                  Didn’t request a password reset? You can safely ignore this email—your account remains secure.
                </p>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td style="background-color:#F9FAFB;padding:18px 28px;border-top:1px solid #F3F4F6;text-align:center;">
                <p style="margin:0;font-size:11px;color:#9CA3AF;line-height:1.5;">
                  Sent by <strong>ShopOn Security</strong> • Please do not reply to this automated email.<br/>
                  © ${new Date().getFullYear()} ShopOn Live Commerce. All rights reserved.
                </p>
              </td>
            </tr>

          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>
  `;

  const sentByHttps = await sendViaHttpsApi({ toEmail, subject, text, html });
  if (sentByHttps) return;

  const mailer = createTransporter();
  if (!mailer) {
    const err = new Error(
      'Email service is not configured. Add BREVO_API_KEY / RESEND_API_KEY (recommended for Render) or GMAIL_USER + GMAIL_APP_PASSWORD in backend ENV.'
    );
    err.statusCode = 503;
    throw err;
  }

  try {
    await mailer.transporter.sendMail({
      from: `"ShopOn Security" <${mailer.from}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
  } catch (smtpErr) {
    const msg = String(smtpErr?.message || '');
    if (/timeout|ETIMEDOUT|ECONNREFUSED|ENETUNREACH/i.test(msg)) {
      const err = new Error(
        'SMTP port is blocked by hosting (Render). Add BREVO_API_KEY or RESEND_API_KEY in Render Environment Variables to send OTP emails over HTTPS.'
      );
      err.statusCode = 504;
      throw err;
    }
    throw smtpErr;
  }
}

module.exports = {
  sendPasswordResetEmail,
};
