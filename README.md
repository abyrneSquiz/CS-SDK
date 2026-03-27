# Squiz DXP Conversational Search SDK

Headless vanilla JavaScript SDK (ES6 class) for the Squiz DXP Conversational Search WebSocket API. It manages the connection, conversation thread state, and message parsing.

This folder contains the built bundles under `dist/`.

## Bundles

| File | Use |
|------|-----|
| `dist/squiz-chat-sdk.esm.js` | ES modules (`import`) — browsers and Node with ESM |
| `dist/squiz-chat-sdk.min.js` | Minified IIFE for a plain `<script>` tag — exposes `window.SquizChatSDK` |
| `dist/squiz-chat-sdk.js` | CommonJS — Node / bundlers that expect CJS |

Source maps (`.map`) ship alongside for debugging.

## Browser (ES module)

```html
<script type="module">
  import { SquizChatSDK } from './dist/squiz-chat-sdk.esm.js';

  const sdk = new SquizChatSDK({
    region: 'au',
    tenantId: 'my-org-12345',
    chatbotId: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
    options: { autoReconnect: true },
    topicInclusionList: ['support', 'faq'],
  });

  sdk.on('connected', () => console.log('Connected'));
  sdk.on('response', (p) => console.log('Answer:', p.answer));
  sdk.on('complete', () => console.log('Done'));
  sdk.on('error', (e) => console.error('Error:', e));

  await sdk.connect();
  sdk.startHeartbeat(30000);
  sdk.ask('How do I reset my password?');
</script>
```

## Browser (script tag)

Use **`squiz-chat-sdk.min.js` only** with a non-module script. Do not load `squiz-chat-sdk.js` (CommonJS) or `squiz-chat-sdk.esm.js` as a classic script — they are not meant for that and will error.

```html
<script src="./dist/squiz-chat-sdk.min.js"></script>
<script>
  (async function () {
    const { SquizChatSDK } = window.SquizChatSDK;
    const sdk = new SquizChatSDK({
      region: 'au',
      tenantId: 'YOUR_TENANT_ID',
      chatbotId: 'YOUR_CHATBOT_UUID',
      options: { autoReconnect: true },
      topicInclusionList: ['support', 'faq'],
    });

    sdk.on('connected', () => console.log('Connected'));
    sdk.on('response', (p) => console.log('Answer:', p.answer));
    sdk.on('error', (e) => console.error('Error:', e));

    await sdk.connect();
    sdk.startHeartbeat(30000);
    sdk.ask('How do I reset my password?');
  })();
</script>
```

Without `async`/`await`:

```html
<script src="./dist/squiz-chat-sdk.min.js"></script>
<script>
  var SquizChatSDK = window.SquizChatSDK.SquizChatSDK;
  var sdk = new SquizChatSDK({ region: 'au', tenantId: 'YOUR_TENANT_ID', chatbotId: 'YOUR_CHATBOT_UUID' });
  sdk.on('response', function (p) { console.log('Answer:', p.answer); });
  sdk.on('error', function (e) { console.error('Error:', e); });
  sdk.connect().then(function () {
    sdk.startHeartbeat(30000);
    sdk.ask('How do I reset my password?');
  });
</script>
```

## Node / bundlers (ESM)

```javascript
import { SquizChatSDK } from './dist/squiz-chat-sdk.esm.js';
```

Adjust the path to match where you place `dist` in your project.

## Constructor

```javascript
new SquizChatSDK({
  region: 'au' | 'uk' | 'us',
  tenantId: string,
  chatbotId: string, // UUID
  baseUrl?: string,  // WebSocket host; `/__dxp` is always appended. Default: from `window.location` in the browser
  options?: {
    autoReconnect?: boolean,
    reconnectDelay?: number,
    maxReconnectAttempts?: number,  // default 5; 0 = unlimited. Fatal close codes (1006, 1008, 1011) never retry
    queryTimeout?: number,          // ms to wait for a response (default 180000)
    callbacks?: { onInfo, onResponse, onComplete, onError, onFeedback },
  },
  topicInclusionList?: string[] | string,  // allowed topic keywords, or URL to a JSON array
});
```

## Methods

| Method | Description |
|--------|-------------|
| `connect()` | Opens the WebSocket. Returns a `Promise`. |
| `disconnect()` | Closes the connection cleanly. |
| `ask(question)` | Sends a user message (respects `isProcessing` and topic rules). |
| `submitFeedback(messageId, rating, comment)` | `rating` must be `"positive"` or `"negative"`. |
| `startHeartbeat(intervalMs?)` | Heartbeat while processing (default interval 30s). |
| `stopHeartbeat()` | Stops the heartbeat. |
| `on(event, handler)` | Subscribe to an event. |
| `off(event, handler)` | Unsubscribe. |

## Events

- `connected` — socket open  
- `disconnected` — socket closed  
- `info` — progress / metadata (may include `threadId`)  
- `response` — model reply (`answer`, `confidence`, `sources`, etc.)  
- `complete` — turn / workflow finished  
- `error` — failure  
- `feedback` — feedback acknowledgement  

## Read-only state

- `threadId` — from the first `info` message when present  
- `isProcessing` — while a reply is in flight  
- `allowedTopics` — resolved topic inclusion list  
