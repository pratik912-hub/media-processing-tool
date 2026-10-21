import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { logEmail } from '@/lib/email-logger';

export const runtime = 'nodejs';

function createTransporter() {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;

  if (!user || !pass) {
    throw new Error(
      'Gmail credentials are not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in .env.local'
    );
  }

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });
}

/**
 * Wraps the user's HTML exactly like Brevo does:
 * - Full DOCTYPE + MSO namespace declarations
 * - CSS resets for Outlook (mso-line-height-rule, mso-margin, etc.)
 * - 100% width outer table with background
 * - Centered 600px container via align="center" + MSO conditional table
 * - If the HTML already has a full <html> structure, extract just the <body> content
 */
function wrapLikeBrevo(userHtml: string): string {
  // If user provided a full HTML document, extract only what's inside <body>
  const bodyMatch = userHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const innerContent = bodyMatch ? bodyMatch[1].trim() : userHtml.trim();

  // Also extract any <style> blocks from the user's <head> to preserve their styles
  const headStyleMatches = [...userHtml.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)];
  const userStyles = headStyleMatches.map((m) => m[1]).join('\n');

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="x-apple-disable-message-reformatting" />
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:AllowPNG/>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style type="text/css">
    /* Brevo-style resets */
    body, #bodyTable {
      margin: 0 !important;
      padding: 0 !important;
      width: 100% !important;
    }
    body {
      font-family: Arial, sans-serif;
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    img {
      border: 0;
      outline: none;
      text-decoration: none;
      -ms-interpolation-mode: bicubic;
    }
    table {
      border-collapse: collapse !important;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    /* Outlook line-height fix */
    p, a, li, td, blockquote {
      mso-line-height-rule: exactly;
    }
    /* Prevent Outlook from adding extra spacing */
    p {
      margin: 0;
      padding: 0;
    }
    /* iOS blue links fix */
    a[x-apple-data-detectors] {
      color: inherit !important;
      text-decoration: none !important;
    }
    ${userStyles}
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,sans-serif;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">

  <!-- Brevo-style outer wrapper: 100% width, centers everything -->
  <table id="bodyTable" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
    bgcolor="#f4f4f4" style="background-color:#f4f4f4;width:100%;margin:0;padding:0;">
    <tr>
      <td align="center" valign="top" style="padding:0;">

        <!--[if mso]>
        <table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" width="600">
        <tr><td>
        <![endif]-->

        <!-- Inner container — Brevo uses align="center" + max-width for non-Outlook clients -->
        <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"
          style="max-width:600px;width:100%;margin:0 auto;">
          <tr>
            <td style="padding:0;">
              ${innerContent}
            </td>
          </tr>
        </table>

        <!--[if mso]>
        </td></tr>
        </table>
        <![endif]-->

      </td>
    </tr>
  </table>

</body>
</html>`;
}

/**
 * POST /api/send-template-email
 * Body: { to: string, subject: string, html: string }
 * Wraps the HTML exactly like Brevo before sending.
 */
export async function POST(request: NextRequest) {
  let recipientEmail = '';

  try {
    const body = await request.json();
    const { to, subject, html } = body;

    recipientEmail = (to ?? '').trim();
    if (!recipientEmail || !recipientEmail.includes('@')) {
      return NextResponse.json(
        { success: false, error: 'A valid recipient email address (to) is required.' },
        { status: 400 }
      );
    }

    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      return NextResponse.json(
        { success: false, error: 'subject is required.' },
        { status: 400 }
      );
    }

    if (!html || typeof html !== 'string' || !html.trim()) {
      return NextResponse.json(
        { success: false, error: 'html is required.' },
        { status: 400 }
      );
    }

    const transporter = createTransporter();
    await transporter.verify();

    const wrappedHtml = wrapLikeBrevo(html);

    const info = await transporter.sendMail({
      from: `"Media Processing Studio" <${process.env.GMAIL_USER}>`,
      to: recipientEmail,
      subject: subject.trim(),
      html: wrappedHtml,
      // Plain-text fallback — strip tags
      text: html.replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, ' ').trim(),
    });

    logEmail({
      timestamp: new Date().toISOString(),
      recipient: recipientEmail,
      templateId: 'custom-html',
      templateName: 'Custom HTML',
      messageId: info.messageId,
      status: 'success',
    });

    return NextResponse.json({
      success: true,
      message: 'Email sent successfully.',
      messageId: info.messageId,
      recipient: recipientEmail,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[send-template-email] Error:', message);

    logEmail({
      timestamp: new Date().toISOString(),
      recipient: recipientEmail,
      templateId: 'custom-html',
      templateName: 'Custom HTML',
      messageId: '',
      status: 'failed',
      error: message,
    });

    return NextResponse.json(
      { success: false, error: 'Failed to send email.', details: message },
      { status: 500 }
    );
  }
}
