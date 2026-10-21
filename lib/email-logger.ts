export interface EmailLogEntry {
  timestamp: string;
  recipient: string;
  templateId: string;
  templateName: string;
  messageId: string;
  status: 'success' | 'failed';
  error?: string;
}

const logs: EmailLogEntry[] = [];

export function logEmail(entry: EmailLogEntry): void {
  logs.push(entry);
  const icon = entry.status === 'success' ? '✅' : '❌';
  console.log(
    `[EmailLogger] ${icon} ${entry.timestamp} | To: ${entry.recipient} | Template: ${entry.templateName} | MsgId: ${entry.messageId || 'N/A'}${entry.error ? ` | Error: ${entry.error}` : ''}`
  );
}

export function getEmailLogs(): EmailLogEntry[] {
  return [...logs];
}
