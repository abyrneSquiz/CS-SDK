var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};

// src/squiz-chat-sdk.js
var squiz_chat_sdk_exports = {};
__export(squiz_chat_sdk_exports, {
  SquizChatSDK: () => SquizChatSDK
});
module.exports = __toCommonJS(squiz_chat_sdk_exports);
var DXP_PATH = "/__dxp";
var VALID_RATINGS = ["positive", "negative"];
var FALLBACK_WS_BASE = "wss://sales-au.matrix.squiz.cloud/__dxp";
function getDefaultWsBase() {
  var _a;
  if (typeof window !== "undefined" && ((_a = window.location) == null ? void 0 : _a.host)) {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}${DXP_PATH}`;
  }
  return FALLBACK_WS_BASE;
}
function normalizeBaseUrl(url) {
  const trimmed = String(url).replace(/\/+$/, "").trim();
  if (!trimmed) return getDefaultWsBase();
  if (trimmed.endsWith(DXP_PATH)) return trimmed;
  const wsProtocol = /^(wss:|https:)/i.test(trimmed) ? "wss:" : "ws:";
  const host = trimmed.replace(/^[a-z]+:\/\//i, "").split("/")[0];
  return `${wsProtocol}//${host}${DXP_PATH}`;
}
var FATAL_CLOSE_CODES = [1006, 1008, 1011];
function fetchTopicList(url) {
  return __async(this, null, function* () {
    const response = yield fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch topic list: ${response.status} ${response.statusText}`);
    }
    const data = yield response.json();
    if (!Array.isArray(data)) {
      throw new Error("Topic inclusion list must be an array of strings");
    }
    return data.map((item) => String(item).toLowerCase());
  });
}
var SquizChatSDK = class {
  /**
   * @param {Object} config
   * @param {string} config.region - e.g. 'au', 'uk', 'us'
   * @param {string} config.tenantId - e.g. 'my-org-12345'
   * @param {string} config.chatbotId - UUID for the chatbot
   * @param {string} [config.baseUrl] - WebSocket domain (e.g. wss://host or https://host). /__dxp is always appended. Default: derived from window.location when in browser.
   * @param {Object} [config.options] - Optional settings
   * @param {boolean} [config.options.autoReconnect] - Auto-reconnect on disconnect
   * @param {number} [config.options.reconnectDelay] - Delay in ms before reconnect
   * @param {number} [config.options.maxReconnectAttempts] - Max reconnect attempts before giving up (default 5). 0 = unlimited. Fatal close codes (1006, 1008, 1011, 4xxx) never retry.
   * @param {number} [config.options.queryTimeout] - Max ms to wait for response before aborting (default 180000 = 3 min)
   * @param {Object} [config.options.callbacks] - Callbacks for events (onInfo, onResponse, onComplete, onError, onFeedback)
   * @param {string|string[]} [config.topicInclusionList] - Array of allowed topics, or URL to JSON file
   */
  constructor(config) {
    const { region, tenantId, chatbotId, baseUrl, options = {}, topicInclusionList } = config;
    this.region = region;
    this.tenantId = tenantId;
    this.chatbotId = chatbotId;
    this.baseUrl = baseUrl != null ? normalizeBaseUrl(baseUrl) : getDefaultWsBase();
    this.options = options;
    this.topicInclusionList = topicInclusionList;
    this.socket = null;
    this.threadId = null;
    this.isProcessing = false;
    this.allowedTopics = [];
    this._topicsResolved = false;
    this._heartbeatInterval = null;
    this._reconnectTimeout = null;
    this._intentionalDisconnect = false;
    this._reconnectCount = 0;
    this._queryTimeoutId = null;
    this._listeners = /* @__PURE__ */ new Map();
  }
  /**
   * Builds the WebSocket URL
   * @returns {string}
   */
  _getWsUrl() {
    const base = this.baseUrl.replace(/\/$/, "");
    return `${base}/${this.region}/search-conversations/${this.tenantId}/ws/${this.chatbotId}`;
  }
  /**
   * Registers an event listener
   * @param {string} event - Event name (info, response, complete, error, feedback)
   * @param {Function} handler
   */
  on(event, handler) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, /* @__PURE__ */ new Set());
    }
    this._listeners.get(event).add(handler);
  }
  /**
   * Removes an event listener
   * @param {string} event
   * @param {Function} handler
   */
  off(event, handler) {
    var _a;
    (_a = this._listeners.get(event)) == null ? void 0 : _a.delete(handler);
  }
  /**
   * Emits an event to all registered listeners
   * @param {string} event
   * @param {*} payload
   */
  _emit(event, payload) {
    var _a;
    (_a = this._listeners.get(event)) == null ? void 0 : _a.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        this._emit("error", err);
      }
    });
  }
  /**
   * Resolves topicInclusionList to allowedTopics array.
   * If URL: fetches JSON. If array: normalizes to lowercase strings.
   * @returns {Promise<void>}
   */
  _resolveTopics() {
    return __async(this, null, function* () {
      if (this._topicsResolved) return;
      if (this.topicInclusionList == null) {
        this.allowedTopics = [];
        this._topicsResolved = true;
        return;
      }
      if (typeof this.topicInclusionList === "string") {
        this.allowedTopics = yield fetchTopicList(this.topicInclusionList);
      } else if (Array.isArray(this.topicInclusionList)) {
        this.allowedTopics = this.topicInclusionList.map((t) => String(t).toLowerCase());
      } else {
        throw new Error("topicInclusionList must be a string URL or array of strings");
      }
      this._topicsResolved = true;
    });
  }
  /**
   * Validates that the question contains at least one allowed topic.
   * If allowedTopics is empty (no filter), always returns true.
   * @param {string} question
   * @returns {boolean}
   */
  _passesTopicValidation(question) {
    if (this.allowedTopics.length === 0) return true;
    const lower = question.toLowerCase();
    return this.allowedTopics.some((topic) => lower.includes(topic));
  }
  /**
   * Sends a JSON message over the WebSocket
   * @param {Object} payload
   */
  _send(payload) {
    var _a;
    if (((_a = this.socket) == null ? void 0 : _a.readyState) !== WebSocket.OPEN) {
      this._emit("error", new Error("WebSocket is not connected"));
      return;
    }
    this.socket.send(JSON.stringify(payload));
  }
  /**
   * Handles incoming WebSocket messages
   * @param {MessageEvent} event
   */
  _handleMessage(event) {
    var _a, _b, _c;
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch (e) {
      this._emit("error", new Error("Invalid JSON received from server"));
      return;
    }
    const type = (_a = payload == null ? void 0 : payload.type) != null ? _a : payload == null ? void 0 : payload.action;
    const callbacks = (_c = (_b = this.options) == null ? void 0 : _b.callbacks) != null ? _c : {};
    switch (type) {
      case "info": {
        if (payload.threadId) {
          this.threadId = payload.threadId;
        }
        this._emit("info", payload);
        if (callbacks.onInfo) callbacks.onInfo(payload);
        break;
      }
      case "response": {
        this._emit("response", payload);
        if (callbacks.onResponse) callbacks.onResponse(payload);
        break;
      }
      case "complete": {
        this._clearQueryTimeout();
        this.isProcessing = false;
        this._emit("complete", payload);
        if (callbacks.onComplete) callbacks.onComplete(payload);
        break;
      }
      case "error": {
        this._clearQueryTimeout();
        this.isProcessing = false;
        this._emit("error", payload);
        if (callbacks.onError) callbacks.onError(payload);
        break;
      }
      case "feedback": {
        this._emit("feedback", payload);
        if (callbacks.onFeedback) callbacks.onFeedback(payload);
        break;
      }
      default:
        this._emit("info", payload);
    }
  }
  /**
   * Clears the query timeout if set
   */
  _clearQueryTimeout() {
    if (this._queryTimeoutId) {
      clearTimeout(this._queryTimeoutId);
      this._queryTimeoutId = null;
    }
  }
  /**
   * Returns true if the close code indicates permanent failure (do not reconnect)
   * @param {number} code
   * @returns {boolean}
   */
  _isFatalCloseCode(code) {
    if (FATAL_CLOSE_CODES.includes(code)) return true;
    if (code >= 4e3 && code <= 4999) return true;
    return false;
  }
  /**
   * Schedules reconnect if autoReconnect is enabled and close was not fatal
   * @param {CloseEvent} event
   */
  _scheduleReconnect(event) {
    var _a, _b, _c;
    if (this._intentionalDisconnect || !this.options.autoReconnect) return;
    if (this._isFatalCloseCode((_a = event == null ? void 0 : event.code) != null ? _a : 1006)) return;
    const max = (_b = this.options.maxReconnectAttempts) != null ? _b : 5;
    if (max > 0 && this._reconnectCount >= max) return;
    this._reconnectCount += 1;
    const delay = (_c = this.options.reconnectDelay) != null ? _c : 3e3;
    this._reconnectTimeout = setTimeout(() => {
      this.connect();
    }, delay);
  }
  /**
   * Establishes the WebSocket connection and sets up listeners.
   * Resolves topicInclusionList before connecting if applicable.
   * @returns {Promise<void>}
   */
  connect() {
    return __async(this, null, function* () {
      var _a;
      yield this._resolveTopics();
      if (((_a = this.socket) == null ? void 0 : _a.readyState) === WebSocket.OPEN) {
        return;
      }
      this._intentionalDisconnect = false;
      const url = this._getWsUrl();
      return new Promise((resolve, reject) => {
        try {
          this.socket = new WebSocket(url);
        } catch (err) {
          reject(err);
          return;
        }
        this.socket.onopen = () => {
          this._reconnectCount = 0;
          if (this._reconnectTimeout) {
            clearTimeout(this._reconnectTimeout);
            this._reconnectTimeout = null;
          }
          this._emit("connected", {});
          resolve();
        };
        this.socket.onmessage = (event) => this._handleMessage(event);
        this.socket.onerror = (event) => {
          this._emit("error", event);
          reject(event);
        };
        this.socket.onclose = (event) => {
          this._emit("disconnected", event);
          this._scheduleReconnect(event);
        };
      });
    });
  }
  /**
   * Closes the WebSocket connection cleanly
   */
  disconnect() {
    this._intentionalDisconnect = true;
    this._clearQueryTimeout();
    if (this._reconnectTimeout) {
      clearTimeout(this._reconnectTimeout);
      this._reconnectTimeout = null;
    }
    this.stopHeartbeat();
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }
  /**
   * Sends a chat message. Validates isProcessing and topic inclusion.
   * @param {string} question - User question
   * @returns {void}
   */
  ask(question) {
    var _a, _b;
    if (typeof question !== "string") {
      this._emit("error", new Error("ask() requires a string question"));
      return;
    }
    const trimmed = question.trim();
    if (!trimmed) {
      this._emit("error", new Error("ask() requires a non-empty question"));
      return;
    }
    if (this.isProcessing) {
      this._emit("error", new Error("Cannot send new message while previous is still processing"));
      return;
    }
    if (!this._passesTopicValidation(trimmed)) {
      this._emit("error", new Error("Query does not match any allowed topics"));
      return;
    }
    if (((_a = this.socket) == null ? void 0 : _a.readyState) !== WebSocket.OPEN) {
      this._emit("error", new Error("WebSocket is not connected"));
      return;
    }
    this.isProcessing = true;
    const timeoutMs = (_b = this.options.queryTimeout) != null ? _b : 18e4;
    this._clearQueryTimeout();
    this._queryTimeoutId = setTimeout(() => {
      this._queryTimeoutId = null;
      if (!this.isProcessing) return;
      this.isProcessing = false;
      this.stopHeartbeat();
      this._emit("error", new Error("Query timed out after " + timeoutMs / 1e3 + " seconds"));
    }, timeoutMs);
    const payload = {
      action: "chat",
      text: trimmed
    };
    if (this.threadId) {
      payload.threadId = this.threadId;
    }
    this._send(payload);
  }
  /**
   * Sends feedback for a message
   * @param {string} messageId - UUID of the message
   * @param {string} rating - 'positive' or 'negative'
   * @param {string} [comment] - Optional feedback comment
   */
  submitFeedback(messageId, rating, comment) {
    if (!this.threadId) {
      this._emit("error", new Error("Cannot submit feedback: no threadId (send a chat first)"));
      return;
    }
    if (!VALID_RATINGS.includes(rating)) {
      this._emit("error", new Error(`rating must be "positive" or "negative", got: ${rating}`));
      return;
    }
    const payload = {
      action: "feedback",
      threadId: this.threadId,
      rating
    };
    if (messageId) payload.messageId = messageId;
    if (comment) payload.feedbackComment = comment;
    this._send(payload);
  }
  /**
   * Starts sending periodic heartbeat messages only while an outstanding query is waiting.
   * Does not send heartbeat when idle (no query pending) to avoid tying up the socket.
   * @param {number} [intervalMs] - Interval in milliseconds (default 30000)
   */
  startHeartbeat(intervalMs = 3e4) {
    this.stopHeartbeat();
    this._heartbeatInterval = setInterval(() => {
      var _a;
      if (((_a = this.socket) == null ? void 0 : _a.readyState) === WebSocket.OPEN && this.isProcessing) {
        this._send({ action: "heartbeat" });
      }
    }, intervalMs);
  }
  /**
   * Stops the heartbeat
   */
  stopHeartbeat() {
    if (this._heartbeatInterval) {
      clearInterval(this._heartbeatInterval);
      this._heartbeatInterval = null;
    }
  }
};
//# sourceMappingURL=squiz-chat-sdk.js.map
