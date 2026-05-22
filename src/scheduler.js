const cron = require('node-cron');
const { getPendingMessages, lockMessage, updateMessageStatus, requeueMessage } = require('./db');
const { sendTextMessage } = require('./lineClient');

const MAX_RETRIES = 3;
const RETRY_DELAY_MINUTES = 5;

let schedulerTask;

async function processPendingMessages() {
  const pending = getPendingMessages();

  if (pending.length === 0) return;

  console.log(`[Scheduler] Processing ${pending.length} pending message(s)...`);

  for (const msg of pending) {
    // Atomically claim this row. If another scheduler tick or server instance
    // already claimed it, skip — prevents double-dispatch.
    const locked = lockMessage(msg.id);
    if (!locked) {
      console.log(`[Scheduler] Message ${msg.id} already claimed by another worker, skipping`);
      continue;
    }

    try {
      await sendTextMessage(msg.recipient_id, msg.recipient_type, msg.message);
      updateMessageStatus(msg.id, 'sent', new Date().toISOString(), null);
      console.log(`[Scheduler] Sent message ${msg.id} to ${msg.recipient_name}`);
    } catch (err) {
      const errorMsg = err.originalError?.response?.data?.message || err.message;
      console.error(`[Scheduler] Failed to send message ${msg.id}: ${errorMsg}`);

      if (msg.retry_count < MAX_RETRIES) {
        // Requeue with exponential-ish backoff: 5, 10, 20 minutes
        const delayMinutes = RETRY_DELAY_MINUTES * Math.pow(2, msg.retry_count);
        const nextAttempt = new Date(Date.now() + delayMinutes * 60 * 1000).toISOString();
        requeueMessage(msg.id, nextAttempt);
        console.log(`[Scheduler] Requeued message ${msg.id} (attempt ${msg.retry_count + 1}/${MAX_RETRIES}) for ${nextAttempt}`);
      } else {
        updateMessageStatus(msg.id, 'failed', null, errorMsg);
        console.error(`[Scheduler] Message ${msg.id} permanently failed after ${MAX_RETRIES} retries`);
      }
    }
  }
}

function startScheduler() {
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
