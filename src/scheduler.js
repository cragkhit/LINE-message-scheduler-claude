const cron = require('node-cron');
const { getPendingMessages, updateMessageStatus } = require('./db');
const { sendTextMessage } = require('./lineClient');

let schedulerTask;

async function processPendingMessages() {
  const pending = getPendingMessages();

  if (pending.length === 0) return;

  console.log(`[Scheduler] Processing ${pending.length} pending message(s)...`);

  for (const msg of pending) {
    try {
      await sendTextMessage(msg.recipient_id, msg.recipient_type, msg.message);
      updateMessageStatus(msg.id, 'sent', new Date().toISOString(), null);
      console.log(`[Scheduler] Sent message ${msg.id} to ${msg.recipient_name}`);
    } catch (err) {
      const errorMsg = err.originalError?.response?.data?.message || err.message;
      updateMessageStatus(msg.id, 'failed', null, errorMsg);
      console.error(`[Scheduler] Failed to send message ${msg.id}: ${errorMsg}`);
    }
  }
}

function startScheduler() {
  // Check every minute for pending messages
  schedulerTask = cron.schedule('* * * * *', async () => {
    try {
      await processPendingMessages();
    } catch (err) {
      console.error('[Scheduler] Unexpected error:', err.message);
    }
  });

  console.log('[Scheduler] Started — checking every minute for scheduled messages');
}

function stopScheduler() {
  if (schedulerTask) {
    schedulerTask.stop();
  }
}

module.exports = { startScheduler, stopScheduler, processPendingMessages };
