export interface EmailTemplate {
  id: string;
  name: string;
  description: string;
  subject: string;
  /** Handlebars HTML body. Placeholders: {{name}}, {{link}}, {{message}}, {{buttonText}}, {{year}} */
  html: string;
  /** Default values shown in the UI for dynamic data fields */
  defaultData: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Shared layout helpers (inline CSS, table-based, Gmail + Outlook safe)
// ---------------------------------------------------------------------------

function wrapInLayout(
  headerTitle: string,
  headerSubtitle: string,
  bodyContent: string,
  footerNote: string
): string {
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8" />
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
  <title>Media Processing Studio</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,sans-serif;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">

  <!-- Outer wrapper -->
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f4;">
    <tr>
      <td align="center" style="padding:40px 20px;">

        <!--[if mso]>
        <table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" width="600">
        <tr>
        <td>
        <![endif]-->

        <!-- Container: max-width enforced via MSO table above for Outlook -->
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"
          style="max-width:600px;width:100%;background-color:#ffffff;">

          <!-- Header -->
          <tr>
            <td align="center" bgcolor="#1a1a2e" style="background-color:#1a1a2e;padding:32px 40px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center">
                    <h1 style="margin:0;color:#ffffff;font-family:Arial,sans-serif;font-size:24px;font-weight:bold;letter-spacing:1px;mso-line-height-rule:exactly;line-height:32px;">
                      ${headerTitle}
                    </h1>
                    <p style="margin:8px 0 0 0;color:#a0aec0;font-family:Arial,sans-serif;font-size:13px;mso-line-height-rule:exactly;line-height:20px;">
                      ${headerSubtitle}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body -->
          ${bodyContent}

          <!-- Divider -->
          <tr>
            <td style="padding:0 40px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="border-top:1px solid #e2e8f0;font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td bgcolor="#f8fafc" style="padding:24px 40px 32px 40px;background-color:#f8fafc;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center">
                    <p style="margin:0 0 6px 0;color:#718096;font-family:Arial,sans-serif;font-size:13px;mso-line-height-rule:exactly;line-height:20px;">
                      &copy; {{year}} Media Processing Studio. All rights reserved.
                    </p>
                    <p style="margin:0;color:#a0aec0;font-family:Arial,sans-serif;font-size:12px;mso-line-height-rule:exactly;line-height:18px;">
                      ${footerNote}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>

        <!--[if mso]>
        </td>
        </tr>
        </table>
        <![endif]-->

      </td>
    </tr>
  </table>

</body>
</html>`;
}

function bulletproofButton(label: string, href: string, color = '#4f46e5'): string {
  return `
  <!-- CTA Button (VML bulletproof for Outlook + standard for Gmail/Apple Mail) -->
  <tr>
    <td align="center" style="padding:8px 40px 32px 40px;">
      <!--[if mso]>
      <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word"
        href="${href}" style="height:48px;v-text-anchor:middle;width:200px;" arcsize="12%" strokecolor="${color}" fillcolor="${color}">
        <w:anchorlock/>
        <center style="color:#ffffff;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${label}</center>
      </v:roundrect>
      <![endif]-->
      <!--[if !mso]><!-->
      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td align="center" bgcolor="${color}" style="background-color:${color};border-radius:6px;">
            <a href="${href}" target="_blank"
              style="display:inline-block;padding:14px 32px;color:#ffffff;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;text-decoration:none;background-color:${color};border-radius:6px;mso-hide:all;">
              ${label}
            </a>
          </td>
        </tr>
      </table>
      <!--<![endif]-->
    </td>
  </tr>`;
}

// ---------------------------------------------------------------------------
// Template definitions
// ---------------------------------------------------------------------------

const welcomeTemplate: EmailTemplate = {
  id: 'welcome',
  name: 'Welcome Email',
  description: 'Sent to new users after registration',
  subject: 'Welcome to Media Processing Studio, {{name}}!',
  defaultData: {
    name: 'John Doe',
    link: 'https://example.com/dashboard',
    buttonText: 'Get Started',
  },
  html: wrapInLayout(
    'Welcome to Media Processing Studio!',
    'We\'re glad to have you on board',
    `
    <!-- Content -->
    <tr>
      <td style="padding:40px 40px 24px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td>
              <h2 style="margin:0 0 16px 0;color:#1a1a2e;font-family:Arial,sans-serif;font-size:20px;font-weight:bold;mso-line-height-rule:exactly;line-height:28px;">
                Hi {{name}}, welcome aboard!
              </h2>
              <p style="margin:0 0 16px 0;color:#4a5568;font-family:Arial,sans-serif;font-size:15px;mso-line-height-rule:exactly;line-height:24px;">
                Your account has been created successfully. You now have access to all the powerful image processing tools Media Processing Studio has to offer.
              </p>
              <p style="margin:0 0 24px 0;color:#4a5568;font-family:Arial,sans-serif;font-size:15px;mso-line-height-rule:exactly;line-height:24px;">
                Start by uploading your first image and see the magic happen in seconds.
              </p>
            </td>
          </tr>
          <!-- Highlight box -->
          <tr>
            <td bgcolor="#eef2ff" style="background-color:#eef2ff;border-left:4px solid #4f46e5;mso-border-left-alt:solid #4f46e5 4px;padding:16px 20px;">
              <p style="margin:0;color:#3730a3;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;">
                What you can do:
              </p>
              <p style="margin:8px 0 0 0;color:#4338ca;font-family:Arial,sans-serif;font-size:13px;line-height:1.6;">
                ✔ Bulk image processing &amp; compression<br />
                ✔ Smart crop &amp; format conversion<br />
                ✔ Video to GIF conversion<br />
                ✔ Door texture configurator
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    ${bulletproofButton('{{buttonText}}', '{{link}}')}
    `,
    'You received this email because you registered at Media Processing Studio.'
  ),
};

const passwordResetTemplate: EmailTemplate = {
  id: 'password-reset',
  name: 'Password Reset',
  description: 'Sent when a user requests a password reset',
  subject: 'Reset your Media Processing Studio password',
  defaultData: {
    name: 'John Doe',
    link: 'https://example.com/reset-password?token=abc123',
    buttonText: 'Reset Password',
    message: 'We received a request to reset your password.',
  },
  html: wrapInLayout(
    'Password Reset',
    'Action required — expires in 24 hours',
    `
    <!-- Content -->
    <tr>
      <td style="padding:40px 40px 24px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td>
              <h2 style="margin:0 0 16px 0;color:#1a1a2e;font-family:Arial,sans-serif;font-size:20px;font-weight:bold;mso-line-height-rule:exactly;line-height:28px;">
                Hi {{name}},
              </h2>
              <p style="margin:0 0 16px 0;color:#4a5568;font-family:Arial,sans-serif;font-size:15px;mso-line-height-rule:exactly;line-height:24px;">
                {{message}}
              </p>
              <p style="margin:0 0 24px 0;color:#4a5568;font-family:Arial,sans-serif;font-size:15px;mso-line-height-rule:exactly;line-height:24px;">
                Click the button below to set a new password. This link will expire in <strong>24 hours</strong>.
              </p>
            </td>
          </tr>
          <!-- Warning box -->
          <tr>
            <td bgcolor="#fff7ed" style="background-color:#fff7ed;border-left:4px solid #f97316;mso-border-left-alt:solid #f97316 4px;padding:16px 20px;">
              <p style="margin:0;color:#9a3412;font-family:Arial,sans-serif;font-size:13px;line-height:1.5;">
                ⚠️ If you did not request a password reset, please ignore this email or contact support immediately. Your password will remain unchanged.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    ${bulletproofButton('{{buttonText}}', '{{link}}', '#dc2626')}
    `,
    'You received this because a password reset was requested for your account.'
  ),
};

const orderConfirmationTemplate: EmailTemplate = {
  id: 'order-confirmation',
  name: 'Order Confirmation',
  description: 'Sent after a successful purchase or export',
  subject: 'Your order is confirmed — {{name}}',
  defaultData: {
    name: 'John Doe',
    link: 'https://example.com/orders/12345',
    buttonText: 'View Order',
    message: 'Your image processing batch has been completed successfully.',
  },
  html: wrapInLayout(
    'Order Confirmed ✅',
    'Your processing job is ready',
    `
    <!-- Content -->
    <tr>
      <td style="padding:40px 40px 24px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td>
              <h2 style="margin:0 0 16px 0;color:#1a1a2e;font-family:Arial,sans-serif;font-size:20px;font-weight:bold;mso-line-height-rule:exactly;line-height:28px;">
                Hi {{name}}, your order is ready!
              </h2>
              <p style="margin:0 0 16px 0;color:#4a5568;font-family:Arial,sans-serif;font-size:15px;mso-line-height-rule:exactly;line-height:24px;">
                {{message}}
              </p>
            </td>
          </tr>
          <!-- Order summary box -->
          <tr>
            <td bgcolor="#f0fdf4" style="background-color:#f0fdf4;border-left:4px solid #16a34a;mso-border-left-alt:solid #16a34a 4px;padding:16px 20px;">
              <p style="margin:0;color:#14532d;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;">
                Order Summary
              </p>
              <p style="margin:8px 0 0 0;color:#166534;font-family:Arial,sans-serif;font-size:13px;line-height:1.6;">
                Status: <strong>Completed</strong><br />
                Download link is available in your dashboard.<br />
                Files are retained for 7 days.
              </p>
            </td>
          </tr>
          <tr><td style="padding:16px 0 0 0;">
            <p style="margin:0;color:#4a5568;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;">
              Click below to view and download your processed files.
            </p>
          </td></tr>
        </table>
      </td>
    </tr>
    ${bulletproofButton('{{buttonText}}', '{{link}}', '#16a34a')}
    `,
    'You received this confirmation because you submitted a processing job on Media Processing Studio.'
  ),
};

const notificationTemplate: EmailTemplate = {
  id: 'notification',
  name: 'General Notification',
  description: 'Generic notification for any system alert',
  subject: 'Media Processing Studio Notification — {{name}}',
  defaultData: {
    name: 'John Doe',
    link: 'https://example.com',
    buttonText: 'View Details',
    message: 'You have a new notification from Media Processing Studio.',
  },
  html: wrapInLayout(
    'Media Processing Studio Notification',
    'You have a new message',
    `
    <!-- Content -->
    <tr>
      <td style="padding:40px 40px 24px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td>
              <h2 style="margin:0 0 16px 0;color:#1a1a2e;font-family:Arial,sans-serif;font-size:20px;font-weight:bold;mso-line-height-rule:exactly;line-height:28px;">
                Hello {{name}},
              </h2>
              <p style="margin:0 0 24px 0;color:#4a5568;font-family:Arial,sans-serif;font-size:15px;mso-line-height-rule:exactly;line-height:24px;">
                {{message}}
              </p>
            </td>
          </tr>
          <!-- Info box -->
          <tr>
            <td bgcolor="#f0f9ff" style="background-color:#f0f9ff;border-left:4px solid #0284c7;mso-border-left-alt:solid #0284c7 4px;padding:16px 20px;">
              <p style="margin:0;color:#0c4a6e;font-family:Arial,sans-serif;font-size:13px;line-height:1.5;">
                This is an automated notification from the Media Processing Studio platform. No action is required unless stated above.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    ${bulletproofButton('{{buttonText}}', '{{link}}', '#0284c7')}
    `,
    'You received this notification because you are subscribed to Media Processing Studio alerts.'
  ),
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export const EMAIL_TEMPLATES: Record<string, EmailTemplate> = {
  [welcomeTemplate.id]: welcomeTemplate,
  [passwordResetTemplate.id]: passwordResetTemplate,
  [orderConfirmationTemplate.id]: orderConfirmationTemplate,
  [notificationTemplate.id]: notificationTemplate,
};

export function getTemplate(id: string): EmailTemplate | null {
  return EMAIL_TEMPLATES[id] ?? null;
}

export function listTemplates(): Pick<EmailTemplate, 'id' | 'name' | 'description' | 'defaultData'>[] {
  return Object.values(EMAIL_TEMPLATES).map(({ id, name, description, defaultData }) => ({
    id,
    name,
    description,
    defaultData,
  }));
}
