import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';

export const runtime = 'nodejs';

function buildEmailHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Test Email</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f4f4; font-family: Arial, sans-serif;">

  <!-- Outer wrapper -->
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f4f4f4;">
    <tr>
      <td align="center" style="padding: 40px 20px;">

        <!-- Email container (max 600px) -->
        <table width="600" cellpadding="0" cellspacing="0" border="0"
          style="max-width: 600px; width: 100%; background-color: #ffffff; border-radius: 8px; overflow: hidden;">

          <!-- Header -->
          <tr>
            <td align="center" style="background-color: #1a1a2e; padding: 32px 40px;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center">
                    <h1 style="margin: 0; color: #ffffff; font-family: Arial, sans-serif; font-size: 26px; font-weight: bold; letter-spacing: 1px;">
                      Media Processing Studio
                    </h1>
                    <p style="margin: 8px 0 0 0; color: #a0aec0; font-family: Arial, sans-serif; font-size: 14px;">
                      Automated Email Notification
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 40px 40px 24px 40px;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <h2 style="margin: 0 0 16px 0; color: #1a1a2e; font-family: Arial, sans-serif; font-size: 20px; font-weight: bold;">
                      Hello there!
                    </h2>
                    <p style="margin: 0 0 16px 0; color: #4a5568; font-family: Arial, sans-serif; font-size: 15px; line-height: 1.6;">
                      This is a test email sent from the <strong>Media Processing Studio</strong> API. Your email integration is working correctly with both Gmail and Outlook.
                    </p>
                    <p style="margin: 0 0 24px 0; color: #4a5568; font-family: Arial, sans-serif; font-size: 15px; line-height: 1.6;">
                      You can now use this setup to send transactional emails, notifications, or any automated messages from your application.
                    </p>
                  </td>
                </tr>

                <!-- Info box -->
                <tr>
                  <td style="background-color: #eef2ff; border-left: 4px solid #4f46e5; padding: 16px 20px; border-radius: 4px;">
                    <p style="margin: 0; color: #3730a3; font-family: Arial, sans-serif; font-size: 14px; font-weight: bold;">
                      Email Details
                    </p>
                    <p style="margin: 8px 0 0 0; color: #4338ca; font-family: Arial, sans-serif; font-size: 13px; line-height: 1.5;">
                      Sent via: Gmail SMTP (Nodemailer)<br />
                      Template: Table-based HTML layout<br />
                      Compatibility: Gmail &amp; Outlook
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- CTA Button (bulletproof table-based button) -->
          <tr>
            <td align="center" style="padding: 8px 40px 40px 40px;">
              <table cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="background-color: #4f46e5; border-radius: 6px;">
                    <a href="https://example.com"
                      target="_blank"
                      style="display: inline-block; padding: 14px 32px; color: #ffffff; font-family: Arial, sans-serif; font-size: 15px; font-weight: bold; text-decoration: none; border-radius: 6px; background-color: #4f46e5;">
                      Visit Media Processing Studio
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="padding: 0 40px;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="border-top: 1px solid #e2e8f0; font-size: 0; line-height: 0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 24px 40px 32px 40px; background-color: #f8fafc;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center">
                    <p style="margin: 0 0 8px 0; color: #718096; font-family: Arial, sans-serif; font-size: 13px;">
                      &copy; 2026 Media Processing Studio. All rights reserved.
                    </p>
                    <p style="margin: 0; color: #a0aec0; font-family: Arial, sans-serif; font-size: 12px; line-height: 1.5;">
                      You received this email because a test was triggered via the API.<br />
                      If you did not request this, please ignore this message.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>
        <!-- End email container -->

      </td>
    </tr>
  </table>

</body>
</html>`;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { to } = body;

    if (!to || typeof to !== 'string' || !to.includes('@')) {
      return NextResponse.json(
        { success: false, error: 'A valid recipient email address is required.' },
        { status: 400 }
      );
    }

    const gmailUser = process.env.GMAIL_USER;
    const gmailPass = process.env.GMAIL_APP_PASSWORD;

    if (!gmailUser || !gmailPass) {
      return NextResponse.json(
        { success: false, error: 'Gmail credentials are not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in your .env.local file.' },
        { status: 500 }
      );
    }

    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    await transporter.verify();

    const info = await transporter.sendMail({
      from: `"Media Processing Studio" <${gmailUser}>`,
      to,
      subject: 'Test Email from Media Processing Studio',
      text: 'This is a test email from Media Processing Studio. Your email integration is working correctly.',
      html: buildEmailHtml(),
    });

    return NextResponse.json({
      success: true,
      message: 'Email sent successfully.',
      messageId: info.messageId,
      recipient: to,
    });
  } catch (error) {
    console.error('Error sending email:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to send email.',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
