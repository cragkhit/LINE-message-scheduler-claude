const line = require('@line/bot-sdk');

let client;

function getClient() {
  if (!client) {
    const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    if (!token) {
      throw new Error('LINE_CHANNEL_ACCESS_TOKEN environment variable is not set');
    }
    client = new line.messagingApi.MessagingApiClient({
      channelAccessToken: token,
    });
  }
  return client;
}

async function sendTextMessage(recipientId, recipientType, text) {
  const c = getClient();
  const message = { type: 'text', text };

  if (recipientType === 'user') {
    return c.pushMessage({ to: recipientId, messages: [message] });
  } else if (recipientType === 'group') {
    return c.pushMessage({ to: recipientId, messages: [message] });
  } else if (recipientType === 'room') {
    return c.pushMessage({ to: recipientId, messages: [message] });
  }

  throw new Error(`Unknown recipient type: ${recipientType}`);
}

// Verify the token is valid by calling the bot info endpoint
async function verifyToken() {
  try {
    const c = getClient();
    const info = await c.getBotInfo();
    return { valid: true, botInfo: info };
  } catch (err) {
    return { valid: false, error: err.message };
  }
}

module.exports = { sendTextMessage, verifyToken };
